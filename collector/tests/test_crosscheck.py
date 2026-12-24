"""Recorded TaoStats answers go in with the chain at the same blocks. Marks and records come out."""

import json
import logging
import socket
import threading
import time
from datetime import datetime
from http.client import HTTPException
from types import SimpleNamespace

import pytest
from conftest import FIXTURE, SCREEN_AT, at, figure, ms, rows
from test_shapes import altered, own_metadata  # noqa: F401

from collector import crosscheck, recompute, review, sources, store, taostats, wire
from collector.fetch import Refused
from collector.model import Conflict
from collector.readings import ReadFailure
from collector.taostats import API, TaoStats

CHECK = wire.load(FIXTURE.with_name("cross-check.json.gz"))
KEY = "tao-a-secret:a-signature"
CALLS = 5


class Answers:
    """TaoStats as recorded. Tests may damage its answers."""

    def __init__(self) -> None:
        self.bodies = json.loads(json.dumps(CHECK["taostats"]))
        self.asked: list[str] = []
        self.on_call = lambda name: None

    def get(self, url: str, headers: dict[str, str]) -> bytes:
        assert headers["Authorization"] == KEY
        name = url.removeprefix(API).split("?")[0]
        self.asked.append(name)
        self.on_call(name)
        return json.dumps(self.bodies[url]).encode()

    def row(self, name: str, netuid: int | None = None) -> dict:
        found = next(b for url, b in self.bodies.items() if url.removeprefix(API).startswith(name))
        return next(r for r in found["data"] if netuid is None or r["netuid"] == netuid)


@pytest.fixture
def answers(collector, chain):
    chain.responses |= CHECK["responses"]
    answers = Answers()
    collector.stats = TaoStats(KEY, answers.get)
    return answers


def refuse(code: int, only: str = ""):
    def answer(name: str) -> None:
        if only in name:
            raise Refused(f"HTTP {code}", code)

    return answer


def marked(document: dict) -> set[tuple[int, str]]:
    found = {(0, n) for n, one in document["network"].items() if one["status"] == "mismatch"}
    for one in document["subnets"]:
        for name, held in (one["figures"] | one["flags"]).items():
            found |= {(one["netuid"], name)} if held["status"] == "mismatch" else set()
    return found


def test_an_hourly_check_that_agrees_marks_nothing(collector, answers):
    collector.run("18:05:00", "19:40:00")

    document = collector.read("pass.json")
    assert marked(document) == set()
    # The checks were at 18:05 and after the 19:00 pass.
    assert document["pass"]["cross_checked"] == "2026-12-23T19:00:00Z"
    assert len(answers.asked) == 2 * CALLS
    assert rows(collector.data, "SELECT count(*) FROM cross_check") == [(10,)]
    assert rows(collector.data, "SELECT count(*) FROM conflict") == [(0,)]


def test_no_check_shows_no_time(collector):
    collector.run("18:50:00", "19:10:00")
    assert collector.read("pass.json")["pass"]["cross_checked"] is None


def test_a_disagreement_marks_the_figures_and_keeps_the_chain_value(collector, answers):
    held = int(answers.row("subnets/pools", 64)["tao_in_pool"])
    block = answers.row("subnets/pools", 64)["block_number"]
    collector.run("17:05:00", "17:31:00")
    before = collector.read("pass.json")
    assert marked(before) == set()

    answers.row("subnets/pools", 64)["tao_in_pool"] = str(5 * 10**9)
    collector.run("18:05:00", "18:31:00")

    after = collector.read("pass.json")
    assert figure(after, "pool_tao")["value"] == figure(before, "pool_tao")["value"]
    reason = figure(after, "pool_tao")["reason"]
    assert reason.startswith(f"TaoStats has 5 for Pool TAO at block {block:,}. The chain has ")
    # Also the figures made from it, and no other subnet.
    assert {"pool_tao", "buy_depth", "long_held_premium"} <= {name for _, name in marked(after)}
    assert {netuid for netuid, _ in marked(after)} == {64}
    assert (64, "prune_rank") not in marked(after)
    assert rows(
        collector.data, "SELECT input, netuid, chain_value, taostats_value FROM conflict"
    ) == [("pool_tao", 64, held, 5 * 10**9)]
    assert rows(
        collector.data,
        "SELECT status FROM figure WHERE figure = 'pool_tao' AND netuid = 64 ORDER BY block",
    )[-1] == ("mismatch",)


def test_a_mark_goes_when_the_next_check_agrees(collector, answers):
    right = answers.row("subnets/pools", 64)["price"]
    answers.row("subnets/pools", 64)["price"] = "9.5"
    collector.run("17:05:00", "17:31:00")
    assert (64, "alpha_price") in marked(collector.read("pass.json"))
    answers.row("subnets/pools", 64)["price"] = right
    collector.run("18:05:00", "18:31:00")
    assert marked(collector.read("pass.json")) == set()


@pytest.mark.parametrize(("off_by", "expected"), [(1, set()), (3, {"alpha_price"})])
def test_the_price_may_differ_by_rounding(collector, answers, off_by, expected):
    row = answers.row("subnets/pools", 64)
    row["price"] = f"{float(row['price']) + off_by * 1e-9:.9f}"
    collector.run("18:05:00", "18:31:00")
    assert expected <= {name for _, name in marked(collector.read("pass.json"))}
    assert bool(expected) == bool(marked(collector.read("pass.json")))


@pytest.mark.parametrize(("factor", "expected"), [(1.009, set()), (1.011, {(0, "tao_usd")})])
def test_the_tao_price_has_a_band_of_one_percent(collector, answers, factor, expected):
    # The chain's own price at that block, from a conflict that a wild price makes.
    answers.row("price")["price"] = "1"
    collector.run("17:05:00", "17:06:00")
    found = rows(collector.data, "SELECT chain_value FROM conflict WHERE input = 'tao_usd'")
    answers.row("price")["price"] = str(found[0][0] / 10**9 * factor)
    collector.run("18:05:00", "18:31:00")
    assert marked(collector.read("pass.json")) == expected


def test_prune_ranks_are_numbered_again_without_immune_subnets(collector, answers):
    ranked = sorted(
        (r for r in CHECK["taostats"][f"{API}subnets/deregistrations?limit=200"]["data"]),
        key=lambda r: r["rank"],
    )
    # An immune subnet is ranked before some others, so the raw numbers are not ours.
    immune = next(i for i, r in enumerate(ranked) if r["is_immune"])
    assert any(not r["is_immune"] for r in ranked[immune:])
    first, second = [r["netuid"] for r in ranked if not r["is_immune"]][:2]
    one = answers.row("subnets/deregistrations", first)
    other = answers.row("subnets/deregistrations", second)
    one["rank"], other["rank"] = other["rank"], one["rank"]
    collector.run("18:05:00", "18:31:00")
    assert marked(collector.read("pass.json")) == {(first, "prune_rank"), (second, "prune_rank")}


@pytest.mark.parametrize(
    ("endpoint", "field", "value", "name"),
    [
        ("subnets/hyperparameters", "transfers_enabled", None, "transfers_off"),
        ("subnets/hyperparameters", "epoch_consensus", "Null", "null_consensus"),
        ("subnets/metrics", "owner_share", "0.5", "owner_share_high"),
        ("subnets/pools", "lifted_tao_short", "77", "open_shorts"),
    ],
)
def test_each_endpoint_marks_its_figures(collector, answers, endpoint, field, value, name):
    row = answers.row(endpoint, 64)
    row[field] = not row[field] if value is None else value
    collector.run("18:05:00", "18:31:00")
    assert (64, name) in marked(collector.read("pass.json"))


def test_a_429_ends_the_calls_of_the_hour(collector, answers):
    answers.on_call = refuse(429)
    collector.run("18:05:00", "19:40:00")
    # One at 18:05, and one after the 19:00 pass.
    assert len(answers.asked) == 2
    assert collector.dials == ["18:30:00", "19:00:00", "19:30:00"]
    assert collector.read("pass.json")["pass"]["cross_checked"] is None


def test_a_failure_is_tried_again_in_the_next_hour_and_leaves_the_others(collector, answers):
    answers.on_call = refuse(500, "metrics")
    collector.run("18:05:00", "18:58:00")
    assert len(answers.asked) == CALLS
    done = {name for (name,) in rows(collector.data, "SELECT endpoint FROM cross_check")}
    assert len(done) == CALLS - 1 and "subnets/metrics" not in done
    assert collector.read("pass.json")["pass"]["cross_checked"] is None

    answers.on_call = lambda name: None
    collector.run("18:58:00", "19:31:00")
    assert len(answers.asked) == 2 * CALLS
    assert collector.read("pass.json")["pass"]["cross_checked"] == "2026-12-23T19:00:00Z"


@pytest.mark.parametrize("damage", ["old", "pages", "field", "part", "block"])
def test_answers_of_no_use_are_not_compared(collector, answers, chain, damage):
    pools = answers.bodies[f"{API}subnets/pools?limit=200"]
    if damage == "old":
        for row in pools["data"]:
            row["timestamp"] = "2026-12-23T15:00:00.000Z"
    elif damage == "pages":
        pools["pagination"]["next_page"] = 2
    elif damage == "field":
        for row in pools["data"]:
            del row["price"]
    elif damage == "part":
        # TaoStats is in the middle of an update. The others would lose their marks.
        answers.row("subnets/pools", 64)["block_number"] -= 1
    else:
        for row in pools["data"]:
            row["block_number"] = 99_999_999
        # The chain has no such block, nor the one of the price, which is found from it.
        for block in range(99_999_000, 100_000_000):
            chain.responses[json.dumps(["chain_getBlockHash", [block]])] = {"result": None}
    collector.run("18:05:00", "18:31:00")
    done = {name for (name,) in rows(collector.data, "SELECT endpoint FROM cross_check")}
    assert "subnets/pools" not in done and "subnets/metrics" in done
    assert marked(collector.read("pass.json")) == set()


def test_a_chain_that_does_not_answer_fails_no_pass(collector, answers, monkeypatch):
    async def fail(*_args):
        raise ConnectionError("refused")

    monkeypatch.setattr("collector.crosscheck.readings_at", fail)
    collector.run("18:05:00", "18:31:00")
    assert collector.read("pass.json")["pass"]["cross_checked"] is None


def test_the_check_comes_before_backfill(collector, answers, monkeypatch):
    seen = []
    monkeypatch.setattr("collector.backfill.run", lambda *_: seen.append(len(answers.asked)))
    collector.run("18:05:00", "18:31:00")
    assert seen[0] == CALLS


@pytest.mark.parametrize(
    ("made", "cap", "until"),
    [
        ("2026-12-23T18:04:30", 14, "2026-12-23T18:05:31"),
        ("2026-12-23T00:00:01", 1_500, "2026-12-24T00:00:01"),
        ("2026-12-01T00:00:01", 21_000, "2027-01-01T00:00:01"),
    ],
)
def test_the_caps_hold_after_a_restart(tmp_path, made, cap, until):
    calls = []

    def ask(time: str) -> None:
        # Each one opens the store again, as a restart does.
        with store.open_store(tmp_path / "store.sqlite3") as db:
            now = datetime.fromisoformat(f"{time}+00:00").timestamp()
            answer = b'{"data": [{}], "pagination": {"next_page": null}}'
            TaoStats(KEY, lambda *_: calls.append(time) or answer).rows(db, "x", now)

    with store.open_store(tmp_path / "store.sqlite3") as db, db:
        db.executemany("INSERT INTO taostats_call VALUES (?)", [(ms(made),)] * (cap - 1))
    ask("2026-12-23T18:05:00")
    with pytest.raises(taostats.Wait):
        ask("2026-12-23T18:05:01")
    ask(until)
    assert calls == ["2026-12-23T18:05:00", until]


def test_the_key_reaches_no_log_store_or_file(collector, chain, server, caplog, monkeypatch):
    caplog.set_level(logging.DEBUG)
    monkeypatch.setattr(taostats, "API", server.url)
    # A key with a line break makes a fault whose text holds the key.
    collector.stats = TaoStats("tao-a-secret\n:sig")
    collector.run("18:05:00", "18:31:00")
    assert "ValueError" in caplog.text
    assert "a-secret" not in caplog.text
    for path in collector.data.rglob("*"):
        assert path.is_dir() or b"a-secret" not in path.read_bytes()


@pytest.fixture
def server(monkeypatch):
    """Answers on this machine with what `reply` writes. Its address passes as a public one."""
    listener = socket.create_server(("127.0.0.1", 0))
    this = SimpleNamespace(asked=[], reply=lambda sock: None)

    def serve() -> None:
        while True:
            try:
                sock, _ = listener.accept()
            except OSError:
                return
            with sock:
                this.asked.append(sock.recv(4096).decode())
                try:
                    this.reply(sock)
                except OSError:
                    pass

    threading.Thread(target=serve, daemon=True).start()
    port = listener.getsockname()[1]
    address = [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", port))]
    monkeypatch.setattr("socket.getaddrinfo", lambda *_args, **_kwargs: address)
    monkeypatch.setattr("collector.fetch._public_address", lambda *_: "127.0.0.1")
    this.url = f"http://taostats.test:{port}/v1/"
    yield this
    listener.close()


def test_a_redirect_does_not_get_the_key(server):
    server.reply = lambda sock: sock.sendall(
        b"HTTP/1.1 302 Found\r\nLocation: /elsewhere\r\nContent-Length: 0\r\n\r\n"
    )
    with pytest.raises(Refused):
        taostats.get(server.url, {"Authorization": KEY})
    assert len(server.asked) == 1 and f"Authorization: {KEY}" in server.asked[0]


def test_slow_headers_do_not_hold_the_collector(server, monkeypatch):
    def trickle(sock) -> None:
        for byte in b"HTTP/1.1 200 OK\r\nX-Slow: " + b"a" * 100:
            sock.sendall(bytes([byte]))
            time.sleep(0.05)

    server.reply = trickle
    monkeypatch.setattr(taostats, "CALL_SECONDS", 0.5)
    began = time.monotonic()
    with pytest.raises((Refused, OSError, HTTPException)):
        taostats.get(server.url, {})
    assert 0.4 < time.monotonic() - began < 2
    assert len(server.asked) == 1


def test_a_slow_taostats_does_not_cost_a_pass(collector, answers):
    def hang(name: str) -> None:
        collector.clock.now += 20
        raise TimeoutError

    answers.on_call = hang
    collector.run("18:28:20", "18:31:00")
    assert 0 < len(answers.asked) < CALLS
    assert collector.dials == ["18:30:00"]


def test_a_failed_chain_read_is_no_agreement(collector, answers, monkeypatch):
    answers.row("subnets/pools", 64)["tao_in_pool"] = "5"
    collector.run("17:05:00", "17:31:00")
    assert (64, "pool_tao") in marked(collector.read("pass.json"))

    whole = crosscheck.readings_at

    async def fail_one(connection, block, reads):
        found = await whole(connection, block, reads)
        if "pool_tao" in found.results:
            found.results["pool_tao"] = ReadFailure("no such item")
        return found

    monkeypatch.setattr(crosscheck, "readings_at", fail_one)
    collector.run("18:05:00", "18:31:00")
    # The mark of the last whole check stays, and so does its time.
    assert (64, "pool_tao") in marked(collector.read("pass.json"))
    assert collector.read("pass.json")["pass"]["cross_checked"].startswith("2026-12-23T17:05")


def test_a_missing_value_costs_only_itself(collector, answers):
    row = answers.row("subnets/metrics", 64)
    row["burn_share"], row["owner_share"] = None, "0.5"
    collector.run("18:05:00", "18:31:00")
    assert rows(collector.data, "SELECT input, netuid FROM conflict") == [("owner_share", 64)]


def test_a_subnet_that_is_dissolving_is_left_out(collector, answers, monkeypatch):
    whole = crosscheck.readings_at

    async def dissolve(connection, block, reads):
        found = await whole(connection, block, reads)
        if "added" in found.results:
            found.results["added"][1] = False
        return found

    monkeypatch.setattr(crosscheck, "readings_at", dissolve)
    collector.run("18:05:00", "18:31:00")
    done = {name for (name,) in rows(collector.data, "SELECT endpoint FROM cross_check")}
    assert "subnets/deregistrations" in done


def test_a_call_from_the_future_does_not_stop_the_checks(collector, answers):
    with store.open_store(collector.data / "store.sqlite3") as db:
        store.save_taostats_call(db, ms("2030-01-01T00:00:00"))
    collector.run("18:05:00", "18:31:00")
    assert len(answers.asked) == CALLS


def test_a_missing_or_empty_key_means_no_check(tmp_path):
    (tmp_path / "empty").write_text("\n")
    (tmp_path / "key").write_text(f"{KEY}\n")
    assert taostats.open_taostats(tmp_path / "empty") is None
    assert taostats.open_taostats(tmp_path / "none") is None
    assert taostats.open_taostats(tmp_path / "key") is not None


def conflict(data, time_ms: int, registered_at: int = 4531295) -> None:
    found = [Conflict("pool_tao", 64, registered_at, 2, 1)]
    with store.open_store(data / "store.sqlite3") as db:
        store.save_cross_check(db, "subnets/pools", time_ms, 9787000, found)


def test_only_live_passes_are_marked(screen):
    conflict(screen.data, SCREEN_AT - 3_600_000)
    screen.fill()
    assert rows(screen.data, "SELECT count(*) FROM figure WHERE status = 'mismatch'") == [(0,)]
    assert figure(screen.live(), "pool_tao")["status"] == "mismatch"


@pytest.mark.parametrize(("hours", "registered_at"), [(25, 4531295), (-1, 4531295), (1, 4531294)])
def test_a_check_marks_its_own_subnet_for_a_day(screen, hours, registered_at):
    conflict(screen.data, SCREEN_AT - hours * 3_600_000, registered_at)
    assert marked(screen.live()) == set()


def test_mismatch_outranks_unreviewed_and_stays_after_the_review(collect, chain, monkeypatch):
    chain.responses = altered(chain.responses, "", "")
    conflict(collect.data, round(at("18:30:00") * 1000))
    document = collect.run()
    assert figure(document, "pool_tao")["status"] == "mismatch"
    assert figure(document, "pool_tao", 1)["status"] == "unreviewed"

    monkeypatch.setattr(review, "REVIEWED_SPEC", 603)
    with store.open_store(collect.data / "store.sqlite3") as db:
        recompute.run(db, "later", lambda: None)
    sql = "SELECT netuid, status FROM figure WHERE figure = 'pool_tao' AND netuid IN (1, 64)"
    assert rows(collect.data, sql) == [(1, "ok"), (64, "mismatch")]


def test_the_committed_read_map_is_that_of_the_code():
    assert sources.read_map(wire.readings(FIXTURE)) == crosscheck.FIGURES_BY_READ


def test_every_compared_input_marks_a_figure():
    for one in crosscheck.BY_NAME.values():
        assert one.marks or crosscheck.FIGURES_BY_READ[one.reads[0]], one.label
