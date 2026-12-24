"""The store across migrations: a copy of it from before each one comes out in backup/."""

import shutil
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest

from collector import store
from collector.store import open_store


@pytest.fixture
def migrations(tmp_path, monkeypatch):
    """The migrations that the code has. A test adds to them."""
    folder = tmp_path / "migrations"
    shutil.copytree(Path(store.__file__).parent / "migrations", folder)
    monkeypatch.setattr("collector.store.files", lambda package: folder)
    return folder


def version(path) -> int:
    with closing(sqlite3.connect(path)) as db:
        return db.execute("PRAGMA user_version").fetchone()[0]


def test_the_store_is_copied_before_a_migration_and_the_last_copy_is_kept(tmp_path, migrations):
    path, copy = tmp_path / "data" / "store.sqlite3", tmp_path / "data" / "backup/store.sqlite3"
    path.parent.mkdir()
    with open_store(path) as db:
        first = db.execute("PRAGMA user_version").fetchone()[0]
        db.execute("INSERT INTO registration VALUES (5, 7)")
        db.commit()
    assert not copy.exists()  # A new store has nothing to lose.

    (migrations / f"{first + 1:04}_a.sql").write_text("CREATE TABLE a (x);")
    (migrations / f"{first + 2:04}_b.sql").write_text("CREATE TABLE b (x);")
    open_store(path).__exit__()
    assert (version(path), version(copy)) == (first + 2, first)
    with closing(sqlite3.connect(copy)) as db:
        assert db.execute("SELECT * FROM registration").fetchall() == [(5, 7)]

    made = copy.stat().st_mtime_ns
    open_store(path).__exit__()
    assert copy.stat().st_mtime_ns == made

    (migrations / f"{first + 3:04}_c.sql").write_text("CREATE TABLE c (x);")
    open_store(path).__exit__()
    assert version(copy) == first + 2
    assert [kept.name for kept in copy.parent.iterdir()] == ["store.sqlite3"]


def test_no_migration_runs_when_the_copy_fails(tmp_path, migrations):
    path = tmp_path / "store.sqlite3"
    open_store(path).__exit__()
    before = version(path)
    (tmp_path / "backup").write_text("")
    (migrations / f"{before + 1:04}_a.sql").write_text("CREATE TABLE a (x);")
    with pytest.raises(OSError):
        open_store(path)
    assert version(path) == before


def test_a_migration_that_fails_takes_those_before_it_back(tmp_path, migrations):
    """Docker starts the collector again after this, and the copy must stay the one from before."""
    path = tmp_path / "store.sqlite3"
    open_store(path).__exit__()
    before = version(path)
    (migrations / f"{before + 1:04}_a.sql").write_text("CREATE TABLE a (x);")
    (migrations / f"{before + 2:04}_b.sql").write_text("CREATE TABLE a (x);")
    for _ in range(2):
        with pytest.raises(sqlite3.Error):
            open_store(path)
        assert version(path) == version(tmp_path / "backup/store.sqlite3") == before
