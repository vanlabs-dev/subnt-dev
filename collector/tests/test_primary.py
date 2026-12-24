"""Liquidation ratio and Revenue 30d: TaoStats first, and the chain when TaoStats is silent."""

import pytest
from conftest import RECORDED_AT, RECORDED_BLOCK, figure, ms, rows
from taostats_answers import GAMMA, marked, refuse

from collector import review, store
from collector.model import DAY_MS, ESTIMATE, Event, Payment
from collector.taostats import API

SUBNET = 7
BLOCK_MS = 12_000


@pytest.fixture
def events(collector):
    """Stores the events of the 30 days before the recorded one as read, with these payments."""

    def fill(paid: dict[tuple[str, int], int], missing: int | None = None, emission=()) -> None:
        with store.open_store(collector.data / "store.sqlite3") as db, db:
            first = _block(ms("2026-11-23T00:00:00"))
            last = _block(ms("2026-12-24T00:00:00"))
            for day in range(32):
                start = ms("2026-11-23T00:00:00") + day * DAY_MS
                store.save_day(db, start, _block(start))
            store.save_events(db, {n: [] for n in range(first, last) if n != missing})
            for place, ((time, netuid), tao) in enumerate(paid.items()):
                store.save_events(
                    db, {_block(ms(time)): [Event(place, "GammaMinted", netuid, None, tao)]}
                )
            for time, giver, target, tao in emission:
                event = Event(99, "GammaEmissionMinted", giver, target, tao)
                store.save_events(db, {_block(ms(time)): [event]})

    return fill


def _block(time_ms: int) -> int:
    """The first block at or after a time, on the recorded chain."""
    return RECORDED_BLOCK - (RECORDED_AT * 1000 - time_ms) // BLOCK_MS


def shown(collector, name: str, netuid: int = SUBNET) -> dict:
    return figure(collector.read("pass.json"), name, netuid)


def stored(collector, name: str, netuid: int = SUBNET) -> tuple:
    return rows(
        collector.data,
        f"SELECT value, reason FROM figure WHERE figure = '{name}' AND netuid = {netuid}"
        " ORDER BY block DESC LIMIT 1",
    )[0]


def test_both_come_from_taostats(collector, answers):
    answers.paid = {
        ("2026-11-22", SUBNET): 1 * 10**9,  # Before the 30 days.
        ("2026-11-23", SUBNET): 2 * 10**9,
        ("2026-12-22", SUBNET): 3 * 10**9,
        ("2026-12-23", SUBNET): 5 * 10**9,  # Today is not complete.
    }
    collector.run("18:05:00", "18:31:00")
    # 0.054045589 against a price of 0.056395096.
    assert shown(collector, "liquidation_ratio", 64) == {
        "value": pytest.approx(95.83385, 1e-6),
        "status": "ok",
    }
    assert shown(collector, "revenue_30d") == {"value": 5, "status": "ok"}
    assert shown(collector, "revenue_30d", 64) == {"value": 0, "status": "ok"}
    # Two pages of the 30 days, and in the next hours the last day again: a row can come late.
    assert answers.asked.count(GAMMA) == 2
    answers.paid["2026-12-22", SUBNET] = 4 * 10**9
    answers.paid["2026-11-23", SUBNET] = 90 * 10**9
    collector.run("19:05:00", "19:31:00")
    assert shown(collector, "revenue_30d")["value"] == 6


def test_the_chain_formula_runs_in_every_pass_and_is_not_shown(collector, answers):
    collector.run("18:05:00", "18:31:00")
    # The band test below holds the formula against TaoStats, for every subnet.
    assert stored(collector, "liquidation_ratio_chain", 64)[0] == pytest.approx(98.196368)
    assert stored(collector, "revenue_30d_chain")[0] is None
    assert not [n for n in collector.read("pass.json")["subnets"][0]["figures"] if "_chain" in n]


def test_revenue_before_the_registration_is_of_another_subnet(collector, answers):
    answers.paid = {("2026-12-22", SUBNET): 3 * 10**9}
    answers.first_block = 9_000_000  # Subnet 7 is from block 9,568,319.
    collector.run("18:05:00", "18:31:00")
    assert shown(collector, "revenue_30d")["value"] == 0


def test_a_day_counts_only_when_taostats_has_a_later_one(collector, answers):
    answers.paid = {("2026-12-22", SUBNET): 3 * 10**9}
    answers.last_day = "2026-12-22"
    collector.run("17:05:00", "17:31:00")
    assert shown(collector, "revenue_30d")["status"] == "blank"
    answers.last_day = "2026-12-23"
    collector.run("18:05:00", "18:31:00")
    assert shown(collector, "revenue_30d") == {"value": 3, "status": "ok"}


def _keep(collector, ratio_at: str, revenue_to: str) -> None:
    """What TaoStats gave before it went silent."""
    end = ms(f"{revenue_to}T00:00:00")
    with store.open_store(collector.data / "store.sqlite3") as db:
        store.save_ratios(db, [(SUBNET, ms(ratio_at), 9_780_000, 80.0)])
        days = {end - day * DAY_MS: [Payment(SUBNET, 9_700_000, 10**9)] for day in range(1, 31)}
        store.save_taostats_days(db, days)


@pytest.mark.parametrize(
    ("ratio_at", "status", "reason"),
    [
        ("2026-12-23T17:00:00", "ok", None),
        ("2026-12-23T13:00:00", "stale", "TaoStats last gave this 5 hours ago."),
        ("2026-12-22T19:15:00", "stale", "TaoStats last gave this 23 hours ago."),
        ("2026-12-22T18:45:00", "ok", ESTIMATE),
    ],
)
def test_an_old_ratio_goes_stale_and_then_the_chain_takes_over(collector, ratio_at, status, reason):
    _keep(collector, ratio_at, "2026-12-23")
    collector.run("18:20:00", "18:31:00")
    found = shown(collector, "liquidation_ratio")
    assert (found["status"], found.get("reason")) == (status, reason)
    assert (found["value"] == 80) == (reason != ESTIMATE)


@pytest.mark.parametrize(
    ("revenue_to", "complete", "status", "value"),
    [
        ("2026-12-23", True, "ok", 30),
        ("2026-12-22", True, "stale", 30),
        ("2026-12-21", True, "ok", 7),
        ("2026-12-21", False, "stale", 30),
        ("2026-12-10", False, "stale", 30),
    ],
)
def test_revenue_goes_to_the_chain_only_when_its_events_are_complete(
    collector, events, revenue_to, complete, status, value
):
    events({("2026-12-20T12:00:00", SUBNET): 7 * 10**9}, None if complete else 9_700_000)
    _keep(collector, "2026-12-23T17:00:00", revenue_to)
    collector.run("18:20:00", "18:31:00")
    found = shown(collector, "revenue_30d")
    assert (found["status"], found["value"]) == (status, value)
    if status == "stale":
        assert found["reason"].startswith(
            f"TaoStats last gave this for the 30 days before {revenue_to}. The next is "
        )
    elif value == 7:
        assert found["reason"] == ESTIMATE


def test_chain_revenue_counts_the_tao_that_burned_the_subnets_alpha(collector, events):
    events(
        {
            ("2026-11-22T23:59:48", 1): 100 * 10**9,
            ("2026-11-23T00:00:00", 1): 1 * 10**9,
            ("2026-12-20T12:00:00", 1): 0,  # Paid with stake.
            ("2026-12-22T23:59:48", 1): 2 * 10**9,
            ("2026-12-23T00:00:00", 1): 100 * 10**9,
        },
        # Another subnet's emission bought it, and subnet 1's emission bought another's.
        emission=[
            ("2026-12-19T12:00:00", 64, 1, 4 * 10**9),
            ("2026-12-19T13:00:00", 1, 64, 100 * 10**9),
        ],
    )
    collector.run("18:20:00", "18:31:00")
    assert stored(collector, "revenue_30d_chain", 1) == (7, None)


@pytest.mark.parametrize(("by_chain", "expected"), [(3, set()), (4, {(SUBNET, "revenue_30d")})])
def test_revenue_is_compared_exactly(collector, answers, events, by_chain, expected):
    events({("2026-12-20T12:00:00", SUBNET): by_chain})
    answers.paid = {("2026-12-20", SUBNET): 3, ("2026-12-23", SUBNET): 50}
    collector.run("17:20:00", "17:31:00")
    collector.run("18:05:00", "18:31:00")
    assert marked(collector.read("pass.json")) == expected
    if expected:
        assert (
            "TaoStats has 0.000000003 for the TAO paid" in shown(collector, "revenue_30d")["reason"]
        )


@pytest.mark.parametrize(("factor", "marks"), [(1.049, False), (1.051, True), (0.949, True)])
def test_the_ratio_has_a_band_of_five_percent(collector, answers, factor, marks):
    row = answers.row("subnets/pools", 64)
    row["liquidation_price"] = "0"
    collector.run("17:05:00", "17:06:00")
    chain = rows(
        collector.data,
        "SELECT chain_value FROM conflict WHERE input = 'liquidation_ratio' AND netuid = 64",
    )[0][0]
    row["liquidation_price"] = str(chain * factor / 100 * float(row["price"]))
    collector.run("18:05:00", "18:31:00")
    assert ((64, "liquidation_ratio") in marked(collector.read("pass.json"))) == marks


def test_a_failure_of_revenue_leaves_the_rest_and_is_tried_again(collector, answers):
    answers.on_call = refuse(500, GAMMA)
    collector.run("18:05:00", "18:31:00")
    assert collector.read("pass.json")["pass"]["cross_checked"]
    answers.on_call = lambda name: None
    collector.run("19:05:00", "19:31:00")
    assert shown(collector, "revenue_30d") == {"value": 0, "status": "ok"}


def test_an_upgrade_does_not_hide_that_a_value_is_stale(collector, monkeypatch):
    monkeypatch.setattr(review, "REVIEWED_SPEC", 601)
    _keep(collector, "2026-12-23T13:00:00", "2026-12-23")
    collector.run("18:20:00", "18:31:00")
    assert shown(collector, "liquidation_ratio")["status"] == "stale"
    assert shown(collector, "revenue_30d")["status"] == "unreviewed"


def test_a_conflict_of_an_input_does_not_mark_the_ratio_of_taostats(collector, answers):
    row = answers.row("subnets/pools", 64)
    row["tao_in_pool"] = str(int(row["tao_in_pool"]) + 1)
    collector.run("18:05:00", "18:31:00")
    names = {name for netuid, name in marked(collector.read("pass.json")) if netuid == 64}
    assert "pool_tao" in names and "liquidation_ratio" not in names


@pytest.mark.parametrize("mark", ["unreviewed", "mismatch", "stale"])
def test_an_estimate_with_another_mark_still_says_that_it_is_one(
    collector, answers, monkeypatch, mark
):
    if mark == "unreviewed":
        monkeypatch.setattr(review, "REVIEWED_SPEC", 601)
    if mark == "mismatch":
        answers.row("subnets/pools", 64)["tao_in_pool"] = "5"
    # TaoStats has no ratio, so the chain gives it.
    for row in answers.bodies[f"{API}subnets/pools?limit=200"]["data"]:
        row["liquidation_price"] = None
    answers.row("subnets/pools", 1)["liquidation_price"] = "0.1"
    collector.run("18:05:00", "18:31:00")
    if mark == "stale":
        collector.on_connect = lambda: (_ for _ in ()).throw(OSError)
        collector.run("18:31:00", "20:31:00")
    found = shown(collector, "liquidation_ratio", 64)
    assert found["status"] == mark
    assert found["reason"].startswith(ESTIMATE) and found["reason"] != ESTIMATE
