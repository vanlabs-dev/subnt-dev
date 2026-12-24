"""The collector's loop: a pass on every :00 and :30 UTC, backfill and a look for gaps between them,
and the files that show its state."""

import json
import logging
import sqlite3
import time
from collections.abc import Callable
from pathlib import Path

from collector import (
    backfill,
    crosscheck,
    document,
    gaps,
    logos,
    logs,
    recompute,
    specs,
    store,
    tags,
)
from collector.collect import run_pass
from collector.fetch import fetch
from collector.files import replace_file, utc_stamp
from collector.model import Pass
from collector.publish import Site
from collector.requests import Requests, Work
from collector.taostats import TaoStats

log = logging.getLogger(__name__)

SLOT_SECONDS = store.SLOT_MS // 1000
TICK_SECONDS = 10

# Backfill stops this long before a slot, so the live pass starts on time.
SPARE_SECONDS = 30


def run_loop(
    data: Path,
    commit: str,
    connect_factory=None,
    now: Callable[[], float] = time.time,
    sleep: Callable[[float], None] = time.sleep,
    get_logo: Callable[[str], bytes] = fetch,
    get_tag_diff: Callable[[int, int], list[str]] = tags.changed_paths,
    spool: Path | None = None,
    record: Path | None = None,
    site: Site | None = None,
    stats: TaoStats | None = None,
) -> None:
    """Run until the process is stopped, by a signal or a request.

    `spool` is where requests come in, and `record` is where they are recorded. By default both
    are in `data`. Each pass goes to `site`, when there is one. With
    `stats`, TaoStats is compared with the chain once an hour.
    """

    # The marks that beat() made and the site does not have yet.
    unpublished = False

    def beat() -> None:
        nonlocal unpublished
        replace_file(data / "heartbeat", utc_stamp(now()))
        unpublished |= _mark_stale(data / "pass.json", now())
        try:
            requests.take()
        except Exception:
            log.exception("could not take the requests")

    def show_health(idle: bool) -> None:
        replace_file(data / "health.json", json.dumps({"commit": commit, "idle": idle}))

    def spare_until() -> float:
        return (now() // SLOT_SECONDS + 1) * SLOT_SECONDS - SPARE_SECONDS

    def carry_out(db: sqlite3.Connection) -> None:
        if not requests.waiting or now() >= spare_until():
            return
        show_health(idle=False)
        try:
            requests.run(Work(db, commit, spare_until(), beat, connect_factory))
        except Exception:
            log.exception("requests failed")
        show_health(idle=True)

    def cross_check(db: sqlite3.Connection) -> None:
        if not stats or now() >= spare_until() or not crosscheck.is_due(db, now()):
            return
        try:
            crosscheck.run(db, stats, spare_until(), now, beat, connect_factory)
        except Exception:
            # The next hour tries again.
            log.exception("the cross-check failed")

    def fill(db: sqlite3.Connection) -> None:
        until = spare_until()
        if now() < until:
            try:
                backfill.run(db, commit, until, beat, now, connect_factory)
            except Exception:
                # The next wait tries again.
                log.exception("backfill failed")
        # Also when a request took all the time, since it can go on for hours.
        try:
            gaps.watch(db, data, now())
        except Exception:
            log.exception("the look for gaps failed")

    def publish() -> None:
        nonlocal unpublished
        unpublished = False
        if not site:
            return
        try:
            site.publish(data, beat)
        except Exception:
            log.exception("the upload failed")

    def show_logos(db: sqlite3.Connection, taken: Pass) -> None:
        try:
            logos.refresh(db, data, taken, beat, now, get_logo)
        except Exception:
            log.exception("logos failed")

    def wait_for_slot(db: sqlite3.Connection) -> None:
        # Read the clock on every tick: the host may correct it while this waits.
        left = SLOT_SECONDS
        while left > TICK_SECONDS:
            beat()
            if unpublished:
                publish()
            carry_out(db)
            left = SLOT_SECONDS - now() % SLOT_SECONDS
            sleep(min(TICK_SECONDS, left))

    # A start that fails must not leave the last run's health behind.
    (data / "health.json").unlink(missing_ok=True)
    requests = Requests(spool or data / "spool", record or data / "requests", now)
    with store.open_store(data / "store.sqlite3") as db:
        show_health(idle=True)
        recompute.run(db, commit, beat)
        # A review changes what the next diff starts from.
        specs.watch_tags(db, get_tag_diff, beat)
        while True:
            requests.tidy()
            try:
                logs.trim_alerts(data, now())
            except Exception:
                log.exception("could not trim the alerts")
            beat()
            cross_check(db)
            carry_out(db)
            # Health stays idle: a deploy may cut this backfill short, and nothing is lost.
            fill(db)
            wait_for_slot(db)
            show_health(idle=False)
            try:
                taken = run_pass(
                    db, data, commit, connect_factory=connect_factory, beat=beat, now=now
                )
                log.info("pass at block %d, spec %d", taken.block, taken.spec)
            except Exception:
                # The pass does not count. The next slot tries again.
                log.exception("pass failed")
                taken = None
            if taken:
                # Before idle: a deploy that waits would cut it short.
                publish()
            show_health(idle=True)
            if taken:
                specs.watch_testnet(db, data, now, connect_factory)
                specs.watch_tags(db, get_tag_diff, beat)
                show_logos(db, taken)


def _mark_stale(path: Path, now: float) -> bool:
    """True when this changed the pass JSON."""
    try:
        last = json.loads(path.read_text())
        changed = document.mark_stale(last, now)
    except FileNotFoundError:
        return False  # No pass yet.
    except (ValueError, LookupError, TypeError):
        log.exception("pass.json is damaged, set aside until the next pass")
        path.replace(path.with_name("pass.json.damaged"))
        return False
    if changed:
        replace_file(path, document.dumps(last))
        log.warning("the last pass is over an hour old, its figures are now stale")
    return changed
