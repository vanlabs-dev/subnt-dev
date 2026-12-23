from dataclasses import dataclass
from typing import Literal, get_args

Status = Literal["blank", "stale", "mismatch", "unreviewed", "break", "ok"]

# Figures that are one chain reading as it stands, under the same name in the registry. The charts
# show these.
READ_FIGURES = ("pool_tao", "alpha_price")

# A Subnet's netuid and registration block.
Identity = tuple[int, int]

# How a pass was read: at its slot, or later from an archive node.
Origin = Literal["live", "backfilled"]

HOUR_MS = 60 * 60 * 1000
DAY_MS = 24 * HOUR_MS

# A figure carries the first of these that applies to it.
PRECEDENCE: tuple[Status, ...] = get_args(Status)


@dataclass(frozen=True)
class Figure:
    # The exact chain integer (rao) for a chain reading, a percentage for a window figure, or
    # None when blank.
    value: int | float | None
    status: Status
    reason: str | None = None


@dataclass(frozen=True)
class Subnet:
    """One registration of a netuid. Both numbers together are its identity."""

    netuid: int
    registered_at: int
    name: str | None
    figures: dict[str, Figure]

    @property
    def identity(self) -> Identity:
        return self.netuid, self.registered_at


@dataclass(frozen=True)
class Pass:
    block: int
    block_hash: str
    time_ms: int
    spec: int
    commit: str
    origin: Origin
    subnets: list[Subnet]
