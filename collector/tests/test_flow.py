"""The flow figures of a recorded block, and Net flow over a past."""

import pytest
from conftest import SCREEN_AT, answer_to, figure, rows

from collector.flow import Ends, net_flow, tax_share
from collector.model import DAY_MS, INPUTS

TAO = 10**9


def test_flow_rank_and_gate_multiplier_are_the_chain_gate_view(collect):
    """Decoded from the raw view: each multiplier is a number of 2^64ths."""
    document = collect.run()

    assert figure(document, "flow_rank", 64) == {"value": 117, "status": "ok"}
    assert figure(document, "gate_multiplier", 64)["value"] == pytest.approx(
        18423198112132417314 / 2**64
    )
    assert figure(document, "flow_rank", 1)["value"] == 47
    assert figure(document, "gate_multiplier", 1)["value"] == pytest.approx(
        6650243571895272884 / 2**64
    )
    assert document["network"]["price_gate_on"] == {"value": 1, "status": "ok"}
    assert document["network"]["flow_gate_on"] == {"value": 0, "status": "ok"}


def test_a_subnet_the_chain_does_not_rank_has_no_flow_rank(collect):
    assert figure(collect.run(), "flow_rank", 35) == {
        "value": None,
        "status": "blank",
        "reason": "The chain does not rank this subnet.",
    }


def test_failed_gate_view_blanks_its_two_figures(chain, collect):
    name = "SubnetInfoRuntimeApi_get_all_emission_gate_info"
    answer = answer_to(chain, "state_call", name)
    del answer["result"]
    answer["error"] = {"code": 4003, "message": "Client error: Execution failed"}
    document = collect.run()

    for name in ("flow_rank", "gate_multiplier"):
        assert figure(document, name)["reason"] == "The chain read failed."
    assert figure(document, "long_held_premium")["status"] == "ok"


def test_net_flow_takes_out_emission_the_tax_and_the_lift_of_shorts():
    start, end = Ends(1000, 200, 10), Ends(1100, 230, 60)

    # 100 more in the pool. 30 is emission. The tax took 4 and shorts lifted 50 with no trade.
    assert net_flow(start, end, 4) == pytest.approx(12.4)


def test_pool_tax_is_18_percent_a_year():
    kept = (1 - tax_share(1800)) ** 2_628_000

    assert kept == pytest.approx(0.82)
    assert tax_share(0) == 0


def test_net_flow_7d_from_the_stored_passes(past, screen):
    """A pool of 1,000 TAO that stays the same, while emission adds 30 and a short lifts 50."""

    def later(amount):
        return lambda netuid, t: amount * TAO if netuid == 64 and t > SCREEN_AT - 3 * DAY_MS else 0

    past.price = lambda netuid, t: TAO
    past.emitted = later(30)
    past.short_lift = later(50)
    screen.fill()
    document = screen.live()

    # The tax of 7 days, or 50,400 blocks, is 7.5514e-8 * 50,400 * 1,000 = 3.806 TAO.
    assert figure(document, "net_flow_7d")["value"] == pytest.approx(2.3806, abs=1e-3)
    assert figure(document, "net_flow_7d", 7)["value"] == pytest.approx(0.3806, abs=1e-3)


def test_net_flow_waits_for_the_emission_counter(past, screen):
    screen.fill()
    document = screen.live()

    assert figure(document, "net_flow_30d") == {
        "value": None,
        "status": "blank",
        "reason": "The chain has counted emission for less than 30 days."
        " This figure starts on 2027-01-14.",
    }


def test_inputs_of_later_figures_stay_out_of_the_pass_json(collect):
    document = collect.run()

    assert not set(INPUTS) & {*document["network"], *document["subnets"][0]["figures"]}


def test_recorded_inputs_of_net_flow_are_stored(collect):
    """From the raw little-endian values: a counter, and the lifts of the shorts of netuid 140."""
    collect.run()

    def stored(netuid, name):
        return rows(
            collect.data, f"SELECT value FROM figure WHERE netuid = {netuid} AND figure = '{name}'"
        )

    assert stored(64, "emission_counter") == [(2056926146343,)]
    assert stored(140, "short_lift") == [(10072736118 + 15605195920 + 1999999999,)]
    assert rows(collect.data, "SELECT value FROM network_figure WHERE figure = 'pool_tax_bps'") == [
        (1800,)
    ]
