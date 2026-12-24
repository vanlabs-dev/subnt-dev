"""The logo of each subnet, kept in data/logos/ under the hash of its content.

It runs after a pass. A new logo is in the pass JSON from the next pass on, so its file is always
there first.
"""

import hashlib
import logging
import sqlite3
import time
from collections.abc import Callable
from concurrent import futures
from pathlib import Path

from collector.fetch import fetch
from collector.files import replace_file
from collector.model import DAY_MS, Identity, Pass, Subnet
from collector.picture import to_logo

log = logging.getLogger(__name__)

TOTAL_SECONDS = 60
WORKERS = 8
BEAT_SECONDS = 5


def current(db: sqlite3.Connection, taken: Pass) -> dict[Identity, str]:
    """The path of each subnet's logo, from the data root. A logo of another URL is not one."""
    rows = {
        (netuid, registered_at): (url, file)
        for netuid, registered_at, url, file in db.execute(
            "SELECT netuid, registered_at, url, file FROM logo WHERE file IS NOT NULL"
        )
    }
    found = {}
    for subnet in taken.subnets:
        url, file = rows.get(subnet.identity, (None, None))
        # The URL is None when its read failed. Then nothing says that it changed.
        if file and subnet.logo_url in (None, url):
            found[subnet.identity] = f"logos/{file}"
    return found


def refresh(
    db: sqlite3.Connection,
    data: Path,
    taken: Pass,
    beat: Callable[[], None] = lambda: None,
    now: Callable[[], float] = time.time,
    get: Callable[[str], bytes] = fetch,
    seconds: float = TOTAL_SECONDS,
) -> None:
    """Fetch the logos with a new URL, and those last fetched a day ago. Takes a minute at most."""
    until = time.monotonic() + seconds
    folder = data / "logos"
    folder.mkdir(exist_ok=True)
    due = _due(db, taken, round(now() * 1000))
    _delete_unused(db, folder, now())
    pool = futures.ThreadPoolExecutor(WORKERS)
    waiting = {pool.submit(get, subnet.logo_url): subnet for subnet in due}
    try:
        while waiting and (left := until - time.monotonic()) > 0:
            done, _ = futures.wait(
                waiting, min(left, BEAT_SECONDS), return_when=futures.FIRST_COMPLETED
            )
            beat()
            for answer in done:
                if time.monotonic() >= until:
                    break
                _keep(db, folder, waiting.pop(answer), answer, now)
    finally:
        # A fetch that has not started waits for the next pass. One that hangs counts as failed.
        hanging = [subnet for answer, subnet in waiting.items() if answer.running()]
        pool.shutdown(wait=False, cancel_futures=True)
    for subnet in hanging:
        _save(db, subnet, None, now())
    if waiting:
        log.info("%d logos did not fit in %d seconds", len(waiting), seconds)


def _due(db: sqlite3.Connection, taken: Pass, now_ms: int) -> list[Subnet]:
    """The subnets whose logo to fetch, new URLs first. The logo of an old URL is dropped here."""
    rows = {
        netuid: ((registered_at, url), fetched_ms)
        for netuid, registered_at, url, fetched_ms in db.execute(
            "SELECT netuid, registered_at, url, fetched_ms FROM logo"
        )
    }
    listed = {subnet.netuid for subnet in taken.subnets}
    dropped = [netuid for netuid in rows if netuid not in listed]
    due = []
    for subnet in taken.subnets:
        known, fetched_ms = rows.get(subnet.netuid, (None, 0))
        if subnet.logo_url is None:
            if known and known[0] != subnet.registered_at:
                dropped.append(subnet.netuid)
            continue
        if known and known != (subnet.registered_at, subnet.logo_url):
            dropped.append(subnet.netuid)
            fetched_ms = 0
        if subnet.logo_url and now_ms - fetched_ms >= DAY_MS:
            due.append((fetched_ms, subnet))
    with db:
        db.executemany("DELETE FROM logo WHERE netuid = ?", [(netuid,) for netuid in dropped])
    return [subnet for _, subnet in sorted(due, key=lambda one: one[0])]


def _keep(
    db: sqlite3.Connection, folder: Path, subnet: Subnet, answer: futures.Future, now
) -> None:
    file = None
    try:
        logo = to_logo(answer.result())
        file = f"{hashlib.sha256(logo).hexdigest()}.png"
        if not (folder / file).exists():
            replace_file(folder / file, logo)
    except Exception as error:
        log.info("no logo for subnet %d: %s: %s", subnet.netuid, type(error).__name__, error)
        file = None
    _save(db, subnet, file, now())


def _save(db: sqlite3.Connection, subnet: Subnet, file: str | None, at: float) -> None:
    """Record a fetch. One that gave no logo leaves the last good one."""
    with db:
        db.execute(
            "INSERT INTO logo (netuid, registered_at, url, file, fetched_ms)"
            " VALUES (?, ?, ?, ?, ?) ON CONFLICT (netuid) DO UPDATE"
            " SET file = coalesce(excluded.file, file), fetched_ms = excluded.fetched_ms",
            (*subnet.identity, subnet.logo_url, file, round(at * 1000)),
        )


def _delete_unused(db: sqlite3.Connection, folder: Path, now: float) -> None:
    """Delete the files that no subnet has. A page that is still open can use one for a day."""
    used = {file for (file,) in db.execute("SELECT file FROM logo")}
    for path in folder.iterdir():
        if path.name not in used and now - path.stat().st_mtime > DAY_MS / 1000:
            path.unlink()
