"""Shared chain helpers: JSON-RPC with throttle and retries, substrate-interface for decoding."""
import json
import socket
import sys
import time
import urllib.request

from substrateinterface import SubstrateInterface

HEAD = "https://entrypoint-finney.opentensor.ai"
OTF = "https://archive.chain.opentensor.ai"
ONF = "https://bittensor-finney.api.onfinality.io/public"
socket.setdefaulttimeout(120)
_LAST = {}
CALLS = {"n": 0}


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, file=sys.stderr, flush=True)


def _post(url, body, gap=1.0):
    base = url.split("/")[2]
    wait = _LAST.get(base, 0) + gap - time.time()
    if wait > 0:
        time.sleep(wait)
    _LAST[base] = time.time()
    CALLS["n"] += 1
    req = urllib.request.Request(url, data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.load(r)


def rpc(url, method, params, tries=8):
    for t in range(tries):
        try:
            r = _post(url, {"id": 1, "jsonrpc": "2.0", "method": method, "params": params})
            if "error" in r:
                raise RuntimeError(str(r["error"])[:200])
            return r["result"]
        except Exception as e:  # noqa: BLE001
            if t == tries - 1:
                raise
            log("retry", t, method, str(e)[:120])
            time.sleep(min(60, 5 * (t + 1)))


def si_for(url):
    si = SubstrateInterface(url=url)

    def raw(method, params, result_handler=None):
        for t in range(8):
            try:
                return _post(url, {"id": 1, "jsonrpc": "2.0", "method": method, "params": params})
            except Exception as e:  # noqa: BLE001
                if t == 7:
                    raise
                log("retry", t, method, str(e)[:100])
                time.sleep(10 * (t + 1))

    si.rpc_request = raw
    return si


def qmap(si, pallet, item, h):
    d = {}
    for k, v in si.query_map(pallet, item, block_hash=h, page_size=1000):
        kk = tuple(x.value for x in k) if isinstance(k, (list, tuple)) else k.value
        d[kk] = v.value
    return d


def qval(si, pallet, item, h):
    return si.query(pallet, item, block_hash=h).value
