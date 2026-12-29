"""Fail when a change raises `reviewed_spec` without a full review of the upgrade (ADR 0005).

Each figure whose Subtensor source changed needs a verdict in collector/reviews/<spec>.json:

    {"verdicts": {"flow_rank": {
        "meaning": "unchanged" or "changed",
        "why": "one or two sentences",
        "source": ["pallets/subtensor/src/coinbase/subnet_emissions.rs#L10-L20"],
        "expected": {"64": 117}}}}

`expected` holds the figure in tests/fixtures/spec-<spec>.json.gz, by netuid or as "network".
The lists of changed files come from GitHub. The last step runs the change's own code, to rebuild
the fingerprint and the figures from that fixture.

Usage, with the collector's dependencies: python checks/upgrade.py <main commit> <changed commit>
"""

import json
import os
import re
import subprocess
import sys
import tarfile
import tempfile
from pathlib import Path

from change import finish, git, trees

# This script's own copy of the diff, which the change cannot edit.
sys.path.insert(0, str(Path(__file__).parents[1] / "src"))
from collector import tags  # noqa: E402

PACKAGE = "collector/src/collector"
LINES = re.compile(r"(.+)#L\d+(-L\d+)?")


def has(tree: str, path: str) -> bool:
    return bool(git("ls-tree", "--full-tree", tree, path).strip())


def read(tree: str, path: str) -> dict:
    return json.loads(git("show", f"{tree}:{path}"))


def verdict_faults(figure: str, verdict: dict | None, files: dict[str, str]) -> list[str]:
    if not isinstance(verdict, dict):
        return [f"{figure}: no verdict"]
    faults = []
    if verdict.get("meaning") not in ("unchanged", "changed"):
        faults.append(f'{figure}: `meaning` is not "unchanged" or "changed"')
    if not verdict.get("why"):
        faults.append(f"{figure}: no `why`")
    cited = verdict.get("source") or []
    if not cited:
        faults.append(f"{figure}: no `source` lines")
    for source in cited:
        found = LINES.fullmatch(source)
        if not found or found[1] not in files:
            faults.append(f"{figure}: {source} is not lines of a file at the new tag")
    if all(value is None for value in (verdict.get("expected") or {}).values()):
        faults.append(f"{figure}: no `expected` value in the fixture")
    return faults


def run_change(tree: str, spec: int) -> list[str]:
    """What the merged code itself says of its fingerprint and expected values."""
    with tempfile.TemporaryDirectory() as folder:
        archive = Path(folder) / "tree.tar"
        # From the top, so that the paths keep collector/ when this runs inside collector/.
        top = git("rev-parse", "--show-toplevel").strip()
        git("-C", top, "archive", f"--output={archive}", tree, "collector")
        with tarfile.open(archive) as tar:
            tar.extractall(folder, filter="data")
        root = Path(folder) / "collector"
        code = "from collector.cli import check_review; check_review()"
        done = subprocess.run(
            [sys.executable, "-c", code, str(spec), "--collector", root],
            env={"PATH": os.environ["PATH"], "HOME": folder, "PYTHONPATH": str(root / "src")},
            capture_output=True,
            text=True,
        )
    return [done.stderr.strip() or "check-review failed"] if done.returncode else []


def main() -> None:
    before, after = trees()
    review = f"{PACKAGE}/review.json"
    new = read(after, review)["reviewed_spec"]
    # The change that adds the file has no older one to compare with.
    old = read(before, review)["reviewed_spec"] if has(before, review) else new
    if new == old:
        finish([], f"upgrade check: ok, reviewed_spec stays {new}")
        return
    if new < old:
        finish([f"reviewed_spec went down from {old} to {new}"], "")

    needed = [f"collector/reviews/{new}.json", f"collector/tests/fixtures/spec-{new}.json.gz"]
    if missing := [path for path in needed if not has(after, path)]:
        finish([f"{path}: missing" for path in missing], "")
    # Both maps, so that a change cannot take a figure out of the check by an edit of its own.
    path_maps = [read(tree, f"{PACKAGE}/paths.json") for tree in (before, after)]
    files = tags.fetch_files(new)
    changed = tags.changed_paths(
        old, new, lambda spec: files if spec == new else tags.fetch_files(spec)
    )
    flagged = {f for path_map in path_maps for f in tags.affected(path_map, changed)}
    verdicts = read(after, needed[0]).get("verdicts", {})
    faults = [
        fault
        for figure in sorted(flagged)
        for fault in verdict_faults(figure, verdicts.get(figure), files)
    ]
    finish(faults or run_change(after, new), f"upgrade check: ok, {len(flagged)} figures reviewed")


if __name__ == "__main__":
    main()
