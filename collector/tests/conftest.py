import json
from pathlib import Path
from types import SimpleNamespace

import pytest
import xxhash
from bittensor._transport import SubstrateConnection

from collector import wire
from collector.collect import run_pass
from collector.registry import READS
from collector.store import open_store

FIXTURE = Path(__file__).parent / "fixtures" / "spec-602.json.gz"
RECORDED = wire.load(FIXTURE)["responses"]

RECORDED_AT = 1798052364  # The block's own time, 2026-12-23T18:59:24Z.

# Requests that carry no chain state: block headers, runtime versions and metadata.
TRANSPORT = {
    "chain_getBlockHash",
    "chain_getFinalizedHead",
    "chain_getHeader",
    "state_getMetadata",
    "state_getRuntimeVersion",
}


def prefix(container: str, item: str) -> str:
    """The storage key prefix of an item, computed without the SDK."""
    halves = (
        xxhash.xxh64(name.encode(), seed=seed).intdigest().to_bytes(8, "little").hex()
        for name in (container, item)
        for seed in (0, 1)
    )
    return "0x" + "".join(halves)


def undeclared(requests: list[tuple[str, list]]) -> list[str]:
    """What the requests read from chain state that the registry does not declare."""
    storage = {prefix(r.container, r.item) for r in READS.values() if r.kind != "view"}
    views = {f"{r.container}_{r.item}" for r in READS.values() if r.kind == "view"}
    found = []
    for method, params in requests:
        if method in TRANSPORT or params[:1] == ["Metadata_metadata_at_version"]:
            continue
        if method == "state_call":
            found += [params[0]] if params[0] not in views else []
            continue
        # Every other request must start with one storage key, or a list of them.
        keys = params[0] if params else method
        found += [
            key for key in ([keys] if isinstance(keys, str) else keys) if key[:66] not in storage
        ]
    return found


@pytest.fixture(scope="session", autouse=True)
def metadata_cache(tmp_path_factory):
    """Keep the SDK's metadata cache out of the home directory."""
    with pytest.MonkeyPatch.context() as patch:
        patch.setenv("BITTENSOR_RUNTIME_CACHE_DIR", str(tmp_path_factory.mktemp("metadata")))
        yield


@pytest.fixture
def chain(monkeypatch):
    """The recorded chain. Tests may damage its responses. Every read is checked at the end."""

    async def refuse(*_args):
        raise AssertionError("a constant comes from metadata, so the wire check cannot see it")

    monkeypatch.setattr(SubstrateConnection, "get_constant", refuse)
    chain = wire.Replay(json.loads(json.dumps(RECORDED)))
    yield chain
    assert undeclared(chain.requests) == []


@pytest.fixture
def collect(tmp_path, chain):
    """Run a pass on the recorded chain and return the pass JSON it wrote."""

    def run(commit="abc1234"):
        with open_store(tmp_path / "store.sqlite3") as db:
            run_pass(db, tmp_path, commit, connect_factory=chain.connect, now=lambda: RECORDED_AT)
        return json.loads((tmp_path / "pass.json").read_text())

    return SimpleNamespace(run=run, data=tmp_path)


def subnet(document: dict, netuid: int) -> dict:
    return next(s for s in document["subnets"] if s["netuid"] == netuid)
