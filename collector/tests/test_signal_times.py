"""New and cleared signals: live passes go in, and what the pass JSON says of them comes out."""

import pytest
from conftest import RECORDED_AT, subnet

from collector.files import utc_stamp
from collector.model import HOUR_MS, RAO, OwnerEvent
from collector.pressure import IMMUNE

ON = {"contested": 1}
OFF: dict = {}


def stamp(hours_ago: float) -> str:
    return utc_stamp(RECORDED_AT - hours_ago * HOUR_MS / 1000)


def run(made_up, states: dict[float, dict]) -> dict:
    """Live passes of subnet 5, by their age in hours. The pass JSON of the last one."""
    return [made_up.live(hours, {5: states[hours]}) for hours in sorted(states, reverse=True)][-1]


def spread(first: float, last: float, figures: dict, step: float = 6) -> dict[float, dict]:
    """A pass each few hours, from one age down to another."""
    count = round((first - last) / step)
    return {first - n * step: figures for n in range(count + 1)}


def reasons(document: dict, netuid: int = 5) -> list[tuple]:
    """The kind, label and time of each reason of a subnet. Empty when it is not listed."""
    return [
        (one["kind"], one["label"], one["since"])
        for entry in document["changed"]
        if entry["netuid"] == netuid
        for one in entry["reasons"]
    ]


def red(document: dict) -> dict[str, str | None]:
    return {one["name"]: one["since"] for one in subnet(document, 5)["red_signals"]}


NEW = ("red_signal", "Contested")
CLEARED = ("red_cleared", "Contested cleared")


def test_a_new_red_signal_lists_the_subnet_in_the_first_group(made_up):
    document = run(made_up, spread(36, 6, OFF) | {3: ON, 0: ON})
    assert red(document) == {"contested": stamp(3)}
    assert document["changed"] == [
        {
            "netuid": 5,
            "group": 1,
            "reasons": [
                {
                    "kind": "red_signal",
                    "label": "Contested",
                    "detail": None,
                    "since": stamp(3),
                    "red": True,
                }
            ],
            "multiple": None,
            "below_floor": False,
        }
    ]
    assert document["compared_with"] == stamp(24)


def test_a_standing_signal_lists_nothing(made_up):
    document = run(made_up, spread(60, 30, OFF) | spread(24, 0, ON))
    assert red(document) == {"contested": stamp(24)}
    assert reasons(document) == []


def test_a_signal_on_since_the_first_live_pass_has_no_start(made_up):
    made_up.backfill(40, {5: OFF})
    document = run(made_up, spread(36, 0, ON))
    assert red(document) == {"contested": None}
    assert reasons(document) == []


def test_a_subnet_that_came_with_a_signal_has_its_start(made_up):
    for hours in (30, 24):
        made_up.live(hours, {6: {}})
    document = run(made_up, {18: ON, 12: ON, 6: ON, 0: ON})
    assert red(document) == {"contested": stamp(18)}
    assert reasons(document) == [("registration", "New subnet", None)]


@pytest.mark.parametrize(
    ("off_from", "is_new"),
    # The signal is on until the pass before, and comes back 2 hours ago. The last pass that saw
    # it off is 3 hours old.
    [(27, True), (26.5, False), (9, False)],
)
def test_a_signal_that_was_off_for_under_24_hours_is_not_new(made_up, off_from, is_new):
    before = spread(off_from + 30, off_from + 0.5, ON, 29.5 / 5)
    off = spread(off_from, 3, OFF, (off_from - 3) / 6)
    document = run(made_up, before | off | {2: ON, 0: ON})
    assert red(document) == {"contested": stamp(2)}
    assert reasons(document) == ([(*NEW, stamp(2))] if is_new else [])


@pytest.mark.parametrize(
    ("on_from", "is_cleared"),
    [(27, True), (26.5, False), (9, False)],
)
def test_a_clearing_follows_the_mirror_rule(made_up, on_from, is_cleared):
    before = spread(on_from + 30, on_from + 0.5, OFF, 29.5 / 5)
    on = spread(on_from, 3, ON, (on_from - 3) / 6)
    document = run(made_up, before | on | {2: OFF, 0: OFF})
    assert red(document) == {}
    assert reasons(document) == ([(*CLEARED, stamp(2))] if is_cleared else [])
    assert [one["group"] for one in document["changed"]] == ([2] if is_cleared else [])


@pytest.mark.parametrize(("then", "now"), [(OFF, ON), (ON, OFF)])
@pytest.mark.parametrize(("hours", "is_listed"), [(23.5, True), (24, True), (24.5, False)])
def test_it_is_news_until_it_can_be_24_hours_old(made_up, then, now, hours, is_listed):
    """`hours` is the age of the last pass before the change."""
    after = {hours - 0.5: now} | spread(18, 0, now)
    document = run(made_up, spread(hours + 24, hours, then) | after)
    assert bool(reasons(document)) is is_listed


@pytest.mark.parametrize(("then", "now"), [(OFF, ON), (ON, OFF)])
def test_a_change_in_a_gap_is_no_news_when_it_could_be_older(made_up, then, now):
    """The passes of 26 to 5 hours ago are missing. Backfill reads them, without signals."""
    lost = spread(56, 26, then) | spread(5, 1, now, 2)
    for hours, figures in lost.items():
        made_up.live(hours, {5: figures})
    for hours in range(25, 5, -1):
        made_up.backfill(hours, {5: now})
    document = made_up.live(0, {5: now})
    assert document["compared_with"] == stamp(26)
    assert red(document) == ({"contested": stamp(5)} if now else {})
    assert reasons(document) == []


@pytest.mark.parametrize(("then", "now"), [(OFF, ON), (ON, OFF)])
@pytest.mark.parametrize(("hours", "is_listed"), [(6, True), (6.5, False)])
def test_a_change_in_a_gap_is_news_only_when_the_gap_is_short(made_up, then, now, hours, is_listed):
    """`hours` is the time between the last pass before the change and the first after it."""
    document = run(made_up, spread(34 + hours, 4 + hours, then) | {4: now, 0: now})
    assert document["compared_with"] is not None
    assert bool(reasons(document)) is is_listed
    assert document["network_news"] == []


@pytest.mark.parametrize(("then", "now"), [(OFF, ON), (ON, OFF)])
def test_what_a_gap_hid_is_not_taken_for_the_state_before(made_up, then, now):
    """The signal was in one state at both ends of a Gap of 20 hours, 30 hours ago."""
    passes = spread(62, 50, then) | spread(30, 12, then) | spread(10, 0, now, 5)
    assert reasons(run(made_up, passes)) == []


@pytest.mark.parametrize(("then", "now"), [(OFF, ON), (ON, OFF)])
def test_with_no_live_pass_of_a_day_ago_no_signal_is_news(made_up, then, now):
    for hours in range(48, 17, -1):
        made_up.backfill(hours, {5: then})
    document = run(made_up, {17.5: then, 12: then, 6: now, 0: now})
    assert document["compared_with"] is None
    assert reasons(document) == []


@pytest.mark.parametrize(("then", "now"), [(OFF, ON), (ON, OFF)])
def test_a_blank_figure_is_neither_on_nor_off(made_up, then, now):
    blank = {"contested": None}
    # Blank for 30 hours, then as it was before.
    document = run(made_up, spread(66, 36, then) | spread(30, 6, blank) | {3: then, 0: then})
    assert reasons(document) == []
    assert reasons(made_up.live(-3, {5: blank})) == []
    # The state from before the blanks is too long ago.
    assert reasons(made_up.live(-6, {5: now})) == []


def test_a_signal_whose_figure_goes_blank_has_not_cleared(made_up):
    document = run(made_up, spread(36, 6, OFF) | {3: ON, 0: {"contested": None}})
    assert red(document) == {}
    assert reasons(document) == []


def test_an_immune_subnet_is_known_to_be_far_from_deregistration(made_up):
    immune = {"prune_rank": None, "blank_reason": IMMUNE}
    document = run(made_up, spread(30, 6, immune) | {0: {"prune_rank": 3}})
    assert reasons(document) == [("red_signal", "Near deregistration", stamp(0))]


def test_a_new_subnet_on_the_netuid_has_its_own_signals(made_up):
    again = ON | {"registered_at": 200}
    document = run(made_up, spread(36, 6, OFF) | {3: again, 0: again})
    assert reasons(document) == [("registration", "New subnet", None)]


def pool(gate: float) -> dict:
    return {"gate_multiplier": gate}


def test_a_new_turning_point_lists_the_subnet(made_up):
    document = run(made_up, spread(54, 6, pool(0.5)) | {3: pool(0.9), 0: pool(0.9)})
    assert reasons(document) == [("turning_point", "Gate opening", stamp(3))]
    [entry] = document["changed"]
    assert entry["group"] == 2
    assert entry["reasons"][0]["detail"] == "Gate multiplier 0.50 to 0.90 in 24h"
    assert subnet(document, 5)["turning_points"][0]["since"] == stamp(3)


def test_the_end_of_a_turning_point_is_no_reason(made_up):
    # It rises each 6 hours, so Gate opening stays on for over a day.
    rise = {90 - 6 * n: pool(0.1 + 0.06 * n) for n in range(15)}
    assert subnet(run(made_up, rise), 5)["turning_points"] != []
    assert reasons(made_up.live(0, {5: pool(0.1)})) == []


def test_gate_fell_is_new_and_its_end_is_no_clearing(made_up):
    fell = spread(78, 30, pool(1)) | {27: pool(0.5)}
    document = run(made_up, fell)
    assert reasons(document) == [("red_signal", "Gate fell below 0.9", stamp(27))]
    # The comparison moves on to a pass after the fall.
    document = run(made_up, spread(24, 0, pool(0.5), 3))
    assert red(document) == {}
    assert reasons(document) == []


@pytest.mark.parametrize(
    ("before", "after", "reason"),
    [(1.0, 0.8, "Gate fell below 0.9"), (1.0, 1.5, "Gate opening")],
)
def test_a_gate_that_was_blank_a_day_before_a_pass_leaves_its_signals_unknown(
    made_up, before, after, reason
):
    """The pass of 4 hours ago has nothing to compare with, and says nothing of them."""
    gates = {hours: pool(before) for hours in range(60, 10, -1)} | {28: pool(None)}
    after_it = {hours: pool(after) for hours in range(10, 0, -1)}
    kind = "red_signal" if after < before else "turning_point"
    for hours, figures in (gates | after_it).items():
        document = made_up.live(hours, {5: figures})
        if hours == 4:
            one = subnet(document, 5)
            assert one["turning_points"] + one["red_signals"] == []
        elif hours <= 10:
            assert reasons(document) == [(kind, reason, stamp(10))]


@pytest.mark.parametrize("first", [{"contested": None}, None])
def test_a_signal_that_no_pass_saw_off_has_no_start_if_the_subnet_was_there_at_first(
    made_up, first
):
    """`None` is a subnet that came after the first live pass."""
    made_up.live(36, {6: {}} if first is None else {5: first})
    document = run(made_up, spread(30, 0, ON))
    assert red(document) == {"contested": stamp(30) if first is None else None}
    assert reasons(document) == []


def test_live_passes_from_before_signals_were_stored_tell_nothing_of_them(made_up):
    run(made_up, spread(60, 12, ON))
    with made_up.db:
        made_up.db.execute("DELETE FROM signal")
    document = run(made_up, spread(6, 0, ON))
    assert red(document) == {"contested": None}
    assert reasons(document) == []


@pytest.mark.parametrize(
    "figures", [{"flow_rank": 20}, {"short_cap_used": 95}, {"long_held_premium": 9}]
)
def test_these_signals_never_list_a_subnet(made_up, figures):
    document = run(made_up, spread(54, 6, OFF) | {3: figures, 0: figures})
    one = subnet(document, 5)
    assert [s["since"] for s in one["turning_points"] + one["red_signals"]] == [stamp(3)]
    assert reasons(document) == []
    # Nor does their end.
    made_up.live(-6, {5: figures})
    assert reasons(run(made_up, spread(-12, -30, figures) | {-33: OFF})) == []


SOLD = {"owner_alpha": 90 * RAO, "pool_alpha": 1010 * RAO}
HELD = {"owner_alpha": 190 * RAO, "pool_alpha": 910 * RAO}


def events(made_up, oldest: float, sold: float, kind: str) -> dict:
    """Every block from one age on as read, with what the owner did at another."""
    read = {block: [] for block in range(made_up.block(oldest), made_up.block(0) + 1)}
    block = made_up.block(sold)
    return read | {block: [OwnerEvent(block, 1, 5, kind, 100 * RAO)]}


SOLD_ONCE = ("owner", "Owner sold", None)
SENT = ("owner", "Owner transfer", None)


@pytest.mark.parametrize("kind", ["sale", "transfer"])
def test_owner_sold_is_new_and_shows_once(made_up, kind):
    read = events(made_up, 36, 3, kind)
    for hours in spread(36, 6, HELD):
        made_up.live(hours, {5: HELD}, read)
    document = run(made_up, {3: SOLD, 0: SOLD})
    assert red(document) == {"owner_sold": stamp(3)}
    assert reasons(document) == [SOLD_ONCE if kind == "sale" else SENT]
    assert [one["red"] for one in document["changed"][0]["reasons"]] == [True]
    assert document["changed"][0]["group"] == 1


def test_the_end_of_owner_sold_after_7_days_is_no_clearing(made_up):
    read = events(made_up, 240, 198, "sale")
    for hours in spread(240, 204, HELD):
        made_up.live(hours, {5: HELD}, read)
    assert list(red(run(made_up, spread(198, 30, SOLD)))) == ["owner_sold"]
    for hours in (24, 18, 0):
        document = made_up.live(hours, {5: SOLD})
        assert red(document) == {}
        assert reasons(document) == []


@pytest.mark.parametrize(("sold", "is_new"), [(36, False), (12, True)])
def test_a_sale_that_was_found_late_is_as_old_as_the_sale(made_up, sold, is_new):
    """Some events were not read, so a change of owner could not be ruled out."""
    for hours in range(72, 0, -6):
        made_up.live(hours, {5: HELD if hours > sold else SOLD})
    document = made_up.live(0, {5: SOLD}, events(made_up, 72, sold, "transfer"))
    assert red(document) == {"owner_sold": stamp(0)}
    assert reasons(document) == ([SENT] if is_new else [])


def test_a_new_red_signal_comes_before_a_new_turning_point(made_up):
    for hours in range(54, 0, -6):
        made_up.live(hours, {5: pool(0.5), 6: OFF})
    document = made_up.live(0, {5: pool(0.9), 6: ON})
    assert [(one["netuid"], one["group"]) for one in document["changed"]] == [(6, 1), (5, 2)]


def test_a_signal_below_the_floor_is_marked(made_up):
    small = {"pool_tao": 500 * RAO}
    document = run(made_up, spread(36, 6, small) | {0: small | ON})
    [entry] = document["changed"]
    assert (entry["netuid"], entry["below_floor"]) == (5, True)
