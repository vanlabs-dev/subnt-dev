"""Where Subtensor gives each read its meaning, and which figures come from each of those files.

A source is a file that writes the value for a live subnet, or that works out the view. These are
left out: code that only clears a value when a subnet ends, the storage declarations in each
pallet's lib.rs, and the wiring in runtime/src/lib.rs, which every upgrade edits.
"""

from typing import Any

from collector.collect import network_formulas, subnet_formulas
from collector.model import ROOT_NETUID
from collector.readings import Blank, Readings, SubnetReadings
from collector.registry import READS

SUBTENSOR = "pallets/subtensor/src/"
LENDING = "pallets/lending/src/"
SWAP = "pallets/swap/src/pallet/"

# Every upgrade can also change stored values by a migration.
MIGRATIONS = {
    SUBTENSOR: f"{SUBTENSOR}migrations/",
    LENDING: f"{LENDING}migrations.rs",
    SWAP: f"{SWAP}migrations/",
}


def _in(folder: str, *names: str) -> tuple[str, ...]:
    return tuple(f"{folder}{name}.rs" for name in names)


SUBNET = _in(SUBTENSOR, "subnets/subnet")
MISC = _in(SUBTENSOR, "utils/misc")
LOCK = _in(SUBTENSOR, "staking/lock")
COINBASE = _in(SUBTENSOR, "coinbase/run_coinbase")
GATES = _in(SUBTENSOR, "rpc_info/flow_info", "coinbase/subnet_emissions", "coinbase/credited_flow")
# The arithmetic that the pools and the stake shares use.
MATH = "primitives/safe-math/src/"
BALANCER = (*_in(SWAP, "impls", "balancer"), MATH)
FEES = _in(SWAP, "mod", "impls", "swap_step")
LENDING_VIEWS = _in(LENDING, "views", "params")
RESERVES = (
    *_in(SUBTENSOR, "staking/stake_utils", "staking/remove_stake", "staking/order_swap"),
    *_in(SUBTENSOR, "staking/claim_root", "staking/lending", "coinbase/pool_liquidity_tax"),
    *COINBASE,
    *SUBNET,
    *_in(LENDING, "pool"),
)

# By the names in READS. The block time comes from Substrate, not Subtensor.
SOURCES: dict[str, tuple[str, ...]] = {
    "time_ms": (),
    "added": SUBNET,
    "registered_at": SUBNET,
    "identities": _in(SUBTENSOR, "utils/identity"),
    "tao_usd": _in(SUBTENSOR, "subnets/tao_usd_price"),
    "subnet_limit": MISC,
    "pool_tao": RESERVES,
    "alpha_price": BALANCER,
    "pool_alpha": (*RESERVES, *_in(SUBTENSOR, "coinbase/alpha")),
    "tao_weight": BALANCER,
    "buying_longs": _in(LENDING, "buy_longs", "expiry", "hooks", "interest", "types"),
    "shorts": _in(LENDING, "positions", "expiry", "hooks", "interest", "types"),
    "emission_counter": _in(SUBTENSOR, "staking/basket_sell_cap"),
    "pool_tax_bps": _in(SUBTENSOR, "coinbase/pool_liquidity_tax"),
    "emission_gates": GATES,
    "flow_params": GATES,
    "registration_on": (*MISC, *GATES),
    "alpha_on": (*SUBNET, *GATES),
    "chain_buy": COINBASE,
    "alpha_emission": COINBASE,
    "emission_weights": (*_in(SUBTENSOR, "subnets/emission_weights"), *COINBASE),
    "gamma_shares": (*_in(SUBTENSOR, "subnets/gamma"), *COINBASE),
    "miner_burned": COINBASE,
    "owner_auto_lock": (*LOCK, *SUBNET),
    "swap_fee": FEES,
    "default_swap_fee": FEES,
    "slow_price": _in(SUBTENSOR, "staking/stake_utils", "coinbase/root"),
    "immunity_blocks": _in(SUBTENSOR, "coinbase/root"),
    "lasting_locks": LOCK,
    "decaying_locks": LOCK,
    "unlock_blocks": LOCK,
    "alpha_out": (*RESERVES, *_in(SUBTENSOR, "coinbase/alpha", "subnets/collateral")),
    "protocol_alpha": (*COINBASE, *_in(SUBTENSOR, "staking/remove_stake")),
    "alpha_burned": (
        "pallets/alpha-assets/src/lib.rs",
        *_in(SUBTENSOR, "staking/recycle_alpha"),
    ),
    "pending_server": COINBASE,
    "pending_validator": COINBASE,
    "pending_root": COINBASE,
    "pending_owner": COINBASE,
    "pending_gamma": (*COINBASE, *_in(SUBTENSOR, "subnets/gamma")),
    # Also how the chain ends a subnet, which only the Liquidation ratio follows.
    "refund_from": (*_in(SUBTENSOR, "staking/remove_stake"), *_in(LENDING, "dissolution")),
    "owners": (*SUBNET, *LOCK, *_in(SUBTENSOR, "swap/swap_coldkey", "subnets/leasing")),
    "owner_stake": (
        *LOCK,
        *_in(SUBTENSOR, "rpc_info/stake_info", "staking/stake_utils"),
        "primitives/share-pool/src/",
    ),
    "lock_decays": LOCK,
    "emission_on": GATES,
    "transfers_on": _in(SUBTENSOR, "staking/move_stake"),
    "consensus": (*MISC, *_in(SUBTENSOR, "epoch/run_epoch", "epoch/null_epoch")),
    "king": LOCK,
    "king_owners": _in(
        SUBTENSOR, "staking/account", "staking/helpers", "swap/swap_coldkey", "swap/swap_hotkey"
    ),
    "short_params": LENDING_VIEWS,
    "long_params": LENDING_VIEWS,
    "short_funding": _in(LENDING, "lib"),
    "lending_market": (*LENDING_VIEWS, *_in(LENDING, "pool", "math", "interest")),
}


def path_map(readings: Readings) -> dict[str, list[str]]:
    """The figures behind each source file.

    `readings` are those of a live pass. A figure comes from the reads that its formula makes there
    for any subnet.
    """
    figures: dict[str, set[str]] = {}
    for figure, reads in _reads_of_figures(readings).items():
        for read in reads:
            for path in SOURCES[read]:
                folder = next((one for one in MIGRATIONS if path.startswith(one)), None)
                for one in (path, MIGRATIONS[folder]) if folder else (path,):
                    figures.setdefault(one, set()).add(figure)
    return {path: sorted(names) for path, names in sorted(figures.items())}


def read_map(readings: Readings) -> dict[str, list[str]]:
    """The figures that use each read, from the readings of a live pass."""
    figures: dict[str, set[str]] = {}
    for figure, reads in _reads_of_figures(readings).items():
        for read in reads:
            figures.setdefault(read, set()).add(figure)
    return {read: sorted(names) for read, names in sorted(figures.items())}


class _Traced(dict):
    """The results of a block, with the names that were asked for."""

    def __init__(self, results: dict[str, Any]) -> None:
        super().__init__(results)
        self.asked: set[str] = set()

    def __getitem__(self, name: str) -> Any:
        self.asked.add(name)
        return super().__getitem__(name)


def _reads_of_figures(readings: Readings) -> dict[str, set[str]]:
    netuids = [n for n, on in readings.whole("added").items() if on and n != ROOT_NETUID]
    found = {}
    for name, formula in subnet_formulas("live", readings.spec).items():
        found[name] = _reads(formula, readings, netuids)
    for name, formula in network_formulas("live", readings.spec).items():
        found[name] = _reads(lambda subnet, f=formula: f(subnet.readings), readings, netuids[:1])
    return found


def _reads(formula, readings: Readings, netuids: list[int]) -> set[str]:
    traced = _Traced(readings.results)
    whole = Readings(readings.block, readings.block_hash, readings.spec, traced)
    for netuid in netuids:
        try:
            formula(SubnetReadings(whole, netuid))
        except Blank:
            pass
    return traced.asked & READS.keys()
