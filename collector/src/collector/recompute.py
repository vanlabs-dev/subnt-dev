"""Works out again the figures of passes that ran past the Reviewed spec, once a review covers them.

It reads what those passes kept, and makes no chain call. The Reviewed spec needs no record of its
own: a pass keeps its readings only while it is unreviewed.
"""

import logging
import sqlite3
from collections.abc import Callable

from collector import kept, review, signals, store, windows
from collector.collect import assemble

log = logging.getLogger(__name__)


def run(
    db: sqlite3.Connection,
    commit: str,
    until: float,
    beat: Callable[[], None],
    now: Callable[[], float],
) -> None:
    """Oldest pass first, since a window reads the pass at its start. Stops at the time `until`."""
    blocks = store.kept_blocks(db, review.REVIEWED_SPEC)
    done = 0
    for block in blocks:
        if now() >= until:
            break
        beat()
        try:
            _recompute(db, block, commit)
            done += 1
        except Exception:
            # Its figures stay unreviewed, and the next start or slot tries again.
            log.exception("could not work out the pass at block %d again", block)
    if blocks:
        log.info("reviewed: worked out %d of %d passes again", done, len(blocks))


def _recompute(db: sqlite3.Connection, block: int, commit: str) -> None:
    readings = kept.load(store.kept_readings(db, block))
    taken = assemble(readings, commit, store.origin_of(db, block))
    if taken.origin == "live":
        windows.add_figures(db, taken)
    with db:
        store.replace_figures(db, taken)
        if taken.origin == "live":
            signals.add_signals(db, taken)
            store.save_signals(db, taken)
        store.drop_readings(db, block)
