"""Reads the registry at one block.

This uses the SDK's transport connection, not its public `Subtensor` client. The client reads
token symbols on connect, which the registry does not declare, and it has no way to replay
recorded responses.
"""

import asyncio
from collections.abc import Generator
from typing import Any

from bittensor._transport import SubstrateConnection
from bittensor._transport.codec import RuntimeCodec
from bittensor._transport.errors import SubstrateRequestException
from bittensor._transport.rpc import _default_connect
from bittensor._transport.runtime_api import decode_runtime_api_result, encode_runtime_api_params

from collector import shapes
from collector.readings import SHAPE_CHANGED, ReadFailure, Readings
from collector.registry import READS, Read

PUBLIC_RPC = "wss://entrypoint-finney.opentensor.ai:443"

# In the order a pass tries them. All but the first are archives.
ENDPOINTS = (
    PUBLIC_RPC,
    "wss://archive.chain.opentensor.ai:443",
    # A Shukuzo node with every block. It also answers SQL, which nothing here needs.
    "wss://finney.shukuzo.org",
    "wss://bittensor-finney.api.onfinality.io/public-ws",
)
ARCHIVES = ENDPOINTS[1:]

# The OTF archive and OnFinality ask for about one call a second. They take a batch as one.
CALL_SECONDS = 1.0

# Requests in one JSON-RPC batch. OnFinality refuses more, and the OTF archive's work limit refuses
# large batches after a few.
BATCH = 4

# Owners in one call of an `owner_view`.
OWNERS = 40

# Keys in one page of a map.
PAGE = 1000

NOTHING_HELD = {"total": 0, "locked": 0, "available": 0}

Request = tuple[str, list]

# One read under way. It yields the requests it needs next, gets their answers, and returns what it
# read. So the requests of many reads go out together.
Fetch = Generator[list[Request], list[Any], Any]


async def read_block(connection: SubstrateConnection, block_hash: str, live: bool) -> Readings:
    """Read every declared item at one block. Live and backfilled passes both read here."""
    header = await connection.rpc_request("chain_getHeader", [block_hash])
    spec = await connection.runtime_spec_version(header["parentHash"])
    codec = await connection._runtimes.codec_at(block_hash)
    reads = {name: read for name, read in READS.items() if live or not read.live_only}
    results = {name: read.before for name, read in reads.items() if spec < read.since}
    broken = shapes.compare(codec).broken
    results |= {
        name: ReadFailure(f"{shapes.key(read)}: another shape at spec {spec}", SHAPE_CHANGED)
        for name, read in reads.items()
        if name not in results and shapes.key(read) in broken
    }
    left = {name: read for name, read in reads.items() if name not in results}
    results |= await _read_all(
        connection,
        {
            name: (read, _fetch(codec, read, block_hash))
            for name, read in left.items()
            if read.kind not in ("subnet_view", "owner_view", "king_map")
        },
    )
    # The netuids are known now. A pass with no list of them fails, whatever these hold.
    added = results["added"]
    netuids = (
        [] if isinstance(added, ReadFailure) else [n for n, is_added in added.items() if is_added]
    )
    owners = results["owners"]
    results |= await _read_all(
        connection,
        {
            name: (read, _fetch_owned(codec, read, block_hash, owners))
            for name, read in left.items()
            if read.kind == "owner_view"
        },
    )
    by_subnet = {name: read for name, read in left.items() if read.kind == "subnet_view"}
    # Each subnet is a read of its own, so one that fails leaves the others alone.
    rows = await _read_all(
        connection,
        {
            (name, netuid): (read, _fetch(codec, read, block_hash, netuid))
            for name, read in by_subnet.items()
            for netuid in netuids
        },
    )
    for name in by_subnet:
        found = {netuid: rows[name, netuid] for netuid in netuids}
        results[name] = {netuid: row for netuid, row in found.items() if row is not None}
    results |= await _read_all(
        connection,
        {
            name: (read, _fetch_at(codec, read, block_hash, results["king"]))
            for name, read in left.items()
            if read.kind == "king_map"
        },
    )
    return Readings(int(header["number"], 16), block_hash, spec, results)


def _fetch(codec: RuntimeCodec, read: Read, block_hash: str, *params: int) -> Fetch:
    if read.kind in ("view", "subnet_view"):
        encoded = encode_runtime_api_params(codec, read.container, read.item, list(params))
        name = f"{read.container}_{read.item}"
        [answer] = yield [("state_call", [name, encoded, block_hash])]
        raw = bytes.fromhex(answer.removeprefix("0x"))
        return read.parse(decode_runtime_api_result(codec, read.container, read.item, raw))
    entry = codec.storage_entry(read.container, read.item)
    prefix = "0x" + codec.storage_key(entry, []).hex()
    if read.kind == "value":
        [raw] = yield [("state_getStorageAt", [prefix, block_hash])]
        # The SDK would decode any missing key as the chain default.
        if raw is None and not read.can_be_unset:
            raise LookupError("no value in storage")
        held = entry.default_bytes if raw is None else bytes.fromhex(raw[2:])
        return read.parse(codec.decode(entry.value_type, held))
    rows, start = {}, prefix
    while True:
        [keys] = yield [("state_getKeysPaged", [prefix, PAGE, start, block_hash])]
        if keys:
            [groups] = yield [("state_queryStorageAt", [keys, block_hash])]
            changes = [change for group in groups for change in group["changes"]]
            rows.update(codec.decode_map_changes(entry, changes, fixed=0))
        if len(keys) < PAGE:
            return read.parse(rows)
        start = keys[-1]


async def read_at(
    connection: SubstrateConnection, block: int, reads: dict[str, Read]
) -> dict[str, Any]:
    """A few reads at one block. Raises LookupError when any fails."""
    _, results = await _results_at(connection, block, reads)
    for result in results.values():
        if isinstance(result, ReadFailure):
            raise LookupError(result.detail)
    return results


async def readings_at(
    connection: SubstrateConnection, block: int, reads: dict[str, Read]
) -> Readings:
    """A few reads at one block, for formulas that need no others."""
    block_hash, results = await _results_at(connection, block, reads)
    header = await connection.rpc_request("chain_getHeader", [block_hash])
    spec = await connection.runtime_spec_version(header["parentHash"])
    return Readings(block, block_hash, spec, results)


async def _results_at(
    connection: SubstrateConnection, block: int, reads: dict[str, Read]
) -> tuple[str, dict[str, Any]]:
    block_hash = await connection.rpc_request("chain_getBlockHash", [block])
    if block_hash is None:
        raise LookupError(f"no block {block}")
    codec = await connection._runtimes.codec_at(block_hash)
    results = await _read_all(
        connection, {name: (read, _fetch(codec, read, block_hash)) for name, read in reads.items()}
    )
    return block_hash, results


def _fetch_at(
    codec: RuntimeCodec, read: Read, block_hash: str, kings: dict[int, str | ReadFailure]
) -> Fetch:
    """A map's values at the hotkeys of the kings that were read."""
    entry = codec.storage_entry(read.container, read.item)
    hotkeys = {king for king in kings.values() if not isinstance(king, ReadFailure)}
    keys = {"0x" + codec.storage_key(entry, [hotkey]).hex(): hotkey for hotkey in sorted(hotkeys)}
    if not keys:
        return {}
    [groups] = yield [("state_queryStorageAt", [list(keys), block_hash])]
    found = {key: raw for group in groups for key, raw in group["changes"] if raw is not None}
    # The text of a KeyError would hold a hotkey, and it would reach the log.
    if not found.keys() <= keys.keys():
        raise LookupError("the answer has a hotkey that was not asked for")
    return read.parse(
        {
            keys[key]: codec.decode(entry.value_type, bytes.fromhex(raw[2:]))
            for key, raw in found.items()
        }
    )


def _fetch_owned(
    codec: RuntimeCodec, read: Read, block_hash: str, owners: dict[int, str] | ReadFailure
) -> Fetch:
    """What each owner has on its own subnet, by netuid. The chain leaves out one with nothing."""
    if isinstance(owners, ReadFailure):
        return ReadFailure("the owners were not read", owners.reason)
    name = f"{read.container}_{read.item}"
    netuids = sorted(owners)
    parts = [netuids[at : at + OWNERS] for at in range(0, len(netuids), OWNERS)]
    asked = [[list(dict.fromkeys(owners[n] for n in part)), part] for part in parts]
    answers = yield [
        (
            "state_call",
            [
                name,
                encode_runtime_api_params(codec, read.container, read.item, params),
                block_hash,
            ],
        )
        for params in asked
    ]
    held = {}
    for part, answer in zip(parts, answers, strict=True):
        raw = bytes.fromhex(answer.removeprefix("0x"))
        by_owner = decode_runtime_api_result(codec, read.container, read.item, raw)
        # The text of a KeyError would be a coldkey, and it would reach the log.
        if any(owners[n] not in by_owner for n in part):
            raise LookupError("the answer lacks an owner")
        held |= {n: by_owner[owners[n]].get(n, NOTHING_HELD) for n in part}
    return read.parse(held)


async def _read_all(
    connection: SubstrateConnection, fetches: dict[Any, tuple[Read, Fetch]]
) -> dict[Any, Any | ReadFailure]:
    """Run the reads side by side. One that fails leaves the others alone."""
    results: dict[Any, Any | ReadFailure] = {}
    # What each read under way gets next. None starts it.
    given: dict[Any, Any] = dict.fromkeys(fetches)
    while given:
        wanted: dict[Any, list[Request]] = {}
        for name, answers in given.items():
            read, fetch = fetches[name]
            fault = next((a for a in answers or [] if isinstance(a, Exception)), None)
            try:
                wanted[name] = fetch.throw(fault) if fault else fetch.send(answers)
            except StopIteration as done:
                results[name] = done.value
            except (
                SubstrateRequestException,
                ValueError,
                LookupError,
                TypeError,
                AttributeError,
            ) as error:
                # The view failed, or the value is missing or does not decode.
                results[name] = ReadFailure(
                    f"{read.container}.{read.item}: {type(error).__name__}: {error}"
                )
        answers = iter(await _ask(connection, [r for asked in wanted.values() for r in asked]))
        given = {name: [next(answers) for _ in asked] for name, asked in wanted.items()}
    return results


async def _ask(connection: SubstrateConnection, requests: list[Request]) -> list[Any]:
    """The answer to each request, or the exception of a view that failed inside the runtime.

    Such a view fails the same on every endpoint. Any other error is the endpoint's own, such as a
    rate limit. It is raised, so the whole pass moves on.
    """
    answers = []
    for at in range(0, len(requests), BATCH):
        batch = requests[at : at + BATCH]
        try:
            answers += await connection._session.request_batch(batch)
        except SubstrateRequestException as error:
            _raise_unless_view_failed(error)
            # The error does not say which request it answers.
            for method, params in batch:
                try:
                    answers.append(await connection._session.request(method, params))
                except SubstrateRequestException as own_error:
                    _raise_unless_view_failed(own_error)
                    answers.append(own_error)
    return answers


def _raise_unless_view_failed(error: SubstrateRequestException) -> None:
    if error.payload is None or "Execution failed" not in str(error):
        raise error


def dial(endpoint: str, connect_factory) -> SubstrateConnection:
    """A connection to an endpoint, which is slow enough for an archive."""
    connect = connect_factory or _default_connect
    return SubstrateConnection(
        endpoint, connect_factory=paced(connect) if endpoint in ARCHIVES else connect
    )


def paced(connect_factory):
    """Dial connections that send at most one call, or one batch, every CALL_SECONDS."""

    async def connect(url: str) -> "_PacedSocket":
        return _PacedSocket(await connect_factory(url))

    return connect


class _PacedSocket:
    def __init__(self, socket) -> None:
        self._socket = socket
        self._next = 0.0
        self.recv, self.close = socket.recv, socket.close

    async def send(self, message: str) -> None:
        clock = asyncio.get_running_loop().time
        await asyncio.sleep(self._next - clock())
        self._next = clock() + CALL_SECONDS
        await self._socket.send(message)
