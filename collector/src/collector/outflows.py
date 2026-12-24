"""The Owner outflows of a subnet, from what its owner and its Pool held at each stored pass."""

import sqlite3
from dataclasses import dataclass
from itertools import pairwise
from typing import NamedTuple

from collector import store
from collector.model import DAY_MS, Identity, Pass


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


def find(held: list[Holding], changed: list[range]) -> list[Outflow]:
    """The outflow of the 24 hours from each pass, oldest first. Passes without one have none.

    `changed` holds the blocks where the subnet got another owner, or could have. The holdings of
    two owners do not compare.
    """
    falls = [
        (at, before.owner - after.owner)
        for at, (before, after) in enumerate(pairwise(held))
        if after.owner < before.owner
        and not any(
            # `before.block` itself is part of what was held before.
            max(blocks.start, before.block + 1) < min(blocks.stop, after.block + 1)
            for blocks in changed
        )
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


def read(db: sqlite3.Connection, taken: Pass, since_ms: int) -> dict[Identity, list[Outflow]]:
    """Each subnet's outflows from a time on, up to and with a pass that is stored."""
    held = store.holdings(db, taken.block, since_ms)
    changed = store.owner_changes(db)
    # An owner change in a block whose events were not read is not known.
    unread = store.unread_blocks(db)
    return {
        identity: find([Holding(*row) for row in passes], [*changed.get(identity[0], []), *unread])
        for identity, passes in held.items()
    }
