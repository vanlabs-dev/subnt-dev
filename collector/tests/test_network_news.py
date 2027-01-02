"""Network news: made-up passes go in, and the news and the subnets it leaves out come out."""

import pytest
from conftest import RECORDED_AT, subnet

from collector.files import utc_stamp
from collector.model import RAO

ON = {"contested": 1}
OFF: dict = {}
# The live passes before the change, by their age in hours. Each of the last day before it has one
# from a day earlier, which the signals of the gate and of the Flow rank compare with.
BEFORE = range(54, 0, -6)


def stamp(hours_ago: float) -> str:
    return utc_stamp(RECORDED_AT - hours_ago * 3600)


def each(count: int, figures: dict, first: int = 1) -> dict[int, dict]:
    """The same figures for a number of subnets."""
    return dict.fromkeys(range(first, first + count), figures)


def turned(made_up, then: dict[int, dict], now: dict[int, dict], up_to: float = 0, **chain) -> dict:
    """The pass JSON after every subnet went from `then` to `now` in the pass of 3 hours ago.

    `chain` is what changed on the whole network in that pass.
    """
    for hours in BEFORE:
        made_up.live(hours, then)
    document = made_up.live(3, now, **chain)
    return document if up_to == 3 else made_up.live(up_to, now, **chain)


def reasons(document: dict) -> dict[int, list[str]]:
    """The label of each reason, by netuid."""
    return {
        one["netuid"]: [reason["label"] for reason in one["reasons"]] for one in document["changed"]
    }


def event(label: str, signal: str, change: str, count: int, same_pass=(), detail=None) -> dict:
    return {
        "kind": "network_event",
        "label": label,
        "detail": detail,
        "time": stamp(3),
        "event": {
            "signal": signal,
            "change": change,
            "count": count,
            "same_pass": list(same_pass),
        },
    }


def test_a_signal_set_on_4_subnets_lists_each_of_them(made_up):
    document = turned(made_up, each(4, OFF), each(4, ON))
    assert document["network_news"] == []
    assert reasons(document) == dict.fromkeys(range(1, 5), ["Contested"])


def test_a_signal_set_on_5_subnets_is_one_network_event(made_up):
    document = turned(made_up, each(5, OFF), each(5, ON))
    assert document["network_news"] == [event("Contested set on 5 subnets", "contested", "set", 5)]
    assert document["changed"] == []
    # Each still shows the signal, with its start.
    assert subnet(document, 5)["red_signals"][0]["since"] == stamp(3)


def test_a_red_signal_cleared_on_4_subnets_lists_each_of_them(made_up):
    document = turned(made_up, each(4, ON), each(4, OFF))
    assert document["network_news"] == []
    assert reasons(document) == dict.fromkeys(range(1, 5), ["Contested cleared"])


def test_a_red_signal_cleared_on_5_subnets_is_one_network_event(made_up):
    document = turned(made_up, each(5, ON), each(5, OFF))
    assert document["network_news"] == [
        event("Contested cleared on 5 subnets", "contested", "cleared", 5)
    ]
    assert document["changed"] == []


def test_a_turning_point_makes_an_event_and_its_end_does_not(made_up):
    low, high = {"gate_multiplier": 0.5}, {"gate_multiplier": 0.9}
    document = turned(made_up, each(5, low), each(5, high))
    assert document["network_news"] == [
        event("Gate opening set on 5 subnets", "gate_opening", "set", 5)
    ]
    assert document["changed"] == []
    # It rises each 6 hours, so that Gate opening is on for over a day, then falls back.
    for n in range(1, 16):
        rising = {"gate_multiplier": 1 + 0.06 * n}
        document = made_up.live(-6 * n, each(5, rising))
    assert subnet(document, 5)["turning_points"] != []
    document = made_up.live(-96, each(5, low | {"gate_multiplier": 1.0}))
    assert subnet(document, 5)["turning_points"] == []
    assert (document["network_news"], document["changed"]) == ([], [])


@pytest.mark.parametrize("figures", [{"short_cap_used": 95}, {"long_held_premium": 9}])
def test_standing_leverage_makes_no_event(made_up, figures):
    document = turned(made_up, each(5, OFF), each(5, figures))
    assert (document["network_news"], document["changed"]) == ([], [])


@pytest.mark.parametrize("count", [4, 5])
def test_flow_turning_can_be_an_event_but_never_lists_a_subnet(made_up, count):
    document = turned(made_up, each(count, OFF), each(count, {"flow_rank": 20}))
    an_event = event("Flow turning set on 5 subnets", "flow_turning", "set", 5)
    assert document["network_news"] == ([an_event] if count == 5 else [])
    assert document["changed"] == []


def test_an_event_counts_each_subnet_that_the_pass_changed(made_up):
    """Half of them were on for one pass 12 hours before, so they alone would not be new."""
    for hours in range(54, 3, -3):
        made_up.live(hours, each(8, OFF) | (each(4, ON) if hours == 15 else {}))
    made_up.live(3, each(8, ON))
    document = made_up.live(0, each(8, ON))
    assert document["network_news"] == [event("Contested set on 8 subnets", "contested", "set", 8)]
    assert document["changed"] == []


@pytest.mark.parametrize(("last", "is_event"), [(9, True), (9.5, False)])
def test_a_change_over_a_long_gap_is_no_event_and_lists_no_subnet(made_up, last, is_event):
    for hours in BEFORE:
        made_up.live(hours + last - 6, each(5, OFF))
    document = made_up.live(3, each(5, ON))
    assert len(document["network_news"]) == is_event
    assert document["changed"] == []


def test_with_no_live_pass_of_a_day_ago_there_is_no_event(made_up):
    for hours in (15, 9):
        made_up.live(hours, each(5, OFF))
    document = made_up.live(3, each(5, ON))
    assert document["compared_with"] is None
    assert document["network_news"] == []


def test_the_count_includes_subnets_below_the_floor(made_up):
    small = {"pool_tao": 500 * RAO}
    then = each(2, OFF) | each(3, small, first=3)
    document = turned(made_up, then, {n: figures | ON for n, figures in then.items()})
    assert [news["event"]["count"] for news in document["network_news"]] == [5]
    assert document["changed"] == []


def test_the_largest_event_of_a_pass_comes_first(made_up):
    now = each(5, {"contested": 1, "transfers_off": 1}) | {6: {"transfers_off": 1}}
    document = turned(made_up, each(6, OFF), now)
    found = [(news["event"]["signal"], news["event"]["count"]) for news in document["network_news"]]
    assert found == [("transfers_off", 6), ("contested", 5)]


def test_signals_set_in_two_passes_are_not_one_event(made_up):
    for hours in BEFORE:
        made_up.live(hours, each(6, OFF))
    made_up.live(3, each(3, ON) | each(3, OFF, first=4))
    document = made_up.live(0, each(6, ON))
    assert document["network_news"] == []
    assert len(document["changed"]) == 6


def test_a_standing_signal_does_not_count(made_up):
    then = each(4, OFF) | {5: ON}
    document = turned(made_up, then, each(5, ON))
    assert document["network_news"] == []
    assert list(reasons(document)) == [1, 2, 3, 4]


def test_another_rule_still_lists_a_subnet_of_an_event(made_up):
    now = each(5, ON) | {5: ON | {"transfers_off": 1}}
    document = turned(made_up, each(5, OFF), now)
    assert [news["event"]["signal"] for news in document["network_news"]] == ["contested"]
    assert reasons(document) == {5: ["Transfers off"]}


@pytest.mark.parametrize("later", [OFF, None])
def test_an_event_stays_one_when_the_signal_ends_on_some_of_its_subnets(made_up, later):
    """`None` is a subnet that was deregistered."""
    turned(made_up, each(5, OFF), each(5, ON), up_to=3)
    now = each(4, ON) | ({} if later is None else {5: later})
    document = made_up.live(0, now)
    assert document["network_news"] == [event("Contested set on 5 subnets", "contested", "set", 5)]
    assert document["changed"] == []


def test_an_event_names_what_changed_on_the_network_in_the_same_pass(made_up):
    for hours in BEFORE:
        made_up.live(hours, each(5, OFF), spec=601, short_cap=20.0)
    chain = {"spec": 602, "short_cap": 25.0}
    made_up.live(3, each(5, ON), **chain)
    # Another pass saw this change.
    document = made_up.live(0, each(5, ON), **chain, long_cap=10.0)
    named = ["Upgrade to spec 602", "Short cap 20% to 25%"]
    assert document["network_news"] == [
        {
            "kind": "parameter_change",
            "label": "Long cap",
            "detail": "0% to 10%",
            "time": stamp(0),
            "event": None,
        },
        {
            "kind": "upgrade",
            "label": "Upgrade to spec 602",
            "detail": None,
            "time": stamp(3),
            "event": None,
        },
        {
            "kind": "parameter_change",
            "label": "Short cap",
            "detail": "20% to 25%",
            "time": stamp(3),
            "event": None,
        },
        event(
            "Contested set on 5 subnets",
            "contested",
            "set",
            5,
            named,
            "In the same pass as: Upgrade to spec 602, Short cap 20% to 25%",
        ),
    ]


def test_a_backfilled_pass_does_not_take_a_change_away_from_its_event(made_up):
    """It is read later, between the two live passes, and dates the Upgrade better."""
    for hours in BEFORE:
        made_up.live(hours, each(5, OFF), spec=601)
    made_up.live(3, each(5, ON))
    made_up.backfill(5, each(5, ON))
    news = made_up.live(0, each(5, ON))["network_news"]
    assert [(one["kind"], one["time"]) for one in news] == [
        ("network_event", stamp(3)),
        ("upgrade", stamp(5)),
    ]
    assert news[0]["event"]["same_pass"] == ["Upgrade to spec 602"]


@pytest.mark.parametrize(("hours", "is_news"), [(24, True), (24.5, False)])
def test_news_lasts_24_hours(made_up, hours, is_news):
    for before in BEFORE:
        made_up.live(hours + before, each(5, OFF), spec=601, short_cap=20.0)
    for later in (hours, 18, 12, 6, 0):
        document = made_up.live(later, each(5, ON), short_cap=25.0)
    kinds = [one["kind"] for one in document["network_news"]]
    assert kinds == (["upgrade", "parameter_change", "network_event"] if is_news else [])
    assert document["changed"] == []


def test_a_signal_whose_rule_was_dropped_lately_does_no_harm(made_up):
    for hours in BEFORE:
        made_up.live(hours, each(5, ON))
    with made_up.db:
        made_up.db.execute("UPDATE signal SET name = 'dropped'")
    document = made_up.live(0, each(5, OFF))
    assert (document["network_news"], document["changed"]) == ([], [])


def test_the_first_pass_of_a_store_sees_no_upgrade(made_up):
    assert made_up.live(0, {5: {}})["network_news"] == []
