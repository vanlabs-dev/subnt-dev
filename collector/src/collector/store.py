"""Every pass, in one SQLite file."""

import sqlite3
from contextlib import closing
from importlib.resources import files
from pathlib import Path

from collector.model import Identity, Pass

SLOT_MS = 30 * 60 * 1000

# How far from a slot a live pass may be and still stand for it.
SLOT_REACH_MS = 5 * 60 * 1000


def open_store(path: Path) -> closing[sqlite3.Connection]:
    db = sqlite3.connect(path)
    db.execute("PRAGMA journal_mode = WAL")
    db.execute("PRAGMA foreign_keys = ON")
    _migrate(db)
    return closing(db)


def _migrate(db: sqlite3.Connection) -> None:
    """Apply each migration above `user_version`, in one transaction each."""
    applied = db.execute("PRAGMA user_version").fetchone()[0]
    scripts = [f for f in files("collector.migrations").iterdir() if f.name.endswith(".sql")]
    for script in sorted(scripts, key=lambda f: f.name):
        number = int(script.name.split("_")[0])
        if number <= applied:
            continue
        try:
            db.executescript(
                f"BEGIN;\n{script.read_text()}\nPRAGMA user_version = {number};\nCOMMIT;"
            )
        except sqlite3.Error:
            db.rollback()
            raise


def save(db: sqlite3.Connection, taken: Pass, slot_ms: int | None) -> None:
    """Store a pass, in the caller's transaction. It replaces a stored pass at the same block."""
    db.execute("DELETE FROM pass WHERE block = ?", (taken.block,))
    db.execute(
        "INSERT INTO pass (block, block_hash, time_ms, spec, commit_id, origin)"
        " VALUES (?, ?, ?, ?, ?, ?)",
        (taken.block, taken.block_hash, taken.time_ms, taken.spec, taken.commit, taken.origin),
    )
    db.executemany(
        "INSERT INTO subnet_pass (netuid, registered_at, block, name) VALUES (?, ?, ?, ?)",
        [(s.netuid, s.registered_at, taken.block, s.name) for s in taken.subnets],
    )
    db.executemany(
        "INSERT INTO figure (netuid, registered_at, figure, block, value, status, reason)"
        " VALUES (?, ?, ?, ?, ?, ?, ?)",
        [
            (s.netuid, s.registered_at, name, taken.block, f.value, f.status, f.reason)
            for s in taken.subnets
            for name, f in s.figures.items()
        ],
    )
    if slot_ms is not None:
        fill_slot(db, slot_ms, taken.block)


def nearest_slot(taken: Pass) -> int | None:
    """The slot a live pass stands for. A late one stands for none, and backfill reads its slot."""
    slot_ms = round(taken.time_ms / SLOT_MS) * SLOT_MS
    return slot_ms if abs(taken.time_ms - slot_ms) <= SLOT_REACH_MS else None


def fill_slot(db: sqlite3.Connection, slot_ms: int, block: int) -> None:
    """Make a stored pass stand for a slot, in the caller's transaction."""
    db.execute("INSERT OR REPLACE INTO slot (slot_ms, block) VALUES (?, ?)", (slot_ms, block))


def filled_slots(db: sqlite3.Connection) -> set[int]:
    return {slot_ms for (slot_ms,) in db.execute("SELECT slot_ms FROM slot")}


def has_pass(db: sqlite3.Connection, block: int) -> bool:
    return db.execute("SELECT 1 FROM pass WHERE block = ?", (block,)).fetchone() is not None


def values_near(
    db: sqlite3.Connection, figure: str, time_ms: int, reach_ms: int
) -> dict[Identity, int | None]:
    """Each subnet's value in the pass nearest a time. Passes further away than `reach_ms` do not
    count, and a pass where the value is blank counts only when no other pass is in reach."""
    # The last row of each subnet wins. CROSS JOIN makes SQLite pick the passes first: it would
    # read every figure ever stored.
    found = db.execute(
        "SELECT netuid, registered_at, value FROM pass CROSS JOIN figure USING (block)"
        " WHERE time_ms BETWEEN ? AND ? AND figure = ?"
        " ORDER BY value IS NOT NULL, abs(time_ms - ?) DESC",
        (time_ms - reach_ms, time_ms + reach_ms, figure, time_ms),
    )
    return {(netuid, registered_at): value for netuid, registered_at, value in found}


def values_at_slots(
    db: sqlite3.Connection, figure: str, slots: range
) -> dict[Identity, dict[int, int]]:
    """Each subnet's values in the passes that stand for these slots. Blanks are left out."""
    values: dict[Identity, dict[int, int]] = {}
    for netuid, registered_at, slot_ms, value in db.execute(
        "SELECT netuid, registered_at, slot_ms, value FROM slot CROSS JOIN figure USING (block)"
        " WHERE slot_ms BETWEEN ? AND ? AND (slot_ms - ?) % ? = 0"
        " AND figure = ? AND value IS NOT NULL",
        (slots[0], slots[-1], slots[0], slots.step, figure),
    ):
        values.setdefault((netuid, registered_at), {})[slot_ms] = value
    return values


def oldest_slot(db: sqlite3.Connection) -> int | None:
    return db.execute("SELECT min(slot_ms) FROM slot").fetchone()[0]


def truncate_wal(db: sqlite3.Connection) -> bool:
    """Empty the WAL file. False when a reader held it for longer than the busy timeout."""
    return db.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchone()[0] == 0
