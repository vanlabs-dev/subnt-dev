import argparse
import json
import logging
import os
import signal
import subprocess
import sys
from pathlib import Path

from collector import collect, logs, loop, shapes, store, wire
from collector.chain import ENDPOINTS, PUBLIC_RPC


def run_pass() -> None:
    parser = argparse.ArgumentParser(description="Run one pass at the finalized head.")
    parser.add_argument("--data", type=Path, default=Path("data"), help="default: ./data")
    parser.add_argument("--endpoint", help="default: each known endpoint in turn")
    args = parser.parse_args()

    logging.basicConfig(format="%(message)s")
    args.data.mkdir(parents=True, exist_ok=True)
    endpoints = [args.endpoint] if args.endpoint else ENDPOINTS
    with store.open_store(args.data / "store.sqlite3") as db:
        taken = collect.run_pass(db, args.data, _commit(), endpoints)
    blank = sum(f.value is None for s in taken.subnets for f in s.figures.values())
    print(
        f"pass at block {taken.block}, spec {taken.spec}: {len(taken.subnets)} subnets, "
        f"{blank} blank figures, written to {args.data / 'pass.json'}"
    )


def run_collector() -> None:
    parser = argparse.ArgumentParser(description="Run a pass on every :00 and :30 UTC.")
    parser.add_argument("--data", type=Path, default=Path("data"), help="default: ./data")
    args = parser.parse_args()

    # `ops` reads these files as another user.
    os.umask(0o022)
    # As a container's first process, Python would ignore the stop signal.
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    logs.start(args.data)
    loop.run_loop(args.data, _commit())


def record_fixture() -> None:
    parser = argparse.ArgumentParser(
        description="Record every declared chain read at a block, for offline tests."
    )
    parser.add_argument("path", type=Path, help="for example tests/fixtures/spec-602.json.gz")
    parser.add_argument("--block", type=int, help="default: the finalized head")
    parser.add_argument(
        "--endpoint",
        default=PUBLIC_RPC,
        help="the default keeps about 256 blocks of state; use an archive node for older blocks",
    )
    args = parser.parse_args()

    readings = wire.record(args.path, args.endpoint, args.block)
    print(f"recorded block {readings.block}, spec {readings.spec}, to {args.path}")


def write_fingerprint() -> None:
    parser = argparse.ArgumentParser(
        description="Write the shape of every declared read, from the metadata in a fixture."
    )
    parser.add_argument("path", type=Path, help="for example tests/fixtures/spec-602.json.gz")
    args = parser.parse_args()

    found = shapes.fingerprint(wire.runtime(args.path))
    shapes.FILE.write_text(json.dumps(found, indent=1) + "\n")
    print(f"wrote {len(found['shapes'])} shapes at spec {found['spec']} to {shapes.FILE}")


def _commit() -> str:
    """The commit this code was built from. Images set COMMIT; a checkout asks git."""
    if commit := os.environ.get("COMMIT"):
        return commit
    return subprocess.run(
        ["git", "rev-parse", "HEAD"],
        cwd=Path(__file__).parent,
        check=True,
        capture_output=True,
        text=True,
    ).stdout.strip()
