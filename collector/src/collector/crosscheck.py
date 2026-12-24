"""The Cross-check: what the chain said at a block, against what TaoStats says of that block.

It compares the inputs of the figures, not the figures. A disagreement never changes a value. It
marks the figures of later passes that use the input, until the next check.

Not compared, since TaoStats counts another thing or has no value: miner burn, Flow rank, the
Gate multiplier, and locks (TaoStats leaves out a lock while its alpha backs a Buying long).
"""

import asyncio
import json
import logging
import sqlite3
from collections.abc import Callable
from dataclasses import dataclass, replace
from datetime import datetime
from pathlib import Path
from typing import Any

from bittensor._transport import SubstrateConnection
from bittensor._transport.rpc import _default_connect

from collector import pressure, review, store
from collector.chain import ARCHIVES, ENDPOINTS, paced, readings_at
from collector.model import DAY_MS, HOUR_MS, PRECEDENCE, RAO, ROOT_NETUID, Conflict, Pass
from collector.pressure import SHARE_ONE
from collector.readings import Blank, Readings, SubnetReadings
from collector.registry import FIXED_ONE, READS
from collector.taostats import CallFailed, TaoStats, Wait
from collector.versions import covering

log = logging.getLogger(__name__)

BLOCK_SECONDS = 12
# Older rows say that TaoStats itself has stopped.
OLDEST_ROW_MS = 2 * HOUR_MS
CHAIN_SECONDS = 120
# A check can be this much newer than the block of the pass after it.
HEAD_LAG_MS = 60 * 1000

# The figures that use each read, by its name in READS. Written by `write-fingerprint`.
INPUTS_FILE = Path(__file__).with_name("inputs.json")
INPUTS: dict[str, list[str]] = json.loads(INPUTS_FILE.read_text())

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
PRICE_BAND = 0.01
TAO_USD = Input(
    "the TAO price", ("tao_usd",), lambda r: float(r["price"]) * RAO, _held("tao_usd"), _amount
)

BY_NAME = {name: one for inputs in ENDPOINT_INPUTS.values() for name, one in inputs.items()}
BY_NAME["tao_usd"] = TAO_USD


@dataclass(frozen=True)
class Answer:
    """The rows of an endpoint that are of one block."""

    endpoint: str
    block: int
    rows: list[dict[str, Any]]

    @property
    def reads(self) -> set[str]:
        if self.endpoint == PRICE:
            return {"tao_usd"}
        inputs = ENDPOINT_INPUTS[self.endpoint].values()
        return {"registered_at"} | {read for one in inputs for read in one.reads}


def is_due(db: sqlite3.Connection, now: float) -> bool:
    """Once in each hour, whatever came of it."""
    return store.taostats_calls(db, round(now // 3600 * 3600 * 1000)) == 0


def run(
    db: sqlite3.Connection,
    taostats: TaoStats,
    until: float,
    now: Callable[[], float],
    beat: Callable[[], None] = lambda: None,
    connect_factory=None,
) -> None:
    """Compare each endpoint with the chain, and store what differs. It ends at `until`."""
    answers = _ask(db, taostats, now, beat)
    if not answers:
        return
    time_ms = round(now() * 1000)
    chain = _read_chain(answers, until, now, connect_factory, beat)
    for answer in answers:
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
        store.save_cross_check(db, answer.endpoint, time_ms, answer.block, found)
        log.log(
            logging.WARNING if found else logging.INFO,
            "cross-check of %s at block %d: %d conflicts%s",
            answer.endpoint,
            answer.block,
            len(found),
            "".join(f", {name} of {netuid}" for name, netuid, *_ in found[:5]),
        )


def _ask(
    db: sqlite3.Connection, taostats: TaoStats, now: Callable[[], float], beat
) -> list[Answer]:
    answers: list[Answer] = []
    for endpoint in (*ENDPOINT_INPUTS, PRICE):
        beat()
        query = "?asset=tao" if endpoint == PRICE else "?limit=200"
        try:
            rows = taostats.rows(db, endpoint + query, now())
            if endpoint == PRICE:
                answers.append(_price_answer(rows, answers))
            else:
                answers.append(_newest(endpoint, rows, now()))
        except Wait as wait:
            log.warning("TaoStats waits for the next hour, %s: %s", endpoint, wait)
            break
        except (CallFailed, LookupError, ValueError, TypeError) as error:
            log.warning("TaoStats %s failed: %s: %s", endpoint, type(error).__name__, error)
    return answers


def _newest(endpoint: str, rows: list[dict[str, Any]], now: float) -> Answer:
    """The rows of the newest block. A subnet that ended can have an old one."""
    block = max(row["block_number"] for row in rows)
    rows = [row for row in rows if row["block_number"] == block]
    if now * 1000 - _ms(rows[0]["timestamp"]) > OLDEST_ROW_MS:
        raise ValueError(f"its newest rows are old, from {rows[0]['timestamp']}")
    if endpoint == "subnets/deregistrations":
        rows = _numbered_again(rows)
    return Answer(endpoint, block, [row for row in rows if row["netuid"] != ROOT_NETUID])


def _price_answer(rows: list[dict[str, Any]], others: list[Answer]) -> Answer:
    """The price has a time and no block. Another answer has both."""
    if not others:
        raise LookupError("no other answer to find its block with")
    near = others[0]
    later_ms = _ms(near.rows[0]["timestamp"]) - _ms(rows[0]["last_updated"])
    if later_ms > OLDEST_ROW_MS:
        raise ValueError(f"it is old, from {rows[0]['last_updated']}")
    # A price from after the rows is compared at the block of the rows.
    return Answer(PRICE, near.block - max(0, later_ms) // (BLOCK_SECONDS * 1000), rows)


def _ms(time: str) -> int:
    return round(datetime.fromisoformat(time).timestamp() * 1000)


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
    connect = connect_factory or _default_connect
    async with (
        asyncio.timeout(seconds),
        SubstrateConnection(
            endpoint, connect_factory=paced(connect) if endpoint in ARCHIVES else connect
        ) as connection,
    ):
        return {
            answer.endpoint: await readings_at(
                connection, answer.block, {name: READS[name] for name in sorted(answer.reads)}
            )
            for answer in answers
        }


def _compare(answer: Answer, readings: Readings) -> list[Conflict]:
    if answer.endpoint == PRICE:
        ours, theirs = readings.whole("tao_usd"), TAO_USD.theirs(answer.rows[0])
        differs = abs(theirs - ours) > PRICE_BAND * ours
        return [Conflict("tao_usd", *NETWORK, ours, theirs)] if differs else []
    registered_at = readings.whole("registered_at")
    found = []
    for row in answer.rows:
        netuid = row["netuid"]
        if netuid not in registered_at:
            continue
        for name, one in ENDPOINT_INPUTS[answer.endpoint].items():
            theirs = one.theirs(row)
            try:
                ours = one.ours(SubnetReadings(readings, netuid))
            except Blank:
                continue
            if theirs is not None and _differ(ours, theirs, one.slack):
                found.append(Conflict(name, netuid, registered_at[netuid], ours, theirs))
    return found


def _differ(ours: Any, theirs: Any, slack: float) -> bool:
    return abs(ours - theirs) > slack if slack else ours != theirs


def mark(db: sqlite3.Connection, taken: Pass) -> None:
    """Mark the figures of a live pass that use an input which the last check found to differ."""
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
        names = {*one.marks} or review.with_windows({*INPUTS.get(one.reads[0], [])})
        for name in names & figures.keys():
            # The first conflict stays, and a blank has nothing to compare.
            if figures[name].status in outranked:
                figures[name] = replace(figures[name], status="mismatch", reason=reason)


def checked_at(db: sqlite3.Connection, taken: Pass) -> int | None:
    """When every endpoint had been compared, before a pass. None when one never was."""
    return store.checked_at(db, (*ENDPOINT_INPUTS, PRICE), taken.time_ms + HEAD_LAG_MS)
