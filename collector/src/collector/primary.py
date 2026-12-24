"""The two figures that come from TaoStats first: Liquidation ratio and Revenue 30d.

Every pass also works them out from the chain. That value shows, marked as an estimate, when
TaoStats has given nothing for a day.
"""

import logging
import sqlite3
from collections import defaultdict
from collections.abc import Callable
from datetime import datetime
from typing import Any

from collector import store
from collector.files import utc_stamp
from collector.model import CHAIN_BACKUPS, DAY_MS, HOUR_MS, RAO, Conflict, Figure, Identity, Pass
from collector.taostats import CALL_SECONDS, CallFailed, TaoStats, Wait

log = logging.getLogger(__name__)

REVENUE_DAYS = 30
REVENUE = "gamma/subnets/history"

# TaoStats is asked once an hour, so an older value says that an answer is missing.
FRESH_MS = 2 * HOUR_MS
# After this long the chain takes over.
STALE_MS = DAY_MS
ESTIMATE = "This is a chain estimate. TaoStats has given no value for 24 hours."


def ratio_of(row: dict[str, Any]) -> float:
    """The Liquidation ratio in a row of the pools, in percent."""
    return float(row["liquidation_price"]) / float(row["price"]) * 100


def save_ratios(db: sqlite3.Connection, rows: list[dict[str, Any]]) -> None:
    found = []
    for row in rows:
        try:
            time_ms = round(datetime.fromisoformat(row["timestamp"]).timestamp() * 1000)
            found.append((row["netuid"], time_ms, row["block_number"], ratio_of(row)))
        except (KeyError, TypeError, ValueError, ZeroDivisionError):
            continue  # It has no value for this subnet, and the last one stays.
    store.save_ratios(db, found)


def fetch_revenue(
    db: sqlite3.Connection,
    taostats: TaoStats,
    until: float,
    now: Callable[[], float],
    beat: Callable[[], None],
) -> None:
    """Get the complete UTC days of the last 30 that are not stored. Most hours there are none.

    It stores all pages or none, so the pages must fit in the calls of one minute. The first 30
    days took 3 in December 2026. Raises Wait when no more calls are allowed in this hour.
    """
    today = round(now() * 1000) // DAY_MS * DAY_MS
    held = store.taostats_days(db)
    window = range(today - REVENUE_DAYS * DAY_MS, today, DAY_MS)
    missing = [day for day in window if day not in held]
    if not missing:
        return
    rows, page = [], 1
    try:
        while page:
            if now() + CALL_SECONDS > until:
                log.info("no time for the Revenue of TaoStats before the next pass")
                return
            beat()
            query = f"?limit=200&timestamp_start={missing[0] // 1000}&page={page}"
            found, page = taostats.page(db, REVENUE + query, now())
            rows += found
        days = _by_day(rows)
    except Wait:
        raise
    except (CallFailed, KeyError, TypeError, ValueError) as error:
        log.warning("TaoStats %s failed: %s: %s", REVENUE, type(error).__name__, error)
        return
    # A day is complete once TaoStats has a row of a later one.
    complete = {day: days.get(day, []) for day in missing if day < max(days)}
    store.save_taostats_days(db, complete)
    log.info(
        "TaoStats gave the Revenue of %d days, %d are left",
        len(complete),
        len(missing) - len(complete),
    )


def _by_day(rows: list[dict[str, Any]]) -> dict[int, list[tuple[int, int, int]]]:
    days = defaultdict(list)
    for row in rows:
        day = round(datetime.fromisoformat(row["timestamp"]).timestamp() * 1000)
        days[day].append((row["netuid"], row["first_block"], int(row["tao_spent_on_gamma"])))
    return days


def compare_revenue(db: sqlite3.Connection, now_ms: int) -> tuple[int, list[Conflict]] | None:
    """What differs in the days that both sides have in full, and the block where they end.

    None when there is no such day. It makes no call.
    """
    today = now_ms // DAY_MS * DAY_MS
    held = store.taostats_days(db)
    days = [
        (day, blocks)
        for day in range(today - REVENUE_DAYS * DAY_MS, today, DAY_MS)
        if day in held and (blocks := store.blocks_between(db, day, day + DAY_MS))
    ]
    if not days:
        return None
    subnets = store.newest_subnets(db)
    ours: dict[Identity, int] = defaultdict(int)
    theirs: dict[Identity, int] = defaultdict(int)
    for day, blocks in days:
        # The day of a registration can also hold the Revenue of the subnet before.
        whole = [one for one in subnets if one[1] < blocks.start]
        for side, paid in (
            (ours, store.revenue(db, blocks)),
            (theirs, store.taostats_revenue(db, day, day + DAY_MS)),
        ):
            for identity, tao in _by_subnet(whole, paid).items():
                side[identity] += tao
    return days[-1][1].stop, [
        Conflict("revenue_30d", *identity, ours[identity], theirs[identity])
        for identity in subnets
        if ours[identity] != theirs[identity]
    ]


def _by_subnet(subnets: list[Identity], paid: list[tuple[int, int, int]]) -> dict[Identity, int]:
    """The TAO of each subnet, from a netuid, block and TAO each. None from before it began."""
    found = dict.fromkeys(subnets, 0)
    registered = dict(subnets)
    for netuid, block, tao in paid:
        if netuid in registered and block >= registered[netuid]:
            found[netuid, registered[netuid]] += tao
    return found


def add_figures(db: sqlite3.Connection, taken: Pass) -> None:
    """Add both figures to a live pass, before its marks."""
    subnets = [subnet.identity for subnet in taken.subnets]
    midnight = taken.time_ms // DAY_MS * DAY_MS
    from_chain = _chain_revenue(db, subnets, midnight)
    end = _newest_window(store.taostats_days(db), midnight)
    paid = [] if end is None else store.taostats_revenue(db, end - REVENUE_DAYS * DAY_MS, end)
    from_taostats = _by_subnet(subnets, paid)
    ratios = store.ratios_at(db, taken.time_ms)
    for subnet in taken.subnets:
        subnet.figures[CHAIN_BACKUPS["revenue_30d"]] = (
            Figure(None, "blank", "The chain events of 30 days are not all read yet.")
            if from_chain is None
            else Figure(from_chain[subnet.identity] / RAO, "ok")
        )
        revenue = ratio = None
        if end is not None:
            # The next window is due a day after this one ended.
            late = taken.time_ms - end - DAY_MS
            day = utc_stamp(end / 1000)[:10]
            note = f"TaoStats last gave this for the 30 days before {day}."
            revenue = from_taostats[subnet.identity] / RAO, late, note
        time_ms, block, value = ratios.get(subnet.netuid, (0, -1, 0.0))
        if block >= subnet.registered_at:
            age = taken.time_ms - time_ms
            ratio = value, age, f"TaoStats last gave this {age // HOUR_MS} hours ago."
        for name, held in (("revenue_30d", revenue), ("liquidation_ratio", ratio)):
            subnet.figures[name] = _shown(held, subnet.figures[CHAIN_BACKUPS[name]])


def _shown(held: tuple[float, int, str] | None, backup: Figure) -> Figure:
    """The figure to show, from the last value of TaoStats with how late it is, and the chain's."""
    if held:
        value, late_ms, note = held
        if late_ms <= FRESH_MS:
            return Figure(value, "ok")
        if late_ms <= STALE_MS or backup.value is None:
            return Figure(value, "stale", note)
    return backup if backup.value is None else Figure(backup.value, "ok", ESTIMATE)


def _newest_window(days: set[int], midnight: int) -> int | None:
    """The end of the newest 30 days, up to a midnight, that are all in `days`."""
    ends = sorted((day + DAY_MS for day in days if day < midnight), reverse=True)
    return next(
        (end for end in ends if days.issuperset(range(end - REVENUE_DAYS * DAY_MS, end, DAY_MS))),
        None,
    )


def _chain_revenue(
    db: sqlite3.Connection, subnets: list[Identity], midnight: int
) -> dict[Identity, int] | None:
    """The Revenue of the 30 days before a midnight, in rao. None while an event is missing.

    The block of a midnight is found within the hour after it. Until then this ends a day before.
    """
    for end in (midnight, midnight - DAY_MS):
        if blocks := store.blocks_between(db, end - REVENUE_DAYS * DAY_MS, end):
            return _by_subnet(subnets, store.revenue(db, blocks))
    return None
