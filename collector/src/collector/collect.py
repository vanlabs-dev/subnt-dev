"""One pass: read the chain, store the result, write the pass JSON."""

import asyncio
import json
import os
import sys
from pathlib import Path
from typing import Any

from collector import document, store
from collector.chain import PUBLIC_RPC, ReadFailure, Readings, take_readings
from collector.model import Figure, Pass, Subnet

ROOT_NETUID = 0

# Figures that are one chain reading as it stands, under the same name in the registry.
READ_FIGURES = ("pool_tao", "alpha_price")


class PassFailed(Exception):
    """The pass does not count: nothing is stored and the last pass JSON stays."""


def run_pass(data: Path, commit: str, endpoint: str = PUBLIC_RPC, connect_factory=None) -> Pass:
    readings = asyncio.run(take_readings(endpoint, connect_factory=connect_factory))
    for result in readings.results.values():
        if isinstance(result, ReadFailure):
            print(f"read failed: {result.detail}", file=sys.stderr)
    taken = _assemble(readings, commit)
    text = json.dumps(document.build(taken), ensure_ascii=False, separators=(",", ":"))

    data.mkdir(parents=True, exist_ok=True)
    with store.open_store(data / "store.sqlite3") as db:
        store.save(db, taken)
    # Readers must never see half a file.
    partial = data / "pass.json.tmp"
    partial.write_text(text)
    os.replace(partial, data / "pass.json")
    return taken


def _assemble(readings: Readings, commit: str) -> Pass:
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
