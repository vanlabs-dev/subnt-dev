"""The collector's loop: a pass on every :00 and :30 UTC, and the files that show its state."""

import json
import logging
import time
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path

from collector import document, store
from collector.collect import replace_file, run_pass

log = logging.getLogger(__name__)

SLOT_SECONDS = 30 * 60
TICK_SECONDS = 10


def run_loop(
    data: Path,
    commit: str,
    connect_factory=None,
    now: Callable[[], float] = time.time,
    sleep: Callable[[float], None] = time.sleep,
) -> None:
    """Run until the process is stopped."""

    def beat() -> None:
        replace_file(data / "heartbeat", f"{datetime.fromtimestamp(now(), UTC):%Y-%m-%dT%H:%M:%SZ}")

    def show_health(idle: bool) -> None:
        replace_file(data / "health.json", json.dumps({"commit": commit, "idle": idle}))

    # A start that fails must not leave the last run's health behind.
    (data / "health.json").unlink(missing_ok=True)
    with store.open_store(data / "store.sqlite3") as db:
        show_health(idle=True)
        while True:
            slot = (now() // SLOT_SECONDS + 1) * SLOT_SECONDS
            while (left := slot - now()) > 0:
                beat()
                _mark_stale(data / "pass.json", now())
                sleep(min(TICK_SECONDS, left))
            show_health(idle=False)
            try:
                taken = run_pass(db, data, commit, connect_factory=connect_factory, beat=beat)
                log.info("pass at block %d, spec %d", taken.block, taken.spec)
            except Exception:
                # The pass does not count. The next slot tries again.
                log.exception("pass failed")
            show_health(idle=True)


def _mark_stale(path: Path, now: float) -> None:
    try:
        last = json.loads(path.read_text())
        if document.mark_stale(last, now):
            replace_file(path, document.dumps(last))
            log.warning("the last pass is over an hour old, its figures are now stale")
    except FileNotFoundError:
        pass  # No pass yet.
    except Exception:
        # The next pass replaces the file, so a damaged one must not stop the loop.
        log.exception("could not check the age of the last pass")
