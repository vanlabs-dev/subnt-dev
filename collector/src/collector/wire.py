"""Records JSON-RPC traffic as a fixture and replays it offline.

A fixture holds raw responses, metadata included, so a replay runs the same SDK decoding as a
live pass.
"""

import asyncio
import gzip
import json
import os
import tempfile
import time
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from bittensor._transport import SubstrateConnection
from bittensor._transport.codec import RuntimeCodec
from websockets.asyncio.client import connect

from collector import crosscheck, events, store, taostats
from collector.chain import read_block
from collector.readings import Readings


def _key(method: str, params: list) -> str:
    return json.dumps([method, params])


def frames(message: str | bytes) -> list[dict[str, Any]]:
    """The requests or responses in a message. A batch holds more than one."""
    sent = json.loads(message)
    return sent if isinstance(sent, list) else [sent]


def reply(message: str, answers: list[dict[str, Any]]) -> str:
    """The answers in the form of the request: a list only when it was a batch."""
    return json.dumps(answers if message.startswith("[") else answers[0])


class Recorder:
    """A live websocket that keeps the first response to each request."""

    def __init__(self) -> None:
        self.responses: dict[str, dict[str, Any]] = {}
        self._asked: dict[int, str] = {}

    async def connect(self, url: str) -> "Recorder":
        self._socket = await connect(url, max_size=None)
        return self

    async def send(self, message: str) -> None:
        for frame in frames(message):
            self._asked[frame["id"]] = _key(frame["method"], frame["params"])
        await self._socket.send(message)

    async def recv(self) -> str | bytes:
        message = await self._socket.recv()
        for frame in frames(message):
            answer = {name: frame[name] for name in ("result", "error") if name in frame}
            self.responses.setdefault(self._asked[frame["id"]], answer)
        return message

    async def close(self) -> None:
        await self._socket.close()


class Replay:
    """A websocket stand-in that answers from recorded responses and logs every request."""

    def __init__(self, responses: dict[str, dict[str, Any]]) -> None:
        self.responses = responses
        self.requests: list[tuple[str, list]] = []

    async def connect(self, url: str) -> "Replay":
        # Each pass runs in its own event loop, and a queue belongs to one loop.
        self._queue: asyncio.Queue[str] = asyncio.Queue()
        return self

    async def send(self, message: str) -> None:
        answers = [self._answer(frame) for frame in frames(message)]
        await self._queue.put(reply(message, answers))

    def _answer(self, frame: dict[str, Any]) -> dict[str, Any]:
        self.requests.append((frame["method"], frame["params"]))
        key = _key(frame["method"], frame["params"])
        missing = {"error": {"code": -32000, "message": f"not recorded: {key[:200]}"}}
        return {"jsonrpc": "2.0", "id": frame["id"], **self.responses.get(key, missing)}

    async def recv(self) -> str:
        return await self._queue.get()

    async def close(self) -> None:
        pass


@contextmanager
def _empty_metadata_cache() -> Iterator[None]:
    """Make the SDK download metadata instead of taking it from its disk cache."""
    name = "BITTENSOR_RUNTIME_CACHE_DIR"
    before = os.environ.get(name)
    with tempfile.TemporaryDirectory() as directory:
        os.environ[name] = directory
        try:
            yield
        finally:
            if before is None:
                del os.environ[name]
            else:
                os.environ[name] = before


def record(path: Path, endpoint: str, block: int | None) -> Readings:
    recorder = Recorder()
    with _empty_metadata_cache():
        readings = asyncio.run(_read_all(endpoint, block, recorder.connect))
    # A replay runs a live pass, so the recorded block has to be the finalized head.
    recorder.responses[_key("chain_getFinalizedHead", [])] = {"result": readings.block_hash}
    fixture = {"block": readings.block, "responses": recorder.responses}
    path.parent.mkdir(parents=True, exist_ok=True)
    # mtime=0 keeps the file identical for identical responses.
    path.write_bytes(gzip.compress(json.dumps(fixture).encode(), mtime=0))
    return readings


async def _read_all(endpoint: str, block: int | None, connect_factory) -> Readings:
    """Make every request that a first live pass makes at a block."""
    async with SubstrateConnection(endpoint, connect_factory=connect_factory) as connection:
        if block is None:
            block_hash = await connection.get_chain_finalised_head()
        else:
            block_hash = await connection.get_block_hash(block)
        readings = await read_block(connection, block_hash, live=True)
        async for _ in events.read(connection, range(readings.block, readings.block + 1)):
            pass
        return readings


def record_cross_check(path: Path, key: str) -> None:
    """Record what one Cross-check asks of TaoStats and of the chain."""
    recorder, answers = Recorder(), {}

    def get(url: str, headers: dict[str, str]) -> bytes:
        body = taostats.get(url, headers)
        answers[url] = json.loads(body)
        return body

    with _empty_metadata_cache(), tempfile.TemporaryDirectory() as folder:
        with store.open_store(Path(folder) / "store.sqlite3") as db:
            until, stats = time.time() + 600, taostats.TaoStats(key, get)
            crosscheck.run(db, stats, until, time.time, connect_factory=recorder.connect)
    fixture = {"taostats": answers, "responses": recorder.responses}
    path.write_bytes(gzip.compress(json.dumps(fixture).encode(), mtime=0))


def load(path: Path) -> dict[str, Any]:
    return json.loads(gzip.decompress(path.read_bytes()))


def readings(path: Path) -> Readings:
    """What a live pass reads from a fixture."""
    with _empty_metadata_cache():
        return asyncio.run(
            _read_all("wss://fixture", None, Replay(load(path)["responses"]).connect)
        )


def runtime(path: Path) -> RuntimeCodec:
    """The runtime that a fixture was recorded from."""

    async def read() -> RuntimeCodec:
        replay = Replay(load(path)["responses"])
        async with SubstrateConnection(
            "wss://fixture", connect_factory=replay.connect
        ) as connection:
            return await connection._runtimes.codec_at(await connection.get_chain_finalised_head())

    with _empty_metadata_cache():
        return asyncio.run(read())
