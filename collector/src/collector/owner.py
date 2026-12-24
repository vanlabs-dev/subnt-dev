"""What a subnet's owner holds on its own subnet, and what a sale of it would do to the price.

The formulas are from docs/research/owner-conviction.md on branch research/owner-conviction.
The owner's coldkey is used here to find its holdings. It is never stored or shown.
"""

import sqlite3
from collections.abc import Callable
from dataclasses import dataclass
from itertools import pairwise
from typing import Any, NamedTuple

from collector import store
from collector.model import DAY_MS, WEIGHT_ONE, Identity, Pass
from collector.pressure import SHARE_ONE, freed
from collector.readings import Blank, SubnetReadings


def exit_drop(pool_alpha: int, tao_weight: float, sold: int) -> float:
    """How far the price falls when this much alpha is sold into the pool, in percent."""
    return (1 - (pool_alpha / (pool_alpha + sold)) ** (1 / tao_weight)) * 100


def _pool_alpha(subnet: SubnetReadings) -> int:
    if not subnet["pool_alpha"]:
        raise Blank("The pool is empty.")
    return subnet["pool_alpha"]


def _of_pool(subnet: SubnetReadings, part: str) -> float:
    return subnet["owner_stake"][part] / _pool_alpha(subnet) * 100


def exit_drop_now(subnet: SubnetReadings) -> float:
    free = subnet["owner_stake"]["available"]
    return exit_drop(_pool_alpha(subnet), subnet["tao_weight"] / WEIGHT_ONE, free)


def _locked_share(subnet: SubnetReadings) -> float:
    stake = subnet["owner_stake"]
    if not stake["total"]:
        raise Blank("The owner holds no alpha on its own subnet.")
    return stake["locked"] / stake["total"] * 100


def _lock_decays(subnet: SubnetReadings) -> bool:
    # The chain has a key only while a lock is perpetual.
    return subnet.readings.whole("lock_decays").get((subnet["owners"], subnet.netuid), True)


def _lock_is_perpetual(subnet: SubnetReadings) -> int:
    if not subnet["owner_stake"]["locked"]:
        raise Blank("None of the owner's alpha is locked.")
    return int(not _lock_decays(subnet))


def _unlock(subnet: SubnetReadings, days: int) -> float:
    """What the lock's decay frees in this many days, in percent of the pool."""
    if not _lock_decays(subnet):
        return 0
    return _of_pool(subnet, "locked") * freed(days, subnet.readings.whole("unlock_blocks"))


def _holds_long(subnet: SubnetReadings) -> int:
    return int(any(long.holder == subnet["owners"] for long in subnet.rows("buying_longs")))


# Every pass has these. They are in rao.
FORMULAS: dict[str, Callable[[SubnetReadings], float]] = {
    "owner_alpha": lambda subnet: subnet["owner_stake"]["total"],
    # For an Owner outflow at a later pass.
    "pool_alpha": lambda subnet: subnet["pool_alpha"],
}

# In percent, and a yes or no is 1 or 0.
LIVE_FORMULAS: dict[str, Callable[[SubnetReadings], float]] = {
    "owner_exit_drop": exit_drop_now,
    "owner_locked_share": _locked_share,
    "owner_free": lambda subnet: _of_pool(subnet, "available"),
    "owner_locked": lambda subnet: _of_pool(subnet, "locked"),
    "owner_lock_perpetual": _lock_is_perpetual,
    "owner_auto_lock": lambda subnet: int(subnet.or_absent("owner_auto_lock", False)),
    "owner_unlock_7d": lambda subnet: _unlock(subnet, 7),
    "owner_unlock_30d": lambda subnet: _unlock(subnet, 30),
    "owner_holds_long": _holds_long,
    # For the Change list.
    "owner_share": lambda subnet: subnet["emission_weights"][2] / SHARE_ONE * 100,
    "owner_locked_alpha": lambda subnet: subnet["owner_stake"]["locked"],
}

# For the Change list.
NETWORK: dict[str, tuple[str, Callable[[Any], float]]] = {
    "unlock_blocks": ("unlock_blocks", lambda blocks: blocks),
}


@dataclass(frozen=True)
class Outflow:
    """An Owner outflow: the alpha that left the owner's coldkey in 24 hours."""

    # In percent of the Pool's alpha before it.
    pool_share: float
    # True when the Pool took in at least half of it the same day, so it was sold.
    reached_pool: bool
    # When most of it left.
    time_ms: int
    # The pass before it, and the pass that saw the last of it.
    after_block: int
    last_block: int


class Holding(NamedTuple):
    """What an owner and the Pool held at a pass, in rao."""

    block: int
    time_ms: int
    owner: int
    pool: int


def outflows(held: list[Holding], changed: list[int]) -> list[Outflow]:
    """The outflow of the 24 hours from each pass, oldest first. Passes without one have none.

    `changed` holds the blocks where the subnet got another owner. The holdings of two owners do not
    compare.
    """
    falls = [
        (at, before.owner - after.owner)
        for at, (before, after) in enumerate(pairwise(held))
        if after.owner < before.owner
        and not any(before.block < block <= after.block for block in changed)
    ]
    found = []
    for at, _ in falls:
        start = held[at]
        day = [one for one in held[at + 1 :] if one.time_ms <= start.time_ms + DAY_MS]
        # A gap between two passes can be longer than a day.
        last = max(at + len(day), at + 1)
        parts = [(alpha, held[n + 1]) for n, alpha in falls if at <= n < last]
        alpha = sum(alpha for alpha, _ in parts)
        if not start.pool:
            continue
        rise = max(one.pool for one in held[at + 1 : last + 1]) - start.pool
        found.append(
            Outflow(
                alpha / start.pool * 100,
                rise >= alpha / 2,
                max(parts, key=lambda part: part[0])[1].time_ms,
                start.block,
                parts[-1][1].block,
            )
        )
    return found


def read_outflows(
    db: sqlite3.Connection, taken: Pass, since_ms: int
) -> dict[Identity, list[Outflow]]:
    """Each subnet's outflows from a time on, up to and with a pass that is stored."""
    held = store.holdings(db, taken.block, since_ms)
    changed = store.owner_changes(db)
    return {
        identity: outflows([Holding(*row) for row in passes], changed.get(identity[0], []))
        for identity, passes in held.items()
    }
