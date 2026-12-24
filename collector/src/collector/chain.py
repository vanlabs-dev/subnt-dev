"""Reads the registry at one block.

This uses the SDK's transport connection, not its public `Subtensor` client. The client reads
token symbols on connect, which the registry does not declare, and it has no way to replay
recorded responses.
"""

import asyncio
from collections.abc import Generator, Sequence
from typing import Any

from bittensor._transport import SubstrateConnection
from bittensor._transport.codec import RuntimeCodec
from bittensor._transport.errors import SubstrateRequestException
from bittensor._transport.runtime_api import decode_runtime_api_result, encode_runtime_api_params

from collector.readings import ReadFailure, Readings
from collector.registry import READS, Read

PUBLIC_RPC = "wss://entrypoint-finney.opentensor.ai:443"

# In the order a pass tries them. The last two are archives.
ENDPOINTS = (
    PUBLIC_RPC,
    "wss://archive.chain.opentensor.ai:443",
    "wss://bittensor-finney.api.onfinality.io/public-ws",
)
ARCHIVES = ENDPOINTS[1:]

# The archives ask for about one call a second. They take a batch as one.
CALL_SECONDS = 1.0

# Requests in one JSON-RPC batch. OnFinality refuses more, and the OTF archive's work limit refuses
# large batches after a few.
BATCH = 4

# Keys in one page of a map.
PAGE = 1000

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
    single, by_subnet = {}, {}
    for name, read in reads.items():
        if name not in results:
            (by_subnet if read.kind == "subnet_view" else single)[name] = read
    results |= await _read_all(
        connection, {name: _fetch(codec, read, block_hash) for name, read in single.items()}
    )
    # The netuids are known now. A pass with no list of them fails, whatever these hold.
    added = results["added"]
    netuids = (
        [] if isinstance(added, ReadFailure) else [n for n, is_added in added.items() if is_added]
    )
    results |= await _read_all(
        connection,
        {name: _fetch_views(codec, read, block_hash, netuids) for name, read in by_subnet.items()},
    )
    return Readings(int(header["number"], 16), block_hash, spec, results)


def _fetch(codec: RuntimeCodec, read: Read, block_hash: str) -> Fetch:
    if read.kind == "view":
        [answer] = yield [_call(codec, read, [], block_hash)]
        return read.parse(_result(codec, read, answer))
    entry = codec.storage_entry(read.container, read.item)
    prefix = "0x" + codec.storage_key(entry, []).hex()
    if read.kind == "value":
        [raw] = yield [("state_getStorageAt", [prefix, block_hash])]
        # The SDK would decode a missing key as the chain default.
        if raw is None:
            raise LookupError("no value in storage")
        return read.parse(codec.decode(entry.value_type, bytes.fromhex(raw[2:])))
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


def _fetch_views(codec: RuntimeCodec, read: Read, block_hash: str, netuids: Sequence[int]) -> Fetch:
    answers = yield [_call(codec, read, [netuid], block_hash) for netuid in netuids]
    results = [_result(codec, read, answer) for answer in answers]
    rows = zip(netuids, results, strict=True)
    return read.parse({netuid: row for netuid, row in rows if row is not None})


def _call(codec: RuntimeCodec, read: Read, params: list, block_hash: str) -> Request:
    encoded = encode_runtime_api_params(codec, read.container, read.item, params)
    return "state_call", [f"{read.container}_{read.item}", encoded, block_hash]


def _result(codec: RuntimeCodec, read: Read, answer: str) -> Any:
    raw = bytes.fromhex(answer.removeprefix("0x"))
    return decode_runtime_api_result(codec, read.container, read.item, raw)


async def _read_all(
    connection: SubstrateConnection, fetches: dict[str, Fetch]
) -> dict[str, Any | ReadFailure]:
    """Run the reads side by side. One that fails leaves the others alone."""
    results: dict[str, Any | ReadFailure] = {}
    # What each read under way gets next. None starts it.
    given: dict[str, Any] = dict.fromkeys(fetches)
    while given:
        wanted: dict[str, list[Request]] = {}
        for name, answers in given.items():
            fetch = fetches[name]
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
                read = READS[name]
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
