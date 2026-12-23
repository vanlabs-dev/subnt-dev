import argparse
import os
import subprocess
from pathlib import Path

from collector import collect, wire
from collector.chain import PUBLIC_RPC


def run_pass() -> None:
    parser = argparse.ArgumentParser(description="Run one pass at the finalized head.")
    parser.add_argument("--data", type=Path, default=Path("data"), help="default: ./data")
    parser.add_argument("--endpoint", default=PUBLIC_RPC)
    args = parser.parse_args()

    taken = collect.run_pass(args.data, _commit(), args.endpoint)
    blank = sum(f.value is None for s in taken.subnets for f in s.figures.values())
    print(
        f"pass at block {taken.block}, spec {taken.spec}: {len(taken.subnets)} subnets, "
        f"{blank} blank figures, written to {args.data / 'pass.json'}"
    )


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
