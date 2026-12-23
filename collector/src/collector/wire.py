"""Records JSON-RPC traffic as a fixture and replays it offline.

A fixture holds raw responses, metadata included, so a replay runs the same SDK decoding as a
live pass.
"""

import asyncio
import gzip
import json
import os
import tempfile
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from websockets.asyncio.client import connect

from collector.chain import Readings, take_readings


def _key(method: str, params: list) -> str:
    return json.dumps([method, params])


class Recorder:
    """A live websocket that keeps the first response to each request."""

    def __init__(self) -> None:
        self.responses: dict[str, dict[str, Any]] = {}
        self._asked: dict[int, str] = {}

    async def connect(self, url: str) -> "Recorder":
        self._socket = await connect(url, max_size=None)
        return self

    async def send(self, message: str) -> None:
        frame = json.loads(message)
        self._asked[frame["id"]] = _key(frame["method"], frame["params"])
        await self._socket.send(message)

    async def recv(self) -> str | bytes:
        message = await self._socket.recv()
        frame = json.loads(message)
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
        frame = json.loads(message)
        self.requests.append((frame["method"], frame["params"]))
        answer = self.responses.get(_key(frame["method"], frame["params"]))
        if answer is None:
            answer = {"error": {"code": -32000, "message": f"not recorded: {message[:200]}"}}
        await self._queue.put(json.dumps({"jsonrpc": "2.0", "id": frame["id"], **answer}))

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
        readings = asyncio.run(take_readings(endpoint, block, recorder.connect))
    # A replay runs a live pass, so the recorded block has to be the finalized head.
    recorder.responses[_key("chain_getFinalizedHead", [])] = {"result": readings.block_hash}
    fixture = {"block": readings.block, "responses": recorder.responses}
    path.parent.mkdir(parents=True, exist_ok=True)
    # mtime=0 keeps the file identical for identical responses.
    path.write_bytes(gzip.compress(json.dumps(fixture).encode(), mtime=0))
    return readings


def load(path: Path) -> dict[str, Any]:
    return json.loads(gzip.decompress(path.read_bytes()))
