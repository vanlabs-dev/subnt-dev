from dataclasses import dataclass, field
from typing import Literal, NamedTuple, get_args

Status = Literal["blank", "stale", "mismatch", "unreviewed", "break", "ok"]

# Figures that are one chain reading as it stands, under the same name in the registry.
READ_FIGURES = ("pool_tao", "alpha_price")

# The figures with a chart. Each is a whole number of rao.
CHARTED = (*READ_FIGURES, "owner_alpha")

# Figures of the whole network that are one chain reading, under the same name in the registry.
NETWORK_READS = ("tao_usd", "subnet_limit", "pool_tax_bps")

# Stored for the window figures of later passes. The pass JSON leaves these out.
INPUTS = ("emission_counter", "short_lift", "chain_buy", "pool_tax_bps")

# A Subnet's netuid and registration block.
Identity = tuple[int, int]

# How a pass was read: at its slot, or later from an archive node.
Origin = Literal["live", "backfilled"]

HOUR_MS = 60 * 60 * 1000
DAY_MS = 24 * HOUR_MS
BLOCKS_PER_DAY = 7200

# Hundredths of a percent in a whole.
BPS = 10_000
# Rao in one TAO, and in one alpha.
RAO = 10**9
# The weights of a pool are parts of this.
WEIGHT_ONE = 10**18

ROOT_NETUID = 0

# A figure carries the first of these that applies to it.
PRECEDENCE: tuple[Status, ...] = get_args(Status)


@dataclass(frozen=True)
class Figure:
    # The exact chain integer, such as rao, for a chain reading, a percentage for a window
    # figure, or None when blank.
    value: int | float | None
    status: Status
    reason: str | None = None


SignalKind = Literal["turning", "red"]


@dataclass(frozen=True)
class Signal:
    """A Turning point or a Red signal that fired, with its published rule."""

    kind: SignalKind
    name: str
    label: str
    rule: str
    # The figures that made it fire, in words. None for a flag.
    detail: str | None


@dataclass(frozen=True)
class Subnet:
    """One registration of a netuid. Both numbers together are its identity."""

    netuid: int
    registered_at: int
    name: str | None
    figures: dict[str, Figure]
    signals: list[Signal] = field(default_factory=list)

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
    # The Network band's figures.
    network: dict[str, Figure]
    subnets: list[Subnet]


class Event(NamedTuple):
    # Its place among all the events of its block.
    position: int
    name: str
    netuid: int
    # The subnet whose Gamma an emission bought. None for a mint by a user.
    target: int | None
    tao: int


# The stored events of each block that was read. Most blocks have none.
BlockEvents = dict[int, list[Event]]


class Gap(NamedTuple):
    kind: Literal["passes", "events"]
    # Slots in ms for passes, block numbers for events. Both ends are missing.
    first: int
    last: int
    found_ms: int
    alerted: bool
