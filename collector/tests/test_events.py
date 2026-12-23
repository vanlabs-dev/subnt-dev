"""The collector runs against a chain with events in its blocks. Its store and alerts come out.

The events in `fixtures/events.json.gz` are real: `state_getStorageAt` of `System.Events` at each
block, and the V15 metadata of spec 492, from the OTF archive.
"""

import pytest
from conftest import EVENTS, HANG, Stopped, ms, rows

from collector.chain import PUBLIC_RPC
from collector.loop import run_loop

USER_MINT = EVENTS["602"]["events"]["9788673"]
EMISSION_MINT = EVENTS["602"]["events"]["9788633"]


@pytest.fixture(autouse=True)
def short_history(monkeypatch):
    """Little history before the first live pass. test_backfill.py covers it."""
    monkeypatch.setattr("collector.backfill.HOURLY_DAYS", 0)
    monkeypatch.setattr("collector.backfill.DAILY_DAYS", 3)


def run(past, data, start: str, stop: str) -> None:
    """Run the collector from `start` until `stop`."""
    past.clock.now = ms(start) / 1000
    (data / "logs").mkdir(exist_ok=True)

    def sleep(seconds: float) -> None:
        past.clock.now += seconds
        if past.clock.now >= ms(stop) / 1000:
            raise Stopped

    with pytest.raises(Stopped):
        run_loop(
            data, "abc1234", connect_factory=past.connect, now=lambda: past.clock.now, sleep=sleep
        )


def alerts(data) -> list[str]:
    """The alerts so far, without their dates."""
    path = data / "logs" / "alerts.log"
    return (
        [line.split(" ", 1)[1] for line in path.read_text().splitlines()] if path.exists() else []
    )


def live_blocks(data) -> list[int]:
    return [b for (b,) in rows(data, "SELECT block FROM pass WHERE origin = 'live' ORDER BY block")]


def test_each_pass_reads_every_block_since_the_one_before(past, tmp_path):
    run(past, tmp_path, "2026-12-23T18:29:55", "2026-12-23T19:30:05")

    first, _, last = live_blocks(tmp_path)
    assert last - first == 300
    assert past.events_read == list(range(first, last + 1))


def test_only_the_gamma_mints_are_stored(past, tmp_path):
    at = past.block_at(ms("2026-12-23T18:45:00"))
    past.events = {at: USER_MINT, at + 3: EMISSION_MINT}

    run(past, tmp_path, "2026-12-23T18:29:55", "2026-12-23T19:00:05")

    # The two blocks hold more than a thousand events between them.
    assert rows(tmp_path, "SELECT block, event, netuid, target, tao FROM gamma_event") == [
        (at, "GammaMinted", 24, None, 50000000),
        (at + 3, "GammaEmissionMinted", 136, 51, 35250289),
    ]


def unread(data) -> set[int]:
    """The blocks from the first live pass to the last whose events were not read."""
    first, *_, last = live_blocks(data)
    return set(range(first, last + 1)) - {b for (b,) in rows(data, "SELECT block FROM event_block")}


def refuse_events(url, method, params):
    if method == "chain_getBlockHash" and isinstance(params[0], list):
        return {"error": {"code": -32005, "message": "Too many requests"}}


def host_off(past, data) -> None:
    """The collector runs, is off from 14:05 to 18:20, and runs again."""
    run(past, data, "2026-12-23T13:29:55", "2026-12-23T14:05:00")
    past.events_read.clear()
    run(past, data, "2026-12-23T18:20:00", "2026-12-23T19:00:05")


def test_a_gap_is_filled_from_the_archives(past, tmp_path):
    at = past.block_at(ms("2026-12-23T16:00:00"))
    past.events = {at: USER_MINT}
    asked = {}

    def note(url, method, params):
        if method == "state_getStorageAt" and len(params[-1]) == 66:
            asked.setdefault(url, set()).add(int(params[-1], 16))

    past.on_request = note
    host_off(past, tmp_path)

    assert unread(tmp_path) == set()
    assert len(past.events_read) == len(set(past.events_read))
    assert rows(tmp_path, "SELECT block, netuid, tao FROM gamma_event") == [(at, 24, 50000000)]
    # The public RPC holds the state of its newest 256 blocks only.
    head = live_blocks(tmp_path)[2]
    assert min(b for b in asked[PUBLIC_RPC] if b > at) > head - 256


def test_a_gap_fills_the_hourly_passes_and_not_the_half_hours(past, tmp_path):
    host_off(past, tmp_path)

    since = ms("2026-12-23T13:00:00")
    found = rows(
        tmp_path,
        "SELECT time(slot_ms / 1000, 'unixepoch'), origin FROM slot JOIN pass USING (block)"
        f" WHERE slot_ms > {since} ORDER BY slot_ms",
    )
    assert found == [
        ("13:30:00", "live"),
        ("14:00:00", "live"),
        ("15:00:00", "backfilled"),
        ("16:00:00", "backfilled"),
        ("17:00:00", "backfilled"),
        ("18:00:00", "backfilled"),
        ("18:30:00", "live"),
        ("19:00:00", "live"),
    ]


def test_missed_hour_is_filled_even_after_30_days(past, tmp_path, monkeypatch):
    monkeypatch.setattr("collector.backfill.DAILY_DAYS", 90)
    monkeypatch.setattr("collector.backfill.HOURLY_DAYS", 1)
    run(past, tmp_path, "2026-12-20T13:59:55", "2026-12-20T14:00:05")
    run(past, tmp_path, "2026-12-23T18:20:00", "2026-12-23T18:21:00")

    slots = {s for (s,) in rows(tmp_path, "SELECT slot_ms FROM slot")}
    hours = range(ms("2026-12-20T14:00:00"), ms("2026-12-23T18:00:00") + 1, 3_600_000)
    assert set(hours) <= slots


def test_each_block_in_a_gap_is_decoded_with_its_own_runtime(past, tmp_path):
    before, after = (past.block_at(ms(f"2026-12-23T16:{m}:00")) for m in ("00", "02"))
    past.upgraded_at = before + 1
    # Spec 602 cannot decode the first block, and spec 492 cannot decode the second.
    past.events = {before: EVENTS["492"]["events"]["9549407"], after: USER_MINT}

    host_off(past, tmp_path)

    assert rows(tmp_path, "SELECT block, netuid, tao FROM gamma_event") == [
        (before, 80, 146700000),
        (after, 24, 50000000),
    ]
    assert unread(tmp_path) == set()


def test_pass_counts_when_its_events_fail_and_the_archives_read_them(past, tmp_path):
    run(past, tmp_path, "2026-12-23T17:59:55", "2026-12-23T18:00:05")

    past.on_request = refuse_events
    run(past, tmp_path, "2026-12-23T18:20:00", "2026-12-23T18:30:05")
    assert len(live_blocks(tmp_path)) == 2
    assert len(unread(tmp_path)) == 150

    past.on_request = lambda url, *request: (
        url == PUBLIC_RPC and refuse_events(url, *request) or None
    )
    run(past, tmp_path, "2026-12-23T18:31:00", "2026-12-23T18:32:00")
    assert unread(tmp_path) == set()


def test_block_that_does_not_decode_is_left_and_tried_again(past, tmp_path):
    bad = past.block_at(ms("2026-12-23T18:45:00"))
    past.events = {bad: USER_MINT[:-40]}
    run(past, tmp_path, "2026-12-23T18:29:55", "2026-12-23T19:01:00")
    assert unread(tmp_path) == {bad}

    past.events = {bad: USER_MINT}
    past.events_read.clear()
    run(past, tmp_path, "2026-12-23T19:02:00", "2026-12-23T19:03:00")
    assert past.events_read == [bad]
    assert unread(tmp_path) == set()


def test_live_pass_keeps_its_slot_while_events_fill(past, tmp_path, monkeypatch):
    run(past, tmp_path, "2026-12-23T14:59:55", "2026-12-23T15:00:05")
    past.on_request = refuse_events
    run(past, tmp_path, "2026-12-23T18:29:30", "2026-12-23T18:30:05")
    monkeypatch.setattr("collector.loop.SPARE_SECONDS", 59.5)

    def hang(url, method, params):
        if url != PUBLIC_RPC:
            if len(live_blocks(tmp_path)) == 3:
                raise Stopped
            return HANG

    past.on_request = hang
    # The gap gets half a second of real time.
    run(past, tmp_path, "2026-12-23T18:59:00", "2026-12-23T19:00:05")

    assert unread(tmp_path)
    assert rows(
        tmp_path,
        f"SELECT origin FROM slot JOIN pass USING (block)"
        f" WHERE slot_ms = {ms('2026-12-23T19:00:00')}",
    ) == [("live",)]


def lose_the_archives(url, method, params):
    if url != PUBLIC_RPC:
        return {"error": {"code": -32603, "message": "Internal error"}}


def test_gap_still_unfilled_after_24_hours_is_one_alert(past, tmp_path):
    past.on_request = lose_the_archives
    host_off(past, tmp_path)
    missed = unread(tmp_path)
    assert missed

    # The gap was found at 18:20, and its events at 18:30.
    run(past, tmp_path, "2026-12-24T18:15:00", "2026-12-24T18:16:00")
    assert alerts(tmp_path) == []

    run(past, tmp_path, "2026-12-24T18:31:00", "2026-12-24T19:01:00")
    assert alerts(tmp_path) == [
        "gap unfilled after 24 hours: passes 2026-12-23T15:00:00Z to 2026-12-23T18:00:00Z,"
        f" events of blocks {min(missed)} to {max(missed)}"
    ]

    run(past, tmp_path, "2026-12-24T19:02:00", "2026-12-24T19:31:00")
    assert len(alerts(tmp_path)) == 1


def test_gap_filled_within_24_hours_is_no_alert(past, tmp_path):
    past.on_request = lose_the_archives
    host_off(past, tmp_path)
    past.on_request = lambda *_: None
    run(past, tmp_path, "2026-12-23T19:02:00", "2026-12-23T19:03:00")
    assert unread(tmp_path) == set()

    run(past, tmp_path, "2026-12-24T19:20:00", "2026-12-24T19:31:00")
    assert alerts(tmp_path) == []


def test_part_left_of_a_gap_keeps_the_age_of_the_gap(past, tmp_path):
    """One pass that cannot be read must not start a new 24 hours when the rest is filled."""
    past.on_request = lose_the_archives
    host_off(past, tmp_path)
    bad = ms("2026-12-23T16:00:00")

    def lose_subnets(url, method, params):
        if method == "state_getKeysPaged" and past.time_ms(int(params[-1], 16)) == bad:
            return {"result": []}

    past.on_request = lose_subnets
    run(past, tmp_path, "2026-12-23T23:00:00", "2026-12-23T23:01:00")
    run(past, tmp_path, "2026-12-24T18:31:00", "2026-12-24T18:32:00")

    assert alerts(tmp_path) == [
        "gap unfilled after 24 hours: passes 2026-12-23T16:00:00Z to 2026-12-23T16:00:00Z"
    ]


def test_history_before_the_first_live_pass_is_no_gap(past, tmp_path, monkeypatch):
    monkeypatch.setattr("collector.backfill.HOURLY_DAYS", 1)
    past.on_request = lose_the_archives
    run(past, tmp_path, "2026-12-23T18:29:55", "2026-12-23T18:30:05")
    # The day off is a new gap. The history was missing a day before it.
    run(past, tmp_path, "2026-12-24T18:40:00", "2026-12-24T18:41:00")

    assert alerts(tmp_path) == []


def test_block_that_no_archive_serves_does_not_stop_the_rest(past, tmp_path):
    bad = past.block_at(ms("2026-12-23T14:10:00"))

    def fail_one(url, method, params):
        if method == "state_getStorageAt" and params[-1] == f"0x{bad:064x}":
            return {"error": {"code": -32603, "message": "Internal error"}}

    past.on_request = fail_one
    host_off(past, tmp_path)

    assert unread(tmp_path) == {bad}


def test_slot_that_no_archive_serves_does_not_stop_the_rest(past, tmp_path):
    bad = ms("2026-12-23T17:00:00")

    def fail_one(url, method, params):
        if method == "state_getKeysPaged" and past.time_ms(int(params[-1], 16)) == bad:
            return {"error": {"code": -32603, "message": "Internal error"}}

    past.on_request = fail_one
    host_off(past, tmp_path)

    assert unread(tmp_path) == set()
    filled = {s for (s,) in rows(tmp_path, "SELECT slot_ms FROM slot")}
    hours = range(ms("2026-12-23T14:00:00"), ms("2026-12-23T19:00:00") + 1, 3_600_000)
    assert set(hours) - filled == {bad}
