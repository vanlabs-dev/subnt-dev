"""The leverage figures of a recorded block, and their changes over a past.

The expected values are from the research script `unwind.py` (branch research/leverage-and-unwind),
run on the fixture's raw little-endian bytes. The other branches of the formulas are worked by hand.
"""

import sqlite3
from contextlib import closing

import pytest
from bittensor._transport.codec import ss58_encode
from conftest import SCREEN_AT, answer_to, figure, storage, subnet

from collector.leverage import Long, Pool, Short, close_longs, close_shorts
from collector.model import DAY_MS


def values(document: dict, netuid: int, *names: str) -> list:
    return [figure(document, name, netuid)["value"] for name in names]


@pytest.mark.parametrize(
    ("netuid", "premium", "discount", "both", "open_shorts"),
    [
        (3, 14.987214419, 0.0007925152, -14.98654068, 0.0007925152),
        (13, 16.844066645, 0.475647498, -16.448537529, 0.475647498),
        (44, 2.847498545, 0.347998256, -2.511996496, 0.347998256),
        # The shorts of 82, 35 and 140 cost less to buy back than their sales paid.
        (82, 1.172417156, 6.270112904, 5.00396954, 6.467968566),
        (35, 0, 13.355745699, 13.355745699, 14.489907701),
        (140, 0, 15.159770029, 15.159770029, 15.286771436),
    ],
)
def test_unwind_figures_match_the_research(collect, netuid, premium, discount, both, open_shorts):
    names = ("long_held_premium", "short_held_discount", "leverage_out", "open_shorts")

    assert values(collect.run(), netuid, *names) == [
        pytest.approx(value, rel=1e-8) for value in (premium, discount, both, open_shorts)
    ]


def test_a_long_pays_back_with_its_collateral_at_most():
    pool = Pool(1000, 1000, 0.5)

    # Selling 111.1 alpha would raise the 100 TAO, but the holder has 50.
    assert close_longs(pool, [Long("a", 100, 90, 50)]) == Pool(1000, 1140, 0.5)


def test_a_short_keeps_its_proceeds_at_most_in_the_pool():
    pool = Pool(1000, 1000, 0.5)

    # Buying back 100 alpha costs 111.1 TAO. The chain burns what is above the proceeds of 80.
    assert close_shorts(pool, [Short(100, 80, 100)]) == Pool(1180, 1000, 0.5)


def test_cap_used_comes_from_the_room_the_chain_says_is_left(collect):
    """Netuid 13 has longs of 8.778802791% of its pool, under a cap of 10%."""
    document = collect.run()

    assert values(document, 13, "long_cap_used") == [pytest.approx(87.78802791, rel=1e-6)]
    # Its short side has a room of 1,248.1 TAO for principal, and a lift of the same size with it.
    assert values(document, 13, "short_cap_used") == [pytest.approx(2.41676935, rel=1e-6)]


def test_short_rate_and_top_holder(collect):
    document = collect.run()

    assert values(document, 13, "short_rate", "top_long_holder") == [51.51, 100]
    # Of 792.7 TAO lifted on netuid 44, one holder has 644.3.
    assert values(document, 44, "top_long_holder") == [pytest.approx(81.281763287)]
    assert figure(document, "top_long_holder", 140) == {
        "value": None,
        "status": "blank",
        "reason": "No buying long is open on this subnet.",
    }


def test_no_wallet_reaches_the_pass_json_or_the_store(chain, collect):
    collect.run()

    holders = {row[0][-64:] for row in storage(chain, "BuyLongPositions", "Lending").rows}
    assert len(holders) > 10
    written = (collect.data / "pass.json").read_text()
    stored = (collect.data / "store.sqlite3").read_bytes()
    for holder in holders:
        assert holder not in written and bytes.fromhex(holder) not in stored
        address = ss58_encode(holder, 42)
        assert address not in written and address.encode() not in stored


def test_failed_lending_view_blanks_only_that_subnet(chain, collect):
    answer = answer_to(chain, "state_call", "LendingRuntimeApi_market_v2", "0d00")
    del answer["result"]
    answer["error"] = {"code": 4003, "message": "Client error: Execution failed"}

    document = collect.run()
    figures = subnet(document, 13)["figures"]

    blank = {name for name, f in figures.items() if f.get("reason") == "The chain read failed."}
    assert blank == {"short_cap_used", "long_cap_used", "short_rate"}
    assert figure(document, "short_rate", 44)["status"] == "ok"


def test_missing_pool_weight_blanks_only_the_subnets_with_leverage(chain, collect):
    weights = storage(chain, "SwapBalancer", "Swap")
    weights.drop(13)
    weights.drop(64)
    weights.drop(7)
    document = collect.run()

    assert figure(document, "long_held_premium", 13)["reason"] == (
        "The chain has no value for this subnet."
    )
    # Netuid 7 has no long, so nothing holds its price up.
    assert figure(document, "long_held_premium", 7) == {"value": 0, "status": "ok"}


def test_longs_out_change_takes_the_longs_out_at_both_ends(past, screen):
    """Each long lifts 10% of an even pool's TAO and no alpha, so it holds up 10% of the price."""
    now = SCREEN_AT
    past.price = lambda netuid, t: 100_000_000
    # Netuid 64 opened its long 3 days ago. Netuid 7 had one 7 days ago, and closed it.
    past.lifted = lambda netuid, t: (
        0.1
        if (netuid == 64 and t > now - 3 * DAY_MS) or (netuid == 7 and t < now - 5 * DAY_MS)
        else 0
    )
    screen.fill()
    document = screen.live()

    assert values(document, 64, "change_7d", "change_7d_longs_out", "change_30d_longs_out") == [
        0,
        pytest.approx(-10, abs=1e-4),
        pytest.approx(-10, abs=1e-4),
    ]
    # The price of netuid 7 was 90% real then, and is all real now.
    assert values(document, 7, "change_7d", "change_7d_longs_out") == [
        0,
        pytest.approx(100 / 9, abs=1e-4),
    ]


def test_longs_out_change_needs_a_premium_at_both_ends(past, screen):
    screen.fill()
    with closing(sqlite3.connect(screen.data / "store.sqlite3")) as db:
        db.execute("DELETE FROM figure WHERE figure = 'long_held_premium'")
        db.commit()
    document = screen.live()

    assert figure(document, "change_7d_longs_out") == {
        "value": None,
        "status": "blank",
        "reason": "There is no Long-held premium from 7 days ago.",
    }
    assert figure(document, "change_7d")["status"] == "ok"


def test_an_unused_cap_is_exactly_zero(collect):
    document = collect.run()

    # Netuid 7 has no long and no short.
    assert values(document, 7, "short_cap_used", "long_cap_used") == [0, 0]
