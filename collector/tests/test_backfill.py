"""The collector starts on an empty store, against a chain with a past. Its store comes out."""

import json
from datetime import UTC, datetime

import pytest
from conftest import HANG, RECORDED_BLOCK, Stopped, ms, rows

from collector.chain import ARCHIVES
from collector.collect import run_pass
from collector.loop import run_loop
from collector.model import DAY_MS, HOUR_MS
from collector.store import open_store

ARCHIVE = "wss://archive.chain.opentensor.ai:443"
SHUKUZO = "wss://finney.shukuzo.org"


def stamp(time_ms: int) -> str:
    return datetime.fromtimestamp(time_ms / 1000, UTC).strftime("%Y-%m-%dT%H:%M:%S")


def start(past, data, time: str, ticks: int = 1) -> None:
    """Start the collector at `time` and stop it after some ticks of its wait for a slot."""
    past.clock.now = ms(time) / 1000

    def sleep(seconds: float) -> None:
        nonlocal ticks
        ticks -= 1
        past.clock.now += seconds
        if ticks <= 0:
            raise Stopped

    with pytest.raises(Stopped):
        run_loop(
            data, "abc1234", connect_factory=past.connect, now=lambda: past.clock.now, sleep=sleep
        )


def test_first_start_reads_30_days_hourly_then_60_midnights_newest_first(past, tmp_path):
    start(past, tmp_path, "2026-12-23T19:12:00")

    hourly = [ms("2026-12-23T19:00:00") - n * HOUR_MS for n in range(720)]
    midnights = [ms("2026-11-23T00:00:00") - n * DAY_MS for n in range(60)]
    assert past.passes_read == hourly + midnights
    assert stamp(past.passes_read[-1]) == "2026-09-25T00:00:00"
    assert rows(tmp_path, "SELECT origin, count(*) FROM pass GROUP BY origin") == [
        ("backfilled", 780)
    ]


@pytest.fixture
def two_days(monkeypatch):
    """A shorter history, for tests that do not depend on its length."""
    monkeypatch.setattr("collector.backfill.HOURLY_DAYS", 1)
    monkeypatch.setattr("collector.backfill.DAILY_DAYS", 2)


def test_interrupted_backfill_resumes_without_reading_stored_passes_again(past, two_days, tmp_path):
    def stop_in_the_tenth(url, method, params):
        if len(past.passes_read) == 9 and method == "chain_getHeader":
            raise Stopped

    past.on_request = stop_in_the_tenth
    start(past, tmp_path, "2026-12-23T19:12:00")
    assert rows(tmp_path, "SELECT count(*) FROM pass") == [(9,)]

    first = past.passes_read.copy()
    past.passes_read.clear()
    past.on_request = lambda *_: None
    start(past, tmp_path, "2026-12-23T19:14:00")

    assert not set(first) & set(past.passes_read)
    assert len(first) + len(past.passes_read) == 24 + 1
    past.dials.clear()
    start(past, tmp_path, "2026-12-23T19:15:00")
    assert past.dials == []


@pytest.mark.parametrize(
    ("pause_ms", "nearest"),
    # The block due at 18:00:00 comes this much early, and the next one at 18:00:12.
    [(8_000, "2026-12-23T17:59:52"), (20_000, "2026-12-23T18:00:12")],
)
def test_pass_is_read_at_the_block_nearest_its_slot(past, two_days, tmp_path, pause_ms, nearest):
    past.halts = {past.block_at(ms("2026-12-23T18:00:00")): pause_ms}
    start(past, tmp_path, "2026-12-23T19:12:00")

    slot = ms("2026-12-23T18:00:00")
    found = rows(tmp_path, f"SELECT time_ms FROM slot JOIN pass USING (block) WHERE slot_ms={slot}")
    assert [stamp(time_ms) for (time_ms,) in found] == [nearest]


def test_slots_inside_a_chain_halt_share_one_pass(past, two_days, tmp_path):
    past.halts = {RECORDED_BLOCK - 1500: 5 * HOUR_MS}
    start(past, tmp_path, "2026-12-23T19:12:00")

    # The halt runs from 08:59 to 13:59. The slots from 09:00 to 11:00 are nearest the block
    # before it, and those of 12:00 and 13:00 are nearest the block after it.
    assert rows(tmp_path, "SELECT count(*), count(DISTINCT block) FROM slot") == [(25, 22)]
    assert len(past.passes_read) == 22
    past.dials.clear()
    start(past, tmp_path, "2026-12-23T19:14:00")
    assert past.dials == []


def test_slot_inside_a_halt_is_found_in_few_calls(past, two_days, tmp_path):
    """At one call a second, a search block by block would outlast the time an archive gets."""
    past.halts = {past.block_at(ms("2026-12-23T15:30:00")): HOUR_MS}
    start(past, tmp_path, "2026-12-23T19:12:00")

    assert rows(tmp_path, "SELECT count(*) FROM slot") == [(25,)]
    searched = [params for method, params in past.requests if method == "chain_getBlockHash"]
    assert len(searched) < 25 * 4


def test_archive_behind_the_clock_still_fills_the_older_slots(past, two_days, tmp_path):
    head = past.block_at(ms("2026-12-23T16:35:00"))

    def stand_still(url, method, params):
        if method == "chain_getFinalizedHead":
            return {"result": f"0x{head:064x}"}
        if method == "chain_getBlockHash" and params[0] > head:
            return {"result": None}

    past.on_request = stand_still
    start(past, tmp_path, "2026-12-23T19:12:00")

    # The slots of 19:00, 18:00 and 17:00 wait until the archive has them.
    assert rows(tmp_path, "SELECT count(*), max(slot_ms) FROM slot") == [
        (22, ms("2026-12-23T16:00:00"))
    ]
    assert past.dials == [ARCHIVE]


def test_failed_archive_hands_the_rest_to_the_next(past, two_days, tmp_path):
    def limit_the_first(url, method, params):
        if url == ARCHIVE and len(past.passes_read) >= 5:
            return {"error": {"code": -32005, "message": "Too many requests"}}

    past.on_request = limit_the_first
    start(past, tmp_path, "2026-12-23T19:12:00")

    assert past.dials == [ARCHIVE, SHUKUZO]
    assert rows(tmp_path, "SELECT count(*) FROM slot") == [(25,)]


def test_live_pass_keeps_its_slot_while_an_archive_hangs(past, two_days, tmp_path, monkeypatch):
    monkeypatch.setattr("collector.loop.SPARE_SECONDS", 59.5)
    live = []

    def hang(url, method, params):
        if url in ARCHIVES:
            if live:
                raise Stopped
            return HANG
        live.append(stamp(past.clock.now * 1000))

    past.on_request = hang
    # The backfill gets half a second of real time. The live pass then has the slot.
    start(past, tmp_path, "2026-12-23T18:59:00", ticks=7)

    assert live[0] == "2026-12-23T19:00:00"
    assert rows(tmp_path, "SELECT origin, slot_ms FROM pass JOIN slot USING (block)") == [
        ("live", ms("2026-12-23T19:00:00"))
    ]


def test_unreadable_pass_is_skipped_and_tried_again(past, two_days, tmp_path):
    bad = ms("2026-12-23T12:00:00")

    def lose_subnets(url, method, params):
        if method == "state_getKeysPaged" and past.time_ms(int(params[-1], 16)) == bad:
            return {"result": []}

    past.on_request = lose_subnets
    start(past, tmp_path, "2026-12-23T19:12:00")
    assert rows(tmp_path, "SELECT count(*) FROM slot") == [(24,)]
    assert past.dials == [ARCHIVE]

    past.on_request = lambda *_: None
    past.passes_read.clear()
    start(past, tmp_path, "2026-12-23T19:14:00")
    assert past.passes_read == [bad]


def test_backfilled_pass_stores_the_readings_a_live_pass_would(past, two_days, tmp_path):
    past.price = lambda netuid, time_ms: netuid * 10**6 + time_ms // 60_000 % 1000
    start(past, tmp_path, "2026-12-23T19:12:00")

    at = ms("2026-12-23T12:00:00")
    price = 64 * 10**6 + at // 60_000 % 1000
    assert rows(
        tmp_path,
        "SELECT registered_at, name, figure, value, f.status, spec, origin FROM figure f"
        " JOIN subnet_pass USING (netuid, registered_at, block) JOIN pass USING (block)"
        f" WHERE netuid = 64 AND time_ms = {at} AND figure IN ('alpha_price', 'pool_tao')"
        " ORDER BY figure",
    ) == [
        (4531295, "Chutes", "alpha_price", price, "ok", 602, "backfilled"),
        (4531295, "Chutes", "pool_tao", price * 1000, "ok", 602, "backfilled"),
    ]


def test_archive_calls_are_paced(past, two_days, tmp_path, monkeypatch):
    monkeypatch.setattr("collector.chain.CALL_SECONDS", 0.004)

    start(past, tmp_path, "2026-12-23T19:12:00")

    sent = past.sent_at
    assert len(sent) > 100
    assert min(b - a for a, b in zip(sent, sent[1:], strict=False)) > 0.0035


def registered_times(past, data) -> dict[int, str | None]:
    """Take a live pass, and return what its JSON says of each registration."""
    with open_store(data / "store.sqlite3") as db:
        run_pass(db, data, "abc1234", connect_factory=past.connect, now=lambda: past.clock.now)
    found = json.loads((data / "pass.json").read_text())["subnets"]
    return {s["netuid"]: s["registered_time"] for s in found}


def test_registration_times_are_the_blocks_own_and_read_once(past, two_days, tmp_path):
    # Without the halt, 12 seconds a block would put netuid 1 a day later.
    past.halts = {1497824 + 10: DAY_MS}
    assert registered_times(past, tmp_path) == {1: None, 7: None, 64: None}

    start(past, tmp_path, "2026-12-23T19:12:00")
    times = registered_times(past, tmp_path)
    assert times == {n: stamp(past.time_ms(b)) + "Z" for n, b in past.registered_at.items()}
    assert past.time_ms(1497824) == past.time_ms(1497834 + 1) - 11 * 12_000 - DAY_MS

    past.requests.clear()
    start(past, tmp_path, "2026-12-23T19:14:00")
    assert ("chain_getBlockHash", [1497824]) not in past.requests


def test_a_registration_time_that_fails_is_read_from_the_next_archive(past, two_days, tmp_path):
    def lose_one(url, method, params):
        if url == ARCHIVE and method == "chain_getBlockHash" and params == [4531295]:
            return {"result": None}

    past.on_request = lose_one
    start(past, tmp_path, "2026-12-23T19:12:00")
    assert past.dials == [ARCHIVE, SHUKUZO]
    assert registered_times(past, tmp_path)[64] == stamp(past.time_ms(4531295)) + "Z"


def test_registration_times_come_before_the_history_and_never_hold_it_up(past, two_days, tmp_path):
    registered_times(past, tmp_path)
    past.requests.clear()
    past.on_request = lambda url, method, params: (
        {"result": None}
        if method == "chain_getBlockHash" and params[0] in past.registered_at.values()
        else None
    )
    start(past, tmp_path, "2026-12-23T19:12:00")

    asked = [params[0] for method, params in past.requests if method == "chain_getBlockHash"]
    # The SDK asks for block 0, and the backfill for the head, before anything else.
    assert asked[2:5] == sorted(past.registered_at.values(), reverse=True)
    assert rows(tmp_path, "SELECT count(*) FROM slot") == [(25,)]


def test_the_first_block_of_a_day_is_found_after_midnight(past, two_days, tmp_path):
    # The chain stands still over midnight, for 42 seconds.
    past.halts = {past.block_at(ms("2026-12-24T00:00:00")): 30_000}
    past.clock.now = ms("2026-12-23T23:29:00") / 1000

    def sleep(seconds: float) -> None:
        past.clock.now += seconds
        if past.clock.now >= ms("2026-12-24T00:35:00") / 1000:
            raise Stopped

    with pytest.raises(Stopped):
        run_loop(
            tmp_path,
            "abc1234",
            connect_factory=past.connect,
            now=lambda: past.clock.now,
            sleep=sleep,
        )
    [(start_ms, block)] = rows(tmp_path, "SELECT start_ms, block FROM day")
    assert start_ms == ms("2026-12-24T00:00:00")
    assert past.time_ms(block - 1) < start_ms <= past.time_ms(block)
