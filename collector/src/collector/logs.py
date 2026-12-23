"""The collector's daily log, and the alerts Grokbot reports to the owner."""

import logging
import time
from datetime import UTC, datetime
from logging.handlers import TimedRotatingFileHandler
from pathlib import Path

DAYS_KEPT = 30


def start(data: Path) -> None:
    """Log to stderr and to `logs/collector.log`, which becomes a dated file at midnight UTC."""
    folder = data / "logs"
    folder.mkdir(parents=True, exist_ok=True)
    daily = TimedRotatingFileHandler(
        folder / "collector.log", when="midnight", utc=True, backupCount=DAYS_KEPT
    )
    line = logging.Formatter("%(asctime)s %(levelname)s %(message)s", "%Y-%m-%dT%H:%M:%SZ")
    line.converter = time.gmtime
    root = logging.getLogger()
    for handler in (daily, logging.StreamHandler()):
        handler.setFormatter(line)
        root.addHandler(handler)
    root.setLevel(logging.WARNING)
    logging.getLogger("collector").setLevel(logging.INFO)


def alert(data: Path, event: str) -> None:
    """Append one line to `logs/alerts.log`. Every alert the collector raises goes through here."""
    line = f"{datetime.now(UTC):%Y-%m-%dT%H:%M:%SZ} {' '.join(event.split())}\n"
    # The host scripts append to this file too. One short append never splits another's line.
    with (data / "logs" / "alerts.log").open("a") as file:
        file.write(line)
