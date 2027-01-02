"""The Turning points and Red signals: why a subnet is worth a look, or best avoided.

The rules are those of the v1 spec, https://github.com/vanlabs-dev/subnt-dev/issues/39. Every
threshold is here, and the published words of each rule are made from it. The rules of the flags
are in flags.py.
"""

import math
import sqlite3
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime

from collector import outflows, store
from collector.flags import EMISSION_BURN_ABOVE
from collector.model import BLOCKS_PER_DAY, DAY_MS, Identity, Pass, Signal, SignalKind, Subnet
from collector.outflows import Outflow
from collector.windows import REACH_MS

# A Turning point needs a trend, so a younger subnet gets none.
TURNING_FROM_DAYS = 14

TURN_UP_30D, TURN_UP_7D = -20, 5
TURN_DOWN_30D, TURN_DOWN_7D = 20, -10
FLOW_RANK_PLACES = 20
GATE_RISE = 0.2

SHORT_CAP_USED = 90
LONG_HELD_PREMIUM = 5
PRUNE_RANK = 10
OWNER_SOLD_SHARE = 5
OWNER_SOLD_DAYS = 7
GATE_FLOOR = 0.9

# Standing leverage is a condition and not news, so these make no Network event.
STANDING = ("shorts_at_cap", "held_by_longs")
# These never put a subnet in Changed.
UNLISTED = ("flow_turning", *STANDING)

# The figures that a rule compares with the pass of about 24 hours ago.
DAY_AGO = ("flow_rank", "gate_multiplier")
LONGS_OUT = ("change_30d_longs_out", "change_7d_longs_out")


class Values:
    """A subnet's figures as numbers, now and about 24 hours ago. A blank one is None."""

    def __init__(
        self, subnet: Subnet, day_ago: dict[str, float | None], outflows: Sequence[Outflow] = ()
    ) -> None:
        self._figures, self._day_ago = subnet.figures, day_ago
        # The Owner outflows of the last days, up to the last that Owner sold holds for.
        self.outflows = outflows

    def now(self, name: str) -> float | None:
        value = self._figures[name].value
        # A figure right at a threshold does not miss it in the last digit.
        return None if value is None else round(value, 6)

    def pair(self, name: str) -> tuple[float, float] | None:
        """The value a day ago and now. None when either is blank."""
        then, now = self._day_ago.get(name), self.now(name)
        return None if then is None or now is None else (round(then, 6), now)

    def longs_out(self) -> tuple[float, float] | None:
        """The 30d and 7d change of the Longs-out price."""
        month, week = self.now("change_30d_longs_out"), self.now("change_7d_longs_out")
        return None if month is None or week is None else (month, week)


@dataclass(frozen=True)
class Rule:
    kind: SignalKind
    label: str
    rule: str
    # The figures that make it fire, in words. None when it does not fire.
    fires: Callable[[Values], str | None]
    # The figures it reads. With one of them blank, whether it would fire is not known.
    reads: tuple[str, ...]


def _turning_up(values: Values) -> str | None:
    if not (changes := values.longs_out()):
        return None
    month, week = changes
    return _turned(month, week) if month <= TURN_UP_30D and week >= TURN_UP_7D else None


def _turning_down(values: Values) -> str | None:
    if not (changes := values.longs_out()):
        return None
    month, week = changes
    return _turned(month, week) if month >= TURN_DOWN_30D and week <= TURN_DOWN_7D else None


def _flow_turning(values: Values) -> str | None:
    if not (ranks := values.pair("flow_rank")):
        return None
    then, now = ranks
    if then - now < FLOW_RANK_PLACES:
        return None
    return f"Flow rank {then:.0f} to {now:.0f} in 24h"


def _gate_opening(values: Values) -> str | None:
    if not (gates := values.pair("gate_multiplier")):
        return None
    then, now = gates
    return _gate(then, now) if round(now - then, 6) >= GATE_RISE else None


def _shorts_at_the_cap(values: Values) -> str | None:
    used = values.now("short_cap_used")
    return None if used is None or used < SHORT_CAP_USED else f"{used:.0f}% of the cap used"


def _held_up_by_longs(values: Values) -> str | None:
    premium = values.now("long_held_premium")
    if premium is None or premium < LONG_HELD_PREMIUM:
        return None
    return f"Long-held premium {premium:.1f}%"


def _near_deregistration(values: Values) -> str | None:
    rank = values.now("prune_rank")
    return None if rank is None or rank > PRUNE_RANK else f"Prune rank {rank:.0f}"


def _gate_fell(values: Values) -> str | None:
    if not (gates := values.pair("gate_multiplier")):
        return None
    then, now = gates
    return _gate(then, now) if now < GATE_FLOOR <= then else None


def is_owner_sold(outflow: Outflow) -> bool:
    return outflow.reached_pool and round(outflow.pool_share, 6) >= OWNER_SOLD_SHARE


def _owner_sold(values: Values) -> str | None:
    sold = [one for one in values.outflows if is_owner_sold(one)]
    if not sold:
        return None
    most = max(sold, key=lambda one: one.pool_share)
    day = datetime.fromtimestamp(most.time_ms / 1000, UTC).date()
    return f"{most.pool_share:.0f}% of the pool on {day}"


def _flag(name: str) -> Callable[[Values], str | None]:
    """A flag says all there is to say, so its detail is empty."""
    return lambda values: "" if values.now(name) else None


def _turned(month: float, week: float) -> str:
    return f"{_signed(month)} over 30d, {_signed(week)} over 7d, longs out"


def _gate(then: float, now: float) -> str:
    # Rounded down, so that 0.899 does not read as the 0.90 it fell below.
    return f"Gate multiplier {_floor(then):.2f} to {_floor(now):.2f} in 24h"


def _floor(gate: float) -> float:
    return math.floor(round(gate * 100, 4)) / 100


def _signed(change: float) -> str:
    return f"{change:+.1f}%".replace("-", "\N{MINUS SIGN}")


RULES: dict[str, Rule] = {
    "turning_up": Rule(
        "turning",
        "Turning up",
        f"The Longs-out price fell {-TURN_UP_30D}% or more in 30 days"
        f" and rose {TURN_UP_7D}% or more in 7.",
        _turning_up,
        LONGS_OUT,
    ),
    "turning_down": Rule(
        "turning",
        "Turning down",
        f"The Longs-out price rose {TURN_DOWN_30D}% or more in 30 days"
        f" and fell {-TURN_DOWN_7D}% or more in 7.",
        _turning_down,
        LONGS_OUT,
    ),
    "flow_turning": Rule(
        "turning",
        "Flow turning",
        f"The Flow rank got better by {FLOW_RANK_PLACES} places or more in 24 hours.",
        _flow_turning,
        ("flow_rank",),
    ),
    "gate_opening": Rule(
        "turning",
        "Gate opening",
        f"The Gate multiplier rose {GATE_RISE} or more in 24 hours.",
        _gate_opening,
        ("gate_multiplier",),
    ),
    "gamma_diverted": Rule(
        "red",
        "Gamma diverted",
        "Part of the emission buys other subnets' Gamma.",
        _flag("gamma_diverted"),
        ("gamma_diverted",),
    ),
    "emission_burn_high": Rule(
        "red",
        "Emission burn high",
        f"Over {EMISSION_BURN_ABOVE:.0%} of the emission is burned or recycled,"
        " miner burn included.",
        _flag("emission_burn_high"),
        ("emission_burn_high",),
    ),
    "emission_off": Rule(
        "red",
        "Emission off",
        "The subnet gets no TAO emission.",
        _flag("emission_off"),
        ("emission_off",),
    ),
    "transfers_off": Rule(
        "red",
        "Transfers off",
        "Holders cannot transfer the alpha.",
        _flag("transfers_off"),
        ("transfers_off",),
    ),
    "contested": Rule(
        "red",
        "Contested",
        "The hotkey with the most Conviction is not the owner's.",
        _flag("contested"),
        ("contested",),
    ),
    "shorts_at_cap": Rule(
        "red",
        "Shorts at the cap",
        f"Open shorts use {SHORT_CAP_USED}% or more of the Lending cap.",
        _shorts_at_the_cap,
        ("short_cap_used",),
    ),
    "held_by_longs": Rule(
        "red",
        "Held up by longs",
        f"The Long-held premium is {LONG_HELD_PREMIUM}% or more.",
        _held_up_by_longs,
        ("long_held_premium",),
    ),
    "near_deregistration": Rule(
        "red",
        "Near deregistration",
        f"The Prune rank is {PRUNE_RANK} or lower.",
        _near_deregistration,
        ("prune_rank",),
    ),
    "gate_fell": Rule(
        "red",
        f"Gate fell below {GATE_FLOOR}",
        f"The Gate multiplier was {GATE_FLOOR} or more 24 hours ago and is lower now.",
        _gate_fell,
        ("gate_multiplier",),
    ),
    "owner_sold": Rule(
        "red",
        "Owner sold",
        f"Alpha worth {OWNER_SOLD_SHARE}% of the pool or more left the owner's coldkey in 24 hours,"
        " and the pool took in at least half of it."
        f" It holds for {OWNER_SOLD_DAYS} days.",
        _owner_sold,
        ("owner_alpha", "pool_alpha"),
    ),
}


def evaluate(values: Values, days_old: float) -> list[Signal]:
    """What fires for a subnet, in the order of `RULES`."""
    return [
        Signal(rule.kind, name, rule.label, rule.rule, detail or None)
        for name, rule in RULES.items()
        if rule.kind == "red" or days_old >= TURNING_FROM_DAYS
        if (detail := rule.fires(values)) is not None
    ]


def held_outflows(db: sqlite3.Connection, taken: Pass) -> dict[Identity, list[Outflow]]:
    """The Owner outflows of each subnet in the days that Owner sold holds for."""
    held_from = taken.time_ms - OWNER_SOLD_DAYS * DAY_MS
    # A day more, for an outflow that began before.
    found = outflows.read(db, taken, held_from - DAY_MS)
    return {
        identity: [one for one in recent if one.time_ms >= held_from]
        for identity, recent in found.items()
    }


def add_signals(db: sqlite3.Connection, taken: Pass) -> None:
    """Add what fired to each subnet of a live pass that is stored with its window figures."""
    recent = held_outflows(db, taken)
    start = store.block_near(db, taken.time_ms - DAY_MS, REACH_MS)
    before = {name: store.values_in(db, name, start) for name in DAY_AGO}
    for subnet in taken.subnets:
        day_ago = {name: values.get(subnet.identity) for name, values in before.items()}
        days_old = (taken.block - subnet.registered_at) / BLOCKS_PER_DAY
        values = Values(subnet, day_ago, recent.get(subnet.identity, []))
        subnet.signals.extend(evaluate(values, days_old))
