"""The meaning check: which source files differ between the Subtensor tags of two Specs.

`paths.json` maps each source file to the figures that depend on it. ADR 0005 has the reasons.
`checks/upgrade.py` runs this file with no dependency installed, so it needs only Python itself.
"""

import json
import urllib.error
import urllib.request
from collections.abc import Callable, Iterable

TREE = "https://api.github.com/repos/RaoFoundation/subtensor/git/trees/v{}?recursive=1"
TIMEOUT = 30

# Where the code behind a chain value is. The rest is tests, tools and the node.
FOLDERS = ("pallets/", "primitives/")


class NoTag(Exception):
    """Subtensor has no tag for this Spec yet."""


def fetch_files(spec: int) -> dict[str, str]:
    """The content hash of each file at the tag of a Spec."""
    request = urllib.request.Request(TREE.format(spec), headers={"User-Agent": "subnt-dev"})
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
            tree = json.load(response)
    except urllib.error.HTTPError as error:
        if error.code == 404:
            raise NoTag(f"Subtensor has no tag v{spec}") from error
        raise
    if tree["truncated"]:
        raise ValueError(f"GitHub cut the file list of v{spec} short")
    return {entry["path"]: entry["sha"] for entry in tree["tree"] if entry["type"] == "blob"}


def changed_paths(
    old: int, new: int, files: Callable[[int], dict[str, str]] = fetch_files
) -> list[str]:
    """The source files that were added, edited or removed between two Specs."""
    after = files(new)  # First: it is the one that may not exist yet.
    before = files(old)
    return sorted(
        path
        for path in before.keys() | after.keys()
        if path.startswith(FOLDERS) and before.get(path) != after.get(path)
    )


def affected(path_map: dict[str, list[str]], changed: Iterable[str]) -> dict[str, list[str]]:
    """The figures behind the changed files, each with those files. A folder is every file in it."""
    found: dict[str, list[str]] = {}
    for path in changed:
        for source, figures in path_map.items():
            if path == source or (source.endswith("/") and path.startswith(source)):
                for figure in figures:
                    found.setdefault(figure, []).append(path)
    return dict(sorted(found.items()))
