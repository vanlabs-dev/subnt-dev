from dataclasses import dataclass, field
from typing import Literal, NamedTuple, get_args

Status = Literal["blank", "stale", "mismatch", "unreviewed", "break", "ok"]

# Figures that are one chain reading as it stands, under the same name in the registry.
READ_FIGURES = ("pool_tao", "alpha_price")

# The figures with a chart. Each is a whole number of rao.
CHARTED = (*READ_FIGURES, "owner_alpha")

# Figures of the whole network that are one chain reading, under the same name in the registry.
NETWORK_READS = ("tao_usd", "subnet_limit", "pool_tax_bps")

# The figures that TaoStats is first for, each with what every pass works out from the chain.
CHAIN_BACKUPS = {
    "liquidation_ratio": "liquidation_ratio_chain",
    "revenue_30d": "revenue_30d_chain",
}

# Stored for what later passes work out from them. The pass JSON leaves these out.
INPUTS = (
    *CHAIN_BACKUPS.values(),
    "emission_counter",
    "short_lift",
    "chain_buy",
    "pool_tax_bps",
    # For the Change list.
    "pool_alpha",
    "owner_share",
    "owner_locked_alpha",
    "unlock_blocks",
    "longs_on",
    "flow_cut_rank",
    "flow_temperature",
    "flow_decay",
    "flow_maturity",
    "flow_burn_bonus",
    "flow_lock_bonus",
)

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


# The reason on a figure that the chain gives in place of TaoStats. Its status is ok.
ESTIMATE = "This is a chain estimate. TaoStats has no value from the last 24 hours."


def with_estimate(old: str | None, new: str) -> str:
    """The reason of a new mark, which still says that the figure is an estimate."""
    return f"{ESTIMATE} {new}" if old and old.startswith(ESTIMATE) else new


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
    # Empty when the subnet has none. None when its read failed.
    logo_url: str | None = None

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


class Payment(NamedTuple):
    """TAO paid for Gamma, in rao, by the subnet whose alpha it burned.

    From TaoStats it is all of a day, and `block` is the first of that day with any activity.
    """

    netuid: int
    block: int
    tao: int


class OwnerEvent(NamedTuple):
    """What an owner did with its alpha on its own subnet, without who the owner is."""

    block: int
    position: int
    netuid: int
    kind: Literal["sale", "transfer", "collateral", "burn", "changed"]
    # In rao. It is 0 for a change of owner.
    alpha: int


class LeverageEvent(NamedTuple):
    """A Buying long or a short that opened or closed."""

    block: int
    position: int
    netuid: int
    kind: Literal["long_opened", "long_closed", "short_opened", "short_closed"]
    # In percent: its size in the Pool before the block, and the price move in the block.
    pool_share: float
    price_change: float


# The stored events of each block that was read. Most blocks have none.
BlockEvents = dict[int, list[Event | OwnerEvent | LeverageEvent]]


class Conflict(NamedTuple):
    """An input that TaoStats and the chain disagree on. Both numbers are 0 for the network."""

    input: str
    netuid: int
    registered_at: int
    chain_value: int | float | str
    taostats_value: int | float | str


class Gap(NamedTuple):
    kind: Literal["passes", "events"]
    # Slots in ms for passes, block numbers for events. Both ends are missing.
    first: int
    last: int
    found_ms: int
    alerted: bool
