"""Every chain read. A pass makes the reads in READS, and reads EVENTS at each new block."""

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Literal

from collector import leverage


@dataclass(frozen=True)
class Read:
    # A `subnet_view` is a view that takes a netuid, so it costs one call for each subnet.
    kind: Literal["value", "map", "view", "subnet_view"]
    # Pallet and storage item, or runtime API and method.
    container: str
    item: str
    # Turns the decoded chain value into the form a pass uses. It must raise on a missing field.
    parse: Callable[[Any], Any] = lambda value: value
    # The first spec that has the item. Before it there was nothing to read, which is `before` here.
    since: int = 0
    before: Any = None
    # Read in a live pass only. An archive answers one batch a second, so a backfill of hundreds of
    # passes has no time for it.
    live_only: bool = False


# The first specs with the lending pallet, the pool tax and the flow gate.
LENDING = 506
POOL_TAX = 508
FLOW_GATE = 509

READS: dict[str, Read] = {
    "time_ms": Read("value", "Timestamp", "Now"),
    "added": Read("map", "SubtensorModule", "NetworksAdded"),
    "registered_at": Read("map", "SubtensorModule", "NetworkRegisteredAt"),
    "names": Read(
        "map",
        "SubtensorModule",
        "SubnetIdentitiesV3",
        lambda rows: {netuid: identity["subnet_name"] for netuid, identity in rows.items()},
    ),
    # The state also holds `accepted`, which rises toward the feed by a small step each block.
    "tao_usd": Read("value", "SubtensorModule", "TaoUsdPrice", lambda state: state["feed"]),
    "subnet_limit": Read("value", "SubtensorModule", "SubnetLimit"),
    "pool_tao": Read("map", "SubtensorModule", "SubnetTAO"),
    "alpha_price": Read(
        "view",
        "SwapRuntimeApi",
        "current_alpha_price_all",
        lambda rows: {row["netuid"]: row["price"] for row in rows},
    ),
    "pool_alpha": Read("map", "SubtensorModule", "SubnetAlphaIn"),
    # The weight of TAO in the pool, times 10^18.
    "tao_weight": Read(
        "map",
        "Swap",
        "SwapBalancer",
        lambda rows: {netuid: balancer["quote"] for netuid, balancer in rows.items()},
    ),
    "buying_longs": Read(
        "map", "Lending", "BuyLongPositions", leverage.parse_longs, since=LENDING, before={}
    ),
    "shorts": Read("map", "Lending", "Positions", leverage.parse_shorts, since=LENDING, before={}),
    # The TAO that emission has put in each pool since the counter began, with lending.
    "emission_counter": Read(
        "map", "SubtensorModule", "SubnetCumulativeTaoEmission", since=LENDING, before={}
    ),
    # Hundredths of a percent a year. Before it there was no tax.
    "pool_tax_bps": Read(
        "value", "SubtensorModule", "PoolLiquidityTaxBps", since=POOL_TAX, before=0
    ),
    "emission_gates": Read(
        "view",
        "SubnetInfoRuntimeApi",
        "get_all_emission_gate_info",
        lambda rows: {row["netuid"]: row for row in rows},
        since=FLOW_GATE,
        before={},
    ),
    "flow_params": Read("view", "SubnetInfoRuntimeApi", "get_flow_params", live_only=True),
    "short_params": Read("view", "LendingRuntimeApi", "params", live_only=True),
    "long_params": Read("view", "LendingRuntimeApi", "long_params", live_only=True),
    # How the next short is funded, `Lift` or `Mint`. The view of the short cap depends on it.
    "short_funding": Read("value", "Lending", "ShortFunding", live_only=True),
    "lending_market": Read("subnet_view", "LendingRuntimeApi", "market_v2", live_only=True),
}

EVENTS = Read("value", "System", "Events")

# The SubtensorModule events that are stored, with the fields that are kept. All others are dropped.
STORED_EVENTS = {
    "GammaMinted": ("netuid", "tao"),
    "GammaEmissionMinted": ("netuid", "target", "tao"),
}
