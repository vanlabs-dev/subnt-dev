"""Every chain read. A pass makes the reads in READS, and reads EVENTS at each new block."""

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Literal

from collector import leverage, pressure


@dataclass(frozen=True)
class Read:
    # A `subnet_view` is a view that takes a netuid, so it costs one call for each subnet. An
    # `owner_view` takes the coldkeys of subnet owners and gives what each has on its own subnet.
    # `king_map` is a map too large to read whole, read at the hotkeys that lead in Conviction.
    kind: Literal["value", "map", "view", "subnet_view", "owner_view", "king_map"]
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
    # A value that the chain holds no key for until someone sets it. Until then the runtime uses the
    # default in its metadata, and so does a pass. Without this, a missing key is a failure.
    can_be_unset: bool = False


FIXED_ONE = 2**32


def _fixed(rows: dict[int, dict[str, int]]) -> dict[int, float]:
    """Fixed-point numbers with 32 bits after the point."""
    return {netuid: row["bits"] / FIXED_ONE for netuid, row in rows.items()}


# The first specs with the lending pallet, the pool tax and the flow gate.
LENDING = 506
POOL_TAX = 508
FLOW_GATE = 509

READS: dict[str, Read] = {
    "time_ms": Read("value", "Timestamp", "Now"),
    "added": Read("map", "SubtensorModule", "NetworksAdded"),
    "registered_at": Read("map", "SubtensorModule", "NetworkRegisteredAt"),
    "identities": Read(
        "map",
        "SubtensorModule",
        "SubnetIdentitiesV3",
        lambda rows: {
            netuid: (identity["subnet_name"], identity["logo_url"])
            for netuid, identity in rows.items()
        },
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
    # A subnet with either switch off gets no emission.
    "registration_on": Read("map", "SubtensorModule", "NetworkRegistrationAllowed"),
    "alpha_on": Read("map", "SubtensorModule", "SubtokenEnabled"),
    # The TAO the chain spent on each subnet's alpha in this block.
    "chain_buy": Read("map", "SubtensorModule", "SubnetExcessTao"),
    # Sell supply. The weights are burn, recycle, owner, validator and miner.
    "alpha_emission": Read("map", "SubtensorModule", "SubnetAlphaOutEmission", live_only=True),
    "emission_weights": Read("map", "SubtensorModule", "SubnetEmissionWeights", live_only=True),
    "gamma_shares": Read("map", "SubtensorModule", "SubnetGammaEmission", live_only=True),
    "miner_burned": Read("map", "SubtensorModule", "MinerBurned", _fixed, live_only=True),
    "owner_auto_lock": Read("map", "SubtensorModule", "OwnerCutAutoLockEnabled", live_only=True),
    # Depth.
    "swap_fee": Read("map", "Swap", "FeeRate", live_only=True),
    "default_swap_fee": Read(
        "value", "Swap", "DefaultFeeRateStore", live_only=True, can_be_unset=True
    ),
    # Deregistration.
    "slow_price": Read("map", "SubtensorModule", "SubnetMovingPrice", _fixed, live_only=True),
    "immunity_blocks": Read("value", "SubtensorModule", "NetworkImmunityPeriod", live_only=True),
    # Locks. The two lock maps hold a hotkey, which is dropped here.
    "lasting_locks": Read(
        "map", "SubtensorModule", "HotkeyLock", pressure.parse_locks, live_only=True
    ),
    "decaying_locks": Read(
        "map", "SubtensorModule", "DecayingHotkeyLock", pressure.parse_locks, live_only=True
    ),
    "unlock_blocks": Read(
        "value", "SubtensorModule", "UnlockRate", live_only=True, can_be_unset=True
    ),
    "alpha_out": Read("map", "SubtensorModule", "SubnetAlphaOut", live_only=True),
    "protocol_alpha": Read("map", "SubtensorModule", "SubnetProtocolAlpha", live_only=True),
    "alpha_burned": Read("map", "AlphaAssets", "AlphaBurned", live_only=True),
    # Liquidation ratio. Alpha that is minted and not stake yet, by who it is for.
    "pending_server": Read("map", "SubtensorModule", "PendingServerEmission", live_only=True),
    "pending_validator": Read("map", "SubtensorModule", "PendingValidatorEmission", live_only=True),
    "pending_root": Read("map", "SubtensorModule", "PendingRootAlphaDivs", live_only=True),
    "pending_owner": Read("map", "SubtensorModule", "PendingOwnerCut", live_only=True),
    "pending_gamma": Read("map", "SubtensorModule", "PendingGammaEmission", live_only=True),
    # The pool's alpha has a share in a subnet that was registered after this block.
    "refund_from": Read("value", "SubtensorModule", "TaoInRefundDeploymentBlock", live_only=True),
    # The owners' coldkeys are used to read the two below, and are never stored or shown.
    "owners": Read("map", "SubtensorModule", "SubnetOwner"),
    "owner_stake": Read("owner_view", "StakeInfoRuntimeApi", "get_stake_availability_for_coldkeys"),
    # By coldkey and netuid.
    "lock_decays": Read("map", "SubtensorModule", "DecayingLock", live_only=True),
    # The switches of a subnet, for its flags.
    "emission_on": Read("map", "SubtensorModule", "SubnetEmissionEnabled", live_only=True),
    "transfers_on": Read("map", "SubtensorModule", "TransferToggle", live_only=True),
    "consensus": Read("map", "SubtensorModule", "SubnetEpochConsensus", live_only=True),
    # The hotkey with the most Conviction on each subnet, and the coldkey that owns it. Neither is
    # ever stored or shown.
    "king": Read(
        "subnet_view",
        "StakeInfoRuntimeApi",
        "get_most_convicted_hotkey_on_subnet",
        live_only=True,
    ),
    "king_owners": Read("king_map", "SubtensorModule", "Owner", live_only=True),
    "short_params": Read("view", "LendingRuntimeApi", "params", live_only=True),
    "long_params": Read("view", "LendingRuntimeApi", "long_params", live_only=True),
    # How the next short is funded, `Lift` or `Mint`. The view of the short cap depends on it.
    "short_funding": Read("value", "Lending", "ShortFunding", live_only=True),
    "lending_market": Read("subnet_view", "LendingRuntimeApi", "market_v2", live_only=True),
}

EVENTS = Read("value", "System", "Events")

# The SubtensorModule events of Gamma that are stored, with the fields that are kept. events.py also
# keeps what an owner did with its alpha, and each Buying long or short. All others are dropped.
STORED_EVENTS = {
    "GammaMinted": ("netuid", "tao"),
    "GammaEmissionMinted": ("netuid", "target", "tao"),
}

# The Lending events that open or close a Buying long or a short, each with the field that holds the
# TAO it moved. For a short that is only a part: see SHORT_LIFTS.
LEVERAGE_EVENTS = {
    "BuyLongOpened": ("long_opened", "lifted_tao"),
    "BuyLongClosed": ("long_closed", "lifted_tao"),
    "BuyLongDefaulted": ("long_closed", "lifted_tao"),
    "BuyLongExpired": ("long_closed", "lifted_tao"),
    "PositionOpened": ("short_opened", "proceeds"),
    "PositionClosed": ("short_closed", "cost"),
    "ShortDefaulted": ("short_closed", "tao_spent"),
    "ShortExpired": ("short_closed", "tao_spent"),
}

# The TAO that a short lifts out of the pool is in an event of its own, beside the one above. The
# size of a short is the two together, as in Open shorts.
SHORT_LIFTS = {"ShortLifted": "short_opened", "ShortLiftReturned": "short_closed"}

# Every event that events.py uses, by its pallet. events.py sees the fields of no other.
USED_EVENTS: dict[str, tuple[str, ...]] = {
    "SubtensorModule": (
        *STORED_EVENTS,
        "StakeAdded",
        "StakeRemoved",
        "AlphaBurned",
        "AlphaRecycled",
        "SubnetOwnerChanged",
        "ColdkeySwapped",
    ),
    "Lending": (*LEVERAGE_EVENTS, *SHORT_LIFTS),
}
# The reads that size a Buying long or a short. An event is stored with what they gave.
SIZED_BY = ("alpha_price", "pool_tao")
