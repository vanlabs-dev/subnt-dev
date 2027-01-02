"""Changed: made-up passes go in, and what the pass JSON lists, in which order, comes out."""

import pytest
from conftest import RECORDED_AT, figure, subnet

from collector import store
from collector.model import BLOCKS_PER_DAY, HOUR_MS, RAO, LeverageEvent, OwnerEvent

# The hours from the last midnight to the newest pass.
MIDNIGHT = RECORDED_AT * 1000 % (24 * HOUR_MS) / HOUR_MS


def daily(made_up, moves: dict[int, float], days: int = 14, up_to: int = 0, **also) -> None:
    """Midnight passes in which the price of each subnet goes up by the same percentage a day.

    The last is `up_to` days before the last midnight.
    """
    for day in range(days + 1):
        made_up.backfill(
            MIDNIGHT + 24 * (up_to + days - day),
            {n: also | {"alpha_price": priced((1 + m / 100) ** day)} for n, m in moves.items()},
        )


def priced(tao: float) -> int:
    return round(tao * RAO)


def moved(percent: float, **also) -> dict:
    """The figures of a subnet whose price was 1 TAO a day ago."""
    return also | {"alpha_price": priced(1 + percent / 100)}


def test_the_24h_move_and_the_usual_move_are_figures(made_up):
    daily(made_up, {5: 2})
    made_up.backfill(24, {5: {}})
    document = made_up.live(0, {5: moved(-8)})

    assert figure(document, "change_24h", 5) == {"value": pytest.approx(-8), "status": "ok"}
    assert figure(document, "usual_move", 5) == {"value": pytest.approx(2), "status": "ok"}


def listed(document: dict) -> list[int]:
    return [one["netuid"] for one in document["changed"]]


@pytest.mark.parametrize(
    ("usual", "move", "is_listed"),
    [
        # A calm subnet: the move itself must be 5%.
        (0.5, 5, True),
        (0.5, 4.99, False),
        (0.5, -5, True),
        (0.5, -4.99, False),
        # A lively one: 3 times its Usual move of 4%.
        (4, 12.01, True),
        (4, 11.99, False),
        (4, -12.01, True),
        (4, -11.99, False),
    ],
)
def test_a_large_price_move_lists_the_subnet(made_up, usual, move, is_listed):
    daily(made_up, {5: usual})
    made_up.backfill(24, {5: {}})
    assert listed(made_up.live(0, {5: moved(move)})) == ([5] if is_listed else [])


def test_what_an_entry_holds(made_up):
    daily(made_up, {5: 2})
    made_up.backfill(24, {5: {}})
    [entry] = made_up.live(0, {5: moved(-8)})["changed"]
    assert entry == {
        "netuid": 5,
        "group": 2,
        "reasons": [
            {
                "kind": "price",
                "label": "Price down",
                "detail": "\N{MINUS SIGN}8.0% in 24h, Usual move 2.0%",
                "since": None,
                "red": False,
            }
        ],
        "multiple": pytest.approx(4),
        "below_floor": False,
    }


@pytest.mark.parametrize(("days_old", "is_listed"), [(14, True), (13.99, False)])
def test_a_price_move_lists_no_subnet_under_14_days_old(made_up, days_old, is_listed):
    # Midnights of a chain that ran a little slow, so that 14 daily changes fit in 14 days.
    registered = {"registered_at": made_up.block(days_old * 24)}
    daily(made_up, {5: 1}, **registered)
    made_up.backfill(24, {5: registered})
    assert listed(made_up.live(0, {5: moved(20, **registered)})) == ([5] if is_listed else [])


def test_a_price_move_with_no_usual_move_to_judge_it_by_lists_nothing(made_up):
    daily(made_up, {5: 1}, days=13)
    made_up.backfill(24, {5: {}})
    document = made_up.live(0, {5: moved(50)})
    assert figure(document, "usual_move", 5) == {
        "value": None,
        "status": "blank",
        "reason": "Only 13 of the last 30 days have a price change. This needs 14.",
    }
    assert listed(document) == []


@pytest.mark.parametrize(
    ("then", "now", "below"),
    [(1000, 400, False), (999, 400, True), (400, 1000, False), (400, 999, True), (None, 999, True)],
)
def test_the_floor_reads_the_larger_of_the_pool_now_and_a_day_ago(made_up, then, now, below):
    daily(made_up, {5: 1})
    made_up.backfill(24, {5: {"pool_tao": None if then is None else then * RAO}})
    [entry] = made_up.live(0, {5: moved(-60, pool_tao=now * RAO)})["changed"]
    assert entry["below_floor"] is below


@pytest.fixture
def held(made_up):
    """Subnet 5, listed by an earlier live pass. Its threshold is 12%, so half of it is 6%."""

    def start(move: float, hours_ago: float = 0.5, **also) -> None:
        daily(made_up, {5: 4}, days=15, **also)
        for hours in (24 + hours_ago, 24):
            made_up.backfill(hours, {5: also})
        assert listed(made_up.live(hours_ago, {5: moved(move, **also)})) == [5]

    return start


@pytest.mark.parametrize(
    ("first", "then", "stays"),
    [
        (13, 6.01, True),
        (13, 5.99, False),
        (-13, -6.01, True),
        (-13, -5.99, False),
        (13, -7, False),
        (-13, 7, False),
        (13, -13, True),  # Large enough by itself.
    ],
)
def test_a_listed_move_stays_down_to_half_its_threshold(made_up, held, first, then, stays):
    held(first)
    assert listed(made_up.live(0, {5: moved(then)})) == ([5] if stays else [])


def test_a_move_that_was_never_listed_is_not_held(made_up):
    daily(made_up, {5: 4})
    for hours in (24.5, 24):
        made_up.backfill(hours, {5: {}})
    for hours in (0.5, 0):
        assert listed(made_up.live(hours, {5: moved(11)})) == []


def test_a_move_is_held_from_pass_to_pass_until_it_drops(made_up, held):
    held(13, hours_ago=1.5)
    made_up.backfill(24.5, {5: {}})
    made_up.backfill(25, {5: {}})
    found = [listed(made_up.live(h, {5: moved(m)})) for h, m in ((1, 7), (0.5, 7), (0, 5))]
    assert found == [[5], [5], []]
    made_up.backfill(23.5, {5: {}})
    assert listed(made_up.live(-0.5, {5: moved(7)})) == []


@pytest.mark.parametrize(("hours", "stays"), [(24, True), (24.5, False)])
def test_a_last_live_pass_over_24_hours_old_holds_nothing(made_up, held, hours, stays):
    held(13, hours_ago=hours)
    # The hours between were read later, and a backfilled pass lists nothing.
    made_up.backfill(23.5, {5: {}})
    made_up.backfill(1, {5: moved(13)})
    price = {"alpha_price": priced(1.07 * (1.13 if hours == 24 else 1))}
    assert figure(document := made_up.live(0, {5: price}), "change_24h", 5)["value"] > 6
    assert listed(document) == ([5] if stays else [])


def test_a_subnet_below_the_floor_is_held_too(made_up, held):
    small = {"pool_tao": 500 * RAO}
    held(13, **small)
    [entry] = made_up.live(0, {5: moved(7, **small)})["changed"]
    assert (entry["netuid"], entry["below_floor"]) == (5, True)


def test_a_new_registration_of_a_netuid_does_not_hold_the_old_one(made_up, held):
    held(13)
    again = {"registered_at": 200}
    daily(made_up, {5: 4}, **again)
    made_up.backfill(24, {5: again})
    assert listed(made_up.live(0, {5: moved(7, **again)})) == []


def lending(made_up, *moves: tuple, up_to: float = 0, unread: float | None = None) -> dict:
    """The events of every block of the 24 hours before a pass, for it to save.

    A move is its age in hours, its kind and its percent of the Pool, all of subnet 5.
    """
    newest = made_up.block(up_to)
    found = {block: [] for block in range(newest - BLOCKS_PER_DAY + 1, newest + 1)}
    for position, (hours_ago, kind, share) in enumerate(moves):
        block = made_up.block(hours_ago)
        found.setdefault(block, []).append(LeverageEvent(block, position, 5, kind, share, 0.0))
    if unread is not None:
        del found[made_up.block(unread)]
    return found


@pytest.mark.parametrize("side", ["short", "long"])
@pytest.mark.parametrize(
    ("opened", "closed", "net", "is_listed"),
    [(6, 1, 5, True), (6, 1.01, 4.99, False), (1, 6, -5, True), (1.01, 6, -4.99, False)],
)
def test_large_net_lending_lists_the_subnet(made_up, side, opened, closed, net, is_listed):
    found = lending(made_up, (20, f"{side}_opened", opened), (3, f"{side}_closed", closed))
    document = made_up.live(0, {5: {}, 6: {}}, found)
    other = {"short": "long", "long": "short"}[side]
    assert figure(document, f"net_{side}s_24h", 5) == {"value": pytest.approx(net), "status": "ok"}
    assert figure(document, f"net_{other}s_24h", 5) == {"value": 0, "status": "ok"}
    assert listed(document) == ([5] if is_listed else [])


def test_shorts_and_longs_are_each_a_reason_on_their_own(made_up):
    found = lending(made_up, (20, "short_opened", 6.84), (3, "long_closed", 5.5))
    [entry] = made_up.live(0, {5: {}}, found)["changed"]
    assert (entry["group"], entry["reasons"]) == (
        2,
        [
            {"kind": "lending", "label": label, "detail": detail, "since": None, "red": False}
            for label, detail in (
                ("Net shorts opened", "6.8% of the Pool in 24h"),
                ("Net Buying longs closed", "5.5% of the Pool in 24h"),
            )
        ],
    )


def test_shorts_and_longs_are_never_added_together(made_up):
    found = lending(made_up, (20, "short_opened", 4), (3, "long_opened", 4))
    assert listed(made_up.live(0, {5: {}}, found)) == []


@pytest.mark.parametrize("closed_ago", [20, 3])
def test_an_opening_and_its_own_closing_list_nothing(made_up, closed_ago):
    found = lending(made_up, (20, "short_opened", 9), (closed_ago, "short_closed", 9))
    document = made_up.live(0, {5: {}}, found)
    assert figure(document, "net_shorts_24h", 5) == {"value": 0, "status": "ok"}
    assert listed(document) == []


def test_lending_before_the_last_24_hours_does_not_count(made_up):
    found = lending(made_up, (24, "short_opened", 9))
    assert listed(made_up.live(0, {5: {}}, found)) == []


def test_lending_of_the_netuids_subnet_before_does_not_count(made_up):
    found = lending(made_up, (20, "short_opened", 9))
    young = {"registered_at": made_up.block(10)}
    assert figure(made_up.live(0, {5: young}, found), "net_shorts_24h", 5)["value"] == 0


@pytest.mark.parametrize("unread", [0, 12, 24 - 1 / 300])
def test_net_lending_is_blank_while_a_block_of_the_24_hours_is_unread(made_up, unread):
    found = lending(made_up, (20, "short_opened", 9), (20, "long_opened", 9), unread=unread)
    document = made_up.live(0, {5: {}}, found)
    for name in ("net_shorts_24h", "net_longs_24h"):
        assert figure(document, name, 5) == {
            "value": None,
            "status": "blank",
            "reason": "The chain events of the last 24 hours are not all read yet.",
        }
    assert listed(document) == []


@pytest.mark.parametrize("side", ["short", "long"])
@pytest.mark.parametrize(
    ("first", "then", "stays"),
    [
        ("opened", ("closed", 3.5), True),
        ("opened", ("closed", 3.51), False),
        ("closed", ("opened", 3.5), True),
        ("closed", ("opened", 3.51), False),
        # Net 3% the other way.
        ("opened", ("closed", 9), False),
        ("closed", ("opened", 9), False),
    ],
)
def test_listed_lending_stays_down_to_half_its_threshold(made_up, side, first, then, stays):
    earlier = (2, f"{side}_{first}", 6)
    document = made_up.live(0.5, {5: {}}, lending(made_up, earlier, up_to=0.5))
    assert listed(document) == [5]
    way, share = then
    later = lending(made_up, earlier, (0.25, f"{side}_{way}", share))
    assert listed(made_up.live(0, {5: {}}, later)) == ([5] if stays else [])


def test_listed_shorts_do_not_hold_longs(made_up):
    shorts = (23.8, "short_opened", 6)
    made_up.live(0.5, {5: {}}, lending(made_up, shorts, up_to=0.5))
    later = lending(made_up, shorts, (0.25, "short_closed", 6), (0.25, "long_opened", 4))
    assert listed(made_up.live(0, {5: {}}, later)) == []


def test_lending_below_the_floor_is_marked(made_up):
    found = lending(made_up, (20, "short_opened", 9))
    [entry] = made_up.live(0, {5: {"pool_tao": 999 * RAO}}, found)["changed"]
    assert entry["below_floor"] is True


def test_a_price_reason_comes_before_a_lending_one(made_up):
    daily(made_up, {5: 2})
    made_up.backfill(24, {5: {}})
    found = lending(made_up, (20, "short_opened", 9))
    [entry] = made_up.live(0, {5: moved(-8)}, found)["changed"]
    assert [reason["kind"] for reason in entry["reasons"]] == ["price", "lending"]
    assert entry["multiple"] == pytest.approx(4)


def test_the_largest_multiple_comes_first(made_up):
    daily(made_up, {1: 4, 2: 2, 3: 0.1, 4: 1, 5: 0.5})
    made_up.backfill(24, dict.fromkeys(range(1, 6), {}))
    document = made_up.live(
        0, {1: moved(40), 2: moved(-30), 3: moved(6), 4: moved(7), 5: moved(-6.5)}
    )
    # A Usual move under 1% counts as 1%.
    assert [(one["netuid"], round(one["multiple"], 6)) for one in document["changed"]] == [
        (2, 15),
        (1, 10),
        (4, 7),
        (5, 6.5),
        (3, 6),
    ]


def test_a_held_move_with_no_usual_move_left_comes_last(made_up):
    """The oldest midnight of subnet 5 leaves the 30 days, and 13 daily changes are too few."""
    daily(made_up, {5: 4}, up_to=17)
    yesterday = MIDNIGHT + 0.5
    for hours in (yesterday + 24, 24):
        made_up.backfill(hours, {5: {}, 6: {}})
    assert listed(made_up.live(yesterday, {5: moved(13)})) == [5]
    daily(made_up, {6: 1})

    document = made_up.live(0, {5: moved(13), 6: moved(5)})
    assert figure(document, "usual_move", 5)["status"] == "blank"
    assert [(one["netuid"], one["multiple"]) for one in document["changed"]] == [
        (6, pytest.approx(5)),
        (5, None),
    ]


OWNED = {
    "owner_share": 18.0,
    "owner_alpha": 1000,
    "owner_locked_alpha": 500,
    "owner_lock_perpetual": 1,
    "owner_auto_lock": 1,
    "pool_alpha": 10_000,
}


@pytest.fixture
def after_a_day(made_up):
    """The pass JSON of a live pass whose events were all read, a day after another one."""

    def take(then: dict[int, dict], now: dict[int, dict], events=(), hours: float = 24) -> dict:
        made_up.live(hours, {n: OWNED | values for n, values in then.items()})
        found = {block: [] for block in range(made_up.block(hours), made_up.block(0) + 1)}
        for event in events:
            found[event.block].append(event)
        return made_up.live(0, {n: OWNED | values for n, values in now.items()}, found)

    return take


def owner_reason(label: str, detail: str | None = None) -> dict:
    return {"kind": "owner", "label": label, "detail": detail, "since": None, "red": False}


@pytest.mark.parametrize(
    ("now", "label", "detail"),
    [
        ({"owner_share": 25.0}, "Owner share rose", "18.0% to 25.0% of emission"),
        ({"owner_alpha": 800}, "Owner outflow", "2.0% of the pool"),
        ({"owner_locked_alpha": 400}, "Owner lock fell", "20.0%, more than decay allows"),
        ({"owner_lock_perpetual": 0}, "Owner lock now decays", None),
        ({"owner_auto_lock": 0}, "Owner auto-lock switched off", None),
    ],
)
def test_each_owner_rule_lists_the_subnet_in_the_first_group(after_a_day, now, label, detail):
    document = after_a_day({5: {}}, {5: now})
    [entry] = document["changed"]
    assert (entry["netuid"], entry["group"]) == (5, 1)
    assert entry["reasons"] == [owner_reason(label, detail)]
    # The Change log keeps its own entry.
    assert subnet(document, 5)["changes"] == [
        {"order": 0, "label": label, "detail": detail, "red": False}
    ]


def test_a_new_owner_lists_the_subnet_in_the_first_group(made_up, after_a_day):
    event = OwnerEvent(made_up.block(3), 1, 5, "changed", 0)
    [entry] = after_a_day({5: {}}, {5: {}}, [event])["changed"]
    assert (entry["netuid"], entry["group"]) == (5, 1)
    assert entry["reasons"] == [owner_reason("Owner changed")]


@pytest.mark.parametrize(
    "now",
    [
        {"owner_share": 17.0},
        {"owner_alpha": 801},  # An Owner outflow of 1.99% of the Pool.
        {"name": "Renamed"},
        {"null_consensus": 1},  # A flag that is not a Red signal.
    ],
)
def test_what_is_only_in_the_change_log_lists_nothing(after_a_day, now):
    assert listed(after_a_day({5: {}}, {5: now})) == []


def test_an_owner_change_below_the_floor_is_marked(after_a_day):
    small = {"pool_tao": 500 * RAO}
    [entry] = after_a_day({5: small}, {5: small | {"owner_auto_lock": 0}})["changed"]
    assert entry["below_floor"] is True


def test_an_owner_change_comes_before_a_larger_move(made_up, after_a_day):
    daily(made_up, {5: 1, 6: 1}, **OWNED)
    document = after_a_day({5: {}, 6: {}}, {5: moved(30), 6: moved(6, owner_auto_lock=0)})
    assert [(one["netuid"], one["group"]) for one in document["changed"]] == [(6, 1), (5, 2)]
    assert [reason["kind"] for reason in document["changed"][0]["reasons"]] == ["owner", "price"]


def test_a_new_subnet_is_listed_however_small_its_pool_is(made_up, after_a_day):
    registered = made_up.block(2)
    with made_up.db:
        store.save_registration(made_up.db, registered, (RECORDED_AT - 2 * 3600) * 1000)
    new = {"registered_at": registered, "pool_tao": 10 * RAO}
    # The netuid had another subnet a day ago.
    [entry] = after_a_day({5: {}}, {5: new})["changed"]
    assert entry == {
        "netuid": 5,
        "group": 2,
        "reasons": [
            {
                "kind": "registration",
                "label": "New subnet",
                "detail": None,
                "since": "2026-12-23T16:59:24Z",
                "red": False,
            }
        ],
        "multiple": None,
        "below_floor": False,
    }


@pytest.mark.parametrize(
    ("hours", "expected"), [(18, [5, 6]), (17.9, []), (30, [5, 6]), (30.1, [])]
)
def test_owners_and_subnets_compare_with_a_live_pass_near_a_day_ago(after_a_day, hours, expected):
    now = {5: {"owner_auto_lock": 0}, 6: {"registered_at": 200}}
    assert listed(after_a_day({5: {}}, now, hours=hours)) == expected


def test_owners_and_subnets_do_not_compare_with_a_backfilled_pass(made_up, after_a_day):
    made_up.backfill(24, {5: OWNED})
    now = {5: {"owner_alpha": 800}, 6: {"registered_at": 200}}
    document = after_a_day(now, now, hours=17)
    assert listed(document) == []
    # The Change log does.
    assert [subnet(document, n)["changes"][0]["label"] for n in (5, 6)] == [
        "Owner outflow",
        "Registered",
    ]


def test_the_rules_are_published_with_their_thresholds(made_up):
    rules = made_up.live(0, {5: {}})["changed_rules"]
    assert rules == {
        "reasons": [
            {
                "kind": "owner",
                "rule": "The owner changed, its share of emission rose, an Owner outflow was 2% of"
                " the Pool or more, or the owner's Lock fell faster than decay allows, now decays"
                " or lost its auto-lock. It compares with the live pass of about 24 hours ago.",
            },
            {
                "kind": "red_signal",
                "rule": "A Red signal started in the last 24 hours, and was off for the 24 hours"
                " before. Shorts at the cap and Held up by longs do not count.",
            },
            {
                "kind": "price",
                "rule": "The price moved 5% or more in 24 hours, up or down, and at least 3 times"
                " the Usual move. The subnet is 14 days old or more.",
            },
            {
                "kind": "lending",
                "rule": "Openings less closings over 24 hours are 5% of the Pool or more, up or"
                " down. Shorts and Buying longs each count on their own.",
            },
            {
                "kind": "turning_point",
                "rule": "Turning up, Turning down or Gate opening started in the last 24 hours,"
                " and was off for the 24 hours before.",
            },
            {
                "kind": "registration",
                "rule": "The subnet is new: the live pass of about 24 hours ago did not have it.",
            },
            {
                "kind": "red_cleared",
                "rule": "A Red signal ended in the last 24 hours, and was on for the 24 hours"
                " before. Shorts at the cap and Held up by longs do not count. Nor does the end"
                " of Owner sold after its 7 days, or of Gate fell below 0.9 when its comparison"
                " moves on.",
            },
        ],
        "floor": "A subnet is left out when its Pool is under 1,000 TAO and was under it 24 hours"
        " ago too. A new subnet is never left out.",
        "hold": "A price or lending change stays listed until it falls below half of the size"
        " its rule asks for, or turns direction.",
        "network": "A signal that started, or a Red signal that ended, on 5 subnets or more in"
        " one pass is one Network event, and lists none of them. Another rule still can."
        " Shorts at the cap and Held up by longs make none. A signal that changed between two live"
        " passes over 6 hours apart makes none, and lists no subnet.",
        "order": "Subnets with an owner change or a new Red signal come first, then all others. In"
        " both groups the largest move comes first, up or down, measured in Usual moves. A Usual"
        " move under 1% counts as 1%. A subnet with no Usual move comes last in its group.",
    }


def test_a_backfilled_pass_has_no_such_figure_and_lists_nothing(made_up):
    daily(made_up, {5: 1})
    made_up.backfill(24, {5: {}})
    made_up.backfill(0, {5: moved(20)})
    figures = "SELECT count(*) FROM figure WHERE figure IN"
    figures += " ('change_24h', 'usual_move', 'net_shorts_24h', 'net_longs_24h')"
    assert made_up.db.execute(figures).fetchone() == (0,)
    assert made_up.db.execute("SELECT count(*) FROM listed_move").fetchone() == (0,)
