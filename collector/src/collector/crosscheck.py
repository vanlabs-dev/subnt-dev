"""The Cross-check: what the chain said at a block, against what TaoStats says of that block.

It compares the inputs of the figures, not the figures. The two that come from TaoStats first are
compared themselves: Liquidation ratio here, and Revenue in primary.py. A disagreement never
changes a value. It marks the figures of later passes that use the input, until the next check.

Not compared, since TaoStats counts another thing or has no value: miner burn, Flow rank, the
Gate multiplier, and locks (TaoStats leaves out a lock while its alpha backs a Buying long).
"""

import asyncio
import json
import logging
import sqlite3
from collections.abc import Callable
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Any

from collector import pressure, primary, review, store
from collector.chain import ENDPOINTS, dial, readings_at
from collector.model import (
    CHAIN_BACKUPS,
    DAY_MS,
    ESTIMATE,
    HOUR_MS,
    PRECEDENCE,
    RAO,
    ROOT_NETUID,
    Conflict,
    Pass,
    with_estimate,
)
from collector.pressure import SHARE_ONE
from collector.readings import Blank, ReadFailure, Readings, SubnetReadings
from collector.registry import FIXED_ONE, READS
from collector.taostats import CALL_SECONDS, CallFailed, TaoStats, Wait, time_ms
from collector.versions import covering

log = logging.getLogger(__name__)

BLOCK_SECONDS = 12
# Older rows say that TaoStats itself has stopped.
OLDEST_ROW_MS = 2 * HOUR_MS
CHAIN_SECONDS = 120
# A pass reads a block of some 36 seconds ago, so a check just before it can be newer than that.
HEAD_LAG_MS = 60 * 1000

# The figures that use each read, by its name in READS. Written by `write-fingerprint`.
FIGURES_FILE = Path(__file__).with_name("reads.json")
FIGURES_BY_READ: dict[str, list[str]] = json.loads(FIGURES_FILE.read_text())

NETWORK = (ROOT_NETUID, 0)


def _amount(rao: float) -> str:
    return f"{rao / RAO:,.9f}".rstrip("0").rstrip(".")


def _switch(on: Any) -> str:
    return "on" if on else "off"


def _share(part: float) -> str:
    return f"{part * 100:.6f}%"


@dataclass(frozen=True)
class Input:
    label: str
    # The names in READS that `ours` uses.
    reads: tuple[str, ...]
    # The value in a TaoStats row. None when it has none.
    theirs: Callable[[dict[str, Any]], Any]
    ours: Callable[[SubnetReadings], Any]
    show: Callable[[Any], str] = str
    # The largest difference that is only rounding.
    slack: float = 0
    # The largest part of our value that it may differ by, where each side has its own way to it.
    band: float = 0
    # The figures it marks. By default those that use the first read.
    marks: tuple[str, ...] = ()


def _held(read: str, absent: Any = 0) -> Callable[[SubnetReadings], Any]:
    return lambda subnet: subnet.or_absent(read, absent)


def _lifted(read: str) -> Callable[[SubnetReadings], int]:
    return lambda subnet: sum(one.lifted_tao for one in subnet.rows(read))


def _weight(place: int) -> Callable[[SubnetReadings], float]:
    return lambda subnet: subnet["emission_weights"][place] / SHARE_ONE


def _formula(figure: str) -> Callable[[SubnetReadings], Any]:
    versions = pressure.LIVE_FORMULAS[figure]
    return lambda subnet: covering(versions, subnet.readings.spec)(subnet)


def _numbered_again(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """TaoStats ranks immune subnets too. Prune rank counts only the others."""
    ranked = sorted((row for row in rows if not row["is_immune"]), key=lambda row: row["rank"])
    ranks = {row["netuid"]: rank for rank, row in enumerate(ranked, start=1)}
    return [row | {"rank": ranks.get(row["netuid"])} for row in rows]


# Every check reads these, to tell which subnets there are.
SUBNETS = ("added", "registered_at")
REGISTRATION = ("registered_at", "added", "slow_price", "immunity_blocks")

# By endpoint and by name.
ENDPOINT_INPUTS: dict[str, dict[str, Input]] = {
    "subnets/pools": {
        "pool_tao": Input(
            "Pool TAO", ("pool_tao",), lambda r: int(r["tao_in_pool"]), _held("pool_tao"), _amount
        ),
        "pool_alpha": Input(
            "Pool alpha",
            ("pool_alpha",),
            lambda r: int(r["alpha_in_pool"]),
            _held("pool_alpha"),
            _amount,
        ),
        "alpha_price": Input(
            "alpha price",
            ("alpha_price",),
            lambda r: round(float(r["price"]) * RAO),
            _held("alpha_price"),
            _amount,
            slack=1,
        ),
        # Its own `alpha_out` is another count.
        "alpha_out": Input(
            "alpha out",
            ("alpha_out",),
            lambda r: int(r["total_alpha"]) - int(r["alpha_in_pool"]),
            _held("alpha_out"),
            _amount,
        ),
        "protocol_alpha": Input(
            "protocol alpha",
            ("protocol_alpha",),
            lambda r: int(r["subnet_protocol_alpha"]),
            _held("protocol_alpha"),
            _amount,
        ),
        "long_lift": Input(
            "TAO lifted by longs",
            ("buying_longs",),
            lambda r: int(r["lifted_tao_long"]),
            _lifted("buying_longs"),
            _amount,
        ),
        # The lift alone. Open shorts also has the proceeds, about as much again.
        "short_lift": Input(
            "TAO lifted by shorts",
            ("shorts",),
            lambda r: int(r["lifted_tao_short"]),
            _lifted("shorts"),
            _amount,
        ),
        "swap_fee": Input(
            "swap fee",
            ("swap_fee", "default_swap_fee"),
            lambda r: r["swap_fee_rate"],
            lambda subnet: subnet.or_absent("swap_fee", subnet.readings.whole("default_swap_fee")),
            lambda fee: _share(fee / pressure.FEE_ONE),
        ),
        "emission_on": Input(
            "emission",
            ("emission_on",),
            lambda r: r["subnet_emission_enabled"],
            _held("emission_on", True),
            _switch,
        ),
        "liquidation_ratio": Input(
            "Liquidation ratio",
            (
                *("pool_tao", "pool_alpha", "alpha_price", "buying_longs", "shorts", "alpha_out"),
                *("alpha_burned", "registered_at", "refund_from", *pressure.PENDING),
            ),
            primary.ratio_of,
            _formula("liquidation_ratio_chain"),
            lambda ratio: f"{ratio:.1f}%",
            band=0.05,
            marks=("liquidation_ratio",),
        ),
    },
    "subnets/deregistrations": {
        "registered_at": Input(
            "registration block",
            ("registered_at",),
            lambda r: r["registered_at_block"],
            _held("registered_at"),
        ),
        "slow_price": Input(
            "slow price",
            ("slow_price",),
            lambda r: int(r["moving_price"]) / FIXED_ONE,
            _held("slow_price"),
            lambda price: f"{price:.9f}",
            slack=1 / FIXED_ONE,
        ),
        "immune": Input(
            "Immune",
            REGISTRATION,
            lambda r: int(r["is_immune"]),
            _formula("immune"),
            lambda immune: "yes" if immune else "no",
            marks=("immune", "prune_rank"),
        ),
        "prune_rank": Input(
            "Prune rank",
            REGISTRATION,
            lambda r: r["rank"],
            _formula("prune_rank"),
            marks=("prune_rank",),
        ),
    },
    "subnets/metrics": {
        **{
            f"{name}_share": Input(
                f"{name} share",
                ("emission_weights",),
                lambda r, name=name: float(r[f"{name}_share"]),
                _weight(place),
                _share,
                slack=1e-9,
            )
            for place, name in enumerate(("burn", "recycle", "owner", "validator", "miner"))
        },
        "gamma_share": Input(
            "Gamma share",
            ("gamma_shares",),
            lambda r: float(r["gamma_share"]),
            lambda subnet: sum(s for _, s in subnet.or_absent("gamma_shares", [])) / SHARE_ONE,
            _share,
            slack=1e-9,
        ),
        "chain_buy": Input(
            "chain buy of one block",
            ("chain_buy",),
            lambda r: int(r["excess_tao"]),
            _held("chain_buy"),
            _amount,
        ),
    },
    "subnets/hyperparameters": {
        "registration_on": Input(
            "registration",
            ("registration_on",),
            lambda r: r["registration_allowed"],
            _held("registration_on", True),
            _switch,
        ),
        "alpha_on": Input(
            "alpha trading",
            ("alpha_on",),
            lambda r: r["subnet_is_active"],
            _held("alpha_on", False),
            _switch,
        ),
        "transfers_on": Input(
            "transfers",
            ("transfers_on",),
            lambda r: r["transfers_enabled"],
            _held("transfers_on", True),
            _switch,
        ),
        "consensus": Input(
            "consensus",
            ("consensus",),
            lambda r: r["epoch_consensus"],
            _held("consensus", "Yuma"),
        ),
    },
}

# TaoStats has the price from CoinMarketCap, and the chain from an oracle.
PRICE = "price"
TAO_USD = Input(
    "the TAO price",
    ("tao_usd",),
    lambda r: float(r["price"]) * RAO,
    _held("tao_usd"),
    _amount,
    band=0.01,
)

# It gives the words of a mark. primary.py compares it, so nothing calls the two functions.
REVENUE = Input(
    "the TAO paid for Gamma on complete days",
    (),
    lambda r: r,
    lambda r: r,
    _amount,
    marks=("revenue_30d",),
)

BY_NAME = {name: one for inputs in ENDPOINT_INPUTS.values() for name, one in inputs.items()}
BY_NAME |= {"tao_usd": TAO_USD, "revenue_30d": REVENUE}


QUERIES = dict.fromkeys(ENDPOINT_INPUTS, "?limit=200") | {PRICE: "?asset=tao"}


@dataclass(frozen=True)
class Answer:
    """The rows of an endpoint that are of one block."""

    endpoint: str
    block: int
    rows: list[dict[str, Any]]
    # The names in READS that it is compared with.
    reads: tuple[str, ...]


def is_due(db: sqlite3.Connection, now: float) -> bool:
    """Once in each hour, whatever came of it."""
    # A call from the future, by a clock that was wrong, must not stop the checks until then.
    return store.taostats_calls(db, round(now // 3600 * 3600 * 1000), round(now * 1000)) == 0


def run(
    db: sqlite3.Connection,
    taostats: TaoStats,
    until: float,
    now: Callable[[], float],
    beat: Callable[[], None] = lambda: None,
    connect_factory=None,
) -> None:
    """Compare each endpoint with the chain, and store what differs. It ends at `until`."""
    answers: list[Answer] = []
    try:
        _ask(db, taostats, until, now, beat, answers)
        primary.fetch_revenue(db, taostats, until, now, beat)
    except Wait as wait:
        log.warning("TaoStats waits for the next hour: %s", wait)
    checked_ms = round(now() * 1000)
    if compared := primary.compare_revenue(db, checked_ms):
        _save(db, primary.REVENUE_ENDPOINT, checked_ms, *compared)
    for answer in answers:
        if answer.endpoint == "subnets/pools":
            primary.save_ratios(db, answer.rows)
    if not answers:
        return
    chain = _read_chain(answers, until, now, connect_factory, beat)
    for answer in answers:
        if answer.endpoint not in chain:
            continue
        try:
            found = _compare(answer, chain[answer.endpoint])
        except (LookupError, ValueError, TypeError) as error:
            log.warning(
                "cross-check skipped, TaoStats %s: %s: %s",
                answer.endpoint,
                type(error).__name__,
                error,
            )
            continue
        _save(db, answer.endpoint, checked_ms, answer.block, found)


def _save(db, endpoint: str, checked_ms: int, block: int, found: list[Conflict]) -> None:
    store.save_cross_check(db, endpoint, checked_ms, block, found)
    log.log(
        logging.WARNING if found else logging.INFO,
        "cross-check of %s at block %d: %d conflicts%s",
        endpoint,
        block,
        len(found),
        "".join(f", {name} of {netuid}" for name, netuid, *_ in found[:5]),
    )


def _ask(
    db: sqlite3.Connection,
    taostats: TaoStats,
    until: float,
    now: Callable[[], float],
    beat,
    answers: list[Answer],
) -> None:
    """Add the answer of each endpoint to `answers`. Raises Wait when no more calls are allowed."""
    for endpoint, query in QUERIES.items():
        if now() + CALL_SECONDS > until:
            log.info("no time for TaoStats %s before the next pass", endpoint)
            break
        beat()
        try:
            rows = taostats.rows(db, endpoint + query, now())
            if endpoint == PRICE:
                answers.append(_price_answer(rows, answers))
            else:
                answers.append(_newest(endpoint, rows, now()))
        except Wait:
            raise  # It is a CallFailed too, but it also ends the other calls.
        except (CallFailed, LookupError, ValueError, TypeError) as error:
            log.warning("TaoStats %s failed: %s: %s", endpoint, type(error).__name__, error)


def _newest(endpoint: str, rows: list[dict[str, Any]], now: float) -> Answer:
    """The rows of the newest block. A subnet that ended can have an old one."""
    block = max(row["block_number"] for row in rows)
    rows = [row for row in rows if row["block_number"] == block]
    if now * 1000 - time_ms(rows[0]["timestamp"]) > OLDEST_ROW_MS:
        raise ValueError(f"its newest rows are old, from {rows[0]['timestamp']}")
    if endpoint == "subnets/deregistrations":
        rows = _numbered_again(rows)
    inputs = ENDPOINT_INPUTS[endpoint].values()
    reads = {*SUBNETS, *(read for one in inputs for read in one.reads)}
    return Answer(endpoint, block, rows, tuple(sorted(reads)))


def _price_answer(rows: list[dict[str, Any]], others: list[Answer]) -> Answer:
    """The price has a time and no block. Another answer has both."""
    if not others:
        raise LookupError("no other answer to find its block with")
    near = others[0]
    later_ms = time_ms(near.rows[0]["timestamp"]) - time_ms(rows[0]["last_updated"])
    if later_ms > OLDEST_ROW_MS:
        raise ValueError(f"it is old, from {rows[0]['last_updated']}")
    # A price from after the rows is compared at the block of the rows.
    return Answer(
        PRICE, near.block - max(0, later_ms) // (BLOCK_SECONDS * 1000), rows, ("tao_usd",)
    )


def _read_chain(
    answers: list[Answer], until: float, now: Callable[[], float], connect_factory, beat
) -> dict[str, Readings]:
    fault: Exception | None = None
    for endpoint in ENDPOINTS:
        beat()
        seconds = min(CHAIN_SECONDS, until - now())
        if seconds <= 0:
            break
        try:
            return asyncio.run(_try_endpoint(endpoint, answers, seconds, connect_factory))
        except Exception as error:
            log.warning("cross-check: %s: %s: %s", endpoint, type(error).__name__, error)
            fault = error
    raise LookupError("no endpoint gave the blocks of the cross-check") from fault


async def _try_endpoint(
    endpoint: str, answers: list[Answer], seconds: float, connect_factory
) -> dict[str, Readings]:
    found = {}
    async with asyncio.timeout(seconds), dial(endpoint, connect_factory) as connection:
        for answer in answers:
            reads = {name: READS[name] for name in answer.reads}
            try:
                found[answer.endpoint] = await readings_at(connection, answer.block, reads)
            except LookupError as error:
                # The chain has no such block. The other answers are compared.
                log.warning("cross-check skipped, TaoStats %s: %s", answer.endpoint, error)
    return found


def _compare(answer: Answer, readings: Readings) -> list[Conflict]:
    """What differs. Raises when either side is not whole: that is no agreement."""
    for result in readings.results.values():
        if isinstance(result, ReadFailure):
            raise LookupError(result.detail)
    if answer.endpoint == PRICE:
        ours, theirs = readings.whole("tao_usd"), TAO_USD.theirs(answer.rows[0])
        return (
            [Conflict("tao_usd", *NETWORK, ours, theirs)] if _differ(ours, theirs, TAO_USD) else []
        )
    registered_at = readings.whole("registered_at")
    netuids = [n for n, on in readings.whole("added").items() if on and n != ROOT_NETUID]
    rows = {row["netuid"]: row for row in answer.rows}
    if missing := [netuid for netuid in netuids if netuid not in rows]:
        raise LookupError(f"it has no row at block {answer.block} for {len(missing)} subnets")
    found = []
    for name, one in ENDPOINT_INPUTS[answer.endpoint].items():
        compared = 0
        for netuid in netuids:
            try:
                theirs = one.theirs(rows[netuid])
                ours = one.ours(SubnetReadings(readings, netuid))
            except (Blank, KeyError, TypeError, ValueError, ZeroDivisionError):
                continue  # One side has no value for this subnet.
            if theirs is None:
                continue
            compared += 1
            if _differ(ours, theirs, one):
                found.append(Conflict(name, netuid, registered_at[netuid], ours, theirs))
        if not compared:
            raise LookupError(f"no subnet has a value for {one.label}")
    return found


def _differ(ours: Any, theirs: Any, one: Input) -> bool:
    if one.band or one.slack:
        return abs(ours - theirs) > max(one.band * ours, one.slack)
    return ours != theirs


def mark(db: sqlite3.Connection, taken: Pass) -> None:
    """Mark the figures of a live pass that use an input which the last check found to differ.

    It comes after the marks that a mismatch outranks. A backfilled pass has no Cross-check.
    """
    if taken.origin != "live":
        return
    conflicts = store.conflicts_at(db, taken.time_ms + HEAD_LAG_MS, DAY_MS)
    outranked = PRECEDENCE[PRECEDENCE.index("mismatch") + 1 :]
    by_identity = {subnet.identity: subnet.figures for subnet in taken.subnets}
    by_identity[NETWORK] = taken.network
    for block, conflict in conflicts:
        one = BY_NAME.get(conflict.input)
        figures = by_identity.get((conflict.netuid, conflict.registered_at))
        if one is None or figures is None:
            continue
        reason = (
            f"TaoStats has {one.show(conflict.taostats_value)} for {one.label}"
            f" at block {block:,}. The chain has {one.show(conflict.chain_value)}."
        )
        names = {*one.marks} or review.with_windows({*FIGURES_BY_READ.get(one.reads[0], [])})
        for name in names & figures.keys():
            # TaoStats made this value, so only a comparison of the figure itself is about it.
            is_estimate = (figures[name].reason or "").startswith(ESTIMATE)
            if name in CHAIN_BACKUPS and not one.marks and not is_estimate:
                continue
            # The first conflict stays, and a blank has nothing to compare.
            if figures[name].status in outranked:
                note = with_estimate(figures[name].reason, reason)
                figures[name] = replace(figures[name], status="mismatch", reason=note)


def checked_at(db: sqlite3.Connection, taken: Pass) -> int | None:
    """When every endpoint had been compared, before a pass. None when one never was."""
    return store.checked_at(db, tuple(QUERIES), taken.time_ms + HEAD_LAG_MS)
