from dataclasses import dataclass
from typing import Literal

Status = Literal["blank", "stale", "mismatch", "unreviewed", "break", "ok"]


@dataclass(frozen=True)
class Figure:
    # The exact chain integer (rao), or None when blank.
    value: int | None
    status: Status
    reason: str | None = None


@dataclass(frozen=True)
class Subnet:
    """One registration of a netuid. Both numbers together are its identity."""

    netuid: int
    registered_at: int
    name: str | None
    figures: dict[str, Figure]


@dataclass(frozen=True)
class Pass:
    block: int
    block_hash: str
    time_ms: int
    spec: int
    commit: str
    subnets: list[Subnet]
