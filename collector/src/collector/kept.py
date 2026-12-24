"""The form in which the store keeps the readings of a pass that is not reviewed yet."""

import pickle
import re
import zlib
from typing import Any

from collector.readings import Readings

ACCOUNT = re.compile(r"5[1-9A-HJ-NP-Za-km-z]{46,47}")


def dump(readings: Readings) -> bytes:
    """Formulas only ask whether two accounts are the same, so a number stands in for each."""
    numbers: dict[str, str] = {}

    def number(found: re.Match) -> str:
        return numbers.setdefault(found[0], f"account {len(numbers)}")

    def clean(value: Any) -> Any:
        if isinstance(value, str):
            return ACCOUNT.sub(number, value)
        if isinstance(value, dict):
            return {clean(key): clean(held) for key, held in value.items()}
        if isinstance(value, tuple) and hasattr(value, "_fields"):
            return type(value)(*map(clean, value))
        if isinstance(value, (list, tuple)):
            return type(value)(map(clean, value))
        return value

    held = (readings.block, readings.block_hash, readings.spec, clean(readings.results))
    return zlib.compress(pickle.dumps(held))


def load(blob: bytes) -> Readings:
    """Only the collector writes the store, so what it unpickles here is its own."""
    return Readings(*pickle.loads(zlib.decompress(blob)))
