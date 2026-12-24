import argparse
import json
import logging
import os
import signal
import subprocess
import sys
from pathlib import Path

from collector import (
    collect,
    crosscheck,
    logs,
    loop,
    publish,
    review,
    shapes,
    sources,
    store,
    tags,
    taostats,
    verify,
    wire,
)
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
    parser.add_argument("--spool", type=Path, help="where requests come in, default: <data>/spool")
    parser.add_argument("--record", type=Path, help="their record, default: <data>/requests")
    parser.add_argument("--r2", type=Path, help="the file with the R2 key, default: no upload")
    parser.add_argument(
        "--taostats-key", type=Path, help="the file with the TaoStats key, default: no cross-check"
    )
    args = parser.parse_args()

    # `ops` reads these files as another user.
    os.umask(0o022)
    # As a container's first process, Python would ignore the stop signal.
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    logs.start(args.data)
    site = publish.open_site(args.r2) if args.r2 else None
    stats = taostats.open_taostats(args.taostats_key) if args.taostats_key else None
    loop.run_loop(
        args.data, _commit(), spool=args.spool, record=args.record, site=site, stats=stats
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


def record_cross_check() -> None:
    parser = argparse.ArgumentParser(
        description="Record one Cross-check, for offline tests. It makes 5 calls to TaoStats."
    )
    parser.add_argument("path", type=Path, help="tests/fixtures/cross-check.json.gz")
    parser.add_argument("--taostats-key", type=Path, required=True, help="the file with the key")
    args = parser.parse_args()

    logging.basicConfig(format="%(message)s", level=logging.INFO)
    wire.record_cross_check(args.path, args.taostats_key.read_text().strip())


def write_fingerprint() -> None:
    parser = argparse.ArgumentParser(
        description="Write the shape of every declared read, and the figures behind each"
        " Subtensor source file and each read, from a fixture."
    )
    parser.add_argument("path", type=Path, help="for example tests/fixtures/spec-602.json.gz")
    args = parser.parse_args()

    found = shapes.fingerprint(wire.runtime(args.path))
    shapes.FILE.write_text(json.dumps(found, indent=1) + "\n")
    print(f"wrote {len(found['shapes'])} shapes at spec {found['spec']} to {shapes.FILE}")
    paths = sources.path_map(wire.readings(args.path))
    review.PATHS_FILE.write_text(json.dumps(paths, indent=1) + "\n")
    print(f"wrote {len(paths)} source paths to {review.PATHS_FILE}")
    figures = sources.read_map(wire.readings(args.path))
    crosscheck.FIGURES_FILE.write_text(json.dumps(figures, indent=1) + "\n")
    print(f"wrote the figures of {len(figures)} reads to {crosscheck.FIGURES_FILE}")


def affected_figures() -> None:
    parser = argparse.ArgumentParser(
        description="List the figures whose source differs between the Subtensor tags of two Specs."
    )
    parser.add_argument("old", type=int, help="for example 602")
    parser.add_argument("new", type=int)
    args = parser.parse_args()

    try:
        changed = tags.changed_paths(args.old, args.new)
    except tags.NoTag as missing:
        sys.exit(f"{missing}, so every figure counts as changed")
    found = tags.affected(review.PATHS, changed)
    for figure, paths in found.items():
        print(f"{figure}: {', '.join(paths)}")
    windows = sorted(review.with_windows({*found}) - {*found})
    print(f"{len(found)} figures. Made from them: {', '.join(windows) or 'none'}")


def check_review() -> None:
    parser = argparse.ArgumentParser(
        description="Check the fingerprint, the path map and the review of a Spec against the code."
    )
    parser.add_argument("spec", type=int)
    parser.add_argument("--collector", type=Path, default=Path("."), help="its folder, default: .")
    args = parser.parse_args()

    fixture = args.collector / f"tests/fixtures/spec-{args.spec}.json.gz"
    faults = verify.committed_faults(fixture, args.spec)
    faults += verify.review_faults(fixture, args.collector / f"reviews/{args.spec}.json")
    if faults:
        sys.exit("\n".join(faults))
    print(f"review of spec {args.spec}: ok")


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
