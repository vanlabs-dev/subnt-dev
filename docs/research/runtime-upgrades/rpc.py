"""Minimal paced JSON-RPC over websocket with retry and endpoint fallback."""
import asyncio, json, time, itertools
import websockets
import xxhash

ARCHIVES = ["wss://archive.chain.opentensor.ai", "wss://bittensor-finney.api.onfinality.io/public-ws"]
PUBLIC = "wss://entrypoint-finney.opentensor.ai"
TESTNET = "wss://test.finney.opentensor.ai"

PACE = 1.0
_ids = itertools.count(1)


def twox128(s: str) -> str:
    b = s.encode()
    return xxhash.xxh64(b, seed=0).intdigest().to_bytes(8, "little").hex() + \
        xxhash.xxh64(b, seed=1).intdigest().to_bytes(8, "little").hex()


def storage_key(pallet: str, item: str) -> str:
    return "0x" + twox128(pallet) + twox128(item)


class Rpc:
    def __init__(self, urls, pace=PACE):
        self.urls = list(urls) if isinstance(urls, (list, tuple)) else [urls]
        self.pace = pace
        self.ws = None
        self.idx = 0
        self.last = 0.0
        self.calls = 0

    async def _connect(self):
        self.ws = await websockets.connect(self.urls[self.idx], max_size=2**28, open_timeout=30)

    async def call(self, method, params=None, retries=6):
        for attempt in range(retries):
            wait = self.pace - (time.time() - self.last)
            if wait > 0:
                await asyncio.sleep(wait)
            self.last = time.time()
            try:
                if self.ws is None:
                    await self._connect()
                rid = next(_ids)
                await self.ws.send(json.dumps({"jsonrpc": "2.0", "id": rid, "method": method, "params": params or []}))
                while True:
                    msg = json.loads(await asyncio.wait_for(self.ws.recv(), 120))
                    if msg.get("id") == rid:
                        break
                self.calls += 1
                if "error" in msg:
                    raise RuntimeError(msg["error"])
                return msg["result"]
            except Exception as e:  # noqa: BLE001
                print(f"  ! {self.urls[self.idx]} {method} attempt {attempt}: {str(e)[:150]}", flush=True)
                try:
                    if self.ws:
                        await self.ws.close()
                except Exception:
                    pass
                self.ws = None
                if attempt >= 1 and len(self.urls) > 1:
                    self.idx = (self.idx + 1) % len(self.urls)
                await asyncio.sleep(2 + 3 * attempt)
        raise RuntimeError(f"failed {method} {params}")

    async def block_hash(self, n):
        return await self.call("chain_getBlockHash", [n])

    async def spec_at(self, n):
        h = await self.block_hash(n)
        v = await self.call("state_getRuntimeVersion", [h])
        return v["specVersion"], h

    async def close(self):
        if self.ws:
            await self.ws.close()
