"""Figures and series that look back over the stored passes.

A stored value belongs to a Subnet, which is a netuid and its registration block. So nothing here
joins two registrations of one netuid.
"""

import sqlite3
import statistics
from dataclasses import dataclass
from typing import Any

from collector import flow, review, store
from collector.model import (
    BLOCKS_PER_DAY,
    CHARTED,
    DAY_MS,
    HOUR_MS,
    Figure,
    Identity,
    Pass,
    Subnet,
)
from collector.readings import SHAPE_CHANGED

WINDOW_DAYS = (7, 30)
# What a window needs of the pass at its start.
AT_START = ("alpha_price", "long_held_premium", "pool_tao", "emission_counter", "short_lift")
REACH_MS = 6 * HOUR_MS

DRAWDOWN_DAYS = 90
# The hours of the last 24 that Chain buys need.
CHAIN_BUYS_LEAST = 12
SERIES_SLOTS = {"hourly": (HOUR_MS, 7 * 24), "daily": (DAY_MS, DRAWDOWN_DAYS)}


@dataclass(frozen=True)
class History:
    # The slots of each series, oldest first.
    slots: dict[str, range]
    # For each series and figure, each subnet's value in rao at the slots that have one.
    values: dict[tuple[str, str], dict[Identity, dict[int, int]]]


def add_figures(db: sqlite3.Connection, taken: Pass) -> None:
    """Add the window figures of each subnet and the network to a live pass, before it is stored.

    A backfilled pass gets none: the passes before it are read after it.
    """
    starts: dict[int, int | None] = {}
    for days in WINDOW_DAYS:
        start = store.block_near(db, taken.time_ms - days * DAY_MS, REACH_MS)
        starts[days] = start
        before = {name: store.values_in(db, name, start) for name in AT_START}
        taxed = {} if start is None else store.taxed_pools(db, start, taken.block)
        for subnet in taken.subnets:
            change = _change(subnet, before["alpha_price"], days)
            figures = {
                f"change_{days}d": change,
                f"change_{days}d_longs_out": _longs_out(
                    subnet, change, before["long_held_premium"], days
                ),
                f"net_flow_{days}d": _net_flow(
                    subnet, before, taxed.get(subnet.identity), taken, start, days
                ),
            }
            subnet.figures.update(figures)

    changes = [s.figures["change_7d"] for s in taken.subnets]
    known = [change.value for change in changes if change.value is not None]
    median = statistics.median(known) if known else None
    taken.network["median_change_7d"] = (
        _without(changes, "No subnet has a 7d change.") if median is None else Figure(median, "ok")
    )
    for subnet, change in zip(taken.subnets, changes, strict=True):
        subnet.figures["against_median_7d"] = (
            change if change.value is None else Figure(change.value - median, "ok")
        )

    for days, start in starts.items():
        if start is not None:
            spec = store.spec_of(db, start)
            for figures in (taken.network, *(subnet.figures for subnet in taken.subnets)):
                review.mark_breaks(figures, days, spec, taken.spec)

    own_slot = store.nearest_slot(taken)
    hours = _slots(taken, HOUR_MS, 24)
    buys = store.values_at_slots(db, "chain_buy", hours)
    for subnet in taken.subnets:
        at_slots = buys.get(subnet.identity, {})
        # The store does not have this pass yet, or has the figures that these replace.
        now = subnet.figures["chain_buy"].value
        if own_slot == hours[-1]:
            at_slots.pop(own_slot, None)
            if now is not None:
                at_slots[own_slot] = now
        subnet.figures["chain_buys"] = _chain_buys(subnet, list(at_slots.values()))

    daily = _slots(taken, DAY_MS, DRAWDOWN_DAYS)
    complete = has_history(db, daily[0])
    prices = store.values_at_slots(db, "alpha_price", daily)
    for subnet in taken.subnets:
        at_slots = prices.get(subnet.identity, {})
        past = [price for slot, price in at_slots.items() if slot != own_slot]
        subnet.figures["drawdown_90d"] = _drawdown(subnet, past, complete)


def has_history(db: sqlite3.Connection, first_slot: int) -> bool:
    """Whether the first history is read. Until then the highest price may not be read yet.

    Backfill reads the oldest day last, and takes no request before that.
    """
    oldest = store.oldest_slot(db)
    return oldest is not None and oldest <= first_slot


def read_history(db: sqlite3.Connection, taken: Pass) -> History:
    """The series the charts need, up to and with a pass that is stored."""
    slots = {name: _slots(taken, step, count) for name, (step, count) in SERIES_SLOTS.items()}
    return History(
        slots,
        {
            (name, figure): store.values_at_slots(db, figure, slots[name])
            for name in slots
            for figure in CHARTED
        },
    )


def _slots(taken: Pass, step_ms: int, count: int) -> range:
    """The last slots of a step, oldest first. A pass's block is a little older than its slot."""
    newest = (taken.time_ms + store.SLOT_REACH_MS) // step_ms * step_ms
    return range(newest - (count - 1) * step_ms, newest + 1, step_ms)


def _no_start(subnet: Subnet, before: dict[Identity, int | None], days: int) -> Figure | None:
    """Why a window has no start for this subnet. None when it has one."""
    if not before:
        return _blank(f"No stored pass is within 6 hours of {days} days ago.")
    if subnet.identity not in before:
        return _blank(f"This subnet was not registered {days} days ago.")
    return None


def _change(subnet: Subnet, before: dict[Identity, int | None], days: int) -> Figure:
    now = subnet.figures["alpha_price"].value
    if now is None:
        return _without([subnet.figures["alpha_price"]], "The alpha price is blank.")
    if missing := _no_start(subnet, before, days):
        return missing
    then = before[subnet.identity]
    if not then:
        return _blank(f"There is no alpha price from {days} days ago.")
    return Figure((now / then - 1) * 100, "ok")


def _longs_out(
    subnet: Subnet, change: Figure, premiums: dict[Identity, float | None], days: int
) -> Figure:
    """The same change of the Longs-out price, so the longs are out at both ends."""
    now, then = subnet.figures["long_held_premium"].value, premiums.get(subnet.identity)
    if change.value is None:
        return change
    if now is None:
        return _without([subnet.figures["long_held_premium"]], "The Long-held premium is blank.")
    if then is None:
        return _blank(f"There is no Long-held premium from {days} days ago.")
    grown = (1 + change.value / 100) * (100 - now) / (100 - then)
    return Figure((grown - 1) * 100, "ok")


def _net_flow(
    subnet: Subnet,
    before: dict[str, dict[Identity, Any]],
    taxed: list[tuple[int, int, int]] | None,
    taken: Pass,
    start: int | None,
    days: int,
) -> Figure:
    if taken.time_ms - days * DAY_MS < flow.COUNTER_FROM_MS:
        return _blank(
            f"The chain has counted emission for less than {days} days."
            f" This figure starts on {flow.counted_from(days)}."
        )
    if missing := _no_start(subnet, before["pool_tao"], days):
        return missing
    # The stored passes have older tax rates, which do not stand in for the one of now.
    read = [taken.network["pool_tax_bps"], *(subnet.figures[name] for name in flow.Ends._fields)]
    end = [figure.value for figure in read[1:]]
    then = [before[name].get(subnet.identity) for name in flow.Ends._fields]
    if read[0].value is None or None in end or None in then or not then[0] or not taxed:
        return _without(read, f"A reading is missing, now or {days} days ago.")
    # The tax of a block at each pass, on average, for every block of the window.
    each_block = sum(flow.tax_share(bps) * pools for bps, pools, _ in taxed)
    pool_tax = each_block / sum(passes for *_, passes in taxed) * (taken.block - start)
    return Figure(flow.net_flow(flow.Ends(*then), flow.Ends(*end), pool_tax), "ok")


def _chain_buys(subnet: Subnet, spent: list[int]) -> Figure:
    """What the chain spends in a day, in percent of the pool, from one block of each hour."""
    pool_tao = subnet.figures["pool_tao"].value
    if not pool_tao:
        return _without([subnet.figures["pool_tao"]], "The Pool TAO is blank.")
    if subnet.figures["chain_buy"].reason == SHAPE_CHANGED:
        return subnet.figures["chain_buy"]
    if len(spent) < CHAIN_BUYS_LEAST:
        return _blank(
            f"Only {len(spent)} of the last 24 hours have a reading. This needs {CHAIN_BUYS_LEAST}."
        )
    return Figure(statistics.mean(spent) * BLOCKS_PER_DAY / pool_tao * 100, "ok")


def _drawdown(subnet: Subnet, past, complete: bool) -> Figure:
    now = subnet.figures["alpha_price"].value
    if now is None:
        return _without([subnet.figures["alpha_price"]], "The alpha price is blank.")
    if not complete:
        return _blank("The 90 days of history are still being read.")
    highest = max(past, default=0)
    if not highest:
        return _blank("This subnet has no daily price yet.")
    return Figure((1 - now / max(highest, now)) * 100, "ok")


def _without(needed: list[Figure], reason: str) -> Figure:
    """A blank for want of the figures it needs. One that an upgrade blanked passes that on."""
    blanked = next((figure for figure in needed if figure.reason == SHAPE_CHANGED), None)
    return blanked or _blank(reason)


def _blank(reason: str) -> Figure:
    return Figure(None, "blank", reason)
