"""The Reviewed spec, and the marks on figures that an upgrade past it put in doubt.

Only a merged PR raises `reviewed_spec` in review.json. A Break there is one stored reading and the
Spec that changed its meaning: `{"figure": "pool_tao", "spec": 603}`.
"""

import json
import sqlite3
from dataclasses import replace
from pathlib import Path

from collector import store, tags
from collector.model import CHAIN_BACKUPS, Figure, Pass, with_estimate

REVIEW = json.loads(Path(__file__).with_name("review.json").read_text())
REVIEWED_SPEC: int = REVIEW["reviewed_spec"]
BREAKS: list[dict] = REVIEW["breaks"]
# Written by `write-fingerprint`, from sources.py and the formulas.
PATHS_FILE = Path(__file__).with_name("paths.json")
PATHS: dict[str, list[str]] = json.loads(PATHS_FILE.read_text())

# The days that each window figure looks back, and the stored figures that it is made from.
WINDOWS: dict[str, tuple[int, tuple[str, ...]]] = {
    "change_24h": (1, ("alpha_price",)),
    "usual_move": (30, ("alpha_price",)),
    # Made from events, so these stand for the same lending code and the Pool that sizes them.
    "net_shorts_24h": (1, ("open_shorts", "pool_tao")),
    "net_longs_24h": (1, ("long_held_premium", "pool_tao")),
    "chain_buys": (1, ("chain_buy", "pool_tao")),
    "median_change_7d": (7, ("alpha_price",)),
    "against_median_7d": (7, ("alpha_price",)),
    "drawdown_90d": (90, ("alpha_price",)),
}
for days in (7, 30):
    WINDOWS |= {
        f"change_{days}d": (days, ("alpha_price",)),
        f"change_{days}d_longs_out": (days, ("alpha_price", "long_held_premium")),
        f"net_flow_{days}d": (days, ("pool_tao", "emission_counter", "short_lift", "pool_tax_bps")),
    }


def with_windows(figures: set[str]) -> set[str]:
    """The figures, and the ones that are made from them or stand in for them."""
    windows = {name for name, (_, made_from) in WINDOWS.items() if figures & {*made_from}}
    return figures | windows | {name for name, chain in CHAIN_BACKUPS.items() if chain in figures}


def mark_unreviewed(db: sqlite3.Connection, taken: Pass) -> None:
    """Mark the figures whose source changed since the Reviewed spec. With no tag yet, all."""
    if taken.spec <= REVIEWED_SPEC:
        return
    changed = store.tag_diff(db, REVIEWED_SPEC, taken.spec)
    names = None if changed is None else with_windows({*tags.affected(PATHS, changed)})
    reason = f"Upgrade {taken.spec} changed the source of this figure. It is not reviewed yet."
    if names is None:
        reason = f"The changes of upgrade {taken.spec} are not known yet."
    for figures in (taken.network, *(subnet.figures for subnet in taken.subnets)):
        for name, figure in figures.items():
            in_doubt = figure.value is not None and figure.status != "stale"
            if in_doubt and (names is None or name in names):
                note = with_estimate(figure.reason, reason)
                figures[name] = replace(figure, status="unreviewed", reason=note)


def mark_breaks(figures: dict[str, Figure], days: int, start: int, end: int) -> None:
    """Mark the figures of a window whose first and last pass have a Break between their Specs."""
    for crossed in BREAKS:
        if not start < crossed["spec"] <= end:
            continue
        for name, (window, made_from) in WINDOWS.items():
            figure = figures.get(name)
            if (
                window == days
                and crossed["figure"] in made_from
                and figure
                and figure.value is not None
            ):
                figures[name] = replace(
                    figure,
                    status="break",
                    reason=f"Upgrade {crossed['spec']} changed what this reads,"
                    " so the start and end of the window do not compare.",
                )
