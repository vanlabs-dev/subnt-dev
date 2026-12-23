import logging
import os
import re

import pytest

from collector import logs

DAY = 24 * 60 * 60


@pytest.fixture
def started(tmp_path):
    """Starts the logs in a folder, and puts the test run's own logging back after."""
    root = logging.getLogger()
    handlers, level = root.handlers[:], root.level

    def start():
        logs.start(tmp_path)
        return tmp_path / "logs"

    yield start
    for handler in set(root.handlers) - set(handlers):
        root.removeHandler(handler)
        handler.close()
    root.setLevel(level)


def test_a_new_day_starts_a_new_log_and_drops_those_past_30_days(started, tmp_path):
    folder = tmp_path / "logs"
    folder.mkdir()
    for month in ("09", "10"):
        for day in range(1, 31):
            (folder / f"collector.log.2026-{month}-{day:02}").write_text("old\n")
    current = folder / "collector.log"
    current.write_text("yesterday\n")
    yesterday = current.stat().st_mtime - DAY
    os.utime(current, (yesterday, yesterday))

    started()
    logging.getLogger("collector.loop").info("pass at block 1")

    kept = sorted(path.name for path in folder.glob("collector.log.*"))
    assert len(kept) == 30
    # The 29 newest of the old ones, and yesterday's.
    assert kept[0] == "collector.log.2026-10-02"
    assert (folder / kept[-1]).read_text() == "yesterday\n"
    assert re.fullmatch(
        r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ INFO pass at block 1\n", current.read_text()
    )


def test_an_alert_is_one_dated_line_after_the_ones_before(started):
    folder = started()
    logs.alert(folder.parent, "new spec 603 on testnet")
    logs.alert(folder.parent, "gap unfilled\nafter 24 hours")

    lines = (folder / "alerts.log").read_text().splitlines()
    stamp = r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ"
    assert len(lines) == 2
    assert re.fullmatch(f"{stamp} new spec 603 on testnet", lines[0])
    assert re.fullmatch(f"{stamp} gap unfilled after 24 hours", lines[1])
