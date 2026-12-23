"""Fail when a change edits a migration, or adds one that is not purely additive.

The previous image must still run on a migrated store (spec #39), so a new migration may only
create tables and indexes and add columns, with no rule that depends on the rows already there.

Usage: python3 checks/migrations.py <main commit> <changed commit>
"""

import re
import sqlite3
from contextlib import closing

from change import finish, git, trees

FOLDER = "collector/src/collector/migrations/"
FILE_NAME = re.compile(r"\d{4}_\w+\.sql")

QUOTED = r"""'(?:[^']|'')*'|"(?:[^"]|"")*"|`(?:[^`]|``)*`|\[[^\]]*\]"""
COMMENT = r"--[^\n]*|/\*.*?\*/"
NAME = rf"(?:{QUOTED}|\w+)"
INDEXED = rf"\s*{NAME}(?:\s+(?:ASC|DESC))?\s*"
# A character outside quotes that does not start a rule on the rows.
PLAIN = r"""(?!\b(?:CHECK|GENERATED|AS)\b)[^'"`\[]"""
ALLOWED = re.compile(
    rf"CREATE\s+TABLE\b.*"
    rf"|CREATE\s+INDEX\s+{NAME}\s+ON\s+{NAME}\s*\({INDEXED}(?:,{INDEXED})*\)"
    rf"|ALTER\s+TABLE\s+{NAME}\s+ADD\s+COLUMN\b(?:{QUOTED}|{PLAIN})*",
    re.IGNORECASE | re.DOTALL,
)


def entries(tree: str) -> dict[str, str]:
    """Each file in the migrations folder, with its mode and content hash."""
    lines = git("ls-tree", "-z", "--full-tree", tree, FOLDER).split("\0")
    pairs = (line.split("\t") for line in lines if line)
    return {path.removeprefix(FOLDER): entry for entry, path in pairs}


def statements(sql: str) -> list[str]:
    """The statements, without comments. The last item is what follows the last semicolon."""
    parts = [""]
    for token in re.findall(rf"{QUOTED}|{COMMENT}|.", sql, re.DOTALL):
        if token == ";":
            parts.append("")
        else:
            parts[-1] += " " if token.startswith(("--", "/*")) else token
    return [part.strip() for part in parts]


def statement_faults(sql: str) -> list[str]:
    *complete, rest = statements(sql)
    faults = [f"not allowed: {s}" for s in complete if s and not ALLOWED.fullmatch(s)]
    if rest:
        faults.append(f"not closed with a semicolon: {rest}")
    return faults


def apply(db: sqlite3.Connection, scripts: dict[str, str]) -> list[str]:
    for name, sql in sorted(scripts.items()):
        try:
            # One at a time: SQLite refuses a second statement that the split above missed.
            for statement in filter(None, statements(sql)):
                db.execute(statement)
        except sqlite3.Error as error:
            return [f"{name}: {error}"]
    return []


def fill(db: sqlite3.Connection) -> None:
    """Put a row in every table. SQLite accepts some column additions only on an empty table."""
    db.execute("PRAGMA ignore_check_constraints = ON")
    tables = db.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
    ).fetchall()
    for (table,) in tables:
        columns = db.execute("SELECT name, type FROM pragma_table_info(?)", (table,)).fetchall()
        names = ", ".join(f'"{name}"' for name, _ in columns)
        values = [b"1" if kind == "BLOB" else 1 for _, kind in columns]
        marks = ", ".join("?" * len(values))
        db.execute(f'INSERT INTO "{table}" ({names}) VALUES ({marks})', values)
    db.execute("PRAGMA ignore_check_constraints = OFF")


def store() -> closing[sqlite3.Connection]:
    return closing(sqlite3.connect(":memory:", isolation_level=None))


def main() -> None:
    before, after = trees()
    old, new = entries(before), entries(after)
    faults = [f"{name}: changed, renamed or removed" for name in old if new.get(name) != old[name]]

    added = {}
    applied = [name for name in old if FILE_NAME.fullmatch(name)]
    last = max(int(name[:4]) for name in applied)
    for name in sorted(new.keys() - old.keys()):
        if not FILE_NAME.fullmatch(name) or not new[name].startswith("100644 blob"):
            faults.append(f"{name}: not a plain file named like 0002_name.sql")
            continue
        if int(name[:4]) <= last:
            faults.append(f"{name}: its number must be above {last:04}, or a store skips it")
        last = max(last, int(name[:4]))
        added[name] = git("show", f"{after}:{FOLDER}{name}")
        faults += [f"{name}: {fault}" for fault in statement_faults(added[name])]

    if not faults:
        existing = {name: git("show", f"{before}:{FOLDER}{name}") for name in applied}
        with store() as empty, store() as filled:
            faults += apply(empty, existing | added)
            apply(filled, existing)
            fill(filled)
            filled.execute("PRAGMA foreign_keys = ON")
            faults += [f"on a store with rows, {fault}" for fault in apply(filled, added)]
    finish(faults, f"migrations check: ok, {len(added)} new")


if __name__ == "__main__":
    main()
