"""Records each new Spec of the main chain and of testnet, which runs most upgrades first."""

import asyncio
import json
import logging
import sqlite3
from collections.abc import Callable
from dataclasses import asdict
from pathlib import Path

from bittensor._transport import SubstrateConnection
from bittensor._transport.codec import RuntimeCodec

from collector import logs, review, shapes, store, tags
from collector.model import Pass
from collector.readings import SHAPE_CHANGED

log = logging.getLogger(__name__)

TESTNET = "wss://test.finney.opentensor.ai:443"
TESTNET_SECONDS = 30


def note(db: sqlite3.Connection, data: Path, chain: str, codec: RuntimeCodec, now: float) -> None:
    """Record the Spec of a chain when it is new, with an alert when no fingerprint covers it."""
    spec = codec.spec_version
    if _is_known(db, chain, spec):
        return
    differs = shapes.compare(codec)
    if spec > shapes.FINGERPRINT["spec"]:
        where = "the main chain" if chain == "main" else "testnet"
        parts = [f"{kind} {', '.join(names)}" for kind, names in asdict(differs).items() if names]
        # Before the save: a crash between them repeats the alert, and never loses it.
        logs.alert(data, f"new spec {spec} on {where}: {'; '.join(parts) or 'no shape changed'}")
    with db:
        db.execute(
            "INSERT INTO spec (chain, spec, seen_ms, differs) VALUES (?, ?, ?, ?)",
            (chain, spec, round(now * 1000), json.dumps(asdict(differs))),
        )


def note_blanks(db: sqlite3.Connection, data: Path, taken: Pass) -> None:
    """Alert once for each Spec whose changed shapes left figures blank."""
    groups = [taken.network, *(subnet.figures for subnet in taken.subnets)]
    blanked = {
        name
        for figures in groups
        for name, figure in figures.items()
        if figure.reason == SHAPE_CHANGED
    }
    at = ("main", taken.spec)
    [alerted] = db.execute(
        "SELECT blanks_alerted FROM spec WHERE chain = ? AND spec = ?", at
    ).fetchone()
    if blanked and not alerted:
        names = ", ".join(sorted(blanked))
        logs.alert(data, f"figures blank on a shape change at spec {taken.spec}: {names}")
        with db:
            db.execute("UPDATE spec SET blanks_alerted = 1 WHERE chain = ? AND spec = ?", at)


def watch_tags(
    db: sqlite3.Connection,
    get: Callable[[int, int], list[str]] = tags.changed_paths,
    beat: Callable[[], None] = lambda: None,
) -> None:
    """Run the meaning check on each Spec past the Reviewed spec, once its tag is there."""
    for spec in store.specs_without_diff(db, review.REVIEWED_SPEC):
        beat()
        try:
            changed = get(review.REVIEWED_SPEC, spec)
        except Exception as error:
            # Until then every figure counts as changed. The next pass tries again.
            log.warning("no tag diff for spec %d: %s: %s", spec, type(error).__name__, error)
            continue
        store.save_tag_diff(db, review.REVIEWED_SPEC, spec, changed)
        names = sorted(review.with_windows({*tags.affected(review.PATHS, changed)}))
        log.info("spec %d changed the source of: %s", spec, ", ".join(names) or "no figure")


def watch_testnet(
    db: sqlite3.Connection, data: Path, now: Callable[[], float], connect_factory=None
) -> None:
    """Read testnet's Spec. This only records and alerts: no figure depends on it."""
    try:
        note(db, data, "testnet", asyncio.run(_testnet_runtime(connect_factory)), now())
    except Exception as error:
        log.warning("testnet failed: %s: %s", type(error).__name__, error)


async def _testnet_runtime(connect_factory) -> RuntimeCodec:
    """The runtime at testnet's head. The SDK keeps the metadata of a Spec that it had before."""
    async with (
        asyncio.timeout(TESTNET_SECONDS),
        SubstrateConnection(TESTNET, connect_factory=connect_factory) as connection,
    ):
        return await connection._runtimes.codec_at(None)


def _is_known(db: sqlite3.Connection, chain: str, spec: int) -> bool:
    found = db.execute("SELECT 1 FROM spec WHERE chain = ? AND spec = ?", (chain, spec))
    return found.fetchone() is not None
