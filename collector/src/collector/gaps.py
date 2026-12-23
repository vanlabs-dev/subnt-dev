"""Watches the gaps, and raises an alert for one that backfill has not filled in 24 hours."""

import itertools
import sqlite3
from collections.abc import Iterable
from pathlib import Path

from collector import backfill, logs, store
from collector.files import utc_stamp
from collector.model import DAY_MS, HOUR_MS
from collector.store import Gap


def watch(db: sqlite3.Connection, data: Path, now: float) -> None:
    """Note the gaps there are now. The age of a gap counts from the first time it was noted."""
    now_ms = round(now * 1000)
    known = store.gaps(db)
    current = [_carry_over(gap, known) for gap in _find(db, now_ms)]
    overdue = [gap for gap in current if not gap.alerted and now_ms - gap.found_ms >= DAY_MS]
    if overdue:
        # Before the save: a crash between them repeats the alert, and never loses it.
        logs.alert(data, "gap unfilled after 24 hours: " + ", ".join(map(_describe, overdue)))
    noted = [gap._replace(alerted=gap.alerted or gap in overdue) for gap in current]
    if set(noted) != set(known):
        with db:
            store.replace_gaps(db, noted)


def _find(db: sqlite3.Connection, now_ms: int) -> list[Gap]:
    """The gaps, each found now. History from before the first live pass is not a gap."""
    live_from = store.first_live_time(db)
    if live_from is None:
        return []
    slots = sorted(slot for slot in backfill.missing_slots(db, now_ms) if slot > live_from)
    return [
        *(Gap("passes", first, last, now_ms, False) for first, last in _runs(slots, HOUR_MS)),
        *(
            Gap("events", blocks[0], blocks[-1], now_ms, False)
            for blocks in store.unread_blocks(db)
        ),
    ]


def _runs(numbers: Iterable[int], step: int) -> list[tuple[int, int]]:
    """The first and last of each run of numbers that are one step apart."""
    runs = []
    for _, run in itertools.groupby(enumerate(numbers), lambda pair: pair[1] - pair[0] * step):
        members = [number for _, number in run]
        runs.append((members[0], members[-1]))
    return runs


def _carry_over(gap: Gap, known: list[Gap]) -> Gap:
    """A gap that grew, shrank or split is still the gap it was."""
    before = [
        old
        for old in known
        if old.kind == gap.kind and old.first <= gap.last and gap.first <= old.last
    ]
    return gap._replace(
        found_ms=min([gap.found_ms, *(old.found_ms for old in before)]),
        alerted=any(old.alerted for old in before),
    )


def _describe(gap: Gap) -> str:
    if gap.kind == "passes":
        return f"passes {utc_stamp(gap.first / 1000)} to {utc_stamp(gap.last / 1000)}"
    return f"events of blocks {gap.first} to {gap.last}"
