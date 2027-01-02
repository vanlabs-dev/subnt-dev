"""Every pass, the stored events and the gaps, in one SQLite file."""

import json
import sqlite3
from collections.abc import Iterator
from contextlib import closing
from importlib.resources import files
from pathlib import Path

from collector.model import (
    DAY_MS,
    BlockEvents,
    Conflict,
    Event,
    Gap,
    Identity,
    LeverageEvent,
    Origin,
    OwnerEvent,
    Pass,
    Payment,
)

SLOT_MS = 30 * 60 * 1000

# How far from a slot a live pass may be and still stand for it.
SLOT_REACH_MS = 5 * 60 * 1000


def open_store(path: Path) -> closing[sqlite3.Connection]:
    db = sqlite3.connect(path)
    db.execute("PRAGMA journal_mode = WAL")
    db.execute("PRAGMA foreign_keys = ON")
    _migrate(db, path.parent / "backup")
    return closing(db)


def _migrate(db: sqlite3.Connection, backup: Path) -> None:
    """Apply each migration above `user_version`, all in one transaction."""
    applied = db.execute("PRAGMA user_version").fetchone()[0]
    scripts = {
        int(f.name.split("_")[0]): f
        for f in files("collector.migrations").iterdir()
        if f.name.endswith(".sql")
    }
    due = sorted(number for number in scripts if number > applied)
    if not due:
        return
    if applied:
        _snapshot(db, backup)
    steps = "\n".join(scripts[number].read_text() for number in due)
    try:
        db.executescript(f"BEGIN;\n{steps}\nPRAGMA user_version = {due[-1]};\nCOMMIT;")
    except sqlite3.Error:
        db.rollback()
        raise


def _snapshot(db: sqlite3.Connection, backup: Path) -> None:
    """Copy the store as it is, in place of the last copy. The owner restores one by hand."""
    backup.mkdir(exist_ok=True)
    partial = backup / "store.sqlite3.tmp"
    partial.unlink(missing_ok=True)
    db.execute("VACUUM INTO ?", (str(partial),))
    partial.replace(backup / "store.sqlite3")


def save(db: sqlite3.Connection, taken: Pass, slot_ms: int | None) -> None:
    """Store a pass, in the caller's transaction. It replaces a stored pass at the same block."""
    db.execute("DELETE FROM pass WHERE block = ?", (taken.block,))
    db.execute(
        "INSERT INTO pass (block, block_hash, time_ms, spec, commit_id, origin)"
        " VALUES (?, ?, ?, ?, ?, ?)",
        (taken.block, taken.block_hash, taken.time_ms, taken.spec, taken.commit, taken.origin),
    )
    _save_subnets(db, taken)
    if slot_ms is not None:
        fill_slot(db, slot_ms, taken.block)


def replace(db: sqlite3.Connection, taken: Pass) -> None:
    """Put new readings in a stored pass and drop its signals, in the caller's transaction.

    The pass itself stays, and so does what else is stored about it.
    """
    for table in ("figure", "network_figure", "signal", "subnet_pass", "kept_reading"):
        db.execute(f"DELETE FROM {table} WHERE block = ?", (taken.block,))
    db.execute("UPDATE pass SET commit_id = ? WHERE block = ?", (taken.commit, taken.block))
    _save_subnets(db, taken)


def mark_rerun(db: sqlite3.Connection, block: int, time_ms: int) -> None:
    db.execute("UPDATE pass SET rerun_ms = ? WHERE block = ?", (time_ms, block))


def blanks_in(db: sqlite3.Connection, block: int) -> int:
    """How many figures of a pass are blank, over the network and all subnets."""
    return db.execute(
        "SELECT (SELECT count(*) FROM figure WHERE block = :block AND value IS NULL)"
        " + (SELECT count(*) FROM network_figure WHERE block = :block AND value IS NULL)",
        {"block": block},
    ).fetchone()[0]


def _save_subnets(db: sqlite3.Connection, taken: Pass) -> None:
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
    db.executemany(
        "INSERT INTO network_figure (figure, block, value, status, reason) VALUES (?, ?, ?, ?, ?)",
        [(name, taken.block, f.value, f.status, f.reason) for name, f in taken.network.items()],
    )


def keep_readings(db: sqlite3.Connection, block: int, readings: bytes) -> None:
    """Store what a pass read, in the caller's transaction, until a review covers its Spec."""
    db.execute("INSERT INTO kept_reading (block, readings) VALUES (?, ?)", (block, readings))


def kept_blocks(db: sqlite3.Connection, up_to_spec: int) -> list[int]:
    """The passes up to a Spec that still have their readings, oldest first."""
    found = db.execute(
        "SELECT block FROM kept_reading JOIN pass USING (block) WHERE spec <= ? ORDER BY block",
        (up_to_spec,),
    )
    return [block for (block,) in found]


def kept_readings(db: sqlite3.Connection, block: int) -> bytes:
    return db.execute("SELECT readings FROM kept_reading WHERE block = ?", (block,)).fetchone()[0]


def tag_diff(db: sqlite3.Connection, base: int, spec: int) -> list[str] | None:
    """The pallet files that changed between two Specs. None while that is not known."""
    found = db.execute("SELECT paths FROM tag_diff WHERE base = ? AND spec = ?", (base, spec))
    row = found.fetchone()
    return row and json.loads(row[0])


def save_tag_diff(db: sqlite3.Connection, base: int, spec: int, paths: list[str]) -> None:
    with db:
        db.execute(
            "INSERT INTO tag_diff (base, spec, paths) VALUES (?, ?, ?)",
            (base, spec, json.dumps(paths)),
        )


def specs_without_diff(db: sqlite3.Connection, base: int) -> list[int]:
    """The Specs past `base`, seen on either chain or in a pass, with no tag diff from it."""
    found = db.execute(
        "SELECT spec FROM spec WHERE spec > :base UNION SELECT spec FROM pass WHERE spec > :base"
        " EXCEPT SELECT spec FROM tag_diff WHERE base = :base ORDER BY spec",
        {"base": base},
    )
    return [spec for (spec,) in found]


def save_signals(db: sqlite3.Connection, taken: Pass) -> None:
    """Store what fired in a stored pass, in the caller's transaction."""
    db.executemany(
        "INSERT INTO signal (netuid, registered_at, kind, name, block, detail)"
        " VALUES (?, ?, ?, ?, ?, ?)",
        [
            (s.netuid, s.registered_at, fired.kind, fired.name, taken.block, fired.detail)
            for s in taken.subnets
            for fired in s.signals
        ],
    )


def signals_since(db: sqlite3.Connection, block: int, since_ms: int) -> dict[Identity, set[str]]:
    """The names of what fired for each subnet in any pass from a time on, up to a block."""
    found: dict[Identity, set[str]] = {}
    for netuid, registered_at, name in db.execute(
        "SELECT DISTINCT netuid, registered_at, name FROM signal"
        " WHERE block IN (SELECT block FROM pass WHERE time_ms >= ? AND block <= ?)",
        (since_ms, block),
    ):
        found.setdefault((netuid, registered_at), set()).add(name)
    return found


def first_block_with_signals(db: sqlite3.Connection) -> int | None:
    """The first live pass that stored signals. What was on in an older one is not known."""
    return db.execute("SELECT min(block) FROM signal").fetchone()[0]


def signal_states(
    db: sqlite3.Connection,
    blocks: range,
    identity: Identity,
    name: str,
    reads: tuple[str, ...],
    known_blank: str,
) -> Iterator[tuple[int, bool]]:
    """The time of each live pass in some blocks, newest first, and whether a signal was on.

    Left out is a pass where the signal is not known: it is not on, and a figure it `reads` is
    blank for another reason than `known_blank`.
    """
    marks = ", ".join("?" * len(reads))
    # CROSS JOIN makes SQLite go by the key of subnet_pass, which has the blocks in order.
    found = db.execute(
        "SELECT p.time_ms, fired.block IS NOT NULL AS is_on"
        " FROM subnet_pass s CROSS JOIN pass p USING (block)"
        " LEFT JOIN signal fired ON fired.netuid = s.netuid"
        " AND fired.registered_at = s.registered_at AND fired.name = ? AND fired.block = s.block"
        " WHERE s.netuid = ? AND s.registered_at = ? AND s.block BETWEEN ? AND ?"
        " AND p.origin = 'live' AND (fired.block IS NOT NULL OR ? = ("
        "  SELECT count(*) FROM figure f WHERE f.netuid = s.netuid"
        "  AND f.registered_at = s.registered_at AND f.block = s.block"
        f"  AND f.figure IN ({marks}) AND (f.value IS NOT NULL OR f.reason = ?)))"
        " ORDER BY s.block DESC",
        (name, *identity, blocks[0], blocks[-1], len(reads), *reads, known_blank),
    )
    return ((time_ms, bool(is_on)) for time_ms, is_on in found)


def save_listed_moves(
    db: sqlite3.Connection, taken: Pass, moves: list[tuple[Identity, str, bool]]
) -> None:
    """Store the moves that a stored pass listed, each with its name and whether it is up, in the
    caller's transaction."""
    db.executemany(
        "INSERT INTO listed_move (netuid, registered_at, move, block, is_up)"
        " VALUES (?, ?, ?, ?, ?)",
        [(*identity, move, taken.block, is_up) for identity, move, is_up in moves],
    )


def held_moves(
    db: sqlite3.Connection, taken: Pass, reach_ms: int
) -> dict[tuple[Identity, str], bool]:
    """The moves that the last live pass before this one listed, and whether each was up.

    Empty when that pass is more than `reach_ms` older.
    """
    found = db.execute(
        "SELECT netuid, registered_at, move, is_up FROM listed_move WHERE block ="
        " (SELECT max(block) FROM pass WHERE origin = 'live' AND block < ?)"
        " AND block IN (SELECT block FROM pass WHERE time_ms >= ?)",
        (taken.block, taken.time_ms - reach_ms),
    )
    return {((netuid, at), move): bool(is_up) for netuid, at, move, is_up in found}


def save_events(db: sqlite3.Connection, events: BlockEvents) -> None:
    """Store the events of each block read, in the caller's transaction."""
    db.executemany("INSERT OR IGNORE INTO event_block (block) VALUES (?)", [(b,) for b in events])
    db.executemany(
        "INSERT OR REPLACE INTO gamma_event (block, position, event, netuid, target, tao)"
        " VALUES (?, ?, ?, ?, ?, ?)",
        [
            (block, *event)
            for block, found in events.items()
            for event in found
            if isinstance(event, Event)
        ],
    )
    others = [event for found in events.values() for event in found]
    db.executemany(
        "INSERT OR REPLACE INTO owner_event (block, position, netuid, kind, alpha)"
        " VALUES (?, ?, ?, ?, ?)",
        [event for event in others if isinstance(event, OwnerEvent)],
    )
    db.executemany(
        "INSERT OR REPLACE INTO leverage_event"
        " (block, position, netuid, kind, pool_share, price_change) VALUES (?, ?, ?, ?, ?, ?)",
        [event for event in others if isinstance(event, LeverageEvent)],
    )


def save_registration(db: sqlite3.Connection, block: int, time_ms: int) -> None:
    """Store the time of a registration block, in the caller's transaction."""
    db.execute(
        "INSERT OR REPLACE INTO registration (block, time_ms) VALUES (?, ?)", (block, time_ms)
    )


def registration_times(db: sqlite3.Connection) -> dict[int, int]:
    """The time in ms of each registration block that was read."""
    return dict(db.execute("SELECT block, time_ms FROM registration"))


def undated_registrations(db: sqlite3.Connection) -> list[int]:
    """The registration blocks in the newest pass whose time was not read, newest first."""
    found = db.execute(
        "SELECT DISTINCT registered_at FROM subnet_pass WHERE block = (SELECT max(block) FROM pass)"
        " AND registered_at NOT IN (SELECT block FROM registration) ORDER BY registered_at DESC"
    )
    return [block for (block,) in found]


def newest_live_block(db: sqlite3.Connection) -> int | None:
    return db.execute("SELECT max(block) FROM pass WHERE origin = 'live'").fetchone()[0]


def live_time_before(db: sqlite3.Connection, time_ms: int) -> int | None:
    """The time of the last live pass before a time."""
    found = db.execute(
        "SELECT max(time_ms) FROM pass WHERE origin = 'live' AND time_ms < ?", (time_ms,)
    )
    return found.fetchone()[0]


def unread_blocks(db: sqlite3.Connection) -> list[range]:
    """The runs of blocks, from the first live pass to the newest, whose events were not read."""
    first, last = db.execute(
        "SELECT min(block), max(block) FROM pass WHERE origin = 'live'"
    ).fetchone()
    if first is None:
        return []
    read = db.execute("SELECT count(*) FROM event_block WHERE block BETWEEN ? AND ?", (first, last))
    if read.fetchone()[0] == last - first + 1:
        return []  # The usual case. The search below takes seconds on a year of blocks.
    missed = db.execute(
        "SELECT block + 1, next FROM ("
        " SELECT block, lead(block) OVER (ORDER BY block) AS next FROM ("
        "  SELECT block FROM event_block WHERE block BETWEEN ? AND ?"
        "  UNION ALL VALUES (?), (?)))"
        " WHERE next > block + 1 ORDER BY block",
        (first, last, first - 1, last + 1),
    )
    return [range(start, stop) for start, stop in missed]


def blocks_around(db: sqlite3.Connection, first_ms: int, last_ms: int) -> range:
    """The blocks from the last pass before a stretch of time to the first pass after it."""
    first, last = db.execute(
        "SELECT (SELECT max(block) FROM pass WHERE time_ms <= ?),"
        " (SELECT min(block) FROM pass WHERE time_ms >= ?)",
        (first_ms, last_ms),
    ).fetchone()
    newest = db.execute("SELECT max(block) FROM pass").fetchone()[0]
    return range(first or 0, (last or newest or 0) + 1)


def gaps(db: sqlite3.Connection) -> list[Gap]:
    found = db.execute("SELECT kind, first, last, found_ms, alerted FROM gap")
    return [Gap(*row[:4], bool(row[4])) for row in found]


def replace_gaps(db: sqlite3.Connection, found: list[Gap]) -> None:
    """Store the gaps there are now, in the caller's transaction."""
    db.execute("DELETE FROM gap")
    db.executemany(
        "INSERT INTO gap (kind, first, last, found_ms, alerted) VALUES (?, ?, ?, ?, ?)", found
    )


def first_live_time(db: sqlite3.Connection) -> int | None:
    return db.execute("SELECT min(time_ms) FROM pass WHERE origin = 'live'").fetchone()[0]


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


def block_near(db: sqlite3.Connection, time_ms: int, reach_ms: int) -> int | None:
    """The block of the pass nearest a time. None when none is within `reach_ms`."""
    found = db.execute(
        "SELECT block FROM pass WHERE time_ms BETWEEN ? AND ? ORDER BY abs(time_ms - ?) LIMIT 1",
        (time_ms - reach_ms, time_ms + reach_ms, time_ms),
    ).fetchone()
    return found and found[0]


def live_block_near(db: sqlite3.Connection, time_ms: int, reach_ms: int) -> int | None:
    """The block of the live pass nearest a time. None when none is within `reach_ms`."""
    found = db.execute(
        "SELECT block FROM pass WHERE origin = 'live' AND time_ms BETWEEN ? AND ?"
        " ORDER BY abs(time_ms - ?) LIMIT 1",
        (time_ms - reach_ms, time_ms + reach_ms, time_ms),
    ).fetchone()
    return found and found[0]


def values_in(
    db: sqlite3.Connection, figure: str, block: int | None
) -> dict[Identity, int | float | None]:
    """Each subnet's value in the pass at a block."""
    found = db.execute(
        "SELECT netuid, registered_at, value FROM figure WHERE figure = ? AND block = ?",
        (figure, block),
    )
    return {(netuid, registered_at): value for netuid, registered_at, value in found}


def names_in(db: sqlite3.Connection, block: int) -> dict[Identity, str | None]:
    """The name of each subnet in the pass at a block."""
    found = db.execute(
        "SELECT netuid, registered_at, name FROM subnet_pass WHERE block = ?", (block,)
    )
    return {(netuid, registered_at): name for netuid, registered_at, name in found}


def spec_of(db: sqlite3.Connection, block: int) -> int:
    return db.execute("SELECT spec FROM pass WHERE block = ?", (block,)).fetchone()[0]


def origin_of(db: sqlite3.Connection, block: int) -> Origin:
    return db.execute("SELECT origin FROM pass WHERE block = ?", (block,)).fetchone()[0]


def hash_of(db: sqlite3.Connection, block: int) -> str:
    return db.execute("SELECT block_hash FROM pass WHERE block = ?", (block,)).fetchone()[0]


def time_of(db: sqlite3.Connection, block: int) -> int:
    return db.execute("SELECT time_ms FROM pass WHERE block = ?", (block,)).fetchone()[0]


def holdings(
    db: sqlite3.Connection, block: int, since_ms: int
) -> dict[Identity, list[tuple[int, int, int, int]]]:
    """For each subnet of the pass at a block, the block, time, owner's alpha and Pool alpha of each
    pass from a time on, oldest first. A pass with either blank is left out."""
    held: dict[Identity, list[tuple[int, int, int, int]]] = {}
    # CROSS JOIN makes SQLite go by subnet, where the key holds one figure's blocks in order.
    for netuid, registered_at, *row in db.execute(
        "SELECT s.netuid, s.registered_at, o.block, p.time_ms, o.value, a.value"
        " FROM subnet_pass s CROSS JOIN figure o CROSS JOIN figure a CROSS JOIN pass p"
        " WHERE s.block = :block AND o.netuid = s.netuid AND o.registered_at = s.registered_at"
        " AND o.figure = 'owner_alpha' AND o.value IS NOT NULL"
        " AND o.block BETWEEN (SELECT min(block) FROM pass WHERE time_ms >= :since) AND :block"
        " AND a.netuid = o.netuid AND a.registered_at = o.registered_at"
        " AND a.figure = 'pool_alpha' AND a.block = o.block AND a.value IS NOT NULL"
        " AND p.block = o.block ORDER BY s.netuid, o.block",
        {"block": block, "since": since_ms},
    ):
        held.setdefault((netuid, registered_at), []).append(tuple(row))
    return held


def owner_events(db: sqlite3.Connection, after: int) -> dict[int, list[OwnerEvent]]:
    """What the owners did after a block, by netuid."""
    found: dict[int, list[OwnerEvent]] = {}
    for row in db.execute(
        "SELECT block, position, netuid, kind, alpha FROM owner_event WHERE block > ?", (after,)
    ):
        found.setdefault(row[2], []).append(OwnerEvent(*row))
    return found


def owner_changes(db: sqlite3.Connection) -> dict[int, list[range]]:
    """The blocks where each netuid got another owner."""
    found: dict[int, list[range]] = {}
    for netuid, block in db.execute("SELECT netuid, block FROM owner_event WHERE kind = 'changed'"):
        found.setdefault(netuid, []).append(range(block, block + 1))
    return found


def leverage_events(db: sqlite3.Connection, after: int) -> dict[int, list[LeverageEvent]]:
    """The Buying longs and shorts that opened or closed after a block, by netuid."""
    found: dict[int, list[LeverageEvent]] = {}
    for row in db.execute(
        "SELECT block, position, netuid, kind, pool_share, price_change FROM leverage_event"
        " WHERE block > ?",
        (after,),
    ):
        found.setdefault(row[2], []).append(LeverageEvent(*row))
    return found


def lending_moves(
    db: sqlite3.Connection, blocks: range
) -> dict[int, list[tuple[int, str, float]]] | None:
    """The block, side and signed size of each opening and closing in the blocks, by netuid.

    The side is 'short' or 'long', and the size is in percent of the Pool, below zero for a closing.
    None unless the events of all the blocks were read.
    """
    ends = (blocks.start, blocks.stop)
    read = db.execute("SELECT count(*) FROM event_block WHERE block >= ? AND block < ?", ends)
    if read.fetchone()[0] != len(blocks):
        return None
    found: dict[int, list[tuple[int, str, float]]] = {}
    for block, netuid, kind, share in db.execute(
        "SELECT block, netuid, kind, pool_share FROM leverage_event WHERE block >= ? AND block < ?",
        ends,
    ):
        side, way = kind.split("_")
        found.setdefault(netuid, []).append((block, side, share if way == "opened" else -share))
    return found


def network_changes(
    db: sqlite3.Connection, figures: tuple[str, ...], since_ms: int
) -> list[tuple[str, int, float, float]]:
    """Each change of a network figure since a time, newest first.

    A row is its name, the time of the pass that saw it, and the value before and after. A blank
    between two values is no change.
    """
    marks = ", ".join("?" * len(figures))
    return db.execute(
        "SELECT figure, time_ms, old, value FROM ("
        " SELECT figure, time_ms, value,"
        " lag(value) OVER (PARTITION BY figure ORDER BY block) AS old"
        f" FROM network_figure JOIN pass USING (block) WHERE figure IN ({marks})"
        " AND value IS NOT NULL AND time_ms >= ?)"
        " WHERE old <> value ORDER BY time_ms DESC, figure",
        (*figures, since_ms),
    ).fetchall()


def upgrades(db: sqlite3.Connection, since_ms: int) -> list[tuple[int, int]]:
    """The time and the spec of each pass since a time that saw a new spec, newest first."""
    return db.execute(
        "SELECT time_ms, spec FROM ("
        " SELECT time_ms, spec, lag(spec) OVER (ORDER BY block) AS old FROM pass)"
        " WHERE old <> spec AND time_ms >= ? ORDER BY time_ms DESC",
        (since_ms,),
    ).fetchall()


def taxed_pools(
    db: sqlite3.Connection, first: int, before: int
) -> dict[Identity, list[tuple[int, int, int]]]:
    """How the pool tax met each pool, in the passes from block `first` up to `before`.

    A subnet has a row for each tax rate: the rate, the sum of its pool TAO, and the passes.
    """
    pools: dict[Identity, list[tuple[int, int, int]]] = {}
    for netuid, registered_at, *row in db.execute(
        "SELECT f.netuid, f.registered_at, n.value, sum(f.value), count(*)"
        " FROM network_figure n CROSS JOIN figure f USING (block)"
        " WHERE n.figure = 'pool_tax_bps' AND f.figure = 'pool_tao' AND block >= ? AND block < ?"
        " AND n.value IS NOT NULL AND f.value IS NOT NULL"
        " GROUP BY f.netuid, f.registered_at, n.value",
        (first, before),
    ):
        pools.setdefault((netuid, registered_at), []).append(tuple(row))
    return pools


def values_at_slots(
    db: sqlite3.Connection, figure: str, slots: range
) -> dict[Identity, dict[int, int]]:
    """Each subnet's values in the passes that stand for these slots. Blanks are left out."""
    values: dict[Identity, dict[int, int]] = {}
    # CROSS JOIN makes SQLite pick the slots first, not read every figure ever stored.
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


def save_taostats_call(db: sqlite3.Connection, time_ms: int) -> None:
    with db:
        db.execute("INSERT INTO taostats_call (time_ms) VALUES (?)", (time_ms,))


def taostats_calls(db: sqlite3.Connection, since_ms: int, up_to_ms: int | None = None) -> int:
    """How many calls to TaoStats were made from a time on. Without an end, also later than now."""
    found = db.execute(
        "SELECT count(*) FROM taostats_call WHERE time_ms >= ? AND time_ms <= ifnull(?, time_ms)",
        (since_ms, up_to_ms),
    )
    return found.fetchone()[0]


def save_cross_check(
    db: sqlite3.Connection, endpoint: str, time_ms: int, block: int, conflicts: list[Conflict]
) -> None:
    with db:
        db.execute(
            "INSERT INTO cross_check (endpoint, time_ms, block) VALUES (?, ?, ?)",
            (endpoint, time_ms, block),
        )
        db.executemany(
            "INSERT INTO conflict (endpoint, time_ms, input, netuid, registered_at, chain_value,"
            " taostats_value) VALUES (?, ?, ?, ?, ?, ?, ?)",
            [(endpoint, time_ms, *conflict) for conflict in conflicts],
        )


def conflicts_at(db: sqlite3.Connection, time_ms: int, reach_ms: int) -> list[tuple[int, Conflict]]:
    """What the last check of each endpoint before a time found, with the block it was made at.

    A check from more than `reach_ms` before is left out.
    """
    found = db.execute(
        "SELECT block, input, netuid, registered_at, chain_value, taostats_value FROM ("
        " SELECT endpoint, max(time_ms) AS time_ms, block FROM cross_check"
        " WHERE time_ms BETWEEN ? AND ? GROUP BY endpoint)"
        " JOIN conflict USING (endpoint, time_ms) ORDER BY endpoint, netuid, input",
        (time_ms - reach_ms, time_ms),
    )
    return [(block, Conflict(*row)) for block, *row in found]


def checked_at(db: sqlite3.Connection, endpoints: tuple[str, ...], time_ms: int) -> int | None:
    """The oldest of the last checks of these endpoints before a time. None when one has none."""
    last = [
        db.execute(
            "SELECT max(time_ms) FROM cross_check WHERE endpoint = ? AND time_ms <= ?",
            (endpoint, time_ms),
        ).fetchone()[0]
        for endpoint in endpoints
    ]
    return None if None in last else min(last)


def save_day(db: sqlite3.Connection, start_ms: int, block: int) -> None:
    """Store the first block of a UTC day, in the caller's transaction."""
    db.execute("INSERT OR REPLACE INTO day (start_ms, block) VALUES (?, ?)", (start_ms, block))


def unknown_days(db: sqlite3.Connection, days: int) -> list[int]:
    """The midnights since the first live pass, at most `days` back, whose block is not known."""
    first, last = db.execute(
        "SELECT min(time_ms), max(time_ms) FROM pass WHERE origin = 'live'"
    ).fetchone()
    if first is None:
        return []
    newest = last // DAY_MS * DAY_MS
    known = {start for (start,) in db.execute("SELECT start_ms FROM day")}
    oldest = max(first, newest - days * DAY_MS)
    return [start for start in range(newest, oldest - 1, -DAY_MS) if start not in known]


def blocks_between(db: sqlite3.Connection, first_ms: int, last_ms: int) -> range | None:
    """The blocks from one midnight to another. None unless the events of all were read."""
    found = dict(
        db.execute("SELECT start_ms, block FROM day WHERE start_ms IN (?, ?)", (first_ms, last_ms))
    )
    if len(found) < 2:
        return None
    blocks = range(found[first_ms], found[last_ms])
    read = db.execute(
        "SELECT count(*) FROM event_block WHERE block >= ? AND block < ?",
        (blocks.start, blocks.stop),
    )
    return blocks if read.fetchone()[0] == len(blocks) else None


def revenue(db: sqlite3.Connection, blocks: range) -> list[Payment]:
    """Each payment for Gamma in the blocks."""
    found = db.execute(
        "SELECT ifnull(target, netuid), block, tao FROM gamma_event WHERE block >= ? AND block < ?",
        (blocks.start, blocks.stop),
    )
    return [Payment(*row) for row in found]


def save_taostats_days(db: sqlite3.Connection, days: dict[int, list[Payment]]) -> None:
    """Store whole days of Revenue. They replace what is stored of the same days."""
    with db:
        for day, paid in days.items():
            db.execute("DELETE FROM taostats_day WHERE start_ms = ?", (day,))
            db.execute("INSERT INTO taostats_day (start_ms) VALUES (?)", (day,))
            # A row can be on two pages, when a new one came between the calls.
            db.executemany(
                "INSERT OR REPLACE INTO taostats_revenue (start_ms, netuid, first_block, tao)"
                " VALUES (?, ?, ?, ?)",
                [(day, *one) for one in paid],
            )


def taostats_days(db: sqlite3.Connection) -> set[int]:
    return {start for (start,) in db.execute("SELECT start_ms FROM taostats_day")}


def taostats_revenue(db: sqlite3.Connection, first_ms: int, last_ms: int) -> list[Payment]:
    """The same as `revenue`, from TaoStats, for the days from one midnight to another."""
    found = db.execute(
        "SELECT netuid, first_block, tao FROM taostats_revenue"
        " WHERE start_ms >= ? AND start_ms < ?",
        (first_ms, last_ms),
    )
    return [Payment(*row) for row in found]


def save_ratios(db: sqlite3.Connection, ratios: list[tuple[int, int, int, float]]) -> None:
    with db:
        db.executemany(
            "INSERT OR REPLACE INTO taostats_ratio (netuid, time_ms, block, ratio)"
            " VALUES (?, ?, ?, ?)",
            ratios,
        )


def ratios_at(db: sqlite3.Connection, time_ms: int) -> dict[int, tuple[int, int, float]]:
    """The last ratio of each netuid up to a time: its time, block and value."""
    found = db.execute(
        "SELECT netuid, max(time_ms), block, ratio FROM taostats_ratio"
        " WHERE time_ms <= ? GROUP BY netuid",
        (time_ms,),
    )
    return {netuid: tuple(rest) for netuid, *rest in found}


def newest_subnets(db: sqlite3.Connection) -> list[Identity]:
    """The subnets of the newest live pass."""
    return db.execute(
        "SELECT netuid, registered_at FROM subnet_pass WHERE block ="
        " (SELECT max(block) FROM pass WHERE origin = 'live')"
    ).fetchall()


def truncate_wal(db: sqlite3.Connection) -> bool:
    """Empty the WAL file. False when a reader held it for longer than the busy timeout."""
    return db.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchone()[0] == 0
