"""One pass: read the chain, store the result, write the pass JSON."""

import asyncio
import logging
import sqlite3
import time
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Any

from collector import document, store, windows
from collector.chain import ENDPOINTS, ReadFailure, Readings, take_readings
from collector.files import replace_file
from collector.model import READ_FIGURES, Figure, Origin, Pass, Subnet

log = logging.getLogger(__name__)

ROOT_NETUID = 0

# A pass takes about 10 seconds. The three endpoints together must fit in a 30 minute slot.
ENDPOINT_SECONDS = 300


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
    """Take one pass. `beat` is called before each endpoint is tried."""
    taken = _read_pass(commit, endpoints, connect_factory, beat, now)
    windows.add_figures(db, taken)
    with db:
        store.save(db, taken, store.nearest_slot(taken))
        # A pass that does not match the schema raises here, and is not stored.
        text = document.dumps(document.build(taken, windows.read_history(db, taken)))
    replace_file(data / "pass.json", text)
    if not store.truncate_wal(db):
        log.warning("a reader kept the WAL from being truncated")
    return taken


def _read_pass(commit: str, endpoints: Sequence[str], connect_factory, beat, now) -> Pass:
    """The pass from the first endpoint that completes it. Endpoints never share a pass."""
    fault: Exception | None = None
    for endpoint in endpoints:
        beat()
        reading = take_readings(endpoint, connect_factory=connect_factory)
        try:
            readings = asyncio.run(asyncio.wait_for(reading, ENDPOINT_SECONDS))
            taken = assemble(readings, commit, "live")
            if document.is_old(taken.time_ms / 1000, now()):
                raise PassFailed(f"its finalized head, block {taken.block}, is over an hour old")
            return taken
        except Exception as error:
            log.warning("endpoint failed: %s: %s: %s", endpoint, type(error).__name__, error)
            fault = error
    raise PassFailed(f"no endpoint completed the pass, last fault: {fault}") from fault


def assemble(readings: Readings, commit: str, origin: Origin) -> Pass:
    """The pass that one block's readings make. Raises PassFailed when they do not make one."""
    for result in readings.results.values():
        if isinstance(result, ReadFailure):
            log.warning("read failed at block %d: %s", readings.block, result.detail)
    added = _required(readings, "added")
    registered_at = _required(readings, "registered_at")
    # A dissolving subnet leaves `added` first and keeps its registration block for a while, so
    # `registered_at` may hold more netuids than this.
    netuids = sorted(n for n, is_added in added.items() if is_added and n != ROOT_NETUID)
    if not netuids:
        raise PassFailed("the chain listed no subnets")
    subnets = []
    for netuid in netuids:
        if netuid not in registered_at:
            raise PassFailed(f"subnet {netuid} has no registration block, so it has no identity")
        subnets.append(
            Subnet(
                netuid,
                registered_at[netuid],
                _name(readings, netuid),
                {figure: _read_figure(readings, figure, netuid) for figure in READ_FIGURES},
            )
        )
    return Pass(
        readings.block,
        readings.block_hash,
        _required(readings, "time_ms"),
        readings.spec,
        commit,
        origin,
        subnets,
    )


def _required(readings: Readings, name: str) -> Any:
    result = readings.results[name]
    if isinstance(result, ReadFailure):
        raise PassFailed(f"a pass cannot do without this read: {result.detail}")
    return result


def _name(readings: Readings, netuid: int) -> str | None:
    """A subnet may have no name, so a missing one is not a fault."""
    names = readings.results["names"]
    if isinstance(names, ReadFailure):
        return None
    return names.get(netuid, "").strip() or None


def _read_figure(readings: Readings, name: str, netuid: int) -> Figure:
    result = readings.results[name]
    if isinstance(result, ReadFailure):
        return Figure(None, "blank", "The chain read failed.")
    if netuid not in result:
        return Figure(None, "blank", "The chain has no value for this subnet.")
    return Figure(result[netuid], "ok")
