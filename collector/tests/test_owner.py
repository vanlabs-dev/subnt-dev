"""What an owner holds on its own subnet, and what selling it would do."""

import json
import re

import pytest
from conftest import answer_to, figure, storage, subnet

from collector.owner import exit_drop

VIEW = "StakeInfoRuntimeApi_get_stake_availability_for_coldkeys"
# An account in the chain's own text form is 47 or 48 characters that start with 5.
ACCOUNT = re.compile(r"5[1-9A-HJ-NP-Za-km-z]{46,47}")
OWNER_FIGURES = (
    "owner_exit_drop",
    "owner_locked_share",
    "owner_free",
    "owner_locked",
    "owner_lock_perpetual",
    "owner_auto_lock",
    "owner_unlock_7d",
    "owner_unlock_30d",
    "owner_holds_long",
)


def values(document: dict, netuid: int, *names: str) -> list:
    return [figure(document, name, netuid)["value"] for name in names]


def test_exit_drop_is_what_the_chain_did():
    """The owner of subnet 12 sold 1,607,711 alpha in block 9,780,377. The price fell 60.52%."""
    assert exit_drop(2_719_009, 0.5, 1_607_711) == pytest.approx(60.52, abs=0.02)


def test_a_perpetual_lock_frees_nothing(collect):
    """The owner of 64 holds 784,432 alpha, with 93.4% of it in a perpetual lock."""
    document = collect.run()

    held, locked_share = values(document, 64, "owner_alpha", "owner_locked_share")
    free, locked = values(document, 64, "owner_free", "owner_locked")
    assert held == pytest.approx(784432.2778, abs=1e-3)
    assert locked_share == pytest.approx(locked / (free + locked) * 100)
    assert values(document, 64, "owner_lock_perpetual", "owner_auto_lock") == [1, 1]
    assert values(document, 64, "owner_unlock_7d", "owner_unlock_30d") == [0, 0]
    # The pool is even, so the drop is that of a square.
    assert values(document, 64, "owner_exit_drop") == [
        pytest.approx((1 - 1 / (1 + free / 100) ** 2) * 100, rel=1e-3)
    ]


def test_a_decaying_lock_frees_a_known_part(collect):
    """A lock decays by 5.2% in 7 days and 20.6% in 30."""
    document = collect.run()

    [locked] = values(document, 120, "owner_locked")
    assert values(document, 120, "owner_lock_perpetual") == [0]
    assert values(document, 120, "owner_unlock_7d", "owner_unlock_30d") == [
        pytest.approx(locked * 0.0525, rel=2e-3),
        pytest.approx(locked * 0.2063, rel=2e-3),
    ]


def test_an_owner_with_a_long_on_its_own_subnet_is_named_without_a_size(collect):
    document = collect.run()

    with_long = [
        s["netuid"]
        for s in document["subnets"]
        if values(document, s["netuid"], "owner_holds_long") == [1]
    ]
    assert {3, 120} <= set(with_long)
    assert values(document, 64, "owner_holds_long") == [0]


def test_an_owner_with_no_alpha_can_sell_none(collect):
    document = collect.run()

    assert values(document, 109, "owner_alpha", "owner_exit_drop") == [0, 0]
    assert figure(document, "owner_locked_share", 109)["reason"] == (
        "The owner holds no alpha on its own subnet."
    )
    assert figure(document, "owner_lock_perpetual", 109)["reason"] == (
        "None of the owner's alpha is locked."
    )


def test_a_failed_owner_read_blanks_the_owner_figures_alone(chain, collect):
    answer_to(chain, "state_call", VIEW)["result"] = "0x04"
    document = collect.run()

    assert figure(document, "owner_exit_drop")["status"] == "blank"
    assert figure(document, "owner_alpha")["status"] == "blank"
    assert figure(document, "alpha_price")["status"] == "ok"


def test_an_answer_without_an_owner_logs_no_coldkey(chain, collect, caplog):
    answer_to(chain, "state_call", VIEW)["result"] = "0x00"
    collect.run()

    assert "the answer lacks an owner" in caplog.text
    assert not ACCOUNT.search(caplog.text)


def test_an_unread_owner_list_blanks_the_owner_figures_alone(chain, collect):
    storage(chain, "SubnetOwner").truncate(64)
    document = collect.run()

    assert {
        figure(document, name)["status"] for name in OWNER_FIGURES if name != "owner_auto_lock"
    } == {"blank"}
    assert figure(document, "alpha_price")["status"] == "ok"


def test_the_owners_total_has_a_chart(past, screen):
    """The owner of 64 has 5,000 alpha until 6 hours ago, and then sells all but 64."""
    sold_at = past.clock.now * 1000 - 6 * 3_600_000
    past.owned = lambda netuid, time_ms: (64 if time_ms > sold_at else 5000) * 10**9
    screen.fill()

    chart = subnet(screen.live(), 64)["series"]["hourly"]["owner_alpha"]
    assert chart[-24:] == [5000.0] * 18 + [64.0] * 6


def test_no_coldkey_reaches_the_pass_json_or_the_store(collect):
    document = collect.run()

    assert not ACCOUNT.search(json.dumps(document))
    assert not ACCOUNT.search((collect.data / "store.sqlite3").read_bytes().decode("latin-1"))
