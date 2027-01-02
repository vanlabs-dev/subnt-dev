"""Network news: each Upgrade, Parameter change and Network event of the last 24 hours.

One pass that sets or clears a signal on many subnets is news about the network, and not about
each of them. Changed then leaves them out for that signal.
"""

import sqlite3
from dataclasses import dataclass
from typing import Literal

from collector import changes, store
from collector.model import DAY_MS, Pass
from collector.signal_times import SignalTimes, Turn
from collector.signals import RULES, STANDING

EVENT_SUBNETS = 5


@dataclass(frozen=True)
class Event:
    """One signal that one pass set or cleared on many subnets."""

    turn: Turn
    count: int
    # The Upgrades and Parameter changes that the same pass saw, in words.
    same_pass: list[str]


@dataclass(frozen=True)
class News:
    kind: Literal["upgrade", "parameter_change", "network_event"]
    label: str
    detail: str | None
    time_ms: int
    # Set for a Network event only.
    event: Event | None = None


def read(db: sqlite3.Connection, taken: Pass, times: SignalTimes) -> list[News]:
    """The Network news at a live pass that is stored, newest first."""
    day_ago_ms = taken.time_ms - DAY_MS
    # A day more, since an event names all that came after the live pass before its own.
    network = [
        News("upgrade", f"Upgrade to spec {spec}", None, time_ms)
        for time_ms, spec in store.upgrades(db, day_ago_ms - DAY_MS)
    ] + [
        News("parameter_change", change.label, f"{change.old} to {change.new}", change.time_ms)
        for change in changes.parameter_changes(db, taken)
    ]
    events = [
        _event(turn, count, network, store.live_time_before(db, turn.time_ms) or 0)
        for turn, count in event_turns(times).items()
    ]
    recent = [news for news in [*network, *events] if news.time_ms >= day_ago_ms]
    return sorted(recent, key=lambda news: -news.time_ms)


def event_turns(times: SignalTimes) -> dict[Turn, int]:
    """The turns that are a Network event, each with its number of subnets, largest first."""
    return {
        turn: count
        for turn, count in sorted(times.turns.items(), key=lambda one: (-one[1], one[0]))
        if count >= EVENT_SUBNETS and turn.name not in STANDING
    }


def _event(turn: Turn, count: int, network: list[News], before_ms: int) -> News:
    """`before_ms` is the time of the live pass before. A backfilled pass has no signals, so what
    one saw after that is first seen with them in the pass of the event."""
    same_pass = [
        f"{news.label} {news.detail}" if news.detail else news.label
        for news in network
        if before_ms < news.time_ms <= turn.time_ms
    ]
    return News(
        "network_event",
        f"{RULES[turn.name].label} {way(turn)} on {count} subnets",
        f"In the same pass as: {', '.join(same_pass)}" if same_pass else None,
        turn.time_ms,
        Event(turn, count, same_pass),
    )


def way(turn: Turn) -> str:
    return "set" if turn.is_on else "cleared"
