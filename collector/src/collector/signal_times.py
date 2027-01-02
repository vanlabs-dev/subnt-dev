"""When each signal started, and which ones are new or cleared.

Worked out on each pass from the signals that the live passes stored. What an outage hid is not
guessed: a signal is new or cleared only when the passes prove it, so an old one is never new.
"""

import sqlite3
from collections.abc import Iterable
from dataclasses import dataclass, field

from collector import signals, store
from collector.model import DAY_MS, Identity, Pass
from collector.pressure import IMMUNE
from collector.signals import RULES, is_owner_sold
from collector.windows import REACH_MS

# The end of these is not good news. Owner sold ends after its days. Gate fell below 0.9 ends when
# its comparison moves on, or by a rise before that, when it was not on for 24 hours yet.
NEVER_CLEARS = ("owner_sold", "gate_fell")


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


@dataclass(frozen=True)
class _Run:
    """The passes up to now in which a signal stayed on, or stayed off."""

    is_on: bool
    start_ms: int
    # Whether it surely began in the last 24 hours, after 24 hours of the other state.
    is_news: bool


def read(db: sqlite3.Connection, taken: Pass) -> SignalTimes:
    """The signal times at a live pass that is stored with its signals."""
    compared = store.live_block_near(db, taken.time_ms - DAY_MS, REACH_MS)
    times = SignalTimes(None if compared is None else store.time_of(db, compared))
    first_ms = store.first_live_time(db)
    recent = store.signals_since(db, taken.block, taken.time_ms - DAY_MS)
    for subnet in taken.subnets:
        identity = subnet.identity
        on = {signal.name for signal in subnet.signals}
        since = times.since[identity] = {}
        for name in on:
            run = _last_run(db, taken, identity, name)
            since[name] = None if run.start_ms == first_ms else run.start_ms
            if run.is_news and not (name == "owner_sold" and _is_old_sale(db, taken, identity)):
                times.new.setdefault(identity, {})[name] = run.start_ms
        for name in recent.get(identity, set()) - on:
            if RULES[name].kind == "red" and name not in NEVER_CLEARS:
                run = _last_run(db, taken, identity, name)
                # On when its figure is blank now, so that its end is not known.
                if run.is_news and not run.is_on:
                    times.cleared.setdefault(identity, {})[name] = run.start_ms
    return times


def _last_run(db: sqlite3.Connection, taken: Pass, identity: Identity, name: str) -> _Run:
    reads = RULES[name].reads
    return _read_run(
        store.signal_states(db, taken.block, identity, name, reads, IMMUNE), taken.time_ms
    )


def _read_run(states: Iterable[tuple[int, bool]], now_ms: int) -> _Run:
    """The last run of a signal, from its state in each live pass, newest first."""
    states = iter(states)
    start_ms, is_on = next(states)
    before_ms = None
    for time_ms, was_on in states:
        if was_on != is_on:
            before_ms = time_ms
            break
        start_ms = time_ms
    # The change came after the last pass that saw the other state, maybe right after it.
    if before_ms is None or before_ms < now_ms - DAY_MS:
        return _Run(is_on, start_ms, False)
    seen_ms = before_ms
    for time_ms, was_on in states:
        if was_on == is_on or seen_ms - time_ms > REACH_MS:
            break
        seen_ms = time_ms
        if before_ms - seen_ms >= DAY_MS:
            return _Run(is_on, start_ms, True)
    return _Run(is_on, start_ms, False)


def _is_old_sale(db: sqlite3.Connection, taken: Pass, identity: Identity) -> bool:
    """Whether the sale is over 24 hours old. One shows late when its events were read late."""
    sold = [one for one in signals.held_outflows(db, taken)[identity] if is_owner_sold(one)]
    return any(store.time_of(db, one.last_block) < taken.time_ms - DAY_MS for one in sold)
