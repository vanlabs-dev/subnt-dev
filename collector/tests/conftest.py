import asyncio
import json
import sqlite3
import time
from contextlib import closing
from datetime import UTC, datetime
from pathlib import Path
from types import SimpleNamespace

import pytest
import xxhash
from bittensor._transport import SubstrateConnection

from collector import backfill, store, wire
from collector.collect import network_tables, run_pass, save, save_live, subnet_tables
from collector.loop import run_loop
from collector.model import HOUR_MS, RAO, BlockEvents, Figure, Origin, Pass, Subnet
from collector.registry import EVENTS as EVENTS_READ
from collector.registry import READS
from collector.specs import TESTNET
from collector.store import open_store
from collector.taostats import TaoStats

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
    storage = {prefix(r.container, r.item) for r in declared if "view" not in r.kind}
    views = {f"{r.container}_{r.item}" for r in READS.values() if "view" in r.kind}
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


@pytest.fixture(autouse=True)
def unpaced(monkeypatch):
    """Take out the wait between two calls to an archive."""
    monkeypatch.setattr("collector.chain.CALL_SECONDS", 0)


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


def figure(document: dict, name: str, netuid: int = 64) -> dict:
    return subnet(document, netuid)["figures"][name]


# Helpers that damage a recorded response, so the SDK's real decoding runs on it.


def storage(chain, item: str, pallet: str = "SubtensorModule") -> "StorageRows":
    """The recorded raw values of one map."""
    start = prefix(pallet, item)
    for request, answer in chain.responses.items():
        method, params = json.loads(request)
        if method == "state_queryStorageAt" and params[0][0].startswith(start):
            return StorageRows(answer["result"][0]["changes"])
    raise AssertionError(f"{item} is not in the fixture")


class StorageRows:
    def __init__(self, rows: list[list]):
        self.rows = rows

    def drop(self, netuid: int) -> None:
        self.rows.remove(self._row(netuid))

    def truncate(self, netuid: int) -> None:
        row = self._row(netuid)
        row[1] = row[1][:6]

    def set(self, netuid: int, value: int) -> None:
        self._row(netuid)[1] = "0x" + value.to_bytes(8, "little").hex()

    def turn_off(self, netuid: int) -> None:
        self._row(netuid)[1] = "0x00"

    def _row(self, netuid: int) -> list:
        return next(r for r in self.rows if r[0].endswith(netuid.to_bytes(2, "little").hex()))


def answer_to(chain, method: str, *first_params: str | None) -> dict:
    for request, answer in chain.responses.items():
        name, params = json.loads(request)
        if name == method and tuple(params[: len(first_params)] or [None]) == first_params:
            return answer
    raise AssertionError(f"{method} {first_params} is not in the fixture")


HANG = {"hang": True}  # What `on_request` returns for a request that never gets an answer.

HEAD_LAG_MS = 36_000  # Finality runs about three blocks behind the clock.


class PastChain(wire.Replay):
    """A chain with a past, for three subnets: every block has a time, a price and a pool.

    The bytes are the recorded ones, cut to the three subnets. The price view, the pool, the
    registration block, the block time and the Buying longs are encoded here, so each block can have
    its own. So are the emission counter and what one short has lifted.
    """

    NETUIDS = (1, 7, 64)

    def __init__(self, clock: SimpleNamespace) -> None:
        super().__init__({})
        self.clock = clock
        self.price = lambda netuid, time_ms: netuid * 10**6
        # The part of a pool's TAO that one Buying long has lifted. None has by default.
        self.lifted = lambda netuid, time_ms: 0
        # The TAO, in rao, that emission has put in a pool, and that one short has lifted from it.
        self.emitted = lambda netuid, time_ms: 0
        self.short_lift = lambda netuid, time_ms: 0
        # The TAO, in rao, that the chain spends on a subnet's alpha in one block.
        self.chain_buy = lambda netuid, time_ms: 0
        # The alpha, in rao, that an owner holds on its own subnet. None of it is locked.
        self.owned = lambda netuid, time_ms: 0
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
        # When each message was sent. A batch is one.
        self.sent_at: list[float] = []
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
        if method == "state_call" and params[0] == OWNER_VIEW:
            return self._owner_view(bytes.fromhex(params[1].removeprefix("0x")), block)
        if method == "state_call":
            if params[0] != "SwapRuntimeApi_current_alpha_price_all":
                return self._recorded(method, [*params, RECORDED_HEAD])
            self.passes_read.append(self.time_ms(block))
            rows = [
                n.to_bytes(2, "little") + self.price(n, self.time_ms(block)).to_bytes(8, "little")
                for n in self.NETUIDS
            ]
            return "0x" + (bytes([len(rows) << 2]) + b"".join(rows)).hex()
        if params == [prefix("Timestamp", "Now")]:
            return "0x" + self.time_ms(block).to_bytes(8, "little").hex()
        if params == [prefix("System", "Events")]:
            self.events_read.append(block)
            return self.events.get(block, NO_EVENTS)
        if method == "state_getStorageAt":
            return self._recorded(method, [*params, RECORDED_HEAD])
        if method == "state_getKeysPaged":
            if params[0] == LONGS:
                at = self.time_ms(block)
                return [LONG_KEYS[n] for n in self.NETUIDS if self.lifted(n, at)]
            if params[0] == SHORTS:
                at = self.time_ms(block)
                return [SHORT_KEYS[n] for n in self.NETUIDS if self.short_lift(n, at)]
            if params[0] in (EMITTED, CHAIN_BUY):
                return [params[0] + n.to_bytes(2, "little").hex() for n in self.NETUIDS]
            return [k for k in self._recorded(method, [*params, RECORDED_HEAD]) if self._ours(k)]
        assert method == "state_queryStorageAt"
        rows = [[key, self._value(key, block)] for key in params[0]]
        return [{"block": self._hash(block), "changes": rows}]

    def _owner_view(self, asked: bytes, block: int) -> str:
        """The coldkeys in the request, each with what it holds on the one subnet it owns."""
        count = asked[0] >> 2
        answer = bytes([count << 2])
        for at in range(count):
            coldkey = asked[1 + 32 * at :][:32]
            netuid = asked[3 + 32 * count + 2 * at :][:2]
            held = self.owned(int.from_bytes(netuid, "little"), self.time_ms(block))
            # Total, locked and available, as compact numbers. The length is that of 2^30 and up.
            size = (held.bit_length() + 7) // 8
            amount = bytes([(size - 4) << 2 | 3]) + held.to_bytes(size, "little") if held else b"\0"
            answer += coldkey + b"\x04" + netuid + amount + b"\x00" + amount
        return "0x" + answer.hex()

    def _value(self, key: str, block: int) -> str:
        netuid = int.from_bytes(bytes.fromhex(key[-4:]), "little")
        if key.startswith(prefix("SubtensorModule", "NetworkRegisteredAt")):
            at = self.registered_at[netuid]
            return "0x" + (at(block) if callable(at) else at).to_bytes(8, "little").hex()
        if key.startswith(prefix("SubtensorModule", "SubnetTAO")):
            return "0x" + self._pool_tao(netuid, block).to_bytes(8, "little").hex()
        amounts = {SHORTS: self.short_lift, EMITTED: self.emitted, CHAIN_BUY: self.chain_buy}
        if of := amounts.get(key[:66]):
            netuid = int.from_bytes(bytes.fromhex(key[66:70]), "little")
            amount = of(netuid, self.time_ms(block)).to_bytes(8, "little").hex()
            return _short[:-34] + amount + _short[-18:] if key[:66] == SHORTS else "0x" + amount
        if key.startswith(LONGS):
            netuid = int.from_bytes(bytes.fromhex(key[66:70]), "little")
            lifted = self.lifted(netuid, self.time_ms(block))
            row = [round(lifted * self._pool_tao(netuid, block)), 0, 2**62]
            return "0x" + b"".join(n.to_bytes(8, "little") for n in row).hex() + LONG_REST
        return RECORDED_VALUES[key]

    def _pool_tao(self, netuid: int, block: int) -> int:
        return self.price(netuid, self.time_ms(block)) * 1000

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
        self.chain.sent_at.append(time.monotonic())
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

LONGS = prefix("Lending", "BuyLongPositions")
SHORTS = prefix("Lending", "Positions")

# The key of a recorded Buying long, moved to each subnet, and its bytes after the three amounts.
_long_key, _long = next((key, row) for key, row in RECORDED_VALUES.items() if key.startswith(LONGS))
LONG_KEYS = {
    netuid: LONGS + netuid.to_bytes(2, "little").hex() + _long_key[70:]
    for netuid in PastChain.NETUIDS
}
CHAIN_BUY = prefix("SubtensorModule", "SubnetExcessTao")
OWNER_VIEW = "StakeInfoRuntimeApi_get_stake_availability_for_coldkeys"
EMITTED = prefix("SubtensorModule", "SubnetCumulativeTaoEmission")
_short_key, _short = next((k, row) for k, row in RECORDED_VALUES.items() if k.startswith(SHORTS))
SHORT_KEYS = {
    netuid: SHORTS + netuid.to_bytes(2, "little").hex() + _short_key[70:]
    for netuid in PastChain.NETUIDS
}
LONG_REST = _long[50:]


@pytest.fixture
def past():
    """A simulated clock and a chain with a past. Every read is checked at the end."""
    chain = PastChain(SimpleNamespace(now=float(RECORDED_AT + HEAD_LAG_MS / 1000)))
    yield chain
    assert undeclared(chain.requests) == []


# The slot of the live pass that `screen` takes.
SCREEN_AT = ms("2026-12-23T19:00:00")


@pytest.fixture
def screen(past, tmp_path):
    """Fill the store with 90 days, then take live passes on it."""

    def fill() -> None:
        now = SCREEN_AT / 1000 + 15 * 60
        with open_store(tmp_path / "store.sqlite3") as db:
            backfill.run(db, "abc", now + 600, lambda: None, lambda: now, past.connect)

    def lose(start: str, stop: str) -> None:
        """Take the passes of a stretch of time out of the store."""
        with closing(sqlite3.connect(tmp_path / "store.sqlite3")) as db:
            db.execute("PRAGMA foreign_keys = ON")
            db.execute("DELETE FROM pass WHERE time_ms BETWEEN ? AND ?", (ms(start), ms(stop)))
            db.commit()

    def live() -> dict:
        """The pass JSON of the 19:00 pass. Its block is from 18:59:24."""
        past.clock.now = SCREEN_AT / 1000
        with open_store(tmp_path / "store.sqlite3") as db:
            run_pass(db, tmp_path, "abc", connect_factory=past.connect, now=lambda: past.clock.now)
        return json.loads((tmp_path / "pass.json").read_text())

    return SimpleNamespace(fill=fill, lose=lose, live=live, data=tmp_path)


# What a made-up subnet reads when a test does not say. It fires no signal.
QUIET = dict.fromkeys(subnet_tables(), 0) | {
    "pool_tao": 5000 * RAO,
    "alpha_price": RAO,
    "flow_rank": 50,
    "gate_multiplier": 1.0,
    "prune_rank": 100,
}


class MadeUpPasses:
    """Made-up passes in a real store, each by its age in hours. A live one gives its pass JSON.

    The figures of each subnet are by netuid: `{5: {"alpha_price": 2 * RAO}}`. What a pass works
    out from the ones before it is never made up.
    """

    def __init__(self, db: sqlite3.Connection) -> None:
        self.db = db

    def live(
        self,
        hours_ago: float,
        subnets: dict[int, dict],
        found: BlockEvents | None = None,
        **chain,
    ) -> dict:
        """`chain` holds the `spec` and the figures of the whole network, when they matter."""
        taken = self._pass(hours_ago, subnets, "live", **chain)
        is_first = store.newest_live_block(self.db) is None
        document = save_live(self.db, taken, None, found or {})
        if is_first:
            self._keep_a_signal(taken.block)
        return document

    def _keep_a_signal(self, block: int) -> None:
        """A real live pass always has a signal on some subnet. That tells it from a live pass of
        before signals were stored."""
        with self.db:
            self.db.execute("INSERT INTO signal VALUES (0, 0, 'red', 'made_up', ?, NULL)", (block,))

    def backfill(self, hours_ago: float, subnets: dict[int, dict], **chain) -> None:
        taken = self._pass(hours_ago, subnets, "backfilled", **chain)
        with self.db:
            save(self.db, taken, None, store.nearest_slot(taken))

    @staticmethod
    def block(hours_ago: float) -> int:
        return RECORDED_BLOCK - round(hours_ago * 300)

    def _pass(
        self, hours_ago: float, subnets: dict[int, dict], origin: Origin, spec: int = 602, **network
    ) -> Pass:
        def figures(names, values: dict) -> dict[str, Figure]:
            return {
                name: Figure(None, "blank", values.get("blank_reason", "Made up."))
                if values[name] is None
                else Figure(values[name], "ok")
                for name in names
            }

        return Pass(
            self.block(hours_ago),
            "0x",
            round(RECORDED_AT * 1000 - hours_ago * HOUR_MS),
            spec,
            "abc",
            origin,
            figures(
                network_tables(origin),
                dict.fromkeys(network_tables(origin), 0) | {"unlock_blocks": 934_866} | network,
            ),
            [
                Subnet(
                    netuid,
                    values.get("registered_at", 100),
                    values.get("name", f"Subnet {netuid}"),
                    figures(subnet_tables(origin), QUIET | values),
                )
                for netuid, values in subnets.items()
            ],
        )


@pytest.fixture
def made_up(tmp_path):
    with open_store(tmp_path / "store.sqlite3") as db:
        yield MadeUpPasses(db)


@pytest.fixture(autouse=True)
def no_network(monkeypatch):
    """No test looks up a real host. The logo URLs in the fixtures are real."""

    def refuse(host, *_args, **_kwargs):
        raise OSError(f"a test looked up {host}")

    monkeypatch.setattr("socket.getaddrinfo", refuse)


def at(time: str) -> float:
    """A time on the day of the recorded block, which is from 18:59:24."""
    return datetime.fromisoformat(f"2026-12-23T{time}+00:00").timestamp()


@pytest.fixture
def collector(tmp_path, chain, monkeypatch):
    """Run the collector over a stretch of time. `on_connect` sees every dial.

    No history is wanted here: test_backfill.py covers the backfill.
    """
    monkeypatch.setattr("collector.backfill.HOURLY_DAYS", 0)
    monkeypatch.setattr("collector.backfill.DAILY_DAYS", 0)
    monkeypatch.setattr("collector.store.undated_registrations", lambda db: [])
    clock = SimpleNamespace(now=0.0)
    this = SimpleNamespace(
        clock=clock,
        data=tmp_path,
        dials=[],
        on_connect=lambda: None,
        on_wait=lambda: None,
        get_logo=lambda url: b"",
        testnet=wire.Replay({}),
        site=None,
        stats=None,
    )
    replay_connect = chain.connect

    async def connect(url):
        if url == TESTNET:
            return await this.testnet.connect(url)
        this.dials.append(datetime.fromtimestamp(clock.now, UTC).strftime("%H:%M:%S"))
        this.on_connect()
        return await replay_connect(url)

    def run(start: str, stop: str | None, commit: str = "abc1234") -> None:
        clock.now = at(start)

        def sleep(seconds: float) -> None:
            this.on_wait()
            clock.now += seconds
            # Without a stop time, end after the first pass.
            if clock.now >= at(stop) if stop else this.dials:
                raise Stopped

        with pytest.raises(Stopped):
            run_loop(
                tmp_path,
                commit,
                connect_factory=connect,
                now=lambda: clock.now,
                sleep=sleep,
                get_logo=this.get_logo,
                site=this.site,
                stats=this.stats,
            )

    def read(name: str) -> dict:
        return json.loads((tmp_path / name).read_text())

    this.run, this.read = run, read
    return this


@pytest.fixture
def answers(collector, chain):
    """The recorded answers of TaoStats, for the collector to get. Tests may damage them."""
    from taostats_answers import CHECK, KEY, Answers  # It uses the helpers above.

    chain.responses |= CHECK["responses"]
    answers = Answers()
    collector.stats = TaoStats(KEY, answers.get)
    return answers
