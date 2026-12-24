"""How the collector writes files that other programs read."""

import os
from datetime import UTC, datetime
from pathlib import Path


def replace_file(path: Path, content: str | bytes) -> None:
    """Write a file so that readers never see half of it."""
    partial = path.with_name(f"{path.name}.tmp")
    partial.write_bytes(content.encode() if isinstance(content, str) else content)
    os.replace(partial, path)


def utc_stamp(seconds: float) -> str:
    return f"{datetime.fromtimestamp(seconds, UTC):%Y-%m-%dT%H:%M:%SZ}"
