"""Every pass, in one SQLite file."""

import sqlite3
from contextlib import closing
from importlib.resources import files
from pathlib import Path

from collector.model import Pass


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


def save(db: sqlite3.Connection, taken: Pass) -> None:
    """Store a pass. A pass at the same block replaces the stored one."""
    with db:
        db.execute("DELETE FROM pass WHERE block = ?", (taken.block,))
        db.execute(
            "INSERT INTO pass (block, block_hash, time_ms, spec, commit_id) VALUES (?, ?, ?, ?, ?)",
            (taken.block, taken.block_hash, taken.time_ms, taken.spec, taken.commit),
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


def truncate_wal(db: sqlite3.Connection) -> bool:
    """Empty the WAL file. False when a reader held it for longer than the busy timeout."""
    return db.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchone()[0] == 0
