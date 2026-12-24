"""Reads the events of a range of blocks, and keeps the few that are stored.

The SDK has no public way to send a batch or to get a block's runtime, so this uses its internals.
The SDK version is pinned.
"""

import logging
from collections.abc import AsyncIterator, Sequence
from typing import Any

from bittensor._transport import SubstrateConnection
from bittensor._transport.codec import RuntimeCodec

from collector.chain import BATCH, read_at
from collector.model import BlockEvents, Event, LeverageEvent, OwnerEvent
from collector.registry import EVENTS, READS, STORED_EVENTS

log = logging.getLogger(__name__)

# Blocks whose hashes are asked for in one call.
CHUNK = 100

# The Lending events that open or close a Buying long or a short, each with the field that holds the
# TAO it moved. For a short that is only a part: see SHORT_LIFTS.
LEVERAGE_EVENTS = {
    "BuyLongOpened": ("long_opened", "lifted_tao"),
    "BuyLongClosed": ("long_closed", "lifted_tao"),
    "BuyLongDefaulted": ("long_closed", "lifted_tao"),
    "BuyLongExpired": ("long_closed", "lifted_tao"),
    "PositionOpened": ("short_opened", "proceeds"),
    "PositionClosed": ("short_closed", "cost"),
    "ShortDefaulted": ("short_closed", "tao_spent"),
    "ShortExpired": ("short_closed", "tao_spent"),
}

# The TAO that a short lifts out of the pool is in an event of its own, beside the one above. The
# size of a short is the two together, as in Open shorts.
SHORT_LIFTS = {"ShortLifted": "short_opened", "ShortLiftReturned": "short_closed"}

# The coldkey that owns each subnet, by netuid. It is used here and never stored.
Owners = dict[int, str]


async def read(
    connection: SubstrateConnection, blocks: range, owners: Owners | None = None
) -> AsyncIterator[BlockEvents]:
    """The stored events of each block, a batch of blocks at a time.

    A block whose events do not decode is left out, so it stays unread. Without the owners, nothing
    is known of what they did.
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
                    records = decode(codec, raw)
                    found[block] = [
                        *_gamma(records),
                        *owner_events(block, records, owners or {}),
                        *await _leverage_events(connection, block, records),
                    ]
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


def decode(codec: RuntimeCodec, raw: str | None) -> list[dict[str, Any]]:
    if raw is None:
        raise LookupError("no value in storage")
    entry = codec.storage_entry(EVENTS.container, EVENTS.item)
    return codec.decode(entry.value_type, bytes.fromhex(raw[2:]))


def _gamma(records: list[dict[str, Any]]) -> list[Event]:
    events = []
    for position, record in enumerate(records):
        name = record["event_id"]
        if record["module_id"] == "SubtensorModule" and name in STORED_EVENTS:
            fields = {field: record["attributes"][field] for field in STORED_EVENTS[name]}
            events.append(
                Event(position, name, fields["netuid"], fields.get("target"), fields["tao"])
            )
    return events


def owner_events(block: int, records: list[dict[str, Any]], owners: Owners) -> list[OwnerEvent]:
    """What each owner did with its alpha on its own subnet, and which subnets changed owner."""
    events = []
    for position, record in enumerate(records):
        name, fields = record["event_id"], record["attributes"]
        found: list[tuple[int, str, int]] = []
        if record["module_id"] == "Lending" and name == "BuyLongOpened":
            if owners.get(fields["netuid"]) == fields["who"]:
                put_in = fields["collateral_locked"] - fields["alpha_bought"]
                found = [(fields["netuid"], "collateral", put_in)]
        elif record["module_id"] != "SubtensorModule":
            continue
        elif name == "StakeRemoved":
            coldkey, _, _, alpha, netuid, _ = fields
            after = records[position + 1] if position + 1 < len(records) else None
            if owners.get(netuid) == coldkey:
                kind = _left_as(after, coldkey, alpha, netuid)
                found = [(netuid, kind, alpha)] if kind else []
        elif name in ("AlphaBurned", "AlphaRecycled"):
            coldkey, _, alpha, netuid = fields
            if owners.get(netuid) == coldkey:
                found = [(netuid, "burn", alpha)]
        elif name == "SubnetOwnerChanged":
            found = [(fields["netuid"], "changed", 0)]
        elif name == "ColdkeySwapped":
            new = fields["new_coldkey"]
            found = [(netuid, "changed", 0) for netuid, coldkey in owners.items() if coldkey == new]
        events += [OwnerEvent(block, position, *one) for one in found]
    return events


def _left_as(after: dict[str, Any] | None, coldkey: str, alpha: int, netuid: int) -> str | None:
    """What a removed stake was. The chain puts a transfer straight back, in the next event."""
    if after is None or (after["module_id"], after["event_id"]) != (
        "SubtensorModule",
        "StakeAdded",
    ):
        return "sale"
    to, _, _, added, to_netuid, _ = after["attributes"]
    if (added, to_netuid) != (alpha, netuid):
        return "sale"
    # To another of the owner's own hotkeys, it did not leave.
    return None if to == coldkey else "transfer"


def leverage_moves(records: list[dict[str, Any]]) -> list[tuple[int, int, str, int]]:
    """The position, netuid, kind and TAO of each Buying long and short that opened or closed."""
    lending = [
        (position, record["event_id"], record["attributes"])
        for position, record in enumerate(records)
        if record["module_id"] == "Lending"
    ]
    lifts: dict[tuple[str, int, str], list[int]] = {}
    for _, name, fields in lending:
        if name in SHORT_LIFTS:
            key = (SHORT_LIFTS[name], fields["netuid"], fields["who"])
            lifts.setdefault(key, []).append(fields["lifted_tao"])
    moves = []
    for position, name, fields in lending:
        if name in LEVERAGE_EVENTS:
            kind, size = LEVERAGE_EVENTS[name]
            lifted = lifts.get((kind, fields["netuid"], fields["who"]))
            tao = fields[size] + (lifted.pop(0) if lifted else 0)
            moves.append((position, fields["netuid"], kind, tao))
    return moves


async def _leverage_events(
    connection: SubstrateConnection, block: int, records: list[dict[str, Any]]
) -> list[LeverageEvent]:
    """The Buying longs and shorts that opened or closed, with the price move of the block."""
    moves = leverage_moves(records)
    if not moves:
        return []
    names = {name: READS[name] for name in ("alpha_price", "pool_tao")}
    before = await read_at(connection, block - 1, names)
    after = await read_at(connection, block, {"alpha_price": READS["alpha_price"]})
    return [
        LeverageEvent(
            block,
            position,
            netuid,
            kind,
            tao / before["pool_tao"][netuid] * 100,
            (after["alpha_price"][netuid] / before["alpha_price"][netuid] - 1) * 100,
        )
        for position, netuid, kind, tao in moves
        # A subnet can be gone after the block.
        if before["pool_tao"].get(netuid)
        and before["alpha_price"].get(netuid)
        and netuid in after["alpha_price"]
    ]
