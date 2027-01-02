"""When each signal started, and which ones are new or cleared.

Worked out on each pass from the signals that the live passes stored. What an outage hid is not
guessed: a signal is new or cleared only when the passes prove it, so an old one is never new.
"""

import sqlite3
from collections import Counter
from collections.abc import Iterable
from dataclasses import dataclass, field
from typing import NamedTuple

from collector import signals, store
from collector.model import DAY_MS, Identity, Pass
from collector.pressure import IMMUNE
from collector.signals import RULES, is_owner_sold
from collector.windows import REACH_MS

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
    # When each signal that is on started. None when it was on in the first live pass.
    since: dict[Identity, dict[str, int | None]] = field(default_factory=dict)
    # The ones that started in the last 24 hours, and were off for the 24 hours before.
    new: dict[Identity, dict[str, int]] = field(default_factory=dict)
    # The Red signals that ended in the last 24 hours, and were on for the 24 hours before.
    cleared: dict[Identity, dict[str, int]] = field(default_factory=dict)
    # How many subnets had a signal new or cleared in each pass of the last 24 hours. One that
    # turned back since still counts, as does a subnet that is gone, so the number never changes.
    turns: Counter[Turn] = field(default_factory=Counter)


@dataclass(frozen=True)
class _Change:
    """A change of a signal that 24 hours in the other state came before."""

    time_ms: int
    is_on: bool
    # The last pass that saw the other state. The change can have come right after it.
    before_ms: int


def read(db: sqlite3.Connection, taken: Pass) -> SignalTimes:
    """The signal times at a live pass that is stored with its signals."""
    day_ago_ms = taken.time_ms - DAY_MS
    compared = store.live_block_near(db, day_ago_ms, REACH_MS)
    on = {subnet.identity: {signal.name for signal in subnet.signals} for subnet in taken.subnets}
    times = SignalTimes(
        None if compared is None else store.time_of(db, compared),
        {identity: {} for identity in on},
    )
    first_ms = store.first_live_time(db)
    # A day more, for a signal that cleared and was last seen on well before.
    recent = store.signals_since(db, taken.block, day_ago_ms - DAY_MS)
    sales = _sale_times(db, taken)
    for identity, names in recent.items():
        # The collector can have had other rules until lately.
        for name in names & RULES.keys():
            states = store.signal_states(db, taken.block, identity, name, RULES[name].reads, IMMUNE)
            start_ms, changes = _read_changes(states, day_ago_ms)
            # Off when its figure is blank now, so that its end is not known.
            is_on = name in on.get(identity, ())
            if is_on:
                times.since[identity][name] = None if start_ms == first_ms else start_ms
            # A sale whose events were read late shows late, and is as old as the sale.
            sold = sales.get(identity, []) if name == "owner_sold" else []
            for change in changes:
                if not change.is_on and (RULES[name].kind != "red" or name in NEVER_CLEARS):
                    continue
                from_ms = min([change.before_ms, *sold])
                if from_ms < change.time_ms - DAY_MS:
                    continue
                times.turns[Turn(name, change.is_on, change.time_ms)] += 1
                is_last = change.time_ms == start_ms and change.is_on == is_on
                if identity in on and is_last and from_ms >= day_ago_ms:
                    found = times.new if is_on else times.cleared
                    found.setdefault(identity, {})[name] = start_ms
    return times


def _read_changes(states: Iterable[tuple[int, bool]], since_ms: int) -> tuple[int, list[_Change]]:
    """When the last state of a signal began, and its changes since a time, from its state in each
    live pass, newest first. It reads no more of them than it needs."""
    states = iter(states)
    newer_ms, is_on = next(states)
    start_ms = None
    change = None  # The last one met, while the 24 hours before it are not all seen.
    found = []
    for time_ms, was_on in states:
        if was_on != is_on:
            start_ms = start_ms or newer_ms
            change = _Change(newer_ms, is_on, time_ms) if newer_ms >= since_ms else None
        elif change and newer_ms - time_ms > REACH_MS:
            change = None
        elif change and change.before_ms - time_ms >= DAY_MS:
            found.append(change)
            change = None
        if start_ms and not change and time_ms < since_ms:
            break
        newer_ms, is_on = time_ms, was_on
    return start_ms or newer_ms, found


def _sale_times(db: sqlite3.Connection, taken: Pass) -> dict[Identity, list[int]]:
    return {
        identity: [store.time_of(db, one.last_block) for one in recent if is_owner_sold(one)]
        for identity, recent in signals.held_outflows(db, taken).items()
    }
