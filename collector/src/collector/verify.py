"""Checks the review of an upgrade against the code: `check-review <spec>`.

The review is `reviews/<spec>.json` in the collector's folder. It holds a verdict for each figure
whose source changed, with the value of that figure in the fixture of the new Spec.
"""

import json
import math
from pathlib import Path
from typing import Any

from collector import crosscheck, document, shapes, sources, wire
from collector.collect import assemble
from collector.model import Pass
from collector.review import PATHS


def committed_faults(fixture: Path, spec: int) -> list[str]:
    """Whether the fixture is of the Spec, and the code gives the committed files."""
    if (found := wire.readings(fixture).spec) != spec:
        return [f"{fixture.name} was recorded at spec {found}"]
    faults = []
    if shapes.fingerprint(wire.runtime(fixture)) != shapes.FINGERPRINT:
        faults.append(f"fingerprint.json does not match the registry and {fixture.name}")
    if sources.path_map(wire.readings(fixture)) != PATHS:
        faults.append(f"paths.json does not match sources.py, the formulas and {fixture.name}")
    if sources.read_map(wire.readings(fixture)) != crosscheck.FIGURES_BY_READ:
        faults.append(f"reads.json does not match the formulas and {fixture.name}")
    return faults


def review_faults(fixture: Path, review: Path) -> list[str]:
    """Whether the formulas give the values that the review expects."""
    taken = assemble(wire.readings(fixture), "review", "live")
    verdicts = json.loads(review.read_text())["verdicts"]
    return [
        f"{figure}, {where}: expected {expected}, got {found}"
        for figure, verdict in verdicts.items()
        for where, expected in verdict["expected"].items()
        if not _same(found := _value(taken, figure, where), expected)
    ]


def _value(taken: Pass, figure: str, where: str) -> Any:
    """A figure as the pass JSON has it, for a netuid or for `network`."""
    if where == "network":
        figures = taken.network
    else:
        figures = next((s.figures for s in taken.subnets if str(s.netuid) == where), {})
    return document.shown_value(figure, figures[figure]) if figure in figures else "no such figure"


def _same(found: Any, expected: Any) -> bool:
    if isinstance(found, (int, float)) and isinstance(expected, (int, float)):
        return math.isclose(found, expected, rel_tol=1e-6)
    return found == expected
