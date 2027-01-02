"""Turning points and Red signals: each rule at its threshold, just over and just under."""

import pytest
from conftest import rows, subnet

from collector.model import Figure, Subnet
from collector.signals import RULES, Values, evaluate

QUIET = {
    "change_30d_longs_out": 0,
    "change_7d_longs_out": 0,
    "flow_rank": 50,
    "gate_multiplier": 1.0,
    "short_cap_used": 0,
    "long_held_premium": 0,
    "prune_rank": 100,
    "gamma_diverted": 0,
    "emission_burn_high": 0,
    "emission_off": 0,
    "transfers_off": 0,
    "contested": 0,
}


def fired(day_ago: dict | None = None, days_old: float = 100, **now) -> dict[str, str | None]:
    """The names and details of what fires for a quiet subnet with some figures changed."""
    figures = {
        name: Figure(value, "blank" if value is None else "ok")
        for name, value in (QUIET | now).items()
    }
    day_ago = {"flow_rank": 50, "gate_multiplier": 1.0} if day_ago is None else day_ago
    values = Values(Subnet(5, 1, None, figures), day_ago)
    return {signal.name: signal.detail for signal in evaluate(values, days_old)}


def test_a_quiet_subnet_has_no_signal():
    assert fired() == {}


@pytest.mark.parametrize(
    ("month", "week", "name"),
    [
        (-20, 5, "turning_up"),
        (-20.1, 5.1, "turning_up"),
        (-19.9, 5, None),
        (-20, 4.9, None),
        (20, -10, "turning_down"),
        (20.1, -10.1, "turning_down"),
        (19.9, -10, None),
        (20, -9.9, None),
        # A fall of 20% in floating point: (0.8 / 1 - 1) * 100.
        ((0.8 / 1 - 1) * 100, 5, "turning_up"),
        (None, 5, None),
        (-20, None, None),
    ],
)
def test_turning_reads_the_longs_out_price(month, week, name):
    found = fired(change_30d_longs_out=month, change_7d_longs_out=week)
    assert list(found) == ([name] if name else [])


@pytest.mark.parametrize(
    ("days_old", "names"), [(13.9, []), (14, ["turning_up"]), (14.1, ["turning_up"])]
)
def test_a_subnet_under_14_days_old_has_no_turning_point(days_old, names):
    now = {"change_30d_longs_out": -30, "change_7d_longs_out": 30}
    assert list(fired(days_old=days_old, **now)) == names


def test_a_young_subnet_can_have_a_red_signal():
    assert list(fired(days_old=1, prune_rank=1)) == ["near_deregistration"]


@pytest.mark.parametrize(("then", "fires"), [(69, False), (70, True), (71, True), (None, False)])
def test_flow_turning_at_20_places(then, fires):
    found = fired({"flow_rank": then, "gate_multiplier": 1.0}, flow_rank=50)
    assert found == ({"flow_turning": f"Flow rank {then} to 50 in 24h"} if fires else {})


@pytest.mark.parametrize(
    ("then", "now", "found"),
    [
        (0.9, 1.1, {"gate_opening": "Gate multiplier 0.90 to 1.10 in 24h"}),
        (0.9, 1.09, {}),
        (0.9, 1.11, {"gate_opening": "Gate multiplier 0.90 to 1.11 in 24h"}),
        (0.9, 0.89, {"gate_fell": "Gate multiplier 0.90 to 0.89 in 24h"}),
        (0.9, 0.899, {"gate_fell": "Gate multiplier 0.90 to 0.89 in 24h"}),
        (0.9, 0.9, {}),
        (0.91, 0.9, {}),
        (0.89, 0.5, {}),
        (None, 0.5, {}),
        (0.5, None, {}),
    ],
)
def test_the_gate_multiplier_against_a_day_ago(then, now, found):
    assert fired({"gate_multiplier": then}, gate_multiplier=now) == found


@pytest.mark.parametrize(
    ("figure", "value", "found"),
    [
        ("short_cap_used", 89.9, {}),
        ("short_cap_used", 90, {"shorts_at_cap": "90% of the cap used"}),
        ("short_cap_used", 90.1, {"shorts_at_cap": "90% of the cap used"}),
        ("short_cap_used", None, {}),
        ("long_held_premium", 4.9, {}),
        ("long_held_premium", 5, {"held_by_longs": "Long-held premium 5.0%"}),
        ("long_held_premium", 5.1, {"held_by_longs": "Long-held premium 5.1%"}),
        ("prune_rank", 11, {}),
        ("prune_rank", 10, {"near_deregistration": "Prune rank 10"}),
        ("prune_rank", 9, {"near_deregistration": "Prune rank 9"}),
        ("prune_rank", None, {}),
    ],
)
def test_red_signals_of_one_figure(figure, value, found):
    assert fired(**{figure: value}) == found


FLAGS = ("gamma_diverted", "emission_burn_high", "emission_off", "transfers_off", "contested")


@pytest.mark.parametrize("flag", FLAGS)
def test_each_risk_flag_is_a_red_signal(flag):
    assert fired(**{flag: 1}) == {flag: None}
    assert fired(**{flag: None}) == {}


def test_the_rules_say_their_thresholds():
    assert RULES["turning_up"].rule == (
        "The Longs-out price fell 20% or more in 30 days and rose 5% or more in 7."
    )
    assert RULES["emission_burn_high"].rule == (
        "Over 50% of the emission is burned or recycled, miner burn included."
    )


def test_what_fired_is_stored_and_in_the_pass_json(collect):
    document = collect.run()

    # Teutonic burns its emission, and Buying longs hold up its price.
    assert subnet(document, 3)["red_signals"] == [
        {
            "name": "emission_burn_high",
            "label": "Emission burn high",
            "rule": "Over 50% of the emission is burned or recycled, miner burn included.",
            "detail": None,
            "since": None,
        },
        {
            "name": "held_by_longs",
            "label": "Held up by longs",
            "rule": "The Long-held premium is 5% or more.",
            "detail": "Long-held premium 15.0%",
            "since": None,
        },
    ]
    stored = rows(collect.data, "SELECT kind, name, detail FROM signal WHERE netuid = 3")
    assert stored == [
        ("red", "emission_burn_high", None),
        ("red", "held_by_longs", "Long-held premium 15.0%"),
    ]
    assert len(rows(collect.data, "SELECT DISTINCT netuid FROM signal")) == 41


def test_a_rise_after_a_fall_is_a_turning_point_in_the_next_pass(past, screen):
    """The price of 64 falls by 40%, then rises by 17% in 7."""
    now = past.clock.now * 1000
    days_ago = lambda time_ms: (now - time_ms) / 86_400_000  # noqa: E731
    past.price = lambda netuid, time_ms: (
        netuid
        * 10**6
        * (10 if netuid != 64 or days_ago(time_ms) > 29 else 6 if days_ago(time_ms) > 6 else 7)
    )
    screen.fill()
    document = screen.live()

    [point] = subnet(document, 64)["turning_points"]
    assert (point["name"], point["detail"]) == (
        "turning_up",
        "\N{MINUS SIGN}30.0% over 30d, +16.7% over 7d, longs out",
    )
    assert subnet(document, 1)["turning_points"] == []
