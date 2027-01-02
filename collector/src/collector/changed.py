"""Changed: the subnets with a change in the last 24 hours that a published rule counts.

The rules are those of the first look, https://github.com/vanlabs-dev/subnt-dev/issues/135. The
thresholds are here, but for those of the owner rules in changes.py and of a Network event in
network_news.py. The published words are made from them.
"""

import math
import sqlite3
from collections.abc import Container
from dataclasses import dataclass
from typing import Any

from collector import changes, network_news, signals, store
from collector.changes import Change
from collector.model import BLOCKS_PER_DAY, DAY_MS, HOUR_MS, RAO, Identity, Pass, Subnet
from collector.signal_times import SignalTimes, Turn
from collector.windows import REACH_MS

PRICE_MOVE = 5
PRICE_USUALS = 3
# A younger subnet has no Usual move worth the name.
PRICE_FROM_DAYS = 14

# In percent of the Pool, for each side on its own.
LENDING_MOVE = 5

FLOOR_TAO = 1000
# A Usual move under this counts as this in the multiple, in percent.
USUAL_MINIMUM = 1


@dataclass(frozen=True)
class Rule:
    words: str
    # Whether its subnets come before all others.
    is_first: bool = False


# By the kind of reason, in the order to show them.
RULES: dict[str, Rule] = {
    "owner": Rule(
        "The owner changed, its share of emission rose, an Owner outflow was"
        f" {changes.OUTFLOW_SHARE}% of the Pool or more, or the owner's Lock fell faster than"
        " decay allows, now decays or lost its auto-lock."
        " It compares with the live pass of about 24 hours ago.",
        is_first=True,
    ),
    "red_signal": Rule(
        "A Red signal started in the last 24 hours, and was off for the 24 hours before."
        " Shorts at the cap and Held up by longs do not count.",
        is_first=True,
    ),
    "price": Rule(
        f"The price moved {PRICE_MOVE}% or more in 24 hours, up or down, and at least"
        f" {PRICE_USUALS} times the Usual move. The subnet is {PRICE_FROM_DAYS} days old or more."
    ),
    "lending": Rule(
        f"Openings less closings over 24 hours are {LENDING_MOVE}% of the Pool or more, up or down."
        " Shorts and Buying longs each count on their own."
    ),
    "turning_point": Rule(
        "Turning up, Turning down or Gate opening started in the last 24 hours, and was off for"
        " the 24 hours before."
    ),
    "registration": Rule("The subnet is new: the live pass of about 24 hours ago did not have it."),
    "red_cleared": Rule(
        "A Red signal ended in the last 24 hours, and was on for the 24 hours before."
        " Shorts at the cap and Held up by longs do not count. Nor does the end of Owner sold"
        f" after its {signals.OWNER_SOLD_DAYS} days, or of Gate fell below {signals.GATE_FLOOR}"
        " when its comparison moves on."
    ),
}
FLOOR = (
    f"A subnet is left out when its Pool is under {FLOOR_TAO:,} TAO"
    " and was under it 24 hours ago too. A new subnet is never left out."
)
HOLD = (
    "A price or lending change stays listed until it falls below half of the size its rule"
    " asks for, or turns direction."
)
NETWORK = (
    "A signal that started, or a Red signal that ended, on"
    f" {network_news.EVENT_SUBNETS} subnets or more in one pass is one Network event, and lists"
    " none of them. Another rule still can. Shorts at the cap and Held up by longs make none."
    f" A signal that changed between two live passes over {REACH_MS // HOUR_MS} hours apart"
    " makes none, and lists no subnet."
)
ORDER = (
    "Subnets with an owner change or a new Red signal come first, then all others."
    " In both groups the largest move comes first, up or down, measured in Usual moves."
    f" A Usual move under {USUAL_MINIMUM}% counts as {USUAL_MINIMUM}%."
    " A subnet with no Usual move comes last in its group."
)


@dataclass(frozen=True)
class Reason:
    kind: str
    label: str
    detail: str | None = None
    # When it started, or when it ended for one that cleared.
    since_ms: int | None = None
    # Whether it is a Red signal, which an owner change can be too.
    red: bool = False


@dataclass(frozen=True)
class Move:
    """A change with a size. Once it lists a subnet, the next passes hold it."""

    # Its name in the store.
    name: str
    # In percent, up or down.
    size: float
    lists_from: float
    held_from: float
    reason: Reason


@dataclass(frozen=True)
class Entry:
    subnet: Subnet
    reasons: list[Reason]
    multiple: float | None
    below_floor: bool

    @property
    def group(self) -> int:
        return 1 if any(RULES[reason.kind].is_first for reason in self.reasons) else 2


def read(db: sqlite3.Connection, taken: Pass, times: SignalTimes) -> list[Entry]:
    """Changed at a live pass that is stored, in order. It stores the moves for the next pass."""
    held = store.held_moves(db, taken, DAY_MS)
    day_ago = store.block_near(db, taken.time_ms - DAY_MS, REACH_MS)
    pools = store.values_in(db, "pool_tao", day_ago)
    # Owners and new subnets compare with a live pass only.
    live = store.live_block_near(db, taken.time_ms - DAY_MS, REACH_MS)
    by_owner = None if live is None else changes.owner_changes(db, taken, live)
    registered = store.registration_times(db)
    events = network_news.event_turns(times)
    listed_moves: list[tuple[Identity, str, bool]] = []
    entries = []
    for subnet in taken.subnets:
        moves = [
            move
            for move in (*_price(subnet, taken), *_lending(subnet))
            if _is_listed(move, held.get((subnet.identity, move.name)))
        ]
        listed_moves += [(subnet.identity, move.name, move.size > 0) for move in moves]
        by_its_owner = _owner(subnet, by_owner)
        # A sale can be an owner change and a new Red signal at once. It shows once.
        said = ("owner_sold",) if any(reason.red for reason in by_its_owner) else ()
        fired = _signals(subnet, times, events, (*signals.UNLISTED, *said))
        new = _registration(subnet, by_owner, registered)
        reasons = [*by_its_owner, *fired, *(move.reason for move in moves), *new]
        if reasons:
            reasons.sort(key=lambda reason: [*RULES].index(reason.kind))
            below = not new and _is_below_floor(subnet, pools.get(subnet.identity))
            entries.append(Entry(subnet, reasons, _multiple(subnet), below))
    store.save_listed_moves(db, taken, listed_moves)
    return sorted(entries, key=_place)


def _owner(subnet: Subnet, by_owner: dict[Identity, list[Change]] | None) -> list[Reason]:
    found = (by_owner or {}).get(subnet.identity, [])
    return [Reason("owner", change.label, change.detail, red=change.red) for change in found]


def _registration(
    subnet: Subnet, by_owner: dict[Identity, list[Change]] | None, registered: dict[int, int]
) -> list[Reason]:
    """`by_owner` holds every subnet of a day ago. It is None when there is no live pass to ask."""
    if by_owner is None or subnet.identity in by_owner:
        return []
    return [Reason("registration", "New subnet", since_ms=registered.get(subnet.registered_at))]


def _price(subnet: Subnet, taken: Pass) -> list[Move]:
    """The price move of 24 hours. Empty when it is blank or the subnet is too young."""
    change, usual = subnet.figures["change_24h"].value, subnet.figures["usual_move"].value
    if change is None or taken.block - subnet.registered_at < PRICE_FROM_DAYS * BLOCKS_PER_DAY:
        return []
    detail = f"{_signed(change)} in 24h"
    # With no Usual move only the size is left, which can hold a move but not list one.
    lists_from, held_from = math.inf, PRICE_MOVE / 2
    if usual is not None:
        detail += f", Usual move {usual:.1f}%"
        lists_from = max(PRICE_MOVE, PRICE_USUALS * usual)
        held_from = lists_from / 2
    reason = Reason("price", "Price up" if change > 0 else "Price down", detail)
    return [Move("price", change, lists_from, held_from, reason)]


def _lending(subnet: Subnet) -> list[Move]:
    """The net lending of 24 hours, a move for each side that has a figure."""
    moves = []
    for name, side in (("shorts", "shorts"), ("longs", "Buying longs")):
        net = subnet.figures[f"net_{name}_24h"].value
        if net is not None:
            label = f"Net {side} {'opened' if net > 0 else 'closed'}"
            reason = Reason("lending", label, f"{abs(net):.1f}% of the Pool in 24h")
            moves.append(Move(name, net, LENDING_MOVE, LENDING_MOVE / 2, reason))
    return moves


def _signals(
    subnet: Subnet, times: SignalTimes, events: Container[Turn], left_out: Container[str]
) -> list[Reason]:
    """The signals that are new, and the Red signals that cleared, but for those of an event."""
    new, cleared = (
        {
            name: time_ms
            for name, time_ms in found.get(subnet.identity, {}).items()
            if name not in left_out and Turn(name, is_on, time_ms) not in events
        }
        for is_on, found in ((True, times.new), (False, times.cleared))
    )
    kinds = {"red": "red_signal", "turning": "turning_point"}
    return [
        Reason(
            kinds[signal.kind],
            signal.label,
            signal.detail,
            new[signal.name],
            red=signal.kind == "red",
        )
        for signal in subnet.signals
        if signal.name in new
    ] + [
        Reason("red_cleared", f"{rule.label} cleared", since_ms=cleared[name])
        for name, rule in signals.RULES.items()
        if name in cleared
    ]


def _is_listed(move: Move, held_up: bool | None) -> bool:
    """`held_up` is the direction of the move that the last live pass listed, if it did."""
    is_held = held_up == (move.size > 0)
    # Rounded, so that a move right at a threshold does not miss it in the last digit.
    return round(abs(move.size), 6) >= round(move.held_from if is_held else move.lists_from, 6)


def _is_below_floor(subnet: Subnet, day_ago: int | None) -> bool:
    """A Pool that is blank at both ends is not known to be small."""
    pools = [pool for pool in (subnet.figures["pool_tao"].value, day_ago) if pool is not None]
    return bool(pools) and max(pools) < FLOOR_TAO * RAO


def _multiple(subnet: Subnet) -> float | None:
    change, usual = subnet.figures["change_24h"].value, subnet.figures["usual_move"].value
    if change is None or usual is None:
        return None
    return abs(change) / max(usual, USUAL_MINIMUM)


def _place(entry: Entry) -> tuple[Any, ...]:
    return entry.group, entry.multiple is None, -(entry.multiple or 0), entry.subnet.netuid


def _signed(change: float) -> str:
    return f"{change:+.1f}%".replace("-", "\N{MINUS SIGN}")
