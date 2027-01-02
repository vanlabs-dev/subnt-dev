"""One pass: read the chain, store the result, write the pass JSON."""

import asyncio
import logging
import sqlite3
import time
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Any

from bittensor._transport import SubstrateConnection
from bittensor._transport.codec import RuntimeCodec

from collector import (
    changed,
    changes,
    crosscheck,
    document,
    events,
    flags,
    flow,
    kept,
    leverage,
    logos,
    network_news,
    owner,
    pressure,
    primary,
    review,
    signal_times,
    signals,
    specs,
    store,
    windows,
)
from collector.chain import ENDPOINTS, dial, read_block
from collector.files import replace_file
from collector.model import (
    NETWORK_READS,
    READ_FIGURES,
    ROOT_NETUID,
    BlockEvents,
    Figure,
    Origin,
    Pass,
    Subnet,
)
from collector.readings import Blank, ReadFailure, Readings, SubnetReadings
from collector.versions import ANY, Versions, covering, since

log = logging.getLogger(__name__)


# A pass takes about 10 seconds, and its events 30. The three endpoints and one read of events
# together must fit in a 30 minute slot.
ENDPOINT_SECONDS = 300
EVENT_SECONDS = 120

# The public RPC drops a block's state after 256 blocks. The head moves on while a pass reads.
RECENT_BLOCKS = 240


class PassFailed(Exception):
    """The pass does not count: nothing is stored and the last pass JSON stays."""


def run_pass(
    db: sqlite3.Connection,
    data: Path,
    commit: str,
    endpoints: Sequence[str] = ENDPOINTS,
    connect_factory=None,
    beat: Callable[[], None] = lambda: None,
    now: Callable[[], float] = time.time,
) -> Pass:
    """Take one pass. `beat` is called before each endpoint is tried, and before the events."""
    previous = store.newest_live_block(db)

    def note_spec(codec: RuntimeCodec) -> None:
        specs.note(db, data, "main", codec, now())

    taken, readings, found = _read_pass(
        commit, previous, endpoints, connect_factory, beat, now, note_spec
    )
    text = document.dumps(save_live(db, taken, readings, found))
    replace_file(data / "pass.json", text)
    specs.note_blanks(db, data, taken)
    if not store.truncate_wal(db):
        log.warning("a reader kept the WAL from being truncated")
    return taken


def save_live(
    db: sqlite3.Connection, taken: Pass, readings: Readings, found: BlockEvents
) -> dict[str, Any]:
    """Work out what a live pass shows from the passes before it, store it, and return its
    pass JSON."""
    with db:
        # First, since net lending and Revenue count them.
        store.save_events(db, found)
        windows.add_figures(db, taken)
        primary.add_figures(db, taken)
        save(db, taken, readings, store.nearest_slot(taken))
        signals.add_signals(db, taken)
        store.save_signals(db, taken)
        checked = crosscheck.checked_at(db, taken)
        # A pass that does not match the schema raises here, and is not stored.
        history, registered = windows.read_history(db, taken), store.registration_times(db)
        times = signal_times.read(db, taken)
        return document.build(
            taken,
            history=history,
            registered=registered,
            log=changes.read(db, taken),
            listed=changed.read(db, taken, times),
            news=network_news.read(db, taken, times),
            times=times,
            logos=logos.current(db, taken),
            checked_ms=checked,
        )


def save(db: sqlite3.Connection, taken: Pass, readings: Readings, slot_ms: int | None) -> None:
    """Store a pass, in the caller's transaction. Its marks come first. One past the
    Reviewed spec keeps its readings for the review."""
    review.mark_unreviewed(db, taken)
    crosscheck.mark(db, taken)
    store.save(db, taken, slot_ms)
    _keep_unreviewed(db, taken, readings)


def replace(db: sqlite3.Connection, taken: Pass, readings: Readings) -> None:
    """Put other figures in a pass that is stored, in the caller's transaction."""
    if taken.origin == "live":
        windows.add_figures(db, taken)
        primary.add_figures(db, taken)
    review.mark_unreviewed(db, taken)
    crosscheck.mark(db, taken)
    store.replace(db, taken)
    _keep_unreviewed(db, taken, readings)
    if taken.origin == "live":
        signals.add_signals(db, taken)
        store.save_signals(db, taken)


def _keep_unreviewed(db: sqlite3.Connection, taken: Pass, readings: Readings) -> None:
    if taken.spec > review.REVIEWED_SPEC:
        store.keep_readings(db, taken.block, kept.dump(readings))


def _read_pass(
    commit: str,
    previous: int | None,
    endpoints: Sequence[str],
    connect_factory,
    beat,
    now,
    note_spec,
) -> tuple[Pass, Readings, BlockEvents]:
    """The pass from the first endpoint that completes it. Endpoints never share a pass."""
    fault: Exception | None = None
    for endpoint in endpoints:
        beat()
        try:
            return asyncio.run(
                _try_endpoint(endpoint, commit, previous, connect_factory, beat, now, note_spec)
            )
        except Exception as error:
            log.warning("endpoint failed: %s: %s: %s", endpoint, type(error).__name__, error)
            fault = error
    raise PassFailed(f"no endpoint completed the pass, last fault: {fault}") from fault


async def _try_endpoint(
    endpoint: str, commit: str, previous: int | None, connect_factory, beat, now, note_spec
) -> tuple[Pass, Readings, BlockEvents]:
    async with (
        asyncio.timeout(ENDPOINT_SECONDS) as limit,
        dial(endpoint, connect_factory) as connection,
    ):
        readings = await read_block(
            connection, await connection.get_chain_finalised_head(), live=True
        )
        # Before the pass is made: one whose own reads changed shape does not count.
        note_spec(await connection._runtimes.codec_at(readings.block_hash))
        taken = assemble(readings, commit, "live")
        if document.is_old(taken.time_ms / 1000, now()):
            raise PassFailed(f"its finalized head, block {taken.block}, is over an hour old")
        beat()
        # The pass is complete here, so the events have their own time and cannot fail it.
        limit.reschedule(asyncio.get_running_loop().time() + 2 * EVENT_SECONDS)
        owners = readings.results["owners"]
        known = {} if isinstance(owners, ReadFailure) else owners
        return taken, readings, await _new_events(connection, previous, taken.block, known)


async def _new_events(
    connection: SubstrateConnection, previous: int | None, head: int, owners: events.Owners
) -> BlockEvents:
    """The events since the previous pass. What this misses is a gap, and backfill reads it."""
    first = head if previous is None else max(previous + 1, head - RECENT_BLOCKS + 1)
    found = {}
    try:
        async with asyncio.timeout(EVENT_SECONDS):
            async for part in events.read(connection, range(first, head + 1), owners):
                found.update(part)
    except Exception as error:
        log.warning("events failed: %s: %s", type(error).__name__, error)
    return found


def assemble(readings: Readings, commit: str, origin: Origin) -> Pass:
    """The pass that one block's readings make. Raises PassFailed when they do not make one."""
    for result in readings.results.values():
        parts = list(result.values()) if isinstance(result, dict) else [result]
        failed = [part for part in parts if isinstance(part, ReadFailure)]
        if failed:
            of = f" ({len(failed)} of {len(parts)} subnets)" if len(parts) > 1 else ""
            log.warning("read failed at block %d%s: %s", readings.block, of, failed[0].detail)
    added = _required(readings, "added")
    registered_at = _required(readings, "registered_at")
    # A dissolving subnet leaves `added` first and keeps its registration block for a while, so
    # `registered_at` may hold more netuids than this.
    netuids = sorted(n for n, is_added in added.items() if is_added and n != ROOT_NETUID)
    if not netuids:
        raise PassFailed("the chain listed no subnets")
    # Before any figure: the Prune rank of one subnet uses the registration of all.
    for netuid in netuids:
        if netuid not in registered_at:
            raise PassFailed(f"subnet {netuid} has no registration block, so it has no identity")
    formulas = subnet_formulas(origin, readings.spec)
    subnets = [
        Subnet(
            netuid,
            registered_at[netuid],
            name,
            _figures(formulas, SubnetReadings(readings, netuid)),
            logo_url=logo_url,
        )
        for netuid in netuids
        for name, logo_url in [_described(readings, netuid)]
    ]
    return Pass(
        readings.block,
        readings.block_hash,
        _required(readings, "time_ms"),
        readings.spec,
        commit,
        origin,
        _figures(network_formulas(origin, readings.spec), readings),
        subnets,
    )


def _required(readings: Readings, name: str) -> Any:
    result = readings.results[name]
    if isinstance(result, ReadFailure):
        raise PassFailed(f"a pass cannot do without this read: {result.detail}")
    return result


def _described(readings: Readings, netuid: int) -> tuple[str | None, str | None]:
    """A subnet's name and logo URL. It may have neither, so a missing one is not a fault."""
    identities = readings.results["identities"]
    if isinstance(identities, ReadFailure):
        return None, None
    name, logo_url = identities.get(netuid, ("", ""))
    return name.strip() or None, logo_url.strip()


def subnet_tables(origin: Origin = "live") -> dict[str, Versions]:
    """The versions of each figure that comes from one block alone. windows.py adds the others."""
    tables = since(ANY, {name: lambda subnet, name=name: subnet[name] for name in READ_FIGURES})
    for module in (leverage, flow, pressure, owner):
        tables |= module.FORMULAS
    if origin == "live":
        for module in (leverage, pressure, owner):
            tables |= module.LIVE_FORMULAS
        # A flag is a figure of 1 or 0.
        tables |= flags.FLAGS
    return tables


def network_tables(origin: Origin = "live") -> dict[str, Versions]:
    """The same for the Network figures. A formula is a read, and the value in it."""
    tables = since(ANY, {name: (name, lambda value: value) for name in NETWORK_READS})
    if origin == "live":
        tables |= leverage.NETWORK | flow.NETWORK | owner.NETWORK
    return tables


def subnet_formulas(origin: Origin, spec: int) -> dict[str, Callable[[SubnetReadings], float]]:
    """The formula of each figure for a Spec. One that has none raises Blank."""

    def at_spec(versions: Versions) -> Callable[[SubnetReadings], float]:
        def formula(subnet: SubnetReadings) -> float:
            value = covering(versions, spec)(subnet)
            return int(value) if isinstance(value, bool) else value

        return formula

    return {name: at_spec(versions) for name, versions in subnet_tables(origin).items()}


def network_formulas(origin: Origin, spec: int) -> dict[str, Callable[[Readings], float]]:
    def at_spec(versions: Versions) -> Callable[[Readings], float]:
        def formula(readings: Readings) -> float:
            read, value = covering(versions, spec)
            return value(readings.whole(read))

        return formula

    return {name: at_spec(versions) for name, versions in network_tables(origin).items()}


def _figures(formulas: dict[str, Callable], readings: Any) -> dict[str, Figure]:
    return {name: _figure(formula, readings) for name, formula in formulas.items()}


def _figure(formula: Callable, readings: Any) -> Figure:
    try:
        return Figure(formula(readings), "ok")
    except Blank as blank:
        return Figure(None, "blank", str(blank))
