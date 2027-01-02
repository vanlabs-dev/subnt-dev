"""The Change log: what changed on each subnet since the pass of about 24 hours ago.

The rules are those of the v1 spec, https://github.com/vanlabs-dev/subnt-dev/issues/39.
"""

import sqlite3
from collections import Counter
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from collector import outflows, store
from collector.flags import FLAGS
from collector.model import BLOCKS_PER_DAY, DAY_MS, Identity, Pass, Subnet
from collector.pressure import freed
from collector.signals import RULES, is_owner_sold
from collector.windows import REACH_MS

OUTFLOW_SHARE = 2
LEVERAGE_SHARE = 1
# Locked alpha that is this much below what decay leaves did not go by decay alone, in percent.
LOCK_SLACK = 1
# How far back the Network figures look for the last Parameter change.
PARAMETER_DAYS = 90
OWNER_FIGURES = ("owner_share", "owner_locked_alpha", "owner_lock_perpetual", "owner_auto_lock")

# The order of the list. Parameter changes come with the leverage moves.
FIRST, LEVERAGE, REST = range(3)

FLAG_LABELS = {
    "owner_share_high": "Owner share high",
    "owner_free_alpha_high": "Owner free alpha high",
    "registration_off": "Registration off",
    "null_consensus": "Null consensus",
    "new_subnet": "New subnet",
} | {name: rule.label for name, rule in RULES.items() if name in FLAGS}

OUTFLOWS = {
    "sale": "Owner sale",
    "transfer": "Owner transfer",
    "collateral": "Owner opened a Buying long",
    "burn": "Owner burn",
    None: "Owner outflow",
}

LEVERAGE_LABELS = {
    "long_opened": "Buying long opened",
    "long_closed": "Buying long closed",
    "short_opened": "Short opened",
    "short_closed": "Short closed",
}


@dataclass(frozen=True)
class Change:
    order: int
    label: str
    detail: str | None = None
    # Set for a Red signal that was not there a day ago.
    red: bool = False


@dataclass(frozen=True)
class ParameterChange:
    label: str
    old: str
    new: str
    time_ms: int


@dataclass(frozen=True)
class ChangeList:
    # The time of the pass that this one is compared with. None when there is none.
    since_ms: int | None = None
    subnets: dict[Identity, list[Change]] = field(default_factory=dict)
    parameters: list[ParameterChange] = field(default_factory=list)
    last_parameter: ParameterChange | None = None


def _percent(value: float) -> str:
    return f"{value:g}%"


def _switch(value: float) -> str:
    return "on" if value else "off"


def _blocks(value: float) -> str:
    return f"{value:,.0f} blocks"


# The chain settings the Screener depends on, by the name of their network figure.
PARAMETERS: dict[str, tuple[str, Callable[[Any], str]]] = {
    "short_cap": ("Short cap", _percent),
    "long_cap": ("Long cap", _percent),
    "shorts_on": ("Shorts", _switch),
    "longs_on": ("Plain longs", _switch),
    "buying_longs_on": ("Buying longs", _switch),
    "flow_gate_on": ("Flow gate", _switch),
    "flow_cut_rank": ("Flow cut rank", lambda value: f"{value:g}"),
    "flow_temperature": ("Flow temperature", lambda value: f"{value:g}"),
    "flow_decay": ("Flow decay", _blocks),
    "flow_maturity": ("Flow maturity", _blocks),
    "flow_burn_bonus": ("Flow burn bonus", _percent),
    "flow_lock_bonus": ("Flow lock bonus", _percent),
    "pool_tax_bps": ("Pool tax", lambda value: _percent(value / 100)),
}


def read(db: sqlite3.Connection, taken: Pass) -> ChangeList:
    """The Change log of a live pass that is stored."""
    parameters = _parameter_changes(db, taken)
    last = parameters[0] if parameters else None
    start = store.block_near(db, taken.time_ms - DAY_MS, REACH_MS)
    if start is None:
        return ChangeList(last_parameter=last)
    since_ms = store.time_of(db, start)
    before = _Before(db, start, tuple(FLAGS))
    by_owner = owner_changes(db, taken, start)
    leverage = store.leverage_events(db, start)
    subnets = {}
    for subnet in taken.subnets:
        if subnet.identity not in by_owner:
            subnets[subnet.identity] = [Change(REST, "Registered")]
            continue
        found = [
            *by_owner[subnet.identity],
            *_flags(subnet, before),
            *_leverage(leverage.get(subnet.netuid, [])),
            *_renamed(subnet, before),
        ]
        subnets[subnet.identity] = sorted(found, key=lambda change: change.order)
    recent = [change for change in parameters if change.time_ms > since_ms]
    return ChangeList(since_ms, subnets, recent, last)


def owner_changes(db: sqlite3.Connection, taken: Pass, start: int) -> dict[Identity, list[Change]]:
    """What the owner of each subnet did since the pass at block `start`.

    A subnet that was not in that pass is new, and has no entry.
    """
    before = _Before(db, start, OWNER_FIGURES)
    found_outflows = outflows.read(db, taken, store.time_of(db, start))
    owner_events = store.owner_events(db, start)
    # An owner change in one of these is not known.
    unread = any(blocks.stop > start for blocks in store.unread_blocks(db))
    days = (taken.block - start) / BLOCKS_PER_DAY
    unlock_blocks = taken.network["unlock_blocks"].value
    found = {}
    for subnet in taken.subnets:
        if subnet.identity in before.names:
            events = owner_events.get(subnet.netuid, [])
            found[subnet.identity] = [
                *_owner_changes(subnet, before, events, unread, days, unlock_blocks),
                *_outflow(found_outflows.get(subnet.identity, []), events),
            ]
    return found


class _Before:
    """The pass of about a day ago."""

    def __init__(self, db: sqlite3.Connection, block: int, figures: tuple[str, ...]) -> None:
        self.names = store.names_in(db, block)
        self._values = {name: store.values_in(db, name, block) for name in figures}

    def pair(self, subnet: Subnet, name: str) -> tuple[Any, Any] | None:
        """A figure then and now. None when either is blank."""
        then, now = self._values[name].get(subnet.identity), subnet.figures[name].value
        return None if then is None or now is None else (then, now)


def _owner_changes(
    subnet: Subnet,
    before: _Before,
    events: list,
    unread: bool,
    days: float,
    unlock_blocks: float | None,
) -> list[Change]:
    found = []
    changed = any(event.kind == "changed" for event in events)
    if changed:
        found.append(Change(FIRST, "Owner changed"))
    share = before.pair(subnet, "owner_share")
    if share and round(share[1] - share[0], 2) > 0:
        found.append(
            Change(FIRST, "Owner share rose", f"{share[0]:.1f}% to {share[1]:.1f}% of emission")
        )
    if before.pair(subnet, "owner_auto_lock") == (1, 0):
        found.append(Change(FIRST, "Owner auto-lock switched off"))
    if changed or unread:
        return found  # The locks of two owners do not compare.
    lasting = before.pair(subnet, "owner_lock_perpetual")
    if lasting == (1, 0):
        found.append(Change(FIRST, "Owner lock now decays"))
    locked = before.pair(subnet, "owner_locked_alpha")
    if locked and locked[0] and unlock_blocks:
        left = 1 if lasting == (1, 1) else 1 - freed(days, unlock_blocks)
        fell = (1 - locked[1] / locked[0]) * 100
        if locked[1] < locked[0] * left * (1 - LOCK_SLACK / 100):
            found.append(Change(FIRST, "Owner lock fell", f"{fell:.1f}%, more than decay allows"))
    return found


def _outflow(found: list[outflows.Outflow], events: list) -> list[Change]:
    """The largest Owner outflow, with an entry for each kind that is large by itself.

    Its events tell what it was. Without them the Pool alone tells whether it was sold.
    """
    outflow = max(found, key=lambda one: one.pool_share, default=None)
    if outflow is None or round(outflow.pool_share, 6) < OUTFLOW_SHARE:
        return []
    alpha: Counter[str] = Counter()
    for event in events:
        if event.kind != "changed" and outflow.after_block < event.block <= outflow.last_block:
            alpha[event.kind] += event.alpha
    parts = {
        kind: outflow.pool_share * part / alpha.total()
        for kind, part in alpha.most_common()
        if part
    }
    large = {kind: share for kind, share in parts.items() if round(share, 6) >= OUTFLOW_SHARE}
    if not large:
        kind = "sale" if outflow.reached_pool and not parts else None
        large = {kind: outflow.pool_share}
    return [_outflow_entry(kind, share, outflow) for kind, share in large.items()]


def _outflow_entry(kind: str | None, share: float, outflow: outflows.Outflow) -> Change:
    detail = f"{share:.1f}% of the pool"
    label = OUTFLOWS[kind]
    if kind == "transfer" and outflow.reached_pool:
        detail += ", sold the same day"
    is_red = is_owner_sold(outflow) and kind in ("sale", "transfer")
    if is_red and kind == "sale":
        label = RULES["owner_sold"].label
    return Change(FIRST, label, detail, is_red)


def _flags(subnet: Subnet, before: _Before) -> list[Change]:
    found = []
    for name in FLAGS:
        pair = before.pair(subnet, name)
        if pair is None or pair[0] == pair[1]:
            continue
        is_red, is_set = name in RULES, bool(pair[1])
        label = f"{FLAG_LABELS[name]}: {'set' if is_set else 'cleared'}"
        found.append(Change(FIRST if is_red else REST, label, red=is_red and is_set))
    return found


def _leverage(events: list) -> list[Change]:
    large = [event for event in events if round(event.pool_share, 6) >= LEVERAGE_SHARE]
    return [
        Change(
            LEVERAGE,
            LEVERAGE_LABELS[event.kind],
            f"{event.pool_share:.1f}% of the pool,"
            f" price {_signed(event.price_change)} in its block",
        )
        for event in sorted(large, key=lambda event: event.pool_share, reverse=True)
    ]


def _renamed(subnet: Subnet, before: _Before) -> list[Change]:
    old = before.names[subnet.identity]
    # A name is also missing when its read failed.
    if None in (old, subnet.name) or old == subnet.name:
        return []
    return [Change(REST, "Renamed", f"{old} to {subnet.name}")]


def _parameter_changes(db: sqlite3.Connection, taken: Pass) -> list[ParameterChange]:
    """The Parameter changes of the last 90 days, newest first."""
    found = store.network_changes(db, tuple(PARAMETERS), taken.time_ms - PARAMETER_DAYS * DAY_MS)
    return [
        ParameterChange(label, show(old), show(new), time_ms)
        for name, time_ms, old, new in found
        for label, show in [PARAMETERS[name]]
    ]


def _signed(change: float) -> str:
    return f"{change:+.1f}%".replace("-", "\N{MINUS SIGN}")
