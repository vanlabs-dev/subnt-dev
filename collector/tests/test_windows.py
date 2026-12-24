"""A store with a past and a live pass go in, the window figures and series come out.

Prices are set per block, so every expected value is worked out by hand from the test's own prices.
"""

import json
import sqlite3
from contextlib import closing
from types import SimpleNamespace

import pytest
from conftest import ms, subnet

from collector import backfill
from collector.collect import run_pass
from collector.model import DAY_MS, HOUR_MS
from collector.store import open_store

NOW = ms("2026-12-23T19:00:00")


@pytest.fixture
def screen(past, tmp_path):
    """Fill the store with 90 days, then take live passes on it."""

    def fill() -> None:
        now = NOW / 1000 + 15 * 60
        with open_store(tmp_path / "store.sqlite3") as db:
            backfill.run(db, "abc", now + 600, lambda: None, lambda: now, past.connect)

    def lose(start: str, stop: str) -> None:
        """Take the passes of a stretch of time out of the store."""
        with closing(sqlite3.connect(tmp_path / "store.sqlite3")) as db:
            db.execute("PRAGMA foreign_keys = ON")
            db.execute("DELETE FROM pass WHERE time_ms BETWEEN ? AND ?", (ms(start), ms(stop)))
            db.commit()

    def live() -> dict:
        """The pass JSON of the 19:00 pass. Its block is from 18:59:24."""
        past.clock.now = NOW / 1000
        with open_store(tmp_path / "store.sqlite3") as db:
            run_pass(db, tmp_path, "abc", connect_factory=past.connect, now=lambda: past.clock.now)
        return json.loads((tmp_path / "pass.json").read_text())

    return SimpleNamespace(fill=fill, lose=lose, live=live, data=tmp_path)


def steps(*changes: tuple[str, int]):
    """A price in rao for every subnet that holds from each time on, given newest first."""

    def price(netuid: int, time_ms: int) -> int:
        return next(value for time, value in changes if time_ms >= ms(time))

    return price


def figure(document: dict, name: str, netuid: int = 64) -> dict:
    return subnet(document, netuid)["figures"][name]


def test_changes_compare_the_price_with_7_and_30_days_ago(past, screen):
    past.price = steps(
        ("2026-12-23T18:30:00", 55_000_000),
        ("2026-12-01T00:00:00", 50_000_000),
        ("2026-01-01T00:00:00", 100_000_000),
    )
    screen.fill()
    document = screen.live()

    assert figure(document, "change_7d") == {"value": pytest.approx(10), "status": "ok"}
    assert figure(document, "change_30d") == {"value": pytest.approx(-45), "status": "ok"}


def test_against_median_is_the_7d_change_less_the_median_change(past, screen):
    after = {1: 90, 7: 120, 64: 105}
    past.price = lambda netuid, t: after[netuid] if t > NOW - DAY_MS else 100
    screen.fill()
    document = screen.live()

    # Changes are -10, +20 and +5, so the median is +5.
    values = {n: figure(document, "against_median_7d", n)["value"] for n in after}
    assert values == {1: pytest.approx(-15), 7: pytest.approx(15), 64: pytest.approx(0)}
    assert document["network"]["median_change_7d"] == {"value": pytest.approx(5), "status": "ok"}


@pytest.mark.parametrize(
    ("lost_from", "lost_to", "value"),
    [
        # The window starts at 18:59:24 on the 16th. The pass 5 h 59 min before it is near enough.
        ("2026-12-16T13:30:00", "2026-12-17T04:00:00", 25),
        # The passes left are 6 h 59 min before it and 6 h 36 s after it.
        ("2026-12-16T12:30:00", "2026-12-17T00:30:00", None),
        # The pass 4 h after it is nearer than the one 5 h before it.
        ("2026-12-16T14:30:00", "2026-12-16T22:30:00", 60),
    ],
)
def test_window_uses_the_nearest_pass_within_6_hours(past, screen, lost_from, lost_to, value):
    past.price = steps(
        ("2026-12-23T18:30:00", 200),
        ("2026-12-16T19:00:00", 125),
        ("2026-01-01T00:00:00", 160),
    )
    screen.fill()
    screen.lose(lost_from, lost_to)

    found = figure(screen.live(), "change_7d")
    if value is None:
        assert found == {
            "value": None,
            "status": "blank",
            "reason": "No stored pass is within 6 hours of 7 days ago.",
        }
    else:
        assert found == {"value": pytest.approx(value), "status": "ok"}


def test_drawdown_is_from_the_highest_midnight_price_and_skips_missing_days(past, screen):
    past.price = steps(
        ("2026-12-23T18:30:00", 60),
        ("2026-12-10T12:00:00", 80),
        ("2026-12-10T10:00:00", 500),  # A spike between two midnights is no daily price.
        ("2026-11-02T00:00:00", 80),
        ("2026-11-01T00:00:00", 100),
        ("2026-10-01T00:00:00", 80),
        ("2026-01-01T00:00:00", 90),
    )
    screen.fill()
    assert figure(screen.live(), "drawdown_90d") == {"value": pytest.approx(40), "status": "ok"}

    screen.lose("2026-10-01T00:00:00", "2026-11-01T12:00:00")
    # The best day left is one of the first days of the window, at 90.
    value = pytest.approx(100 / 3)
    assert figure(screen.live(), "drawdown_90d") == {"value": value, "status": "ok"}


def test_drawdown_is_zero_at_a_new_high(past, screen):
    past.price = steps(("2026-12-23T18:30:00", 200), ("2026-01-01T00:00:00", 100))
    screen.fill()

    assert figure(screen.live(), "drawdown_90d") == {"value": 0, "status": "ok"}


def test_drawdown_is_blank_until_the_first_start_has_read_all_90_days(past, screen):
    screen.fill()
    screen.lose("2026-09-01T00:00:00", "2026-10-01T12:00:00")
    document = screen.live()

    assert figure(document, "drawdown_90d") == {
        "value": None,
        "status": "blank",
        "reason": "The 90 days of history are still being read.",
    }
    assert figure(document, "change_30d")["status"] == "ok"


def test_no_window_or_series_crosses_a_reregistration(past, screen):
    """Netuid 64 was registered again at noon on the 20th. Its old price was ten times higher."""
    again = past.block_at(ms("2026-12-20T12:00:00"))
    past.registered_at[64] = lambda block: again if block >= again else 4531295
    past.price = steps(
        ("2026-12-23T18:30:00", 90),
        ("2026-12-20T12:00:00", 100),
        ("2026-01-01T00:00:00", 1000),
    )
    screen.fill()
    document = screen.live()

    for name, days in (("change_7d", 7), ("change_30d", 30)):
        assert figure(document, name) == {
            "value": None,
            "status": "blank",
            "reason": f"This subnet was not registered {days} days ago.",
        }
    assert figure(document, "against_median_7d")["status"] == "blank"
    assert figure(document, "drawdown_90d")["value"] == pytest.approx(10)
    series = subnet(document, 64)["series"]
    hourly = dict(zip(document["times"]["hourly"], series["hourly"]["alpha_price"], strict=True))
    assert hourly["2026-12-20T11:00:00Z"] is None
    assert hourly["2026-12-20T12:00:00Z"] == 100 / 10**9
    assert [p for p in series["daily"]["alpha_price"] if p is not None] == [100 / 10**9] * 3
    # The other subnets keep their history.
    assert figure(document, "change_7d", 7)["status"] == "ok"
    assert None not in subnet(document, 7)["series"]["daily"]["pool_tao"]


def test_subnet_missing_from_the_pass_nearest_the_window_start_has_no_change(past, screen):
    """It was registered 4.5 hours into the window, so later passes within 6 hours do have it."""
    late = past.block_at(ms("2026-12-16T23:30:00"))
    past.registered_at[64] = lambda block: late if block >= late else 4531295
    screen.fill()

    assert figure(screen.live(), "change_7d") == {
        "value": None,
        "status": "blank",
        "reason": "This subnet was not registered 7 days ago.",
    }


def test_subnet_registered_today_has_no_daily_price(past, screen):
    today = past.block_at(ms("2026-12-23T09:00:00"))
    past.registered_at[64] = lambda block: today if block >= today else 4531295
    screen.fill()

    assert figure(screen.live(), "drawdown_90d") == {
        "value": None,
        "status": "blank",
        "reason": "This subnet has no daily price yet.",
    }


def test_series_hold_7_days_hourly_and_90_days_daily(past, screen):
    past.price = lambda netuid, t: netuid * 10**6 + (NOW - t) // HOUR_MS * 1000
    screen.fill()
    screen.lose("2026-12-20T04:30:00", "2026-12-20T05:30:00")
    document = screen.live()

    hourly, daily = document["times"]["hourly"], document["times"]["daily"]
    assert (hourly[0], hourly[-1], len(hourly)) == (
        "2026-12-16T20:00:00Z",
        "2026-12-23T19:00:00Z",
        168,
    )
    assert (daily[0], daily[-1], len(daily)) == (
        "2026-09-25T00:00:00Z",
        "2026-12-23T00:00:00Z",
        90,
    )
    series = subnet(document, 64)["series"]
    prices = dict(zip(hourly, series["hourly"]["alpha_price"], strict=True))
    assert prices["2026-12-20T04:00:00Z"] == 0.064087
    assert prices["2026-12-20T05:00:00Z"] is None
    assert prices["2026-12-23T19:00:00Z"] == 0.064
    pools = dict(zip(daily, series["daily"]["pool_tao"], strict=True))
    assert pools["2026-12-23T00:00:00Z"] == 64.019
    assert len(series["daily"]["alpha_price"]) == 90


def test_first_live_pass_has_blank_windows_and_empty_series(past, screen):
    document = screen.live()

    names = ("change_7d", "change_30d", "against_median_7d", "drawdown_90d")
    assert {figure(document, name)["status"] for name in names} == {"blank"}
    assert set(subnet(document, 64)["series"]["daily"]["alpha_price"]) == {None}


def test_blank_price_blanks_its_windows(past, screen):
    screen.fill()
    failed = {"error": {"code": 4003, "message": "Client error: Execution failed"}}
    past.on_request = lambda url, method, params: (
        failed if method == "state_call" and "price" in params[0] else None
    )
    document = screen.live()

    assert figure(document, "change_7d") == {
        "value": None,
        "status": "blank",
        "reason": "The alpha price is blank.",
    }
    assert figure(document, "pool_tao")["status"] == "ok"
