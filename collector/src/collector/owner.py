"""What a subnet's owner holds on its own subnet, and what a sale of it would do to the price.

The formulas are from docs/research/owner-conviction.md on branch research/owner-conviction.
The owner's coldkey is used here to find its holdings. It is never stored or shown.
"""

from collector.model import WEIGHT_ONE
from collector.pressure import SHARE_ONE, freed
from collector.readings import Blank, SubnetReadings
from collector.versions import ANY, FIRST_LIVE, Versions, since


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
FORMULAS: dict[str, Versions] = since(
    ANY,
    {
        "owner_alpha": lambda subnet: subnet["owner_stake"]["total"],
        # For an Owner outflow at a later pass.
        "pool_alpha": lambda subnet: subnet["pool_alpha"],
    },
)

# In percent, and a yes or no is 1 or 0.
LIVE_FORMULAS: dict[str, Versions] = since(
    FIRST_LIVE,
    {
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
    },
)

# For the Change list.
NETWORK: dict[str, Versions] = since(
    FIRST_LIVE,
    {
        "unlock_blocks": ("unlock_blocks", lambda blocks: blocks),
    },
)
