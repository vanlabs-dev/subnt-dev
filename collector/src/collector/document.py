"""The pass JSON: the contract between the collector and the app."""

import json
from datetime import datetime
from importlib.resources import files
from typing import Any

from jsonschema import Draft202012Validator

from collector.files import utc_stamp
from collector.model import PRECEDENCE, Figure, Pass

VERSION = 1
RAO = 10**9
FRESH_SECONDS = 60 * 60

SCHEMA = json.loads(files("collector").joinpath("pass.schema.json").read_text())


def build(taken: Pass) -> dict[str, Any]:
    """The pass as JSON data. Raises when it does not match the schema."""
    document = {
        "version": VERSION,
        "pass": {
            "block": taken.block,
            "time": utc_stamp(taken.time_ms / 1000),
            "spec": taken.spec,
            "commit": taken.commit,
        },
        "subnets": [
            {
                "netuid": subnet.netuid,
                "registered_at": subnet.registered_at,
                "name": subnet.name,
                "figures": {name: _figure(figure) for name, figure in subnet.figures.items()},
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
    figures = [
        figure
        for subnet in document["subnets"]
        for figure in subnet["figures"].values()
        if figure["status"] in outranked
    ]
    for figure in figures:
        figure.update(status="stale", reason="The last pass is over an hour old.")
    return bool(figures)


def _figure(figure: Figure) -> dict[str, Any]:
    if figure.value is None:
        return {"value": None, "status": figure.status, "reason": figure.reason}
    return {"value": figure.value / RAO, "status": figure.status}
