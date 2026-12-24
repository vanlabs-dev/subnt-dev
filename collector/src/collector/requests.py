"""The three things Grokbot can ask for (ADR 0003): restart the collector, rerun a pass, and
backfill a range.

A request is one file in the spool, and the file is one line:

    restart
    rerun <block>
    backfill <first UTC time> <last UTC time>      such as 2026-12-23T19:00:00Z

Anything can be in the spool, so a file is only ever read as data. The collector takes it out and
writes an entry in the record, which the sender can read but not change. The record is the queue
too, so a request that waits outlives a restart.
"""

import json
import logging
import os
import re
import sqlite3
import stat
from collections import deque
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import NamedTuple

from collector import backfill, store, windows
from collector.files import replace_file, utc_stamp
from collector.model import DAY_MS, HOUR_MS

log = logging.getLogger(__name__)

RECORD_DAYS = 90
# The queue holds this many, with the one under way.
MOST_WAITING = 10
# The files past this wait in the spool, which fills up. So a flood cannot fill the disk.
MOST_A_DAY = 100
MOST_BYTES = 200

RERUN = re.compile(r"rerun ([0-9]{1,9})")
BACKFILL = re.compile(r"backfill (\S+) (\S+)")


class Refused(Exception):
    """The file is not one of the three requests."""


class Restart(NamedTuple):
    pass


class Rerun(NamedTuple):
    block: int


class Backfill(NamedTuple):
    first_ms: int
    last_ms: int


Request = Restart | Rerun | Backfill


class Work(NamedTuple):
    """What a request needs of the loop."""

    db: sqlite3.Connection
    commit: str
    # Before this time the request must let the next live pass start.
    until: float
    beat: Callable[[], None]
    connect_factory: Callable | None


class Requests:
    def __init__(self, spool: Path, record: Path, now: Callable[[], float]) -> None:
        """Take up the queue where the last run left it. Raises when a folder cannot be used."""
        self._spool, self._record, self._now = spool, record, now
        for folder in (spool, record):
            folder.mkdir(parents=True, exist_ok=True)
            os.listdir(folder)
        self._queue: deque[tuple[Path, Request]] = deque()
        for path in sorted(record.glob("*.json")):
            try:
                entry = json.loads(path.read_text())
                if entry["status"] == "running":
                    self._end(path, "interrupted", "The collector stopped. It does not try again.")
                elif entry["status"] == "waiting":
                    self._queue.append((path, parse(entry["request"], _ms(entry["arrived"]))))
            except (ValueError, LookupError, TypeError, Refused):
                # A power cut can leave half an entry.
                log.exception("the entry %s is damaged and left out", path.name)

    @property
    def waiting(self) -> bool:
        return bool(self._queue)

    def take(self) -> None:
        """Move what is in the spool to the record, oldest first."""
        found = [entry for entry in os.scandir(self._spool) if not entry.name.startswith(".")]
        if not found:
            return
        found.sort(key=lambda entry: (entry.stat(follow_symlinks=False).st_mtime_ns, entry.name))
        day = datetime.fromtimestamp(self._now(), UTC).strftime("%Y%m%d")
        today = len(list(self._record.glob(f"{day}*.json")))
        for file in found:
            if today >= MOST_A_DAY:
                return
            if file.is_dir(follow_symlinks=False):
                try:
                    os.rmdir(file.path)
                except OSError:
                    continue  # It holds something. It takes room in the spool only.
                self._arrive(today, file.name, None)
            else:
                # The entry comes first, so a stop between the two loses no request.
                self._arrive(today, file.name, _read(file.path))
                os.unlink(file.path)
            today += 1

    def tidy(self) -> None:
        """Delete the entries that are over 90 days old."""
        first = datetime.fromtimestamp(self._now() - RECORD_DAYS * DAY_MS / 1000, UTC)
        for path in self._record.glob("*.json"):
            if path.name < first.strftime("%Y%m%dT%H%M%S"):
                path.unlink()

    def run(self, work: Work) -> None:
        """Carry out the queue in order. One that runs out of time goes on at the next call."""
        while self._queue and self._now() < work.until:
            path, request = self._queue[0]
            if json.loads(path.read_text())["status"] == "waiting":
                self._write(path, status="running", started=utc_stamp(self._now()))
            if isinstance(request, Restart):
                self._end(path, "done", "The collector stopped, for Docker to start it again.")
                raise SystemExit(0)
            try:
                carry_out = _rerun if isinstance(request, Rerun) else _backfill
                ended = carry_out(request, work, self._now)
            except Exception as error:
                ended = "failed", f"{type(error).__name__}: {error}"
            if ended is None:
                return
            self._end(path, *ended)
            self._queue.popleft()

    def _arrive(self, number: int, file: str, text: str | None) -> None:
        now = self._now()
        stamp = datetime.fromtimestamp(now, UTC).strftime("%Y%m%dT%H%M%S")
        path = self._record / f"{stamp}-{number:03}.json"
        entry = {"file": file, "request": text, "status": "waiting", "arrived": utc_stamp(now)}
        try:
            request = parse(text, round(now * 1000))
            if len(self._queue) >= MOST_WAITING:
                raise Refused(f"{MOST_WAITING} requests are waiting already.")
        except Refused as refused:
            entry |= {"status": "refused", "ended": utc_stamp(now), "result": str(refused)}
            request = None
        replace_file(path, json.dumps(entry, indent=1) + "\n")
        if request is not None:
            self._queue.append((path, request))
        log.info("request %s: %s", path.stem, entry["status"])

    def _end(self, path: Path, status: str, result: str) -> None:
        self._write(path, status=status, ended=utc_stamp(self._now()), result=result)
        log.info("request %s: %s: %s", path.stem, status, result)

    def _write(self, path: Path, **changes: str) -> None:
        replace_file(path, json.dumps(json.loads(path.read_text()) | changes, indent=1) + "\n")


def parse(text: str | None, now_ms: int) -> Request:
    if text is None:
        raise Refused("This is not a readable text file of one short line.")
    if text == "restart":
        return Restart()
    if found := RERUN.fullmatch(text):
        return Rerun(int(found[1]))
    if not (found := BACKFILL.fullmatch(text)):
        raise Refused("This is not `restart`, `rerun <block>` or `backfill <first> <last>`.")
    try:
        first, last = _ms(found[1]), _ms(found[2])
    except ValueError:
        raise Refused("A time has the form 2026-12-23T19:00:00Z.") from None
    if not first <= last <= now_ms - backfill.SETTLED_MS:
        raise Refused("The first time must come before the last, and that one 10 minutes ago.")
    if first < now_ms - backfill.DAILY_DAYS * DAY_MS:
        raise Refused(f"Backfill reaches {backfill.DAILY_DAYS} days back.")
    return Backfill(first, last)


def _rerun(request: Rerun, work: Work, now: Callable[[], float]) -> tuple[str, str] | None:
    if not store.has_pass(work.db, request.block):
        return "failed", f"There is no stored pass at block {request.block}."
    before = store.blanks_in(work.db, request.block)
    if not backfill.rerun(
        work.db, request.block, work.commit, work.until, work.beat, now, work.connect_factory
    ):
        return None
    after = store.blanks_in(work.db, request.block)
    return (
        "done",
        f"Read block {request.block} again. It had {before} blank figures, and has {after}.",
    )


def _backfill(request: Backfill, work: Work, now: Callable[[], float]) -> tuple[str, str] | None:
    db, (first_ms, last_ms) = work.db, request
    midnight = round(now() * 1000) // DAY_MS * DAY_MS
    if not windows.has_history(db, midnight - (backfill.DAILY_DAYS - 1) * DAY_MS):
        return "failed", "The collector is still reading its first history."
    hours = range(last_ms // HOUR_MS * HOUR_MS, first_ms - 1, -HOUR_MS)

    def missing() -> list[int]:
        filled = store.filled_slots(db)
        return [slot for slot in hours if slot not in filled]

    in_time = backfill.run(
        db, work.commit, work.until, work.beat, now, work.connect_factory, missing()
    )
    around = store.blocks_around(db, first_ms, last_ms)
    unread = sum(
        max(0, min(blocks.stop, around.stop) - max(blocks.start, around.start))
        for blocks in store.unread_blocks(db)
    )
    if not (left := len(missing())) and not unread:
        return "done", f"All {len(hours)} hours of the range have a pass, and no event is missed."
    if not in_time:
        return None
    return "failed", f"{left} hours still have no pass, and {unread} blocks have unread events."


def _read(path: str) -> str | None:
    """The one line of a file. None for anything that is not one."""
    try:
        # Neither a link nor a pipe can lead or hold the collector.
        file = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    except OSError:
        return None
    try:
        if not stat.S_ISREG(os.fstat(file).st_mode):
            return None
        content = os.read(file, MOST_BYTES + 1)
        text = content.decode("ascii").removesuffix("\n")
        return text if len(content) <= MOST_BYTES and text.isprintable() else None
    except (OSError, UnicodeDecodeError):
        return None
    finally:
        os.close(file)


def _ms(stamp: str) -> int:
    parsed = datetime.strptime(stamp, "%Y-%m-%dT%H:%M:%SZ")
    return round(parsed.replace(tzinfo=UTC).timestamp() * 1000)
