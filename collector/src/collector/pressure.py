"""What pushes on a price or ends a subnet: new alpha, the chain's buys, locks and deregistration.

The formulas are from docs/research/screener-formulas.md on branch research/screener-formulas.
"""

import math
from collections import defaultdict
from collections.abc import Iterable
from typing import Any, NamedTuple

from collector.model import BLOCKS_PER_DAY, RAO, ROOT_NETUID, WEIGHT_ONE
from collector.readings import Blank, Readings, SubnetReadings
from collector.versions import ANY, FIRST_LIVE, Versions, since

# Shares of emission are parts of this.
SHARE_ONE = 2**64 - 1
FEE_ONE = 2**16 - 1
UNLOCK_DAYS = 30

# How far a trade of the size of Depth moves the spot price.
DEPTH_MOVE = 0.005


class Lock(NamedTuple):
    """Alpha locked behind one hotkey. The hotkey is never kept."""

    alpha: int
    # The block at which the chain last counted it.
    counted_at: int


def parse_locks(rows: dict[tuple[int, str], dict[str, Any]]) -> dict[int, list[Lock]]:
    found = defaultdict(list)
    for (netuid, _), row in rows.items():
        found[netuid].append(Lock(row["locked_mass"], row["last_update"]))
    return dict(found)


def decayed(locks: Iterable[Lock], block: int, unlock_blocks: int) -> float:
    """What is left of decaying locks at a block. They fall to 1/e in `unlock_blocks`."""
    return sum(lock.alpha * math.exp((lock.counted_at - block) / unlock_blocks) for lock in locks)


def _in_a_block(subnet: SubnetReadings, name: str) -> int:
    """What emission did for the subnet in the pass's block.

    The chain writes this only while the subnet gets emission, and leaves the last value after.
    """
    is_paid = subnet.or_absent("registration_on", True) and subnet.or_absent("alpha_on", False)
    return subnet.or_absent(name, 0) if is_paid else 0


def freed(days: int, unlock_blocks: int) -> float:
    """The part of a decaying lock that is free after some days."""
    return 1 - math.exp(-days * BLOCKS_PER_DAY / unlock_blocks)


def _sell_supply(subnet: SubnetReadings) -> float:
    """The alpha of a day that is free to sell, at the spot price, in percent of the pool."""
    _burn, _recycle, owner, validator, miner = subnet["emission_weights"]
    # The chain has a key only for a subnet that burns, gives Gamma or locks its owner's cut.
    burned = subnet.or_absent("miner_burned", 0)
    gamma = sum(share for _, share in subnet.or_absent("gamma_shares", []))
    locks_owner_cut = subnet.or_absent("owner_auto_lock", False)
    # Root's share is inside the validators' and counts as free to sell.
    free = miner * (1 - burned) + validator + gamma + (0 if locks_owner_cut else owner)
    alpha = _in_a_block(subnet, "alpha_emission") * BLOCKS_PER_DAY * free / SHARE_ONE
    return alpha * subnet["alpha_price"] / RAO / _pool_tao(subnet) * 100


def _pool_tao(subnet: SubnetReadings) -> int:
    if not subnet["pool_tao"]:
        raise Blank("The pool is empty.")
    return subnet["pool_tao"]


def _alpha_weight(subnet: SubnetReadings) -> float:
    return 1 - subnet["tao_weight"] / WEIGHT_ONE


def _buy_depth(subnet: SubnetReadings) -> float:
    fee = subnet.or_absent("swap_fee", subnet.readings.whole("default_swap_fee")) / FEE_ONE
    moved = (1 + DEPTH_MOVE) ** _alpha_weight(subnet) - 1
    return _pool_tao(subnet) * moved / (1 - fee) / RAO


def _sell_depth(subnet: SubnetReadings) -> float:
    return _pool_tao(subnet) * (1 - (1 - DEPTH_MOVE) ** _alpha_weight(subnet)) / RAO


# Why an Immune subnet has no Prune rank. That blank is an answer, not a missing reading.
IMMUNE = "This subnet is Immune: too young to be deregistered."


def _is_immune(readings: Readings, netuid: int) -> bool:
    registered_at = readings.whole("registered_at")[netuid]
    return readings.block < registered_at + readings.whole("immunity_blocks")


def _prune_rank(subnet: SubnetReadings) -> int:
    """The chain ends the subnet with the lowest slow price first, and the oldest on a tie."""
    readings = subnet.readings
    if _is_immune(readings, subnet.netuid):
        raise Blank(IMMUNE)
    added = readings.whole("added")
    registered_at = readings.whole("registered_at")
    prices = readings.whole("slow_price")
    place = {
        netuid: (prices.get(netuid, 0), registered_at[netuid])
        for netuid, is_added in added.items()
        if is_added and netuid != ROOT_NETUID and not _is_immune(readings, netuid)
    }
    return 1 + sum(other < place[subnet.netuid] for other in place.values())


def _circulating(subnet: SubnetReadings) -> int:
    circulating = (
        subnet["alpha_out"]
        - subnet.or_absent("protocol_alpha", 0)
        - subnet.or_absent("alpha_burned", 0)
    )
    if circulating <= 0:
        raise Blank("No alpha is in circulation.")
    return circulating


def _decaying(subnet: SubnetReadings) -> float:
    unlock_blocks = subnet.readings.whole("unlock_blocks")
    return decayed(subnet.rows("decaying_locks"), subnet.readings.block, unlock_blocks)


def _locked(subnet: SubnetReadings) -> float:
    lasting = sum(lock.alpha for lock in subnet.rows("lasting_locks"))
    return (lasting + _decaying(subnet)) / _circulating(subnet) * 100


def _unlock_30d(subnet: SubnetReadings) -> float:
    part = freed(UNLOCK_DAYS, subnet.readings.whole("unlock_blocks"))
    return _decaying(subnet) * part / _circulating(subnet) * 100


# Alpha that is minted and that no one holds yet: it becomes stake at the end of the epoch.
PENDING = (
    "pending_server",
    "pending_validator",
    "pending_root",
    "pending_owner",
    "pending_gamma",
)


def _liquidation_ratio(subnet: SubnetReadings) -> float:
    """What the chain would pay for an alpha if it ended the subnet now, in percent of the price.

    It splits the pool, what the longs lifted and what the shorts owe over the alpha that is held.
    """
    longs, shorts = subnet.rows("buying_longs"), subnet.rows("shorts")
    price, pool_alpha = subnet["alpha_price"] / RAO, subnet["pool_alpha"]
    pot = _pool_tao(subnet) + sum(long.lifted_tao for long in longs)
    for short in shorts:
        if short.alpha_owed >= pool_alpha:
            raise Blank("A short owes more alpha than the pool has.")
        moved = pool_alpha / (pool_alpha - short.alpha_owed)
        pot += short.lifted_tao + short.alpha_owed * price * moved
    held = subnet["alpha_out"] - subnet.or_absent("alpha_burned", 0)
    held -= sum(subnet.or_absent(name, 0) for name in PENDING)
    if subnet["registered_at"] > subnet.readings.whole("refund_from"):
        # In a newer subnet the alpha of the pool has a share too, with what the longs took of it.
        held += pool_alpha
    else:
        # The chain counts this alpha as out of the pool, but it is no one's stake.
        held -= sum(long.lifted_alpha for long in longs)
    if held <= 0 or not price:
        raise Blank("No alpha has a share of the pool.")
    return pot / held / price * 100


# Every pass has this: the TAO the chain spent on the subnet's alpha in the pass's block.
FORMULAS: dict[str, Versions] = since(
    ANY,
    {
        "chain_buy": lambda subnet: _in_a_block(subnet, "chain_buy"),
    },
)

# Shares are in percent, Depth is in TAO, and Immune is 1 or 0.
LIVE_FORMULAS: dict[str, Versions] = since(
    FIRST_LIVE,
    {
        "sell_supply": _sell_supply,
        "buy_depth": _buy_depth,
        "sell_depth": _sell_depth,
        "prune_rank": _prune_rank,
        "immune": lambda subnet: int(_is_immune(subnet.readings, subnet.netuid)),
        "locked": _locked,
        "unlock_30d": _unlock_30d,
        "liquidation_ratio_chain": _liquidation_ratio,
    },
)
