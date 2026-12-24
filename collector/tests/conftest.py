import asyncio
import json
import sqlite3
from contextlib import closing
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace

import pytest
import xxhash
from bittensor._transport import SubstrateConnection

from collector import wire
from collector.collect import run_pass
from collector.registry import EVENTS as EVENTS_READ
from collector.registry import READS
from collector.store import open_store

FIXTURE = Path(__file__).parent / "fixtures" / "spec-602.json.gz"
RECORDED = wire.load(FIXTURE)["responses"]

# Raw `System.Events` of real blocks, by spec and block, and the metadata of the older spec.
EVENTS = wire.load(FIXTURE.with_name("events.json.gz"))["specs"]
NO_EVENTS = "0x00"

RECORDED_BLOCK = 9787326
RECORDED_AT = 1798052364  # The block's own time, 2026-12-23T18:59:24Z.

# Requests that carry no chain state: block headers, runtime versions and metadata.
TRANSPORT = {
    "chain_getBlockHash",
    "chain_getFinalizedHead",
    "chain_getHeader",
    "state_getMetadata",
    "state_getRuntimeVersion",
}


class Stopped(BaseException):
    """Ends the loop from outside, as SIGTERM does."""


def rows(data: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(f"file:{data}/store.sqlite3?mode=ro", uri=True)) as db:
        return db.execute(sql).fetchall()


def ms(time: str) -> int:
    return round(datetime.fromisoformat(f"{time}+00:00").timestamp() * 1000)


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
    declared = [*READS.values(), EVENTS_READ]
    storage = {prefix(r.container, r.item) for r in declared if r.kind != "view"}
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


HANG = {"hang": True}  # What `on_request` returns for a request that never gets an answer.

HEAD_LAG_MS = 36_000  # Finality runs about three blocks behind the clock.


class PastChain(wire.Replay):
    """A chain with a past, for three subnets: every block has a time, a price and a pool.

    The bytes are the recorded ones, cut to the three subnets. The price view, the pool, the
    registration block and the block time are encoded here, so each block can have its own.
    """

    NETUIDS = (1, 7, 64)

    def __init__(self, clock: SimpleNamespace) -> None:
        super().__init__({})
        self.clock = clock
        self.price = lambda netuid, time_ms: netuid * 10**6
        # A block, or a function from the block of the read to one.
        self.registered_at = {1: 1497824, 7: 9568319, 64: 4531295}
        # Block numbers after which the chain stood still, with for how long in ms.
        self.halts: dict[int, int] = {}
        # The raw events of each block that has any, and the blocks whose events were asked for.
        self.events: dict[int, str] = {}
        self.events_read: list[int] = []
        # The first block that spec 602 runs. The blocks before it run spec 492.
        self.upgraded_at = 0
        self.dials: list[str] = []
        self.passes_read: list[int] = []
        self.on_request = lambda url, method, params: None

    def time_ms(self, block: int) -> int:
        halted = sum(ms for after, ms in self.halts.items() if block <= after)
        return RECORDED_AT * 1000 - (RECORDED_BLOCK - block) * 12_000 - halted

    def block_at(self, time_ms: int) -> int:
        """The block due at a time, when the chain never stood still."""
        return RECORDED_BLOCK + (time_ms - RECORDED_AT * 1000) // 12_000

    async def connect(self, url: str) -> "PastSocket":
        self.dials.append(url)
        return PastSocket(self, url)

    def answer(self, method: str, params: list):
        """The result of a request. None means that the chain has no such thing."""
        if method == "chain_getFinalizedHead":
            return self._hash(self.block_at(int(self.clock.now * 1000) - HEAD_LAG_MS))
        if method == "chain_getBlockHash" and params != [0]:
            asked = params[0]
            return [self._hash(n) for n in asked] if isinstance(asked, list) else self._hash(asked)
        if method == "chain_getHeader":
            block = int(params[0], 16)
            return {"number": hex(block), "parentHash": self._hash(block - 1)}
        if method == "state_getRuntimeVersion":
            if params[0] is not None and int(params[0], 16) + 1 < self.upgraded_at:
                return EVENTS["492"]["version"]
            return self._recorded(method, [None])
        if params[0] == "Metadata_metadata_at_version" and params[-1] is not None:
            if int(params[-1], 16) + 1 < self.upgraded_at:
                return EVENTS["492"]["metadata"]
            return self._recorded(method, [*params[:-1], None])
        if not params or not isinstance(params[-1], str) or len(params[-1]) != 66:
            return self._recorded(method, params)
        return self._state(method, params[:-1], int(params[-1], 16))

    def _state(self, method: str, params: list, block: int):
        if method == "state_call":
            assert params[0] == "SwapRuntimeApi_current_alpha_price_all"
            self.passes_read.append(self.time_ms(block))
            rows = [
                n.to_bytes(2, "little") + self.price(n, self.time_ms(block)).to_bytes(8, "little")
                for n in self.NETUIDS
            ]
            return "0x" + (bytes([len(rows) << 2]) + b"".join(rows)).hex()
        if params == [prefix("Timestamp", "Now")]:
            return "0x" + self.time_ms(block).to_bytes(8, "little").hex()
        if params in ([prefix("SubtensorModule", i)] for i in ("TaoUsdPrice", "SubnetLimit")):
            return self._recorded(method, [*params, RECORDED_HEAD])
        if params == [prefix("System", "Events")]:
            self.events_read.append(block)
            return self.events.get(block, NO_EVENTS)
        head = RECORDED_HEAD
        if method == "state_getKeysPaged":
            return [k for k in self._recorded(method, [*params, head]) if self._ours(k)]
        assert method == "state_queryStorageAt"
        rows = [[key, self._value(key, block)] for key in params[0]]
        return [{"block": self._hash(block), "changes": rows}]

    def _value(self, key: str, block: int) -> str:
        netuid = int.from_bytes(bytes.fromhex(key[-4:]), "little")
        if key.startswith(prefix("SubtensorModule", "NetworkRegisteredAt")):
            at = self.registered_at[netuid]
            return "0x" + (at(block) if callable(at) else at).to_bytes(8, "little").hex()
        if key.startswith(prefix("SubtensorModule", "SubnetTAO")):
            pool = self.price(netuid, self.time_ms(block)) * 1000
            return "0x" + pool.to_bytes(8, "little").hex()
        return RECORDED_VALUES[key]

    def _ours(self, key: str) -> bool:
        return int.from_bytes(bytes.fromhex(key[-4:]), "little") in self.NETUIDS

    @staticmethod
    def _hash(block: int) -> str:
        return f"0x{block:064x}"

    @staticmethod
    def _recorded(method: str, params: list):
        return RECORDED[json.dumps([method, params])]["result"]


class PastSocket:
    def __init__(self, chain: PastChain, url: str) -> None:
        self.chain, self.url = chain, url
        self.queue: asyncio.Queue[str] = asyncio.Queue()

    async def send(self, message: str) -> None:
        answers = [self._answer(frame) for frame in wire.frames(message)]
        if HANG not in answers:
            await self.queue.put(wire.reply(message, answers))

    def _answer(self, frame: dict) -> dict:
        method, params = frame["method"], frame["params"]
        self.chain.requests.append((method, params))
        answer = self.chain.on_request(self.url, method, params)
        if answer is None:
            answer = {"result": self.chain.answer(method, params)}
        return answer if answer is HANG else {"jsonrpc": "2.0", "id": frame["id"], **answer}

    async def recv(self) -> str:
        return await self.queue.get()

    async def close(self) -> None:
        pass


RECORDED_HEAD = RECORDED[json.dumps(["chain_getFinalizedHead", []])]["result"]


RECORDED_VALUES = {
    key: value
    for request, answer in RECORDED.items()
    if json.loads(request)[0] == "state_queryStorageAt"
    for key, value in answer["result"][0]["changes"]
}


@pytest.fixture
def past(monkeypatch):
    """A simulated clock and a chain with a past. Every read is checked at the end."""
    monkeypatch.setattr("collector.backfill.CALL_SECONDS", 0)
    chain = PastChain(SimpleNamespace(now=float(RECORDED_AT + HEAD_LAG_MS / 1000)))
    yield chain
    assert undeclared(chain.requests) == []
