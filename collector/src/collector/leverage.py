"""What borrowed TAO does to each price, and how full each Lending cap is.

The formulas are from docs/research/leverage-and-unwind.md on branch research/leverage-and-unwind.
They hold for every spec since 506, where lending began.
"""

from collections import defaultdict
from collections.abc import Iterable
from typing import Any, NamedTuple

from collector.model import BLOCKS_PER_DAY, BPS, WEIGHT_ONE
from collector.readings import Blank, SubnetReadings
from collector.versions import ANY, FIRST_LIVE, Versions, since


class Long(NamedTuple):
    """An open Buying long. The holder is never stored or shown."""

    holder: str
    lifted_tao: int
    lifted_alpha: int
    collateral: int


class Short(NamedTuple):
    alpha_owed: int
    proceeds: int
    lifted_tao: int


class Pool(NamedTuple):
    tao: float
    alpha: float
    tao_weight: float

    @property
    def price(self) -> float:
        return (1 - self.tao_weight) / self.tao_weight * self.tao / self.alpha


def parse_longs(rows: dict[tuple[int, str], dict[str, Any]]) -> dict[int, list[Long]]:
    found = defaultdict(list)
    for (netuid, holder), row in rows.items():
        long = Long(holder, row["lifted_tao"], row["lifted_alpha"], row["collateral"])
        found[netuid].append(long)
    return dict(found)


def parse_shorts(rows: dict[tuple[int, str], dict[str, Any]]) -> dict[int, list[Short]]:
    found = defaultdict(list)
    for (netuid, _), row in rows.items():
        found[netuid].append(Short(row["q"], row["proceeds"], row["lifted_tao"]))
    return dict(found)


def close_longs(pool: Pool, longs: Iterable[Long]) -> Pool:
    """The pool after every Buying long closes: the TAO is unchanged, and alpha comes back."""
    exponent = pool.tao_weight / (1 - pool.tao_weight)
    alpha = pool.alpha
    for long in longs:
        sold = float(long.collateral)
        if long.lifted_tao < pool.tao:
            pays_lift = alpha * ((pool.tao / (pool.tao - long.lifted_tao)) ** exponent - 1)
            sold = min(sold, pays_lift)
        alpha += sold + long.lifted_alpha
    return pool._replace(alpha=alpha)


def close_shorts(pool: Pool, shorts: Iterable[Short]) -> Pool:
    """The pool after every short buys back: the alpha is unchanged, and TAO comes back.

    The chain burns what a buy-back costs above the short's proceeds.
    """
    exponent = (1 - pool.tao_weight) / pool.tao_weight
    tao = pool.tao
    for short in shorts:
        kept = float(short.proceeds)
        if short.alpha_owed < pool.alpha:
            cost = tao * ((pool.alpha / (pool.alpha - short.alpha_owed)) ** exponent - 1)
            kept = min(kept, cost)
        tao += short.lifted_tao + kept
    return pool._replace(tao=tao)


def _pool(subnet: SubnetReadings) -> Pool:
    pool = Pool(subnet["pool_tao"], subnet["pool_alpha"], subnet["tao_weight"] / WEIGHT_ONE)
    if not pool.tao or not pool.alpha:
        raise Blank("The pool is empty.")
    return pool


def _long_held_premium(subnet: SubnetReadings) -> float:
    if not (longs := subnet.rows("buying_longs")):
        return 0
    pool = _pool(subnet)
    return (1 - close_longs(pool, longs).price / pool.price) * 100


def _short_held_discount(subnet: SubnetReadings) -> float:
    if not (shorts := subnet.rows("shorts")):
        return 0
    pool = _pool(subnet)
    return (close_shorts(pool, shorts).price / pool.price - 1) * 100


def _leverage_out(subnet: SubnetReadings) -> float:
    longs, shorts = subnet.rows("buying_longs"), subnet.rows("shorts")
    if not longs and not shorts:
        return 0
    pool = _pool(subnet)
    return (close_shorts(close_longs(pool, longs), shorts).price / pool.price - 1) * 100


def _open_shorts(subnet: SubnetReadings) -> float:
    """The chain's own totals equal the sums over the positions, to the rao."""
    taken = sum(short.lifted_tao + short.proceeds for short in subnet.rows("shorts"))
    if not taken:
        return 0
    if not subnet["pool_tao"]:
        raise Blank("The pool is empty.")
    return taken / subnet["pool_tao"] * 100


def _top_long_holder(subnet: SubnetReadings) -> float:
    held: dict[str, int] = defaultdict(int)
    for long in subnet.rows("buying_longs"):
        held[long.holder] += long.lifted_tao
    if not held:
        raise Blank("No buying long is open on this subnet.")
    return max(held.values()) / sum(held.values()) * 100


def _cap_used(market: dict[str, Any], room: int, share_bps: int) -> float:
    """The part of a cap that is taken, from the room the chain says is left.

    The chain gives the largest lift `l` with `taken + l <= share * (pool - l)`.
    """
    if not share_bps or not market["pool_tao"]:
        raise Blank("The lending cap is zero.")
    share = share_bps / BPS
    cap = share * market["pool_tao"]
    # The room is a whole number of rao, so an empty cap comes out just off zero.
    return max(0.0, round((1 - room * (1 + share) / cap) * 100, 6))


def _short_cap_used(subnet: SubnetReadings) -> float:
    market = subnet["lending_market"]
    # The room is for the principal alone. A lift of the same size counts with it.
    counted = 2 if subnet.readings.whole("short_funding") == "Lift" else 1
    params = subnet.readings.whole("short_params")["short"]
    return _cap_used(market, counted * market["cap_room"], params["max_short_share_bps"])


def _long_cap_used(subnet: SubnetReadings) -> float:
    market = subnet["lending_market"]
    params = subnet.readings.whole("long_params")["long"]
    return _cap_used(market, market["long_cap_room"], params["max_long_share_bps"])


# In percent. Every pass has these, so that a change can take the leverage out at both ends.
FORMULAS: dict[str, Versions] = since(
    ANY,
    {
        "long_held_premium": _long_held_premium,
        "short_held_discount": _short_held_discount,
        "leverage_out": _leverage_out,
        "open_shorts": _open_shorts,
        "top_long_holder": _top_long_holder,
    },
)

# In percent. These use reads that only a live pass makes.
LIVE_FORMULAS: dict[str, Versions] = since(
    FIRST_LIVE,
    {
        "short_cap_used": _short_cap_used,
        "long_cap_used": _long_cap_used,
        "short_rate": lambda subnet: subnet["lending_market"]["base_rate_bps"] / 100,
    },
)

# For the Network figures: the read, and the value in it. Caps and the rate are in percent, terms in
# days, and a switch is 1 or 0.
NETWORK: dict[str, Versions] = since(
    FIRST_LIVE,
    {
        "short_cap": ("short_params", lambda view: view["short"]["max_short_share_bps"] / 100),
        "shorts_on": ("short_params", lambda view: int(view["is_shorting_enabled"])),
        "short_term": (
            "short_params",
            lambda view: view["short"]["max_short_duration_blocks"] / BLOCKS_PER_DAY,
        ),
        "long_cap": ("long_params", lambda view: view["long"]["max_long_share_bps"] / 100),
        # For the Change log.
        "longs_on": ("long_params", lambda view: int(view["is_longing_enabled"])),
        "buying_longs_on": ("long_params", lambda view: int(view["is_buy_longing_enabled"])),
        "long_term": (
            "long_params",
            lambda view: view["long"]["max_long_duration_blocks"] / BLOCKS_PER_DAY,
        ),
        "long_rate": (
            "long_params",
            lambda view: min(view["long"]["apr_bps"], view["long"]["rate_cap_bps"]) / 100,
        ),
    },
)
