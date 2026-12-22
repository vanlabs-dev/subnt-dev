"""Hourly pool and lending state of every subnet, from the launch of lending to `end`, from an archive.
Writes one JSON line a block to series.jsonl (resumes). Usage: series.py start end step
Accounts are kept only as a short hash."""
import hashlib
import json
import os
import struct
import sys

import xxhash

from chain import ONF, OTF, log, qmap, rpc, si_for

NETS = list(range(1, 161))
SUB = ["SubnetTAO", "SubnetAlphaIn"]
LEND = ["LongLiftTotal", "LongCollateralTotal", "ShortLiftTotal", "ShortProceedsTotal"]


def tw128(name):
    b = name.encode()
    return xxhash.xxh64(b, seed=0).intdigest().to_bytes(8, "little") + xxhash.xxh64(b, seed=1).intdigest().to_bytes(8, "little")


def key(pallet, item, n, hasher="id"):
    raw = struct.pack("<H", n)
    k = tw128(pallet) + tw128(item)
    k += raw if hasher == "id" else xxhash.xxh64(raw, seed=0).intdigest().to_bytes(8, "little") + raw
    return "0x" + k.hex()


def le(h):
    return int.from_bytes(bytes.fromhex(h[2:10 * 2 + 2][:16]), "little") if h else 0


def acct(a):
    return hashlib.sha256(str(a).encode()).hexdigest()[:8]


def read_block(url, si, b):
    h = rpc(url, "chain_getBlockHash", [b])
    keys, names = [], []
    for n in NETS:
        for i in SUB:
            keys.append(key("SubtensorModule", i, n)); names.append((i, n))
        for i in LEND:
            keys.append(key("Lending", i, n)); names.append((i, n))
        keys.append(key("Swap", "SwapBalancer", n, "t64")); names.append(("SwapBalancer", n))
    keys.append("0x" + (tw128("Timestamp") + tw128("Now")).hex()); names.append(("Now", 0))
    ch = {}
    for i in range(0, len(keys), 300):
        r = rpc(url, "state_queryStorageAt", [keys[i:i + 300], h])[0]["changes"]
        ch.update({k: v for k, v in r})
    row = {"block": b, "subnets": {}}
    for (i, n), k in zip(names, keys):
        v = ch.get(k)
        if i == "Now":
            row["ts"] = le(v) // 1000
            continue
        if v is None:
            continue
        row["subnets"].setdefault(str(n), {})[i] = le(v)
    row["subnets"] = {n: d for n, d in row["subnets"].items() if "SubnetTAO" in d}
    pos = {}
    for m in ["BuyLongPositions", "Positions"]:
        try:
            d = qmap(si, "Lending", m, h)
        except Exception:  # noqa: BLE001
            d = {}
        for (n, who), v in d.items():
            v = dict(v)
            v.pop("hotkey", None)
            pos[f"{m}:{n}:{acct(who)}"] = v
    row["positions"] = pos
    return row


if __name__ == "__main__":
    start, end, step = map(int, sys.argv[1:4])
    out = sys.argv[4] if len(sys.argv) > 4 else "series.jsonl"
    done = set()
    if os.path.exists(out):
        done = {json.loads(l)["block"] for l in open(out)}
    url = OTF if os.environ.get("ARCHIVE") == "otf" else ONF
    si = si_for(url)
    with open(out, "a") as f:
        for b in list(range(start, end, step)) + [end]:
            if b in done:
                continue
            row = read_block(url, si, b)
            f.write(json.dumps(row, default=str) + "\n"); f.flush()
            log(b, len(row["subnets"]), len(row["positions"]))
