"""The pass JSON: the contract between the collector and the app."""

import json
from datetime import UTC, datetime
from importlib.resources import files
from typing import Any

from jsonschema import Draft202012Validator

from collector.model import Figure, Pass

VERSION = 1
RAO = 10**9

SCHEMA = json.loads(files("collector").joinpath("pass.schema.json").read_text())


def build(taken: Pass) -> dict[str, Any]:
    """The pass as JSON data. Raises when it does not match the schema."""
    time = datetime.fromtimestamp(taken.time_ms / 1000, UTC)
    document = {
        "version": VERSION,
        "pass": {
            "block": taken.block,
            "time": time.strftime("%Y-%m-%dT%H:%M:%SZ"),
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


def _figure(figure: Figure) -> dict[str, Any]:
    if figure.value is None:
        return {"value": None, "status": figure.status, "reason": figure.reason}
    return {"value": figure.value / RAO, "status": figure.status}
