"""Sell supply, Chain buys, deregistration, locks and Depth.

The values of the recorded block were worked out apart from the collector, from its raw bytes.
"""

import pytest
from conftest import figure, rows, storage

from collector.pressure import Lock, decayed

CHAIN_BUY_64 = "SELECT value FROM figure WHERE netuid = 64 AND figure = 'chain_buy'"


def values(document: dict, netuid: int, *names: str) -> list:
    return [figure(document, name, netuid)["value"] for name in names]


def test_sell_supply_is_the_free_part_of_a_days_emission(collect):
    document = collect.run()
    [price_64], [price_1] = (values(document, netuid, "alpha_price") for netuid in (64, 1))
    owner_cut = 11796 / 65535

    # 64 locks its owner's cut, so the owner's part of the day's 7,200 alpha is not free.
    assert values(document, 64, "sell_supply") == [
        pytest.approx(7200 * (1 - owner_cut) * price_64 / 179118.600972147 * 100)
    ]
    # 1 burns 2372427415 / 2^32 of what its miners get: half of what the owner leaves.
    burned = (1 - owner_cut) / 2 * 2372427415 / 2**32
    assert values(document, 1, "sell_supply") == [
        pytest.approx(7200 * (1 - burned) * price_1 / 19851.873899909 * 100)
    ]


def test_depth_is_the_tao_of_half_a_percent(collect):
    """The swap fee is unset, so it is the default of the runtime: 33 / 65535."""
    alpha_weight = 1 - 499999994166919791 / 10**18
    pool = 179118.600972147

    assert values(collect.run(), 64, "buy_depth", "sell_depth") == [
        pytest.approx(pool * (1.005**alpha_weight - 1) / (1 - 33 / 65535)),
        pytest.approx(pool * (1 - 0.995**alpha_weight)),
    ]


@pytest.mark.parametrize("item", ["NetworkRegistrationAllowed", "SubtokenEnabled"])
def test_a_subnet_without_emission_has_no_supply_and_no_buys(chain, collect, item):
    """The chain leaves the last block's values in place."""
    storage(chain, item).turn_off(64)
    document = collect.run()

    assert values(document, 64, "sell_supply") == [0]
    assert rows(collect.data, CHAIN_BUY_64) == [(0,)]


def test_the_recorded_chain_buy_is_stored(collect):
    collect.run()

    assert rows(collect.data, CHAIN_BUY_64) == [(28821892,)]


def test_prune_rank_is_by_slow_price_among_subnets_that_are_not_immune(collect):
    document = collect.run()

    ranks = {s["netuid"]: s["figures"]["prune_rank"]["value"] for s in document["subnets"]}
    ranked = sorted((rank, netuid) for netuid, rank in ranks.items() if rank is not None)
    assert [netuid for _, netuid in ranked[:6]] == [49, 40, 103, 55, 98, 123]
    assert [rank for rank, _ in ranked] == list(range(1, 116))
    assert ranks[64] == 114


def test_an_immune_subnet_has_no_prune_rank(collect):
    document = collect.run()

    assert values(document, 140, "immune") == [1]
    assert figure(document, "prune_rank", 140) == {
        "value": None,
        "status": "blank",
        "reason": "This subnet is Immune: too young to be deregistered.",
    }
    assert values(document, 64, "immune") == [0]


def test_a_tie_on_the_slow_price_puts_the_oldest_first(chain, collect):
    storage(chain, "SubnetMovingPrice").rows.clear()
    document = collect.run()

    # With no slow price at all, every subnet has the chain's zero, and the oldest goes first.
    assert [values(document, netuid, "prune_rank") for netuid in (4, 8, 9, 1)] == [
        [1],
        [2],
        [3],
        [4],
    ]


@pytest.mark.parametrize(
    ("netuid", "locked", "unlock"),
    # 17 has 34 lasting locks and 22 that decay. 104 has one that lasts.
    [(1, 12.739851480, 0.000817547), (17, 25.035704768, 0.019002838), (104, 0.046425988, 0)],
)
def test_locked_and_unlock_match_the_raw_locks(collect, netuid, locked, unlock):
    assert values(collect.run(), netuid, "locked", "unlock_30d") == [
        pytest.approx(locked, rel=1e-6),
        pytest.approx(unlock, rel=1e-5),
    ]


def test_a_lock_falls_to_1_over_e_in_the_unlock_time():
    assert decayed([Lock(1000, 5), Lock(1000, 105)], 105, 100) == pytest.approx(
        1000 / 2.71828 + 1000
    )


def test_chain_buys_average_the_hours_of_a_day(past, screen):
    """The chain spends 72,000 rao a block, or 0.5184 TAO a day, but nothing in the last 6 hours."""
    quiet_from = past.clock.now * 1000
    past.price = lambda netuid, t: 10**9
    past.chain_buy = lambda netuid, t: 0 if t > quiet_from - 6 * 3_600_000 else 72_000
    screen.fill()
    document = screen.live()

    assert values(document, 64, "chain_buys") == [pytest.approx(0.05184 * 18 / 24)]


def test_chain_buys_need_12_hours(past, screen):
    screen.fill()
    screen.lose("2026-12-22T19:30:00", "2026-12-23T07:30:00")
    assert figure(screen.live(), "chain_buys")["status"] == "ok"

    screen.lose("2026-12-23T07:30:00", "2026-12-23T08:30:00")
    assert figure(screen.live(), "chain_buys") == {
        "value": None,
        "status": "blank",
        "reason": "Only 11 of the last 24 hours have a reading. This needs 12.",
    }
