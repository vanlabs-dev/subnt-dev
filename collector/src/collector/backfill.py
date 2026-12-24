"""Reads past passes, registration times and block events from the archive nodes, to build history
at first start and to fill gaps.

It keeps no record of its own progress. A slot with no stored pass is read, and so are a
registration with no stored time and a block with no stored events, so a backfill that was cut
short goes on where it stopped.
"""

import asyncio
import logging
import sqlite3
from collections.abc import Callable
from typing import NamedTuple

from bittensor._transport import SubstrateConnection
from bittensor._transport.rpc import _default_connect

from collector import events, primary, store
from collector.chain import ARCHIVES, paced, read_block
from collector.collect import ENDPOINT_SECONDS, PassFailed, assemble, replace, save
from collector.model import DAY_MS, HOUR_MS
from collector.windows import DRAWDOWN_DAYS

log = logging.getLogger(__name__)

HOURLY_DAYS = 30
DAILY_DAYS = DRAWDOWN_DAYS

# A slot this new is left to its live pass, which can still be running.
SETTLED_MS = 10 * 60 * 1000

BLOCK_MS = 12_000

# This many faults in a row are the archive's own, not those of one bad slot or block.
FAULTS = 3

# Guesses at a slot's block before the search halves the gap instead. A chain halt fools a guess.
GUESSES = 4

# The storage key of Timestamp.Now. A raw read costs one call where the SDK's costs three.
TIME_KEY = "0xf0c365c3cf59d671eb72da0e7a4113c49f1f0515f462cdcf84e0f1d6045dfcbb"


class Block(NamedTuple):
    number: int
    hash: str
    time_ms: int


def run(
    db: sqlite3.Connection,
    commit: str,
    until: float,
    beat: Callable[[], None],
    now: Callable[[], float],
    connect_factory=None,
    slots: list[int] | None = None,
) -> bool:
    """Read what is missing until nothing is left, no archive answers, or the time is `until`.

    `slots` are the passes to read, by default all that are missing. A pass cut short stores
    nothing. False when the time ran out.
    """
    if slots is None:
        slots = missing_slots(db, round(now() * 1000))
    if not slots and not (
        store.undated_registrations(db) or store.unread_blocks(db) or _unknown_days(db)
    ):
        return True
    wanted = tuple(slots)
    _log_missing(db, wanted, "to read")
    try:
        work = _try_archives(db, commit, slots, until, beat, now, connect_factory)
        asyncio.run(asyncio.wait_for(work, until - now()))
    except TimeoutError:
        return False  # The next live pass is due.
    finally:
        _log_missing(db, wanted, "left")
    return now() < until


def rerun(
    db: sqlite3.Connection,
    block: int,
    commit: str,
    until: float,
    beat: Callable[[], None],
    now: Callable[[], float],
    connect_factory=None,
) -> bool:
    """Read a stored pass again from the first archive that has it, and replace its readings.

    False when the time ran out. Raises when no archive could read it.
    """
    try:
        asyncio.run(
            asyncio.wait_for(
                _try_rerun(db, block, commit, beat, now, connect_factory), until - now()
            )
        )
    except TimeoutError:
        return False
    return True


async def _try_rerun(db, block, commit, beat, now, connect_factory) -> None:
    origin, block_hash = store.origin_of(db, block), store.hash_of(db, block)
    fault: Exception | None = None
    for endpoint in ARCHIVES:
        beat()
        try:
            async with (
                asyncio.timeout(ENDPOINT_SECONDS),
                SubstrateConnection(
                    endpoint, connect_factory=paced(connect_factory or _default_connect)
                ) as connection,
            ):
                readings = await read_block(connection, block_hash, live=origin == "live")
                taken = assemble(readings, commit, origin)
        except Exception as error:
            log.warning("archive failed: %s: %s: %s", endpoint, type(error).__name__, error)
            fault = error
        else:
            with db:
                replace(db, taken, readings)
                store.mark_rerun(db, block, round(now() * 1000))
            return
    raise PassFailed(f"no archive read block {block}, last fault: {fault}") from fault


def _log_missing(db: sqlite3.Connection, wanted: tuple[int, ...], state: str) -> None:
    passes = len({*wanted} - store.filled_slots(db))
    blocks = sum(len(missed) for missed in store.unread_blocks(db))
    log.info("backfill: %d passes and the events of %d blocks %s", passes, blocks, state)


def missing_slots(db: sqlite3.Connection, now_ms: int) -> list[int]:
    """The slots with no stored pass, newest first: hourly for 30 days, then midnight UTC.

    Every hour since the first live pass counts too, for as long as the 90 days hold it.
    """
    hourly_from, daily_from = now_ms - HOURLY_DAYS * DAY_MS, now_ms - DAILY_DAYS * DAY_MS
    live_from = store.first_live_time(db)
    if live_from is not None:
        hourly_from = max(daily_from, min(hourly_from, live_from))
    newest = (now_ms - SETTLED_MS) // HOUR_MS * HOUR_MS
    hourly = range(newest, hourly_from, -HOUR_MS)
    daily = range(hourly_from // DAY_MS * DAY_MS, daily_from, -DAY_MS)
    filled = store.filled_slots(db)
    return [slot for slot in (*hourly, *daily) if slot not in filled]


async def _try_archives(db, commit, slots, until, beat, now, connect_factory) -> None:
    """Fill all from the first archive. The next one gets what it failed on."""
    for endpoint in ARCHIVES:
        beat()
        try:
            async with (
                asyncio.timeout(ENDPOINT_SECONDS) as limit,
                SubstrateConnection(
                    endpoint, connect_factory=paced(connect_factory or _default_connect)
                ) as connection,
            ):

                def progress(limit=limit) -> None:
                    beat()
                    limit.reschedule(asyncio.get_running_loop().time() + ENDPOINT_SECONDS)

                head = await _head(connection)
                # First, since the history takes hours. An empty store has no subnets to date until
                # the history has begun, so again after it.
                await _fill_registrations(connection, db, progress)
                passes = await _fill_slots(
                    connection, db, commit, slots, head, until, progress, now
                )
                dated = await _fill_registrations(connection, db, progress)
                days = await _fill_days(connection, db, head, progress)
                blocks = await _fill_events(connection, db, head, progress)
            if passes and dated and days and blocks:
                return
        except Exception as error:
            log.warning("archive failed: %s: %s: %s", endpoint, type(error).__name__, error)


async def _head(connection) -> Block:
    head_hash = await connection.rpc_request("chain_getFinalizedHead")
    header = await connection.rpc_request("chain_getHeader", [head_hash])
    return await _block(connection, int(header["number"], 16))


async def _fill_slots(connection, db, commit, slots, head, until, progress, now) -> bool:
    """Fill the slots in order. A slot stays on the list only when the archive failed on it."""
    # An archive can lag. The slots it has not reached wait for the next run.
    slots[:] = [slot for slot in slots if slot <= head.time_ms]
    block = head
    faults = 0
    for slot in slots.copy():
        if now() >= until:
            break
        progress()
        try:
            block = await _nearest_block(connection, slot, block, head)
            await _fill_slot(connection, db, commit, slot, block)
        except Exception as error:
            faults += 1
            if faults == FAULTS:
                raise
            log.warning("slot %d failed: %s: %s", slot, type(error).__name__, error)
        else:
            faults = 0
            slots.remove(slot)
    return not slots


async def _fill_slot(connection, db, commit, slot, block) -> None:
    if store.has_pass(db, block.number):
        with db:
            store.fill_slot(db, slot, block.number)
        return
    try:
        readings = await read_block(connection, block.hash, live=False)
        taken = assemble(readings, commit, "backfilled")
    except PassFailed as error:
        # Another archive would hold the same state, so the slot waits for the next run.
        log.warning("no pass at block %d: %s", block.number, error)
        return
    with db:
        save(db, taken, readings, slot)


async def _fill_registrations(connection, db, progress) -> bool:
    """Read when each subnet was registered. False when the archive failed on any.

    It never raises, so that it cannot hold up the passes and events.
    """
    faults = 0
    for number in store.undated_registrations(db):
        progress()
        try:
            block = await _block(connection, number)
        except Exception as error:
            log.warning("registration at %d failed: %s: %s", number, type(error).__name__, error)
            faults += 1
            if faults == FAULTS:
                break
        else:
            with db:
                store.save_registration(db, number, block.time_ms)
    return not faults


def _unknown_days(db: sqlite3.Connection) -> list[int]:
    return store.unknown_days(db, primary.REVENUE_DAYS + 1)


async def _fill_days(connection, db, head, progress) -> bool:
    """Find the first block of each UTC day, for Revenue. False when one is left.

    Like the registrations, it never raises.
    """
    for start_ms in _unknown_days(db):
        progress()
        try:
            if start_ms > head.time_ms:
                raise LookupError("the archive is not that far")
            block = await _nearest_block(connection, start_ms, head, head)
        except Exception as error:
            log.warning("day %d failed: %s: %s", start_ms, type(error).__name__, error)
            return False
        with db:
            store.save_day(db, start_ms, block.number + (block.time_ms < start_ms))
    return True


async def _fill_events(connection, db, head, progress) -> bool:
    """Read the events of the blocks that have none, up to the archive's head, newest gap first.

    When a batch fails, its blocks are read one by one, so one bad block costs only itself.
    False when the archive failed on any.
    """
    faults = 0
    complete = True
    for missed in reversed(store.unread_blocks(db)):
        at, stop = missed.start, min(missed.stop, head.number + 1)
        singly_until = at
        while at < stop:
            blocks = range(at, at + 1 if at < singly_until else stop)
            try:
                async for part in events.read(connection, blocks):
                    progress()
                    with db:
                        store.save_events(db, part)
                    at = min(at + events.BATCH, blocks.stop)
                    faults = 0
            except Exception as error:
                if len(blocks) > 1:
                    singly_until = at + events.BATCH
                    continue
                faults += 1
                if faults == FAULTS:
                    raise
                log.warning("events failed at block %d: %s: %s", at, type(error).__name__, error)
                complete = False
                at += 1
    return complete


async def _nearest_block(connection, slot_ms: int, start: Block, head: Block) -> Block:
    """The block whose own time is nearest a slot before the head, searched for from `start`."""
    at, below, above = start, None, head
    guesses = 0
    while abs(at.time_ms - slot_ms) > BLOCK_MS / 2:
        if at.time_ms < slot_ms:
            below = at
        else:
            above = at
        if below and above.number - below.number == 1:
            return min(below, above, key=lambda block: abs(block.time_ms - slot_ms))
        guesses += 1
        if below and guesses > GUESSES:
            number = (below.number + above.number) // 2
        else:
            number = at.number + round((slot_ms - at.time_ms) / BLOCK_MS)
            number = min(number, above.number - 1)
            if below:
                number = max(number, below.number + 1)
        at = await _block(connection, number)
    return at


async def _block(connection, number: int) -> Block:
    block_hash = await connection.rpc_request("chain_getBlockHash", [number])
    if block_hash is None:
        raise LookupError(f"no block {number}")
    time = await connection.rpc_request("state_getStorageAt", [TIME_KEY, block_hash])
    if time is None:
        raise LookupError(f"block {number} has no time")
    return Block(number, block_hash, int.from_bytes(bytes.fromhex(time[2:]), "little"))
