"""Reads the events of a range of blocks, and keeps the few that are stored."""

import logging
from collections.abc import AsyncIterator, Sequence
from typing import NamedTuple

from bittensor._transport import SubstrateConnection
from bittensor._transport.codec import RuntimeCodec

from collector.registry import EVENTS, STORED_EVENTS

log = logging.getLogger(__name__)

# Blocks whose hashes are asked for in one call.
CHUNK = 100

# Blocks in one JSON-RPC batch. OnFinality refuses more, and the OTF archive's work limit refuses
# large batches after a few.
BATCH = 4


class Event(NamedTuple):
    # Its place among all the events of its block.
    position: int
    name: str
    netuid: int
    # The subnet whose Gamma an emission bought. None for a mint by a user.
    target: int | None
    tao: int


async def read(
    connection: SubstrateConnection, blocks: range
) -> AsyncIterator[dict[int, list[Event]]]:
    """The stored events of each block, a batch of blocks at a time.

    A block whose events do not decode is left out, so it stays unread.
    """
    for start in range(0, len(blocks), CHUNK):
        chunk = blocks[start : start + CHUNK]
        hashes = await connection.rpc_request("chain_getBlockHash", [list(chunk)])
        if None in hashes:
            raise LookupError(f"no block {chunk[hashes.index(None)]}")
        codecs = await _codecs(connection, hashes)
        for at in range(0, len(chunk), BATCH):
            part = slice(at, at + BATCH)
            raws = await connection._session.request_batch(
                [
                    ("state_getStorageAt", [_key(codec), block_hash])
                    for codec, block_hash in zip(codecs[part], hashes[part], strict=True)
                ]
            )
            found = {}
            for block, codec, raw in zip(chunk[part], codecs[part], raws, strict=True):
                try:
                    found[block] = _decode(codec, raw)
                except (ValueError, LookupError, TypeError) as error:
                    log.warning(
                        "events failed at block %d: %s: %s", block, type(error).__name__, error
                    )
            yield found


async def _codecs(connection: SubstrateConnection, hashes: Sequence[str]) -> list[RuntimeCodec]:
    """The runtime that produced each block. The chain only ever moves to a newer one, so a run of
    blocks with the same runtime at both ends has no other between."""
    first = await connection._runtimes.codec_at(hashes[0])
    last = await connection._runtimes.codec_at(hashes[-1])
    if first.spec_version == last.spec_version:
        return [first] * len(hashes)
    middle = len(hashes) // 2
    return [
        *await _codecs(connection, hashes[:middle]),
        *await _codecs(connection, hashes[middle:]),
    ]


def _key(codec: RuntimeCodec) -> str:
    entry = codec.storage_entry(EVENTS.container, EVENTS.item)
    return "0x" + codec.storage_key(entry, []).hex()


def _decode(codec: RuntimeCodec, raw: str | None) -> list[Event]:
    if raw is None:
        raise LookupError("no value in storage")
    entry = codec.storage_entry(EVENTS.container, EVENTS.item)
    events = []
    for position, record in enumerate(codec.decode(entry.value_type, bytes.fromhex(raw[2:]))):
        name = record["event_id"]
        if record["module_id"] == "SubtensorModule" and name in STORED_EVENTS:
            fields = {field: record["attributes"][field] for field in STORED_EVENTS[name]}
            events.append(
                Event(position, name, fields["netuid"], fields.get("target"), fields["tao"])
            )
    return events
