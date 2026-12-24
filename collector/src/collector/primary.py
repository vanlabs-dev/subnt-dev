"""The two figures that come from TaoStats first: Liquidation ratio and Revenue 30d.

Every pass also works them out from the chain. That value shows, marked as an estimate, when
TaoStats has given nothing for a day.
"""

import logging
import sqlite3
from collections import defaultdict
from collections.abc import Callable
from typing import Any, NamedTuple

from collector import store
from collector.files import utc_stamp
from collector.model import (
    CHAIN_BACKUPS,
    DAY_MS,
    ESTIMATE,
    HOUR_MS,
    RAO,
    Conflict,
    Figure,
    Identity,
    Pass,
    Payment,
)
from collector.taostats import CALL_SECONDS, CallFailed, TaoStats, Wait, time_ms

log = logging.getLogger(__name__)

REVENUE_DAYS = 30
REVENUE_ENDPOINT = "gamma/subnets/history"

# TaoStats is asked once an hour, so an older value says that an answer is missing.
FRESH_MS = 2 * HOUR_MS
# After this long the chain takes over.
STALE_MS = DAY_MS


def ratio_of(row: dict[str, Any]) -> float:
    """The Liquidation ratio in a row of the pools, in percent."""
    return float(row["liquidation_price"]) / float(row["price"]) * 100


def save_ratios(db: sqlite3.Connection, rows: list[dict[str, Any]]) -> None:
    found = []
    for row in rows:
        try:
            found.append(
                (row["netuid"], time_ms(row["timestamp"]), row["block_number"], ratio_of(row))
            )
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
    """Get the complete UTC days of the last 30 that are not stored, and the last one again.

    A row of the last day can come late, so it is asked for in every hour. All pages are stored or
    none, so they must fit in the calls of one minute. The first 30 days took 3 in December 2026.
    Raises Wait when no more calls are allowed in this hour.
    """
    today = round(now() * 1000) // DAY_MS * DAY_MS
    held = store.taostats_days(db)
    window = range(today - REVENUE_DAYS * DAY_MS, today, DAY_MS)
    first = next((day for day in window if day not in held), window[-1])
    days: dict[int, list[Payment]] = defaultdict(list)
    page: int | None = 1
    try:
        while page:
            if now() + CALL_SECONDS > until:
                log.info("no time for the Revenue of TaoStats before the next pass")
                return
            beat()
            query = f"?limit=200&timestamp_start={first // 1000}&page={page}"
            rows, page = taostats.page(db, REVENUE_ENDPOINT + query, now())
            for row in rows:
                paid = Payment(row["netuid"], row["first_block"], int(row["tao_spent_on_gamma"]))
                days[time_ms(row["timestamp"])].append(paid)
    except Wait:
        raise  # It is a CallFailed too, but it also ends the other calls.
    except (CallFailed, KeyError, TypeError, ValueError) as error:
        log.warning("TaoStats %s failed: %s: %s", REVENUE_ENDPOINT, type(error).__name__, error)
        return
    # A day is over for TaoStats once it has a row of a later one.
    complete = {day: days.get(day, []) for day in window if first <= day < max(days)}
    store.save_taostats_days(db, complete)
    log.info("TaoStats gave the Revenue of %d days", len(complete))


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


def _by_subnet(subnets: list[Identity], paid: list[Payment]) -> dict[Identity, int]:
    """The TAO paid for each subnet, without what was paid before it began."""
    found = dict.fromkeys(subnets, 0)
    registered = dict(subnets)
    for netuid, block, tao in paid:
        if netuid in registered and block >= registered[netuid]:
            found[netuid, registered[netuid]] += tao
    return found


class Held(NamedTuple):
    """The last value of TaoStats, and how long ago a newer one was due."""

    value: float
    late_ms: int
    note: str


def add_figures(db: sqlite3.Connection, taken: Pass) -> None:
    """Add both figures to a live pass, before its marks."""
    subnets = [subnet.identity for subnet in taken.subnets]
    from_chain = _chain_revenue(db, subnets, taken.time_ms // DAY_MS * DAY_MS)
    held = {
        "revenue_30d": _held_revenue(db, taken, subnets),
        "liquidation_ratio": _held_ratios(db, taken, subnets),
    }
    for subnet in taken.subnets:
        subnet.figures[CHAIN_BACKUPS["revenue_30d"]] = (
            Figure(None, "blank", "The chain events of 30 days are not all read yet.")
            if from_chain is None
            else Figure(from_chain[subnet.identity] / RAO, "ok")
        )
        for name, values in held.items():
            backup = subnet.figures[CHAIN_BACKUPS[name]]
            subnet.figures[name] = _shown(values.get(subnet.identity), backup)


def _held_revenue(
    db: sqlite3.Connection, taken: Pass, subnets: list[Identity]
) -> dict[Identity, Held]:
    end = _newest_window(store.taostats_days(db), taken.time_ms // DAY_MS * DAY_MS)
    if end is None:
        return {}
    # The next window is due a day after this one ended.
    late_ms = taken.time_ms - end - DAY_MS
    day = utc_stamp(end / 1000)[:10]
    note = (
        f"TaoStats last gave this for the 30 days before {day}."
        f" The next is {late_ms // HOUR_MS} hours late."
    )
    paid = store.taostats_revenue(db, end - REVENUE_DAYS * DAY_MS, end)
    return {
        identity: Held(tao / RAO, late_ms, note)
        for identity, tao in _by_subnet(subnets, paid).items()
    }


def _held_ratios(
    db: sqlite3.Connection, taken: Pass, subnets: list[Identity]
) -> dict[Identity, Held]:
    registered = dict(subnets)
    found = {}
    for netuid, (at_ms, block, ratio) in store.ratios_at(db, taken.time_ms).items():
        # An older one is of the subnet that had the netuid before.
        if netuid in registered and block >= registered[netuid]:
            late_ms = taken.time_ms - at_ms
            note = f"TaoStats last gave this {late_ms // HOUR_MS} hours ago."
            found[netuid, registered[netuid]] = Held(ratio, late_ms, note)
    return found


def _shown(held: Held | None, backup: Figure) -> Figure:
    if held and held.late_ms <= FRESH_MS:
        return Figure(held.value, "ok")
    if held and (held.late_ms <= STALE_MS or backup.value is None):
        return Figure(held.value, "stale", held.note)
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
