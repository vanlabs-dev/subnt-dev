"""A file goes in the spool. An entry in the record comes out, with the work done or the refusal."""

import json
import os
import sqlite3
from contextlib import closing
from types import SimpleNamespace

import pytest
from conftest import HANG, Stopped, ms, rows

from collector.chain import ARCHIVES
from collector.collect import run_pass
from collector.loop import run_loop
from collector.model import HOUR_MS
from collector.store import open_store


@pytest.fixture
def platform(past, tmp_path, monkeypatch):
    """The collector on a chain with a past, with a history of one day."""
    monkeypatch.setattr("collector.backfill.HOURLY_DAYS", 1)
    spool, record = tmp_path / "spool", tmp_path / "record"
    spool.mkdir()
    this = SimpleNamespace(chain=past, data=tmp_path, spool=spool, record=record)
    this.sent = 0

    def send(content: str | bytes, name: str | None = None) -> None:
        path = spool / (name or f"file-{this.sent}")
        path.write_bytes(content.encode() if isinstance(content, str) else content)
        os.utime(path, (this.sent, this.sent))
        this.sent += 1

    def run(start: str, stop: str) -> None:
        past.clock.now = ms(start) / 1000

        def sleep(seconds: float) -> None:
            past.clock.now += seconds
            if past.clock.now >= ms(stop) / 1000:
                raise Stopped

        with pytest.raises((Stopped, SystemExit)) as ended:
            run_loop(
                tmp_path,
                "abc1234",
                connect_factory=past.connect,
                now=lambda: past.clock.now,
                sleep=sleep,
                get_logo=lambda url: b"",
                spool=spool,
                record=record,
            )
        this.exited = ended.type is SystemExit

    def entries() -> list[dict]:
        return [json.loads(path.read_text()) for path in sorted(record.iterdir())]

    this.send, this.run, this.entries = send, run, entries
    return this


@pytest.fixture
def no_history(monkeypatch):
    """Nothing but the requests reads the past. The first history counts as read."""
    monkeypatch.setattr("collector.windows.has_history", lambda db, first_slot: True)
    monkeypatch.setattr("collector.backfill.missing_slots", lambda db, now_ms: [])


def statuses(platform) -> list[str]:
    return [entry["status"] for entry in platform.entries()]


def test_restart_ends_the_collector_and_the_next_one_goes_on(platform, no_history):
    platform.send("restart\n", "20261223T191000-7")
    platform.run("2026-12-23T19:12:00", "2026-12-23T19:20:00")
    assert platform.exited
    assert platform.entries() == [
        {
            "file": "20261223T191000-7",
            "request": "restart",
            "status": "done",
            "arrived": "2026-12-23T19:12:00Z",
            "started": "2026-12-23T19:12:00Z",
            "ended": "2026-12-23T19:12:00Z",
            "result": "The collector stopped, for Docker to start it again.",
        }
    ]
    assert list(platform.spool.iterdir()) == []

    platform.run("2026-12-23T19:12:10", "2026-12-23T19:20:00")
    assert not platform.exited
    assert statuses(platform) == ["done"]


def test_rerun_replaces_the_readings_and_nothing_else(platform, screen, no_history):
    past = platform.chain
    screen.live()
    everything = "SELECT netuid, figure, value, status FROM figure ORDER BY netuid, figure"
    good = rows(platform.data, everything)
    with closing(sqlite3.connect(platform.data / "store.sqlite3")) as db:
        # What another part of the platform says about the pass, as the cross-check will.
        db.execute(
            "CREATE TABLE said (block INTEGER REFERENCES pass (block) ON DELETE CASCADE, what)"
        )
        db.execute("INSERT INTO said SELECT block, 'mismatch' FROM pass")
        db.execute("UPDATE figure SET value = 5 WHERE figure = 'pool_tao'")
        db.execute("UPDATE figure SET value = NULL, status = 'blank' WHERE figure = 'long_rate'")
        db.commit()
    slots = rows(platform.data, "SELECT * FROM slot")
    past.dials.clear()

    block = rows(platform.data, "SELECT block FROM pass")[0][0]
    platform.send(f"rerun {block}")
    platform.run("2026-12-23T19:12:00", "2026-12-23T19:13:00")

    [entry] = platform.entries()
    assert entry["status"] == "done"
    assert f"Read block {block} again." in entry["result"]
    assert rows(platform.data, everything) == good
    assert rows(platform.data, "SELECT what FROM said") == [("mismatch",)]
    assert rows(platform.data, "SELECT * FROM slot") == slots
    assert rows(platform.data, "SELECT origin, rerun_ms FROM pass") == [
        ("live", ms("2026-12-23T19:12:00"))
    ]
    assert set(past.dials) <= set(ARCHIVES)


def test_a_rerun_that_no_archive_answers_fails_and_keeps_the_pass(platform, screen, no_history):
    screen.live()
    before = rows(platform.data, "SELECT * FROM figure ORDER BY 1, 2, 3, 4")
    block = rows(platform.data, "SELECT block FROM pass")[0][0]
    platform.chain.on_request = lambda *_: {"error": {"code": 1, "message": "busy"}}
    platform.send(f"rerun {block}")
    platform.send("rerun 5")
    platform.run("2026-12-23T19:12:00", "2026-12-23T19:13:00")

    assert statuses(platform) == ["failed", "failed"]
    assert "no archive read block" in platform.entries()[0]["result"]
    assert platform.entries()[1]["result"] == "There is no stored pass at block 5."
    assert rows(platform.data, "SELECT * FROM figure ORDER BY 1, 2, 3, 4") == before


def test_backfill_reads_each_missing_hour_of_the_range(platform, no_history):
    platform.send("backfill 2026-11-01T00:30:00Z 2026-11-01T04:00:00Z")
    platform.run("2026-12-23T19:12:00", "2026-12-23T19:13:00")
    first = ms("2026-11-01T01:00:00")
    assert platform.chain.passes_read == [first + n * HOUR_MS for n in (3, 2, 1, 0)]
    [entry] = platform.entries()
    assert (entry["status"], entry["result"]) == (
        "done",
        "All 4 hours of the range have a pass, and no event is missed.",
    )
    assert set(platform.chain.dials) <= set(ARCHIVES)

    platform.chain.passes_read.clear()
    platform.send("backfill 2026-11-01T00:30:00Z 2026-11-01T05:00:00Z")
    platform.run("2026-12-23T19:14:00", "2026-12-23T19:15:00")
    assert platform.chain.passes_read == [first + 4 * HOUR_MS]


def test_a_backfill_that_the_archives_fail_ends_as_failed(platform, no_history):
    platform.chain.on_request = lambda *_: {"error": {"code": 1, "message": "busy"}}
    platform.send("backfill 2026-11-01T01:00:00Z 2026-11-01T04:00:00Z")
    platform.run("2026-12-23T19:12:00", "2026-12-23T19:13:00")
    [entry] = platform.entries()
    assert (entry["status"], entry["result"]) == (
        "failed",
        "4 hours still have no pass, and 0 blocks have unread events.",
    )


def test_a_long_backfill_makes_way_for_the_live_pass_and_goes_on(platform, no_history):
    past = platform.chain

    def slow(url, method, params):
        # Three passes of the history take until the next slot is due.
        if method == "state_call" and params[0] == "SwapRuntimeApi_current_alpha_price_all":
            if url in ARCHIVES:
                past.clock.now += 570

    past.on_request = slow
    platform.send("backfill 2026-11-01T01:00:00Z 2026-11-01T04:00:00Z")
    platform.run("2026-12-23T19:01:00", "2026-12-23T19:58:00")

    assert rows(platform.data, "SELECT count(*) FROM pass WHERE origin = 'live'") == [(1,)]
    [entry] = platform.entries()
    assert entry["status"] == "done"
    assert entry["started"] == "2026-12-23T19:01:00Z"
    assert entry["ended"] > "2026-12-23T19:30:00Z"


def test_requests_run_one_at_a_time_in_order(platform, no_history):
    platform.send("backfill 2026-11-03T01:00:00Z 2026-11-03T01:00:00Z", "z")
    platform.send("backfill 2026-11-01T01:00:00Z 2026-11-01T01:00:00Z", "a")
    seen = []

    def look(url, method, params):
        seen.append(tuple(statuses(platform)))

    platform.chain.on_request = look
    platform.run("2026-12-23T19:12:00", "2026-12-23T19:13:00")
    assert platform.chain.passes_read == [ms("2026-11-03T01:00:00"), ms("2026-11-01T01:00:00")]
    assert list(dict.fromkeys(seen)) == [("running", "waiting"), ("done", "running")]


def test_a_request_cut_short_is_interrupted_and_the_next_one_runs(platform, no_history):
    def stop(*_):
        raise Stopped

    platform.chain.on_request = stop
    platform.send("backfill 2026-11-01T01:00:00Z 2026-11-01T01:00:00Z")
    platform.send("backfill 2026-11-02T01:00:00Z 2026-11-02T01:00:00Z")
    platform.run("2026-12-23T19:12:00", "2026-12-23T19:13:00")
    assert statuses(platform) == ["running", "waiting"]

    platform.chain.on_request = lambda *_: None
    platform.run("2026-12-23T19:14:00", "2026-12-23T19:15:00")
    assert statuses(platform) == ["interrupted", "done"]
    assert platform.entries()[0]["ended"] == "2026-12-23T19:14:00Z"
    assert platform.chain.passes_read == [ms("2026-11-02T01:00:00")]


@pytest.mark.parametrize(
    "content",
    [
        "",
        "stop",
        "restart now",
        "restart; reboot",
        "restart\nrestart",
        "Restart",
        "rerun",
        "rerun -5",
        "rerun 1.5",
        "rerun 9999999999",
        "rerun ٣",
        b"restart\xff",
        "restart" + " " * 300,
        "backfill 2026-12-01T00:00:00Z",
        "backfill 2026-12-01 2026-12-02",
        "backfill 2026-13-01T00:00:00Z 2026-12-02T00:00:00Z",
        "backfill 2026-12-02T00:00:00Z 2026-12-01T00:00:00Z",
        "backfill 2026-12-02T00:00:00Z 2027-12-01T00:00:00Z",
        # The live pass of 19:00 may still run.
        "backfill 2026-12-23T19:00:00Z 2026-12-23T19:03:00Z",
        # 90 days before the run and one minute.
        "backfill 2026-09-24T19:11:00Z 2026-12-01T00:00:00Z",
    ],
)
def test_what_is_not_a_request_is_refused_and_recorded(platform, no_history, content):
    platform.send(content)
    platform.run("2026-12-23T19:12:00", "2026-12-23T19:12:30")
    [entry] = platform.entries()
    assert entry["status"] == "refused"
    assert entry["result"]
    assert "started" not in entry
    assert not platform.exited
    assert platform.chain.dials == []
    assert list(platform.spool.iterdir()) == []


def test_what_is_not_a_file_never_holds_or_leads_the_collector(platform, no_history):
    secret = platform.data / "secret"
    secret.write_text("restart")
    (platform.spool / "link").symlink_to(secret)
    os.mkfifo(platform.spool / "pipe")
    (platform.spool / "folder").mkdir()
    (platform.spool / "full").mkdir()
    (platform.spool / "full" / "file").write_text("restart")
    (platform.spool / ".half").write_text("rest")
    platform.run("2026-12-23T19:12:00", "2026-12-23T19:12:30")

    assert statuses(platform) == ["refused"] * 3
    assert secret.exists()
    assert sorted(p.name for p in platform.spool.iterdir()) == [".half", "full"]
    platform.send("restart")
    platform.run("2026-12-23T19:13:00", "2026-12-23T19:14:00")
    assert platform.exited


def test_the_queue_holds_ten_and_a_day_a_hundred(platform, no_history):
    platform.chain.on_request = lambda *_: HANG
    for _ in range(12):
        platform.send("rerun 5")
    with pytest.MonkeyPatch.context() as patch:
        # Nothing is carried out, so all of them wait.
        patch.setattr("collector.requests.Requests.run", lambda self, work: None)
        platform.run("2026-12-23T19:12:00", "2026-12-23T19:12:30")
        assert statuses(platform) == ["waiting"] * 10 + ["refused"] * 2
        assert "10 requests are waiting" in platform.entries()[-1]["result"]

        for _ in range(100):
            platform.send("nonsense")
        platform.run("2026-12-23T19:13:00", "2026-12-23T19:13:30")
        assert len(platform.entries()) == 100
        assert len(list(platform.spool.iterdir())) == 12

        platform.run("2026-12-24T00:01:00", "2026-12-24T00:01:30")
        assert len(platform.entries()) == 112
        assert list(platform.spool.iterdir()) == []


def test_folders_that_stay_do_not_hold_up_the_rest(platform, no_history):
    for number in range(110):
        (platform.spool / f"folder-{number}").mkdir()
        (platform.spool / f"folder-{number}" / "file").write_text("")
    platform.send("restart")
    os.utime(platform.spool / "file-0")
    platform.run("2026-12-23T19:12:00", "2026-12-23T19:13:00")
    assert platform.exited


def test_a_request_whose_entry_cannot_be_written_waits_in_the_spool(
    platform, no_history, monkeypatch
):
    def full(*_):
        raise OSError("disk full")

    platform.send("rerun 5")
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr("collector.requests.replace_file", full)
        platform.run("2026-12-23T19:12:00", "2026-12-23T19:13:00")
    assert platform.entries() == []
    platform.run("2026-12-23T19:13:00", "2026-12-23T19:14:00")
    assert statuses(platform) == ["failed"]


def test_a_damaged_entry_does_not_stop_the_collector(platform, no_history, caplog):
    platform.record.mkdir()
    damaged = platform.record / "20261223T010000-000.json"
    damaged.write_text("")
    platform.send("restart")
    platform.run("2026-12-23T19:12:00", "2026-12-23T19:13:00")
    assert platform.exited
    assert "20261223T010000-000.json is damaged" in caplog.text


def test_a_backfill_is_not_done_while_events_of_its_range_are_missed(platform, no_history):
    past = platform.chain
    platform.run("2026-12-23T16:59:50", "2026-12-23T17:01:00")
    # The passes of 17:30 to 18:30 are missed, so most blocks up to 19:00 have no events.
    past.on_request = lambda url, *_: (
        {"error": {"code": 1, "message": "busy"}} if url in ARCHIVES else None
    )
    platform.run("2026-12-23T18:59:50", "2026-12-23T19:10:00")
    platform.send("backfill 2026-12-23T18:00:00Z 2026-12-23T18:00:00Z")
    platform.send("backfill 2026-12-20T18:00:00Z 2026-12-20T18:00:00Z")
    platform.run("2026-12-23T19:12:00", "2026-12-23T19:13:00")
    first, second = platform.entries()
    assert first["status"] == "failed"
    assert " 0 blocks" not in first["result"]
    # Its hour is from before the first live pass.
    assert "0 blocks" in second["result"]

    past.on_request = lambda *_: None
    platform.send("backfill 2026-12-23T18:00:00Z 2026-12-23T18:00:00Z")
    platform.run("2026-12-23T19:14:00", "2026-12-23T19:15:00")
    assert statuses(platform)[-1] == "done"


def test_a_backfill_waits_for_the_first_history(platform):
    """An old hour alone would make the 90 days of the drawdown look complete."""
    platform.send("backfill 2026-10-01T01:00:00Z 2026-10-01T01:00:00Z")
    platform.run("2026-12-23T19:12:00", "2026-12-23T19:12:10")
    [entry] = platform.entries()
    assert (entry["status"], entry["result"]) == (
        "failed",
        "The collector is still reading its first history.",
    )


def test_a_stop_during_a_rerun_keeps_the_pass_as_it_was(platform, screen, no_history):
    screen.live()
    before = rows(platform.data, "SELECT * FROM figure ORDER BY 1, 2, 3, 4")
    block = rows(platform.data, "SELECT block FROM pass")[0][0]

    def stop(url, method, params):
        if method == "state_call":
            raise Stopped

    platform.chain.on_request = stop
    platform.send(f"rerun {block}")
    platform.run("2026-12-23T19:12:00", "2026-12-23T19:13:00")
    assert statuses(platform) == ["running"]
    platform.chain.on_request = lambda *_: None
    platform.run("2026-12-23T19:13:00", "2026-12-23T19:14:00")
    assert statuses(platform) == ["interrupted"]
    assert rows(platform.data, "SELECT * FROM figure ORDER BY 1, 2, 3, 4") == before


def test_a_rerun_does_not_count_the_reading_it_replaces(platform, screen):
    """The pass is at midnight, so its own price is one of the daily prices."""
    screen.fill()
    past = platform.chain
    past.clock.now = ms("2026-12-24T00:00:00") / 1000
    right = past.price
    past.price = lambda netuid, time_ms: right(netuid, time_ms) * 5
    with open_store(platform.data / "store.sqlite3") as db:
        taken = run_pass(
            db, platform.data, "abc", connect_factory=past.connect, now=lambda: past.clock.now
        )
    past.price = right
    drawdown = (
        "SELECT value, status FROM figure WHERE figure = 'drawdown_90d' AND netuid = 64"
        f" AND block = {taken.block}"
    )
    platform.send(f"rerun {taken.block}")
    platform.run("2026-12-24T00:12:00", "2026-12-24T00:13:00")
    assert statuses(platform) == ["done"]
    assert rows(platform.data, drawdown) == [(0, "ok")]


def test_gaps_are_watched_while_a_request_takes_all_the_time(platform, no_history, monkeypatch):
    watched = []
    monkeypatch.setattr("collector.gaps.watch", lambda db, data, now: watched.append(now))

    def slow(url, method, params):
        if url in ARCHIVES and method == "chain_getHeader":
            platform.chain.clock.now += 1700

    platform.chain.on_request = slow
    platform.send("backfill 2026-11-01T01:00:00Z 2026-11-01T04:00:00Z")
    platform.run("2026-12-23T19:01:00", "2026-12-23T19:31:00")
    assert watched


def test_entries_are_kept_for_90_days(platform, no_history):
    platform.send("nonsense")
    platform.run("2026-09-24T12:00:00", "2026-09-24T12:00:30")
    platform.run("2026-12-23T11:59:00", "2026-12-23T11:59:20")
    assert len(platform.entries()) == 1
    platform.run("2026-12-23T12:01:00", "2026-12-23T12:01:20")
    assert platform.entries() == []


def test_a_request_during_a_pass_does_not_fail_it(platform, no_history):
    def send_one(url, method, params):
        if not platform.sent:
            platform.send("rerun 5")

    platform.chain.on_request = send_one
    platform.run("2026-12-23T18:59:50", "2026-12-23T19:02:00")
    assert rows(platform.data, "SELECT count(*) FROM pass WHERE origin = 'live'") == [(1,)]
    assert statuses(platform) == ["failed"]


def test_health_shows_that_a_request_is_under_way(platform, no_history):
    seen = []
    health = platform.data / "health.json"
    platform.chain.on_request = lambda *_: seen.append(json.loads(health.read_text())["idle"])
    platform.send("backfill 2026-11-01T01:00:00Z 2026-11-01T01:00:00Z")
    platform.run("2026-12-23T19:12:00", "2026-12-23T19:13:00")
    assert set(seen) == {False}
    assert json.loads(health.read_text())["idle"]


def test_a_spool_that_cannot_be_used_leaves_no_health_file(platform, no_history):
    platform.spool.rmdir()
    platform.spool.write_text("")
    with pytest.raises(OSError):
        platform.run("2026-12-23T19:12:00", "2026-12-23T19:13:00")
    assert not (platform.data / "health.json").exists()
