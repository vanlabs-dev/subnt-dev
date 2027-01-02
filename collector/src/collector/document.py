"""The pass JSON: the contract between the collector and the app."""

import json
from dataclasses import asdict
from datetime import datetime
from importlib.resources import files
from typing import Any

from jsonschema import Draft202012Validator

from collector import changed, network_news, review
from collector.changed import Entry
from collector.changes import ChangeList, ParameterChange
from collector.files import utc_stamp
from collector.flags import FLAGS
from collector.model import (
    CHARTED,
    INPUTS,
    PRECEDENCE,
    RAO,
    Figure,
    Identity,
    Pass,
    SignalKind,
    Subnet,
    with_estimate,
)
from collector.network_news import News
from collector.signal_times import SignalTimes
from collector.windows import History

VERSION = 1
FRESH_SECONDS = 60 * 60

# The chain holds these as integers, times 10^9.
SCALED = (*CHARTED, "tao_usd")

SCHEMA = json.loads(files("collector").joinpath("pass.schema.json").read_text())


def build(
    taken: Pass,
    history: History,
    registered: dict[int, int],
    log: ChangeList,
    listed: list[Entry],
    news: list[News],
    times: SignalTimes,
    logos: dict[Identity, str],
    checked_ms: int | None,
) -> dict[str, Any]:
    """The pass as JSON data. `registered` holds the time in ms of each registration block read,
    and `checked_ms` that of the last Cross-check.

    Raises when it does not match the schema.
    """
    groups = [taken.network, *(subnet.figures for subnet in taken.subnets)]
    unreviewed = {
        name
        for figures in groups
        for name, figure in figures.items()
        if figure.status == "unreviewed" and name not in INPUTS
    }
    document = {
        "version": VERSION,
        "pass": {
            "block": taken.block,
            "time": utc_stamp(taken.time_ms / 1000),
            "spec": taken.spec,
            "commit": taken.commit,
            "reviewed_spec": review.REVIEWED_SPEC,
            "unreviewed": len(unreviewed),
            "cross_checked": _stamp(checked_ms),
        },
        "times": {
            step: [utc_stamp(slot_ms / 1000) for slot_ms in slots]
            for step, slots in history.slots.items()
        },
        "network": _figures(taken.network),
        "changes_since": _stamp(log.since_ms),
        "parameter_changes": [_parameter(change) for change in log.parameters],
        "last_parameter_change": log.last_parameter and _parameter(log.last_parameter),
        "compared_with": _stamp(times.compared_with_ms),
        "network_news": [_news(one) for one in news],
        "changed": [_entry(entry) for entry in listed],
        "changed_rules": {
            "reasons": [{"kind": kind, "rule": rule.words} for kind, rule in changed.RULES.items()],
            "floor": changed.FLOOR,
            "hold": changed.HOLD,
            "network": changed.NETWORK,
            "order": changed.ORDER,
        },
        "subnets": [
            {
                "netuid": subnet.netuid,
                "registered_at": subnet.registered_at,
                "registered_time": _stamp(registered.get(subnet.registered_at)),
                "name": subnet.name,
                "logo": logos.get(subnet.identity),
                "figures": _figures(
                    {name: f for name, f in subnet.figures.items() if name not in FLAGS}
                ),
                "flags": _figures({name: subnet.figures[name] for name in FLAGS}),
                "turning_points": _signals(subnet, "turning", times),
                "red_signals": _signals(subnet, "red", times),
                "changes": [asdict(one) for one in log.subnets.get(subnet.identity, [])],
                "series": {
                    step: {name: _series(history, step, name, subnet) for name in CHARTED}
                    for step in history.slots
                },
            }
            for subnet in taken.subnets
        ],
    }
    Draft202012Validator(SCHEMA).validate(document)
    return document


def dumps(document: dict[str, Any]) -> str:
    return json.dumps(document, ensure_ascii=False, separators=(",", ":"))


def is_old(pass_time: float, now: float) -> bool:
    return now - pass_time > FRESH_SECONDS


def mark_stale(document: dict[str, Any], now: float) -> bool:
    """Mark the figures of a pass over an hour old. True when that changed any."""
    if not is_old(datetime.fromisoformat(document["pass"]["time"]).timestamp(), now):
        return False
    outranked = PRECEDENCE[PRECEDENCE.index("stale") + 1 :]
    subnets = document["subnets"]
    # A pass JSON from before the network figures or the flags is not damaged.
    groups = [document.get("network", {}), *(s["figures"] for s in subnets)]
    groups += [s.get("flags", {}) for s in subnets]
    figures = [
        figure for group in groups for figure in group.values() if figure["status"] in outranked
    ]
    for figure in figures:
        note = with_estimate(figure.get("reason"), "The last pass is over an hour old.")
        figure.update(status="stale", reason=note)
    return bool(figures)


def _stamp(time_ms: int | None) -> str | None:
    return None if time_ms is None else utc_stamp(time_ms / 1000)


def _series(history: History, step: str, name: str, subnet: Subnet) -> list[float | None]:
    """A value for each slot. Five digits are more than a chart shows, and keep the file small."""
    values = history.values[step, name].get(subnet.identity, {})
    return [
        float(f"{values[slot_ms] / RAO:.5g}") if slot_ms in values else None
        for slot_ms in history.slots[step]
    ]


def _parameter(change: ParameterChange) -> dict[str, Any]:
    return {
        "label": change.label,
        "old": change.old,
        "new": change.new,
        "time": _stamp(change.time_ms),
    }


def _news(news: News) -> dict[str, Any]:
    event = news.event
    return {
        "kind": news.kind,
        "label": news.label,
        "detail": news.detail,
        "time": _stamp(news.time_ms),
        "event": event
        and {
            "signal": event.turn.name,
            "change": network_news.way(event.turn),
            "count": event.count,
            "same_pass": event.same_pass,
        },
    }


def _entry(entry: Entry) -> dict[str, Any]:
    return {
        "netuid": entry.subnet.netuid,
        "group": entry.group,
        "reasons": [
            {
                "kind": reason.kind,
                "label": reason.label,
                "detail": reason.detail,
                "since": _stamp(reason.since_ms),
                "red": reason.red,
            }
            for reason in entry.reasons
        ],
        "multiple": entry.multiple,
        "below_floor": entry.below_floor,
    }


def _signals(subnet: Subnet, kind: SignalKind, times: SignalTimes) -> list[dict[str, Any]]:
    since = times.since[subnet.identity]
    return [
        {
            "name": s.name,
            "label": s.label,
            "rule": s.rule,
            "detail": s.detail,
            "since": _stamp(since[s.name]),
        }
        for s in subnet.signals
        if s.kind == kind
    ]


def _figures(figures: dict[str, Figure]) -> dict[str, dict[str, Any]]:
    return {name: _figure(name, figure) for name, figure in figures.items() if name not in INPUTS}


def _figure(name: str, figure: Figure) -> dict[str, Any]:
    shown = {"value": shown_value(name, figure), "status": figure.status}
    return shown if figure.reason is None else shown | {"reason": figure.reason}


def shown_value(name: str, figure: Figure) -> float | None:
    scaled = figure.value is not None and name in SCALED
    return figure.value / RAO if scaled else figure.value
