"""Figures and series that look back over the stored passes.

A stored value belongs to a Subnet, which is a netuid and its registration block. So nothing here
joins two registrations of one netuid.
"""

import sqlite3
import statistics
from dataclasses import dataclass

from collector import store
from collector.model import DAY_MS, HOUR_MS, READ_FIGURES, Figure, Identity, Pass, Subnet

CHANGE_DAYS = {"change_7d": 7, "change_30d": 30}
LONGS_OUT_DAYS = {"change_7d_longs_out": 7, "change_30d_longs_out": 30}
REACH_MS = 6 * HOUR_MS

DRAWDOWN_DAYS = 90
SERIES_SLOTS = {"hourly": (HOUR_MS, 7 * 24), "daily": (DAY_MS, DRAWDOWN_DAYS)}


@dataclass(frozen=True)
class History:
    # The slots of each series, oldest first.
    slots: dict[str, range]
    # For each series and figure, each subnet's value in rao at the slots that have one.
    values: dict[tuple[str, str], dict[Identity, dict[int, int]]]


def add_figures(db: sqlite3.Connection, taken: Pass) -> None:
    """Add the window figures of each subnet and the network to a live pass not stored yet.

    A backfilled pass gets none: the passes before it are read after it.
    """
    for name, days in CHANGE_DAYS.items():
        start = taken.time_ms - days * DAY_MS
        before = store.values_near(db, "alpha_price", start, REACH_MS)
        for subnet in taken.subnets:
            subnet.figures[name] = _change(subnet, before, days)
    for name, days in LONGS_OUT_DAYS.items():
        start = taken.time_ms - days * DAY_MS
        before = store.values_near(db, "alpha_price", start, REACH_MS)
        premiums = store.values_near(db, "long_held_premium", start, REACH_MS)
        for subnet in taken.subnets:
            subnet.figures[name] = _change_longs_out(subnet, before, premiums, days)

    changes = [s.figures["change_7d"] for s in taken.subnets]
    known = [change.value for change in changes if change.value is not None]
    median = statistics.median(known) if known else None
    taken.network["median_change_7d"] = (
        _blank("No subnet has a 7d change.") if median is None else Figure(median, "ok")
    )
    for subnet, change in zip(taken.subnets, changes, strict=True):
        subnet.figures["against_median_7d"] = (
            change if change.value is None else Figure(change.value - median, "ok")
        )

    daily = _slots(taken, DAY_MS, DRAWDOWN_DAYS)
    oldest = store.oldest_slot(db)
    # Backfill reads the oldest day last. Until then the highest price may not be read yet.
    complete = oldest is not None and oldest <= daily[0]
    prices = store.values_at_slots(db, "alpha_price", daily)
    for subnet in taken.subnets:
        past = prices.get(subnet.identity, {}).values()
        subnet.figures["drawdown_90d"] = _drawdown(subnet, past, complete)


def read_history(db: sqlite3.Connection, taken: Pass) -> History:
    """The series the charts need, up to and with a pass that is stored."""
    slots = {name: _slots(taken, step, count) for name, (step, count) in SERIES_SLOTS.items()}
    return History(
        slots,
        {
            (name, figure): store.values_at_slots(db, figure, slots[name])
            for name in slots
            for figure in READ_FIGURES
        },
    )


def _slots(taken: Pass, step_ms: int, count: int) -> range:
    """The last slots of a step, oldest first. A pass's block is a little older than its slot."""
    newest = (taken.time_ms + store.SLOT_REACH_MS) // step_ms * step_ms
    return range(newest - (count - 1) * step_ms, newest + 1, step_ms)


def _change(subnet: Subnet, before: dict[Identity, int | None], days: int) -> Figure:
    now = subnet.figures["alpha_price"].value
    if now is None:
        return _blank("The alpha price is blank.")
    if not before:
        return _blank(f"No stored pass is within 6 hours of {days} days ago.")
    if subnet.identity not in before:
        return _blank(f"This subnet was not registered {days} days ago.")
    then = before[subnet.identity]
    if not then:
        return _blank(f"There is no alpha price from {days} days ago.")
    return Figure((now / then - 1) * 100, "ok")


def _change_longs_out(
    subnet: Subnet,
    before: dict[Identity, int | None],
    premiums: dict[Identity, float | None],
    days: int,
) -> Figure:
    """The change of the Longs-out price, so the longs are out at both ends."""
    change = _change(subnet, before, days)
    now, then = subnet.figures["long_held_premium"].value, premiums.get(subnet.identity)
    if change.value is None:
        return change
    if now is None:
        return _blank("The Long-held premium is blank.")
    if then is None:
        return _blank(f"There is no Long-held premium from {days} days ago.")
    grown = (1 + change.value / 100) * (100 - now) / (100 - then)
    return Figure((grown - 1) * 100, "ok")


def _drawdown(subnet: Subnet, past, complete: bool) -> Figure:
    now = subnet.figures["alpha_price"].value
    if now is None:
        return _blank("The alpha price is blank.")
    if not complete:
        return _blank("The 90 days of history are still being read.")
    highest = max(past, default=0)
    if not highest:
        return _blank("This subnet has no daily price yet.")
    return Figure((1 - now / max(highest, now)) * 100, "ok")


def _blank(reason: str) -> Figure:
    return Figure(None, "blank", reason)
