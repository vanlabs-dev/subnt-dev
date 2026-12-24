"""The collector's loop: a pass on every :00 and :30 UTC, backfill and a look for gaps between them,
and the files that show its state."""

import json
import logging
import sqlite3
import time
from collections.abc import Callable
from pathlib import Path

from collector import backfill, document, gaps, logos, recompute, specs, store, tags
from collector.collect import run_pass
from collector.fetch import fetch
from collector.files import replace_file, utc_stamp
from collector.model import Pass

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
) -> None:
    """Run until the process is stopped."""

    def beat() -> None:
        replace_file(data / "heartbeat", utc_stamp(now()))
        _mark_stale(data / "pass.json", now())

    def show_health(idle: bool) -> None:
        replace_file(data / "health.json", json.dumps({"commit": commit, "idle": idle}))

    def fill(db: sqlite3.Connection) -> None:
        until = (now() // SLOT_SECONDS + 1) * SLOT_SECONDS - SPARE_SECONDS
        if now() >= until:
            return
        try:
            backfill.run(db, commit, until, beat, now, connect_factory)
        except Exception:
            # The next wait tries again.
            log.exception("backfill failed")
        try:
            gaps.watch(db, data, now())
        except Exception:
            log.exception("the look for gaps failed")

    def show_logos(db: sqlite3.Connection, taken: Pass) -> None:
        try:
            logos.refresh(db, data, taken, beat, now, get_logo)
        except Exception:
            log.exception("logos failed")

    def wait_for_slot() -> None:
        # Read the clock on every tick: the host may correct it while this waits.
        left = SLOT_SECONDS
        while left > TICK_SECONDS:
            beat()
            left = SLOT_SECONDS - now() % SLOT_SECONDS
            sleep(min(TICK_SECONDS, left))

    # A start that fails must not leave the last run's health behind.
    (data / "health.json").unlink(missing_ok=True)
    with store.open_store(data / "store.sqlite3") as db:
        show_health(idle=True)
        recompute.run(db, commit, beat)
        # A review changes what the next diff starts from.
        specs.watch_tags(db, get_tag_diff)
        while True:
            # Health stays idle: a deploy may cut a backfill short, and nothing is lost.
            fill(db)
            wait_for_slot()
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
            show_health(idle=True)
            if taken:
                specs.watch_testnet(db, data, now, connect_factory)
                specs.watch_tags(db, get_tag_diff)
                show_logos(db, taken)


def _mark_stale(path: Path, now: float) -> None:
    try:
        last = json.loads(path.read_text())
        changed = document.mark_stale(last, now)
    except FileNotFoundError:
        return  # No pass yet.
    except (ValueError, LookupError, TypeError):
        log.exception("pass.json is damaged, set aside until the next pass")
        path.replace(path.with_name("pass.json.damaged"))
        return
    if changed:
        replace_file(path, document.dumps(last))
        log.warning("the last pass is over an hour old, its figures are now stale")
