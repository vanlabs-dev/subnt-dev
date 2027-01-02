"""When each signal started, and which ones are new or cleared.

Worked out on each pass from the signals that the live passes stored. What a gap hid is not
guessed: a signal is new or cleared only when the passes prove it, so an old one is never new.
"""

import sqlite3
from collections import Counter
from collections.abc import Callable, Iterator
from dataclasses import dataclass, field
from functools import cache
from typing import NamedTuple

from collector import signals, store
from collector.model import DAY_MS, Identity, Pass
from collector.pressure import IMMUNE
from collector.signals import DAY_AGO, RULES, is_owner_sold
from collector.windows import REACH_MS

# A figure of every subnet in the pass of 24 hours before a time.
DayAgo = Callable[[str, int], dict[Identity, int | float | None]]

# The end of these is not good news. Owner sold ends after its days. Gate fell below 0.9 ends when
# its comparison moves on, or by a rise before that, when it was not on for 24 hours yet.
NEVER_CLEARS = ("owner_sold", "gate_fell")


class Turn(NamedTuple):
    """A signal that one live pass set, or cleared."""

    name: str
    is_on: bool
    time_ms: int


@dataclass(frozen=True)
class SignalTimes:
    """Each subnet's signals by name, with a time in ms. It is always that of a live pass, so
    signals with the same time were set or cleared in the same pass."""

    # The live pass of about 24 hours ago. Without one, nothing is new or cleared.
    compared_with_ms: int | None
    # When each signal that is on started. None when no pass since signals are stored saw it off,
    # and the first of those had the subnet.
    since: dict[Identity, dict[str, int | None]] = field(default_factory=dict)
    # The ones that started in the last 24 hours, and were off for the 24 hours before.
    new: dict[Identity, dict[str, int]] = field(default_factory=dict)
    # The Red signals that ended in the last 24 hours, and were on for the 24 hours before.
    cleared: dict[Identity, dict[str, int]] = field(default_factory=dict)
    # On how many subnets each pass of the last 24 hours set or cleared a signal, also one that was
    # not in the other state for 24 hours. One that turned back since still counts, as does a
    # subnet that is gone, so the number never changes.
    turns: Counter[Turn] = field(default_factory=Counter)


@dataclass(frozen=True)
class _Change:
    """A change of a signal between two live passes that are no more than 6 hours apart."""

    time_ms: int
    is_on: bool
    # The last pass that saw the other state. The change can have come right after it.
    before_ms: int


@dataclass(frozen=True)
class _History:
    """What the live passes of a subnet tell of one signal."""

    # When its last state began. None when no pass saw the other state.
    start_ms: int | None
    # The oldest pass that was read.
    oldest_ms: int
    # The ones in the time asked for, newest first.
    changes: list[_Change]
    # The newest of them, when the passes prove the other state for the 24 hours before it.
    proven: _Change | None


def read(db: sqlite3.Connection, taken: Pass) -> SignalTimes:
    """The signal times at a live pass that is stored with its signals."""
    day_ago_ms = taken.time_ms - DAY_MS
    compared = store.live_block_near(db, day_ago_ms, REACH_MS)
    on = {subnet.identity: {signal.name for signal in subnet.signals} for subnet in taken.subnets}
    times = SignalTimes(
        None if compared is None else store.time_of(db, compared),
        {identity: {} for identity in on},
    )
    first = store.first_block_with_signals(db)
    if first is None:
        return times
    from_the_first = store.names_in(db, first)
    # A day more, for a signal that cleared and was last seen on well before.
    recent = store.signals_since(db, taken.block, day_ago_ms - DAY_MS)
    sales = _sale_times(db, taken)

    @cache
    def day_ago(figure: str, time_ms: int) -> dict[Identity, int | float | None]:
        return store.values_in(db, figure, store.block_near(db, time_ms - DAY_MS, REACH_MS))

    for identity, names in recent.items():
        # The collector can have had other rules until lately.
        for name in names & RULES.keys():
            blocks = range(first, taken.block + 1)
            history = _read_history(_states(db, blocks, identity, name, day_ago), day_ago_ms)
            # Off when its figure is blank now, so that its end is not known.
            is_on = name in on.get(identity, ())
            if is_on:
                start_ms = history.start_ms
                if start_ms is None and identity not in from_the_first:
                    start_ms = history.oldest_ms
                times.since[identity][name] = start_ms
            if compared is None:
                continue
            # A sale whose events were read late shows late, and is as old as the sale.
            sold = sales.get(identity, []) if name == "owner_sold" else []
            for change in history.changes:
                if not change.is_on and (RULES[name].kind != "red" or name in NEVER_CLEARS):
                    continue
                from_ms = min([change.before_ms, *sold])
                if from_ms < change.time_ms - DAY_MS:
                    continue
                times.turns[Turn(name, change.is_on, change.time_ms)] += 1
                is_last = change == history.proven and change.is_on == is_on
                if identity in on and is_last and from_ms >= day_ago_ms:
                    found = times.new if is_on else times.cleared
                    found.setdefault(identity, {})[name] = change.time_ms
    return times


def _states(
    db: sqlite3.Connection, blocks: range, identity: Identity, name: str, day_ago: DayAgo
) -> Iterator[tuple[int, bool]]:
    """The time of each live pass in some blocks, newest first, and whether a signal was on.
    Left out is a pass where that is not known."""
    reads = RULES[name].reads
    compared = [figure for figure in reads if figure in DAY_AGO]
    for time_ms, is_on in store.signal_states(db, blocks, identity, name, reads, IMMUNE):
        if is_on or all(day_ago(one, time_ms).get(identity) is not None for one in compared):
            yield time_ms, is_on


def _read_history(states: Iterator[tuple[int, bool]], since_ms: int) -> _History:
    """What the states of a signal tell, with its changes since a time. It reads no more of them
    than it needs."""
    newer_ms, is_on = next(states)
    start_ms = None
    changes: list[_Change] = []
    proven = None
    to_prove = None  # The newest change, while the 24 hours before it are not all seen.
    for time_ms, was_on in states:
        is_near = newer_ms - time_ms <= REACH_MS
        if was_on != is_on:
            to_prove = None
            if is_near and newer_ms >= since_ms:
                changes.append(_Change(newer_ms, is_on, time_ms))
                if start_ms is None:
                    to_prove = changes[0]
            start_ms = start_ms or newer_ms
        elif to_prove and not is_near:
            to_prove = None
        elif to_prove and to_prove.before_ms - time_ms >= DAY_MS:
            proven, to_prove = to_prove, None
        newer_ms, is_on = time_ms, was_on
        if start_ms and not to_prove and time_ms < since_ms:
            break
    return _History(start_ms, newer_ms, changes, proven)


def _sale_times(db: sqlite3.Connection, taken: Pass) -> dict[Identity, list[int]]:
    return {
        identity: [store.time_of(db, one.last_block) for one in recent if is_owner_sold(one)]
        for identity, recent in signals.held_outflows(db, taken).items()
    }
