"""The collector runs on a simulated clock and recorded chain reads. Its files come out."""

import io
import json
import sqlite3
from contextlib import closing
from datetime import UTC, datetime
from types import SimpleNamespace

import pytest
from conftest import Stopped, rows, subnet
from jsonschema import Draft202012Validator
from PIL import Image
from test_shapes import altered, own_metadata  # noqa: F401

from collector.chain import ENDPOINTS
from collector.document import SCHEMA
from collector.loop import run_loop
from collector.specs import TESTNET
from collector.wire import Replay


def at(time: str) -> float:
    """A time on the day of the recorded block, which is from 18:59:24."""
    return datetime.fromisoformat(f"2026-12-23T{time}+00:00").timestamp()


@pytest.fixture
def collector(tmp_path, chain, monkeypatch):
    """Run the collector over a stretch of time. `on_connect` sees every dial.

    No history is wanted here: test_backfill.py covers the backfill.
    """
    monkeypatch.setattr("collector.backfill.HOURLY_DAYS", 0)
    monkeypatch.setattr("collector.backfill.DAILY_DAYS", 0)
    monkeypatch.setattr("collector.store.undated_registrations", lambda db: [])
    clock = SimpleNamespace(now=0.0)
    this = SimpleNamespace(
        clock=clock,
        data=tmp_path,
        dials=[],
        on_connect=lambda: None,
        on_wait=lambda: None,
        get_logo=lambda url: b"",
        testnet=Replay({}),
    )
    replay_connect = chain.connect

    async def connect(url):
        if url == TESTNET:
            return await this.testnet.connect(url)
        this.dials.append(datetime.fromtimestamp(clock.now, UTC).strftime("%H:%M:%S"))
        this.on_connect()
        return await replay_connect(url)

    def run(start: str, stop: str | None, commit: str = "abc1234") -> None:
        clock.now = at(start)

        def sleep(seconds: float) -> None:
            this.on_wait()
            clock.now += seconds
            # Without a stop time, end after the first pass.
            if clock.now >= at(stop) if stop else this.dials:
                raise Stopped

        with pytest.raises(Stopped):
            run_loop(
                tmp_path,
                commit,
                connect_factory=connect,
                now=lambda: clock.now,
                sleep=sleep,
                get_logo=this.get_logo,
            )

    def read(name: str) -> dict:
        return json.loads((tmp_path / name).read_text())

    this.run, this.read = run, read
    return this


def refuse():
    raise ConnectionRefusedError("refused")


def test_passes_run_on_the_half_hour_slots(collector):
    collector.run("18:17:13", "19:40:00")

    assert collector.dials == ["18:30:00", "19:00:00", "19:30:00"]
    assert collector.read("pass.json")["pass"]["block"] == 9787326


def test_logos_come_after_the_pass_and_show_from_the_next(collector):
    out = io.BytesIO()
    Image.new("RGB", (10, 10), "red").save(out, "PNG")
    asked = []

    def get_logo(url: str) -> bytes:
        # The pass is complete and a deploy may stop the collector.
        assert collector.read("health.json")["idle"]
        assert subnet(collector.read("pass.json"), 64)["logo"] is None
        asked.append(url)
        return out.getvalue()

    collector.get_logo = get_logo
    collector.run("18:29:50", "18:31:00")
    assert len(asked) > 100
    collector.run("18:59:50", "19:01:00")

    path = subnet(collector.read("pass.json"), 64)["logo"]
    assert (collector.data / path).read_bytes().startswith(b"\x89PNG")


def test_logos_that_fail_do_not_stop_the_passes(collector, monkeypatch):
    def fail(*_args):
        raise OSError("disk full")

    monkeypatch.setattr("collector.logos.refresh", fail)
    collector.run("18:50:00", "19:31:00")
    assert collector.dials == ["19:00:00", "19:30:00"]


def test_failed_pass_leaves_the_last_one_and_the_next_slot_runs(collector):
    collector.run("18:20:00", "18:40:00", commit="first")
    collector.on_connect = refuse
    collector.run("18:50:00", "19:10:00", commit="second")
    assert collector.read("pass.json")["pass"]["commit"] == "first"

    collector.on_connect = lambda: None
    collector.dials.clear()
    collector.run("19:20:00", "19:40:00", commit="third")
    assert collector.dials == ["19:30:00"]
    assert collector.read("pass.json")["pass"]["commit"] == "third"


def test_health_shows_the_commit_after_startup_with_no_chain_call(collector):
    (collector.data / "health.json").write_text('{"commit": "old", "idle": true}')

    collector.run("18:47:00", "18:48:00", commit="abc1234")

    assert collector.dials == []
    assert collector.read("health.json") == {"commit": "abc1234", "idle": True}


def test_health_is_not_idle_during_a_pass(collector):
    seen = []
    collector.on_connect = lambda: seen.append(collector.read("health.json")["idle"])

    collector.run("18:50:00", "19:10:00")

    assert seen == [False]
    assert collector.read("health.json")["idle"] is True


def test_startup_that_fails_leaves_no_health_file(collector):
    (collector.data / "health.json").write_text('{"commit": "abc1234", "idle": true}')
    (collector.data / "store.sqlite3").write_text("not a database, and longer than its header")

    with pytest.raises(sqlite3.DatabaseError):
        run_loop(collector.data, "abc1234")

    assert not (collector.data / "health.json").exists()


def test_heartbeat_is_fresh_at_each_endpoint_of_a_pass(collector):
    def lose_endpoint():
        # Raises if the pass has not written it again since the last endpoint.
        (collector.data / "heartbeat").unlink()
        refuse()

    collector.on_connect = lose_endpoint
    collector.run("18:59:55", "19:00:05")

    assert len(collector.dials) == len(ENDPOINTS)


def test_heartbeat_is_fresh_while_waiting(collector):
    beats = []

    def note():
        beats.append((collector.data / "heartbeat").read_text())

    collector.on_wait = note
    collector.run("18:59:35", "19:00:05")
    assert beats == ["2026-12-23T18:59:35Z", "2026-12-23T18:59:45Z", "2026-12-23T18:59:55Z"] + [
        "2026-12-23T19:00:00Z"
    ]


def test_store_can_be_read_during_a_pass_and_its_wal_is_truncated_after(collector):
    counts = []

    def read_store():
        path = f"file:{collector.data}/store.sqlite3?mode=ro"
        with closing(sqlite3.connect(path, uri=True)) as db:
            counts.append(db.execute("SELECT count(*) FROM subnet_pass").fetchone()[0])

    wal_sizes = []
    collector.on_connect = read_store
    collector.on_wait = lambda: wal_sizes.append(
        (collector.data / "store.sqlite3-wal").stat().st_size
    )
    collector.run("18:59:55", "19:30:05")

    assert counts == [0, 142]
    assert wal_sizes[-1] == 0
    assert subnet(collector.read("pass.json"), 64)["name"] == "Chutes"


def statuses(collector) -> set[str]:
    """The statuses of the chain readings. The window figures are blank without a history."""
    subnets = collector.read("pass.json")["subnets"]
    return {s["figures"][name]["status"] for s in subnets for name in ("pool_tao", "alpha_price")}


def test_figures_turn_stale_once_the_pass_is_over_an_hour_old(collector):
    collector.run("18:59:55", "19:00:05")
    collector.on_connect = refuse

    collector.run("19:00:10", "19:59:20")
    assert statuses(collector) == {"ok"}

    collector.run("19:59:20", "19:59:45")
    assert statuses(collector) == {"stale"}
    assert subnet(collector.read("pass.json"), 64)["figures"]["alpha_price"] == {
        "value": 0.055148837,
        "status": "stale",
        "reason": "The last pass is over an hour old.",
    }
    Draft202012Validator(SCHEMA).validate(collector.read("pass.json"))


def test_network_figures_turn_stale_and_an_older_pass_json_has_none(collector):
    collector.run("18:59:55", "19:00:05")
    collector.on_connect = refuse
    collector.run("19:59:20", "19:59:45")
    document = collector.read("pass.json")
    assert document["network"]["tao_usd"]["status"] == "stale"

    del document["network"]
    document["subnets"][0]["figures"]["pool_tao"]["status"] = "ok"
    (collector.data / "pass.json").write_text(json.dumps(document))
    collector.run("20:01:00", "20:01:20")
    assert collector.read("pass.json")["subnets"][0]["figures"]["pool_tao"]["status"] == "stale"


def test_stale_outranks_every_status_but_blank(collector):
    collector.run("18:59:55", "19:00:05")
    document = collector.read("pass.json")
    blank = {"value": None, "status": "blank", "reason": "The chain read failed."}
    before = [blank] + [
        {"value": 1.5, "status": status, "reason": "Before."}
        for status in ("mismatch", "unreviewed", "break")
    ]
    for one, figure in zip(document["subnets"], before, strict=False):
        one["figures"]["pool_tao"] = figure
    (collector.data / "pass.json").write_text(json.dumps(document))

    collector.run("20:01:00", "20:02:00")

    after = [s["figures"]["pool_tao"] for s in collector.read("pass.json")["subnets"][:4]]
    assert after[0] == blank
    assert [figure["status"] for figure in after[1:]] == ["stale"] * 3


def test_figures_turn_stale_while_a_pass_tries_its_endpoints(collector):
    collector.run("18:59:55", "19:00:05")
    seen = []

    def fail_slowly():
        seen.append(statuses(collector))
        collector.clock.now += 300
        refuse()

    document = collector.read("pass.json")
    document["pass"]["time"] = "2026-12-23T19:02:00Z"
    (collector.data / "pass.json").write_text(json.dumps(document))
    collector.on_connect = fail_slowly
    collector.run("19:59:55", "20:20:05")

    assert seen == [{"ok"}] + [{"stale"}] * (len(ENDPOINTS) - 1)


@pytest.mark.parametrize(
    ("stepped_to", "dials"),
    [("13:40:00", ["14:00:00"]), ("20:17:00", ["20:30:00"])],
)
def test_clock_step_keeps_passes_on_the_slots(collector, stepped_to, dials):
    collector.on_connect = refuse

    def step():
        collector.on_wait = lambda: None
        collector.clock.now = at(stepped_to)

    collector.on_wait = step
    collector.run("18:40:00", stop=None)

    assert sorted(set(collector.dials)) == dials


def test_endpoint_stuck_on_an_old_head_is_a_failed_endpoint(collector):
    collector.run("19:59:55", "20:00:05")

    assert len(collector.dials) == len(ENDPOINTS)
    assert not (collector.data / "pass.json").exists()


@pytest.mark.parametrize(
    ("code", "message"),
    [(-32005, "Too many requests"), (-32603, "Internal error"), (-32601, "Method not found")],
)
def test_node_error_moves_the_pass_to_the_next_endpoint(collector, chain, code, message):
    key = next(k for k in chain.responses if "current_alpha_price_all" in k)
    good = chain.responses[key]

    def fail_first_endpoint():
        first = len(collector.dials) == 1
        chain.responses[key] = {"error": {"code": code, "message": message}} if first else good

    collector.on_connect = fail_first_endpoint
    collector.run("18:59:55", "19:00:05")

    assert len(collector.dials) == 2
    assert statuses(collector) == {"ok"}


def test_unreadable_pass_json_is_set_aside_and_the_loop_goes_on(collector, caplog):
    (collector.data / "pass.json").write_text("")

    collector.run("18:59:35", "19:00:05")

    assert statuses(collector) == {"ok"}
    assert (collector.data / "pass.json.damaged").read_text() == ""
    assert len([r for r in caplog.records if "pass.json" in r.getMessage()]) == 1


def test_failed_chain_read_blanks_its_figure_and_the_pass_counts(collector, chain):
    key = next(k for k in chain.responses if "current_alpha_price_all" in k)
    chain.responses[key] = {"error": {"code": 4003, "message": "Client error: Execution failed"}}

    collector.run("18:59:55", "19:00:05")

    assert len(collector.dials) == 1
    figures = subnet(collector.read("pass.json"), 64)["figures"]
    assert (figures["pool_tao"]["status"], figures["alpha_price"]["status"]) == ("ok", "blank")


def test_a_review_is_applied_at_startup_before_any_pass(collector, chain, monkeypatch):
    chain.responses = altered(chain.responses, "", "")
    collector.run("18:59:50", "19:01:00")
    marks = "SELECT DISTINCT status FROM figure WHERE value IS NOT NULL"
    assert rows(collector.data, marks) == [("unreviewed",)]

    monkeypatch.setattr("collector.review.REVIEWED_SPEC", 603)
    collector.dials.clear()
    collector.run("19:05:00", "19:06:00")
    assert rows(collector.data, marks) == [("ok",)]
    assert collector.dials == []
