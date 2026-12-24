"""Which Specs each formula holds for. An upgrade that changes a meaning adds a version, and a pass
uses the version for its own Spec (ADR 0005)."""

from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any

from collector.readings import Blank

# For a formula whose reads say by themselves what an older Spec had.
ANY = 0
# The Spec of the first live pass, and of the oldest fixture.
FIRST_LIVE = 602


@dataclass(frozen=True)
class Version:
    # It holds from this Spec up to the first of the next version.
    first: int
    formula: Any


# Oldest first.
Versions = tuple[Version, ...]


def since(first: int, formulas: dict[str, Any]) -> dict[str, Versions]:
    """Formulas with one version each."""
    return {name: (Version(first, formula),) for name, formula in formulas.items()}


def covering(versions: Iterable[Version], spec: int) -> Any:
    """The formula for a Spec. Raises Blank when no version is that old."""
    held = [version.formula for version in versions if version.first <= spec]
    if not held:
        raise Blank(f"This figure has no formula for Spec {spec}.")
    return held[-1]
