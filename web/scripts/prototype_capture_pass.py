# PROTOTYPE, throwaway. Captures one pass for the screener prototype (issue #15).
# /// script
# requires-python = ">=3.10"
# dependencies = ["substrate-interface>=1.7.10", "xxhash"]
# ///
"""Read one real screener pass from the chain and write web/public/prototype-pass.json.

Run from the repo root:
  set -a; . ./.env; set +a; uv run web/scripts/prototype_capture_pass.py

Formulas: docs/research/screener-formulas.md (branch research/screener-formulas),
issue #8 and issue #18. Optional env: CAPTURE_CACHE (dir for archive and TaoStats
responses, so a rerun does not repeat calls); CAPTURE_REUSE=1 rebuilds the JSON from the
reads saved in CAPTURE_CACHE, with no network calls.
"""

import json
import math
import os
import pickle
import random
import re
import socket
import statistics
import struct
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

import hashlib

import xxhash
from substrateinterface import SubstrateInterface

HEAD_URL = "https://entrypoint-finney.opentensor.ai"
ARCH_URLS = ["https://archive.chain.opentensor.ai", "https://bittensor-finney.api.onfinality.io/public"]
TAOSTATS = "https://api.taostats.io"
TAOSTATS_CAP = 30
OUT = Path(__file__).resolve().parent.parent / "public" / "prototype-pass.json"
CACHE = Path(os.environ["CAPTURE_CACHE"]) if os.environ.get("CAPTURE_CACHE") else None

U64 = 2**64 - 1
DAY = 7200
HOUR = 300
FLOW_COUNTER_START = 9_729_425  # SubnetCumulativeTaoEmission started at 0 here
FLOW_COUNTER_START_TS = datetime(2026, 12, 15, 17, 57, tzinfo=timezone.utc)

socket.setdefaulttimeout(120)  # substrate-interface posts without a timeout

STATS = {"rpc_calls": 0, "http_requests": 0, "taostats_calls": 0}


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, file=sys.stderr, flush=True)


# ---------- raw JSON-RPC over HTTP, batched ----------

_LAST = {}


def throttle(url, gap=1.1):
    """The public nodes allow about 1 request a second per IP."""
    base = url.split("/")[2]
    wait = _LAST.get(base, 0) + gap - time.time()
    if wait > 0:
        time.sleep(wait)
    _LAST[base] = time.time()


def _post(url, body):
    throttle(url)
    req = urllib.request.Request(url, data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    STATS["http_requests"] += 1
    with urllib.request.urlopen(req, timeout=90) as r:
        return json.load(r)


def rpc(url, reqs, batch=None, pause=None, tries=10):
    """reqs: list of (method, params). Returns results in order."""
    if batch is None:
        batch = 4 if "onfinality" in url else (2 if "archive" in url else 50)
    if pause is None:
        pause = 0.0  # throttle() spaces requests
    out = []
    for i in range(0, len(reqs), batch):
        part = reqs[i : i + batch]
        body = [{"id": j, "jsonrpc": "2.0", "method": m, "params": p} for j, (m, p) in enumerate(part)]
        for t in range(tries):
            try:
                STATS["rpc_calls"] += len(part)
                res = _post(url, body)
                if isinstance(res, dict):
                    raise RuntimeError(str(res)[:200])
                res = sorted(res, key=lambda x: x["id"])
                errs = [r["error"] for r in res if "error" in r]
                if errs:
                    raise RuntimeError(str(errs[0])[:200])
                out += [r.get("result") for r in res]
                break
            except Exception as e:  # noqa: BLE001
                if t == tries - 1:
                    raise
                log("retry", t, url, str(e)[:120])
                time.sleep(min(60, 5 * (t + 1)))
        if pause and i + batch < len(reqs):
            time.sleep(pause)
    return out


ARCH_STATE = {"i": 0}


def arch(reqs, **kw):
    """OTF archive first. Its historical-work budget runs out under steady load; then stay on
    OnFinality for the rest of the run."""
    for attempt in range(4):
        url = ARCH_URLS[ARCH_STATE["i"]]
        try:
            return rpc(url, reqs, tries=3 if ARCH_STATE["i"] == 0 else 8, **kw)
        except Exception as e:  # noqa: BLE001
            log("archive failed, switching:", url, str(e)[:120])
            ARCH_STATE["i"] = 1 - ARCH_STATE["i"]
            STATS.setdefault("archive_switches", 0)
            STATS["archive_switches"] += 1
    raise RuntimeError("both archives failed")


def tw128(name):
    b = name.encode()
    return xxhash.xxh64(b, seed=0).intdigest().to_bytes(8, "little") + \
        xxhash.xxh64(b, seed=1).intdigest().to_bytes(8, "little")


def skey(pallet, item, key=None, hasher="id"):
    """Storage key built locally (substrate-interface fetches chain state for each key it builds)."""
    k = tw128(pallet) + tw128(item)
    if key is not None:
        raw = struct.pack("<H", key) if isinstance(key, int) else key
        if hasher == "id":
            k += raw
        elif hasher == "t64":
            k += xxhash.xxh64(raw, seed=0).intdigest().to_bytes(8, "little") + raw
        elif hasher == "b128":
            k += hashlib.blake2b(raw, digest_size=16).digest() + raw
    return "0x" + k.hex()


def le(h):
    return int.from_bytes(bytes.fromhex(h[2:]), "little") if h else None


# ---------- substrate-interface with call counting ----------

def make_si(url):
    """substrate-interface for metadata and decoding; its HTTP goes through our own poster
    (timeouts, retries, throttle, call count)."""
    si = SubstrateInterface(url=url)

    def raw(method, params, result_handler=None):
        body = {"id": 1, "jsonrpc": "2.0", "method": method, "params": params}
        for t in range(8):
            try:
                STATS["rpc_calls"] += 1
                return _post(url, body)
            except Exception as e:  # noqa: BLE001
                if t == 7:
                    raise
                log("retry", t, method, str(e)[:100])
                time.sleep(10 * (t + 1))

    si.rpc_request = raw
    return si


def to_text(v):
    if v is None:
        return None
    if isinstance(v, str):
        if v.startswith("0x"):
            try:
                v = bytes.fromhex(v[2:]).decode("utf-8")
            except Exception:  # noqa: BLE001
                return None
        v = v.strip()
        return v or None
    if isinstance(v, (list, tuple)):
        try:
            return bytes(v).decode("utf-8").strip() or None
        except Exception:  # noqa: BLE001
            return None
    return str(v)


def qmap(si, pallet, item, h):
    log("read", pallet, item, STATS["rpc_calls"])
    d = {}
    try:
        for k, v in si.query_map(pallet, item, block_hash=h, page_size=1000):
            kk = tuple(x.value for x in k) if isinstance(k, (list, tuple)) else k.value
            d[tuple(kk) if isinstance(kk, list) else kk] = v.value
    except Exception as e:  # noqa: BLE001
        log("query_map failed", pallet, item, str(e)[:120])
        return None
    return d


def qval(si, pallet, item, h):
    try:
        return si.query(pallet, item, block_hash=h).value
    except Exception as e:  # noqa: BLE001
        log("query failed", pallet, item, str(e)[:120])
        return None


def state_call(url, method, args_hex_list, h):
    return rpc(url, [("state_call", [method, a, h]) for a in args_hex_list])


# ---------- one pass of chain state ----------

SUB_MAPS = [
    "SubnetTAO", "SubnetAlphaIn", "SubnetAlphaOut", "SubnetProtocolAlpha", "SubnetEmissionWeights",
    "SubnetGammaEmission", "MinerBurned", "SubnetAlphaOutEmission", "SubnetExcessTao", "OwnerCutAutoLockEnabled",
    "NetworkRegisteredAt", "SubnetOwner", "PendingServerEmission", "PendingValidatorEmission",
    "PendingRootAlphaDivs", "PendingOwnerCut", "PendingGammaEmission", "SubnetMovingPrice",
    "SubnetEmissionEnabled", "NetworkRegistrationAllowed", "TransferToggle", "SubnetEpochConsensus",
    "SubnetIdentitiesV3", "TokenSymbol", "HotkeyLock", "DecayingHotkeyLock",
]
SUB_VALS = ["SubnetLimit", "NetworkImmunityPeriod", "UnlockRate", "TaoUsdPrice", "TaoInRefundDeploymentBlock",
            "FlowGateEnabled", "PriceGateEnabled", "PoolLiquidityTaxBps"]
LEND_MAPS = ["ShortLiftTotal", "ShortProceedsTotal", "LongLiftTotal", "LongCollateralTotal", "Positions"]
LEND_VALS = ["ShortParamsStore", "LongParamsStore", "IsShortingEnabled", "IsLongingEnabled", "IsBuyLongingEnabled",
             "ShortFunding"]


def read_pass(si, url, h, full=True):
    """All storage a pass needs at block hash h. full=False reads only what flags and changes need."""
    p = {"maps": {}, "vals": {}}
    sub_maps = SUB_MAPS if full else [
        "SubnetTAO", "SubnetEmissionWeights", "SubnetGammaEmission", "MinerBurned", "NetworkRegisteredAt",
        "SubnetOwner", "SubnetEmissionEnabled", "NetworkRegistrationAllowed", "TransferToggle",
        "SubnetEpochConsensus", "SubnetIdentitiesV3", "SubnetAlphaIn", "SubnetMovingPrice"]
    for i in sub_maps:
        p["maps"][i] = qmap(si, "SubtensorModule", i, h) or {}
    if not full:  # extra for prev24h
        p["vals"]["NetworkImmunityPeriod"] = qval(si, "SubtensorModule", "NetworkImmunityPeriod", h)
        for i in ["ShortLiftTotal", "ShortProceedsTotal"]:
            p["maps"][i] = qmap(si, "Lending", i, h) or {}
        p["maps"]["SwapBalancer"] = qmap(si, "Swap", "SwapBalancer", h) or {}
    if full:
        for i in SUB_VALS:
            p["vals"][i] = qval(si, "SubtensorModule", i, h)
        for i in LEND_MAPS:
            p["maps"][i] = qmap(si, "Lending", i, h) or {}
        for i in LEND_VALS:
            p["vals"][i] = qval(si, "Lending", i, h)
        for i in ["SwapBalancer", "FeeRate"]:
            p["maps"][i] = qmap(si, "Swap", i, h) or {}
        p["vals"]["DefaultFeeRateStore"] = qval(si, "Swap", "DefaultFeeRateStore", h)
        p["maps"]["AlphaBurned"] = qmap(si, "AlphaAssets", "AlphaBurned", h) or {}
    nets = sorted(n for n in p["maps"]["SubnetTAO"] if n != 0)
    p["nets"] = nets
    # contested: the runtime's king, then its owning coldkey
    res = state_call(url, "StakeInfoRuntimeApi_get_most_convicted_hotkey_on_subnet",
                     ["0x" + struct.pack("<H", n).hex() for n in nets], h)
    kings = {}
    for n, r in zip(nets, res):
        b = bytes.fromhex(r[2:]) if r else b""
        kings[n] = b[1:33] if b and b[0] == 1 else None  # raw account bytes, never kept
    uniq = sorted({k for k in kings.values() if k})
    keys = [skey("SubtensorModule", "Owner", k, "b128") for k in uniq]
    owners = {}
    if keys:
        r = rpc(url, [("state_queryStorageAt", [keys, h])])[0][0]["changes"]
        byk = {c[0]: c[1] for c in r}
        for k, key in zip(uniq, keys):
            owners[k] = byk.get(key)
    sub_owner_raw = {}
    okeys = [skey("SubtensorModule", "SubnetOwner", n) for n in nets]
    r = rpc(url, [("state_queryStorageAt", [okeys, h])])[0][0]["changes"]
    byk = {c[0]: c[1] for c in r}
    for n, key in zip(nets, okeys):
        sub_owner_raw[n] = byk.get(key)
    # compare raw encoded coldkeys only; nothing of them is kept
    p["contested"] = {n: (kings[n] is not None and owners.get(kings[n]) != sub_owner_raw[n]) for n in nets}
    p["has_lock"] = {n: kings[n] is not None for n in nets}
    p["owner_tag"] = {n: hash(sub_owner_raw[n]) for n in nets}  # in-memory only, for owner-change detection
    return p


def decode_gate_info(hexstr):
    b = bytes.fromhex(hexstr[2:])
    # compact length prefix
    mode = b[0] & 3
    if mode == 0:
        n, off = b[0] >> 2, 1
    elif mode == 1:
        n, off = int.from_bytes(b[:2], "little") >> 2, 2
    else:
        n, off = int.from_bytes(b[:4], "little") >> 2, 4
    row = 2 + 16 * 5 + 2 + 16 * 2
    assert len(b) == off + n * row, ("gate info length", len(b), off, n)
    out = {}
    for i in range(n):
        r = b[off + i * row : off + (i + 1) * row]
        netuid = struct.unpack_from("<H", r, 0)[0]
        u = [int.from_bytes(r[2 + 16 * j : 18 + 16 * j], "little") for j in range(5)]
        rank = struct.unpack_from("<H", r, 82)[0]
        fm = int.from_bytes(r[84:100], "little")
        fw = int.from_bytes(r[100:116], "little")
        out[netuid] = {"price_gate_mult": u[4] / 2**64, "flow_rank": rank, "flow_gate_mult": fm / 2**64,
                       "final_weight": fw / 2**64}
    return out


def decode_market(hexstr):
    b = bytes.fromhex(hexstr[2:]) if hexstr else b""
    if not b or b[0] != 1:
        return None
    b = b[1:]
    pool_tao, pool_alpha = struct.unpack_from("<QQ", b, 0)
    synth, resid, proceeds, cap_room = struct.unpack_from("<QQQQ", b, 32)
    long_lift, long_cap_room = struct.unpack_from("<QQ", b, 72)
    return {"pool_tao": pool_tao, "cap_room": cap_room, "proceeds": proceeds, "long_lift": long_lift,
            "long_cap_room": long_cap_room}


# ---------- figures ----------

def fig(v, s=None, note=None, nd=None):
    if v is not None and nd is not None:
        v = round(v, nd) + 0.0  # no -0.0
    if s is None:
        s = "ok" if v is not None else "blank"
        if v is None and not note:
            note = "no value: inputs empty at this block (subnet not started)"
    f = {"v": v, "s": s}
    if note:
        f["note"] = note
    return f


def sig(x, n=6):
    if x is None or x == 0:
        return x
    return round(x, -int(math.floor(math.log10(abs(x)))) + n - 1)


def weights(p, n):
    w = p["maps"]["SubnetEmissionWeights"].get(n)
    if not w:
        return None
    b, c, o, v, m = [x / U64 for x in w]
    g = sum(e[1] if isinstance(e, (list, tuple)) else list(e.values())[-1]
            for e in (p["maps"]["SubnetGammaEmission"].get(n) or [])) / U64
    mbv = p["maps"]["MinerBurned"].get(n)
    mb = (mbv["bits"] if isinstance(mbv, dict) else (mbv or 0)) / 2**32
    return {"burn": b, "recycle": c, "owner": o, "validator": v, "miner": m, "gamma": g, "minerBurned": mb}


def spot_price(p, n):
    y = p["maps"]["SubnetTAO"].get(n, 0)
    x = p["maps"]["SubnetAlphaIn"].get(n, 0)
    q = p["maps"]["SwapBalancer"].get(n)
    w2 = (q["quote"] if isinstance(q, dict) else q) / 1e18 if q else 0.5
    return (1 - w2) / w2 * y / x if x and y else None


def prune_ranks(p, block):
    """Non-immune subnets by moving price, then registration block. Rank 1 goes first."""
    M = p["maps"]
    imm = p["vals"]["NetworkImmunityPeriod"] or 0

    def mp(n):
        v = M["SubnetMovingPrice"].get(n, {"bits": 0})
        return (v["bits"] if isinstance(v, dict) else v) / 2**32

    immune = {n: block < M["NetworkRegisteredAt"].get(n, 0) + imm for n in p["nets"]}
    order = sorted((n for n in p["nets"] if not immune[n]), key=lambda n: (mp(n), M["NetworkRegisteredAt"].get(n, 0)))
    return {n: i + 1 for i, n in enumerate(order)}, immune


def consensus_null(p, n):
    v = p["maps"]["SubnetEpochConsensus"].get(n)
    return v is not None and str(v).lower().startswith("null")


def flags_of(p, n, block):
    w = weights(p, n)
    f = []
    if w and w["owner"] > 0.18:
        f.append("ownerShareHigh")
    if w and w["gamma"] > 0:
        f.append("gammaDiverted")
    if w and w["burn"] + w["recycle"] + w["miner"] * w["minerBurned"] > 0.5:
        f.append("emissionBurnHigh")
    if p["maps"]["SubnetEmissionEnabled"].get(n, True) is False:
        f.append("emissionOff")
    if p["maps"]["NetworkRegistrationAllowed"].get(n, True) is False:
        f.append("registrationOff")
    if p["maps"]["TransferToggle"].get(n, True) is False:
        f.append("transfersOff")
    if consensus_null(p, n):
        f.append("nullConsensus")
    if block - p["maps"]["NetworkRegisteredAt"].get(n, 0) < 90 * DAY:
        f.append("newSubnet")
    if p["contested"].get(n):
        f.append("contested")
    return f


def name_of(p, n):
    ident = p["maps"]["SubnetIdentitiesV3"].get(n)
    if isinstance(ident, dict):
        return to_text(ident.get("subnet_name"))
    return None


def norm_name(s):
    return "".join(re.findall(r"[a-z0-9]+", (s or "").lower()))


# ---------- history from the archive ----------

def history_keys(si, nets):
    keys = {}
    for n in nets:
        keys[skey("SubtensorModule", "SubnetTAO", n)] = ("tao", n)
        keys[skey("SubtensorModule", "SubnetAlphaIn", n)] = ("alpha", n)
        keys[skey("Swap", "SwapBalancer", n, "t64")] = ("quote", n)
        keys[skey("SubtensorModule", "SubnetExcessTao", n)] = ("excess", n)
    keys[skey("Timestamp", "Now")] = ("ts", None)
    return keys


def read_history(si, nets, blocks):
    cache = {}
    cf = CACHE / "history.json" if CACHE else None
    if cf and cf.exists():
        cache = {int(k): v for k, v in json.loads(cf.read_text()).items()}
    keys = history_keys(si, nets)
    kl = list(keys)
    need = [b for b in blocks if b not in cache]
    log("history blocks", len(blocks), "to read", len(need))
    for i in range(0, len(need), 8):
        part = need[i : i + 8]
        hs = arch([("chain_getBlockHash", [b]) for b in part])
        res = arch([("state_queryStorageAt", [kl, h]) for h in hs])
        for b, r in zip(part, res):
            row = {}
            for k, v in r[0]["changes"]:
                kind, n = keys.get(k, (None, None))
                if kind and v is not None:
                    row[f"{kind}|{n}"] = le(v)
            cache[b] = row
        log("history", i + len(part), "/", len(need))
        if cf:
            cf.write_text(json.dumps(cache))
    out = {}
    for b in blocks:
        row = cache[b]
        pt = {"ts": row.get("ts|None"), "nets": {}}
        for n in nets:
            y = row.get(f"tao|{n}")
            x = row.get(f"alpha|{n}")
            q = row.get(f"quote|{n}")
            if not y or not x:
                continue
            w2 = (q / 1e18) if q else 0.5
            w1 = 1 - w2
            pt["nets"][n] = {"price": w1 / w2 * y / x, "tao": y / 1e9, "excess": row.get(f"excess|{n}") or 0,
                             "fallback": q is None}
        out[b] = pt
    return out


def flow_window(si, nets, a, b, tax_bps):
    """Net flow % of pool, two reads (issue #18): dTAO - dCumEmission + tax + dShortLift, over TAO(a).
    Tax by the two-end form; the doc prefers an hourly trapezoid over 30 days."""
    items = [("SubtensorModule", "SubnetTAO"), ("SubtensorModule", "SubnetCumulativeTaoEmission"),
             ("Lending", "ShortLiftTotal")]
    keys = {skey(pl, it, n): (it, n) for n in nets for pl, it in items}
    kl = list(keys)
    hs = arch([("chain_getBlockHash", [a]), ("chain_getBlockHash", [b])])
    vals = []
    for h in hs:
        r = arch([("state_queryStorageAt", [kl, h])])[0][0]["changes"]
        vals.append({keys[k]: le(v) or 0 for k, v in r if k in keys})
    f = 1 - (1 - tax_bps / 10_000) ** (1 / 2_628_000)
    out = {}
    for n in nets:
        t0, t1 = vals[0].get(("SubnetTAO", n), 0), vals[1].get(("SubnetTAO", n), 0)
        if not t0:
            continue
        de = vals[1].get(("SubnetCumulativeTaoEmission", n), 0) - vals[0].get(("SubnetCumulativeTaoEmission", n), 0)
        dl = vals[1].get(("ShortLiftTotal", n), 0) - vals[0].get(("ShortLiftTotal", n), 0)
        tax = f * (b - a) * (t0 + t1) / 2
        out[n] = (t1 - t0 - de + tax + dl) / t0 * 100
    return out


# ---------- parameter watch ----------

WATCH = [
    ("Lending", "ShortParamsStore", "short lending parameters"),
    ("Lending", "LongParamsStore", "long lending parameters"),
    ("Lending", "IsShortingEnabled", "shorting switch"),
    ("Lending", "IsLongingEnabled", "plain long switch"),
    ("Lending", "IsBuyLongingEnabled", "buying long switch"),
    ("SubtensorModule", "FlowGateEnabled", "flow gate switch"),
    ("SubtensorModule", "EmissionBarRank", "flow cut rank"),
    ("SubtensorModule", "FlowGateTemperature", "flow temperature"),
    ("SubtensorModule", "FlowDecayRate", "flow decay"),
    ("SubtensorModule", "FlowMaturityRate", "flow maturity"),
    ("SubtensorModule", "FlowBurnBonusBps", "flow burn bonus"),
    ("SubtensorModule", "FlowLockBonusBps", "flow lock bonus"),
    ("SubtensorModule", "PoolLiquidityTaxBps", "pool tax rate"),
]
FIELD_LABEL = {"max_short_share_bps": "short cap", "max_long_share_bps": "long cap"}


_PCACHE = {}


def param_raw(keys, b):
    cf = CACHE / "params.json" if CACHE else None
    if cf and not _PCACHE and cf.exists():
        _PCACHE.update(json.loads(cf.read_text()))
    ck = f"{b}|{','.join(keys)}"
    if ck not in _PCACHE:
        h = arch([("chain_getBlockHash", [b])])[0]
        r = arch([("state_queryStorageAt", [keys, h])])[0][0]["changes"]
        d = {k: v for k, v in r}
        _PCACHE[ck] = [d.get(k) for k in keys]
        if cf:
            cf.write_text(json.dumps(_PCACHE))
    return _PCACHE[ck], None


def block_time(b):
    h = arch([("chain_getBlockHash", [b])])[0]
    key = skey("Timestamp", "Now")
    v = arch([("state_getStorage", [key, h])])[0]
    return datetime.fromtimestamp(le(v) / 1000, tz=timezone.utc)


def watch_params(si_arch, head):
    keys = [skey(pl, it) for pl, it, _ in WATCH]
    now, _ = param_raw(keys, head)
    d1, _ = param_raw(keys, head - DAY)
    d7, _ = param_raw(keys, head - 7 * DAY)
    found = []
    for i, (pl, it, label) in enumerate(WATCH):
        if now[i] != d1[i]:
            lo, recent = head - DAY, True
        elif now[i] != d7[i]:
            lo, recent = head - 7 * DAY, False
        else:
            continue
        hi = head
        while hi - lo > 1:  # last block whose value differs from now
            mid = (lo + hi) // 2
            v, _ = param_raw([keys[i]], mid)
            if v[0] == now[i]:
                hi = mid
            else:
                lo = mid
        h_new = arch([("chain_getBlockHash", [hi])])[0]
        h_old = arch([("chain_getBlockHash", [lo])])[0]
        try:
            old = si_arch.query(pl, it, block_hash=h_old).value
            new = si_arch.query(pl, it, block_hash=h_new).value
        except Exception as e:  # noqa: BLE001  item absent before this block: not a parameter change
            log("watch: skip", it, "at", hi, str(e)[:80])
            continue
        log("watch:", it, "changed at", hi, old, "->", new)
        if old == new:
            continue
        found.append({"item": it, "label": label, "block": hi, "time": block_time(hi), "old": old, "new": new,
                      "recent": recent})
    out = []
    for f in found:
        when = f"{f['time']:%Y-%m-%d %H:%M} UTC, block {f['block']:,}"
        if isinstance(f["old"], dict) and isinstance(f["new"], dict):
            for k in f["new"]:
                if f["old"].get(k) != f["new"][k]:
                    lab = FIELD_LABEL.get(k, k)
                    out.append((f, f"{lab} ({k}) changed on {when}", str(f["old"].get(k)), str(f["new"][k])))
        else:
            ov, nv = f["old"], f["new"]
            if it_is_fixed(f["item"]):
                ov, nv = fixed_text(ov), fixed_text(nv)
            out.append((f, f"{f['label']} ({f['item']}) changed on {when}", str(ov), str(nv)))
    return out


def it_is_fixed(item):
    return item == "FlowGateTemperature"


def fixed_text(v):
    bits = v["bits"] if isinstance(v, dict) else v
    return f"{bits / 2**64:g}" if bits is not None else "unset"


# ---------- TaoStats revenue ----------

def taostats(path, params):
    cf = None
    if CACHE:
        cf = CACHE / ("ts_" + re.sub(r"[^a-z0-9]+", "_", (path + json.dumps(params, sort_keys=True)).lower()) + ".json")
        if cf.exists():
            return json.loads(cf.read_text())
    if STATS["taostats_calls"] >= TAOSTATS_CAP:
        raise RuntimeError("TaoStats call cap reached")
    key = os.environ.get("TAOSTATS_API_KEY")
    if not key:
        raise RuntimeError("TAOSTATS_API_KEY not set")
    url = TAOSTATS + path + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"Authorization": key, "Accept": "application/json",
                                               "User-Agent": "prototype-capture/0.1"})
    STATS["taostats_calls"] += 1
    with urllib.request.urlopen(req, timeout=60) as r:
        data = json.load(r)
    if cf:
        cf.write_text(json.dumps(data))
    time.sleep(5)
    return data


def revenue_30d(now_ts):
    """TAO paid for gamma by target subnet, summed over UTC-day rows of the last 30 days."""
    start = int(now_ts.timestamp()) - 30 * 86400
    rows, page = [], 1
    while True:
        d = taostats("/v1/gamma/subnets/history", {"timestamp_start": start, "limit": 200, "page": page})
        rows += d.get("data", [])
        pg = d.get("pagination") or {}
        if not pg.get("next_page") or page >= 6:
            break
        page += 1
    rev = {}
    for r in rows:
        rev[r["netuid"]] = rev.get(r["netuid"], 0) + int(r.get("tao_spent_on_gamma") or 0)
    days = sorted({r["timestamp"][:10] for r in rows})
    return {n: v / 1e9 for n, v in rev.items()}, rows, days


# ---------- main ----------

def main():
    t0 = time.time()
    if CACHE:
        CACHE.mkdir(parents=True, exist_ok=True)
    state_file = CACHE / "state.pkl" if CACHE else None
    if state_file and os.environ.get("CAPTURE_REUSE") and state_file.exists():
        (head, h, spec, p, ts_raw, gate, markets, prev, gate_prev, hist, params, rev, rev_rows, rev_days, rev_err, daily_blocks, hourly_blocks, grid) = pickle.loads(state_file.read_bytes())
        nets = p["nets"]
        now_ts = datetime.fromtimestamp(ts_raw / 1000, tz=timezone.utc)
        si_arch = None
        log("reusing saved reads at block", head)
    else:
        si = make_si(HEAD_URL)
        h = si.get_chain_finalised_head()
        head = si.get_block_number(h)
        spec = rpc(HEAD_URL, [("state_getRuntimeVersion", [h])])[0]["specVersion"]
        p = read_pass(si, HEAD_URL, h)
        nets = p["nets"]
        ts_raw = si.query("Timestamp", "Now", block_hash=h).value
        now_ts = datetime.fromtimestamp(ts_raw / 1000, tz=timezone.utc)
        log("head", head, "spec", spec, "subnets", len(nets), now_ts.isoformat())

        gate = decode_gate_info(state_call(HEAD_URL, "SubnetInfoRuntimeApi_get_all_emission_gate_info", ["0x"], h)[0])
        markets = dict(zip(nets, (decode_market(r) for r in state_call(
            HEAD_URL, "LendingRuntimeApi_market_v2", ["0x" + struct.pack("<H", n).hex() for n in nets], h))))
        log("head reads done", round(time.time() - t0), "s")

        # previous pass, 24 h back, on the archive
        si_arch = make_si(ARCH_URLS[0])
        h_prev = arch([("chain_getBlockHash", [head - DAY])])[0]
        prev = read_pass(si_arch, ARCH_URLS[0], h_prev, full=False)
        try:
            gate_prev = decode_gate_info(arch([("state_call", ["SubnetInfoRuntimeApi_get_all_emission_gate_info", "0x",
                                                                h_prev])])[0])
        except Exception as e:  # noqa: BLE001
            log("prev gate view failed", str(e)[:120])
            gate_prev = None
        log("previous pass done", round(time.time() - t0), "s")

        # history
        # hourly grid on block numbers, so a rerun within the hour reuses the cache
        grid = head - head % HOUR
        daily_blocks = [grid - k * DAY for k in range(89, -1, -1)]
        hourly_blocks = [grid - k * HOUR for k in range(167, -1, -1)]
        hist = read_history(si_arch, nets, sorted(set(daily_blocks + hourly_blocks)))
        log("history done", round(time.time() - t0), "s")

        params = watch_params(si_arch, head)
        log("parameter watch done", round(time.time() - t0), "s", len(params))

        try:
            rev, rev_rows, rev_days = revenue_30d(now_ts)
            rev_err = None
        except Exception as e:  # noqa: BLE001
            rev, rev_rows, rev_days, rev_err = None, [], [], str(e)[:200]
            log("revenue failed", rev_err)
        if state_file:
            state_file.write_bytes(pickle.dumps((head, h, spec, p, ts_raw, gate, markets, prev, gate_prev, hist, params, rev, rev_rows, rev_days, rev_err, daily_blocks, hourly_blocks, grid)))

    M, V = p["maps"], p["vals"]
    unlock_rate = V["UnlockRate"] or 934_866
    refund_block = V["TaoInRefundDeploymentBlock"] or 0
    default_fee = V.get("DefaultFeeRateStore") or 33
    short_bps = (V["ShortParamsStore"] or {}).get("max_short_share_bps")
    long_bps = (V["LongParamsStore"] or {}).get("max_long_share_bps")
    short_kind = str(V.get("ShortFunding") or "Lift")

    # locks per subnet
    perm, dec = {}, {}
    for (n, _hk), v in (M["HotkeyLock"] or {}).items():
        perm[n] = perm.get(n, 0) + int(v["locked_mass"])
    for (n, _hk), v in (M["DecayingHotkeyLock"] or {}).items():
        dt = max(0, head - int(v["last_update"]))
        dec[n] = dec.get(n, 0) + int(v["locked_mass"]) * math.exp(-dt / unlock_rate)
    # short positions per subnet (no account kept)
    pos_l, pos_q = {}, {}
    for (n, _ck), v in (M["Positions"] or {}).items():
        pos_l[n] = pos_l.get(n, 0) + int(v["lifted_tao"])
        pos_q[n] = pos_q.get(n, 0) + int(v["q"])

    prune, immune = prune_ranks(p, head)
    prune_prev, _ = prune_ranks(prev, head - DAY)

    b7, b30 = grid - 7 * DAY, grid - 30 * DAY
    blocks_24h = [b for b in hourly_blocks if b > grid - DAY]

    # first hourly pass whose 7d window starts after the counter
    open7 = datetime.fromtimestamp(math.ceil((FLOW_COUNTER_START_TS.timestamp() + 7 * 86400) / 3600) * 3600,
                                   tz=timezone.utc)
    open30 = datetime.fromtimestamp(FLOW_COUNTER_START_TS.timestamp() + 30 * 86400, tz=timezone.utc)
    flow_blank7 = head - 7 * DAY < FLOW_COUNTER_START
    flow_blank30 = head - 30 * DAY < FLOW_COUNTER_START
    tax_bps = V["PoolLiquidityTaxBps"] or 0
    flow7 = {} if flow_blank7 else flow_window(si_arch, nets, head - 7 * DAY, head, tax_bps)
    flow30 = {} if flow_blank30 else flow_window(si_arch, nets, head - 30 * DAY, head, tax_bps)

    subnets = []
    ch7s = []
    fallbacks = 0
    for n in nets:
        y = M["SubnetTAO"][n]
        x = M["SubnetAlphaIn"].get(n, 0)
        q = M["SwapBalancer"].get(n)
        w2 = (q["quote"] if isinstance(q, dict) else q) / 1e18 if q else 0.5
        w1 = 1 - w2
        price = w1 / w2 * y / x if x else None
        reg = M["NetworkRegisteredAt"].get(n, 0)
        w = weights(p, n) or {k: 0.0 for k in ["burn", "recycle", "owner", "validator", "miner", "gamma",
                                                "minerBurned"]}
        cols = {}
        cols["poolTao"] = fig(y / 1e9, nd=2)
        cols["price"] = fig(sig(price))

        # price history, only blocks at or after this subnet's registration
        def hp(b):
            pt = hist.get(b, {}).get("nets", {}).get(n)
            return pt["price"] if pt and b >= reg else None

        reg_day = datetime.fromtimestamp(now_ts.timestamp() - (head - reg) * 12, tz=timezone.utc)
        reg_note = f"registered {reg_day:%Y-%m-%d}, after the window start"
        p7, p30 = hp(b7), hp(b30)
        ch7 = (price / p7 - 1) * 100 if p7 and price else None
        ch30 = (price / p30 - 1) * 100 if p30 and price else None
        cols["ch7"] = fig(ch7, nd=2) if ch7 is not None else fig(None, "blank", reg_note)
        cols["ch30"] = fig(ch30, nd=2) if ch30 is not None else fig(None, "blank", reg_note)
        if ch7 is not None:
            ch7s.append(ch7)
        dprices = [hp(b) for b in daily_blocks if hp(b)]
        peak = max(dprices + [price]) if price else None
        cols["dd90"] = fig((price / peak - 1) * 100, nd=2) if peak else fig(None, "blank")
        for col, blank, when, fl in (("flow7", flow_blank7, f"{open7:%Y-%m-%d %H:%M} UTC", flow7),
                                     ("flow30", flow_blank30, f"{open30:%Y-%m-%d}", flow30)):
            if blank:
                cols[col] = fig(None, "blank", f"window opens {when}")
            elif fl.get(n) is None or reg > head - (7 if col == "flow7" else 30) * DAY:
                cols[col] = fig(None, "blank", reg_note)
            else:
                cols[col] = fig(fl[n], nd=2)
        g = gate.get(n)
        if g and g["flow_rank"] > 0:
            cols["flowRank"] = fig(g["flow_rank"])
        else:
            off = M["SubnetEmissionEnabled"].get(n, True) is False
            cols["flowRank"] = fig(None, "blank", "not ranked: emission off" if off
                                   else "not ranked: outside the emission set")
        if rev is None:
            cols["rev30"] = fig(None, "blank", "TaoStats gamma unavailable")
        else:
            cols["rev30"] = fig(rev.get(n, 0.0), nd=3)
        E = M["SubnetAlphaOutEmission"].get(n, 0)
        own_locked = M["OwnerCutAutoLockEnabled"].get(n, False)
        liquid = w["miner"] * (1 - w["minerBurned"]) + w["validator"] + w["gamma"] + (0 if own_locked else w["owner"])
        cols["sellSupplyPct"] = fig(E * DAY * liquid * price / y * 100 if price and y else None, nd=3)
        ex = [hist[b]["nets"][n]["excess"] for b in blocks_24h if n in hist.get(b, {}).get("nets", {})]
        cols["chainBuysPct"] = fig(statistics.mean(ex) * DAY / y * 100 if ex and y else None, nd=3)
        if g:
            cols["gateMult"] = fig(g["price_gate_mult"] * g["flow_gate_mult"], nd=4)
        else:
            cols["gateMult"] = fig(None, "blank", "not in the emission set")
        cols["pruneRank"] = fig(prune.get(n)) if not immune[n] else fig(None, "ok", "immune")
        # liquidation ratio
        pend = sum(M[i].get(n, 0) for i in ["PendingServerEmission", "PendingValidatorEmission",
                                              "PendingRootAlphaDivs", "PendingOwnerCut", "PendingGammaEmission"])
        ao = M["SubnetAlphaOut"].get(n, 0)
        ab = M["AlphaBurned"].get(n, 0)
        qn = pos_q.get(n, 0)
        debt = qn * price * x / (x - qn) if qn and price and x > qn else 0
        pot = y + pos_l.get(n, 0) + debt + M["LongLiftTotal"].get(n, 0)
        N = ao - ab - pend + (x if reg > refund_block else 0)
        cols["liqRatio"] = fig(pot / N / price if N > 0 and price else None, nd=4)
        circ = ao - M["SubnetProtocolAlpha"].get(n, 0) - ab
        locked = perm.get(n, 0) + dec.get(n, 0)
        cols["lockedPct"] = fig(locked / circ * 100 if circ > 0 else None, nd=2)
        cols["unlock30Pct"] = fig(dec.get(n, 0) * (1 - math.exp(-30 * DAY / unlock_rate)) / circ * 100
                                  if circ > 0 else None, nd=3)
        mk = markets.get(n)
        if mk and short_bps:
            s = short_bps / 10_000
            k = 2 if "lift" in short_kind.lower() else 1
            total = s * mk["pool_tao"] - k * mk["cap_room"] * (1 + s)
            cols["shortCapUsedPct"] = fig(max(0.0, min(100.0, total / (s * mk["pool_tao"]) * 100)), nd=2)
        else:
            cols["shortCapUsedPct"] = fig(None, "blank", "no lending market")
        if mk and long_bps:
            s = long_bps / 10_000
            total = s * mk["pool_tao"] - mk["long_cap_room"] * (1 + s)
            cols["longCapUsedPct"] = fig(max(0.0, min(100.0, total / (s * mk["pool_tao"]) * 100)), nd=2)
        else:
            cols["longCapUsedPct"] = fig(None, "blank", "no lending market")
        cols["openShortsPct"] = fig((M["ShortLiftTotal"].get(n, 0) + M["ShortProceedsTotal"].get(n, 0)) / y * 100,
                                    nd=3)

        r = 0
        fr = M["FeeRate"].get(n)
        r = (fr if fr is not None else default_fee) / 65535
        depth = {"buyTao": round(y * ((1.005) ** w1 - 1) / (1 - r) / 1e9, 3),
                 "sellTao": round(y * (1 - 0.995 ** w1) / 1e9, 3)}

        daily, hourly = [], []
        for b in daily_blocks:
            pt = hist[b]["nets"].get(n)
            if pt and b >= reg:
                daily.append({"t": iso(hist[b]["ts"]), "price": sig(pt["price"]), "poolTao": round(pt["tao"], 2)})
                fallbacks += pt["fallback"]
        for b in hourly_blocks:
            pt = hist[b]["nets"].get(n)
            if pt and b >= reg:
                hourly.append({"t": iso(hist[b]["ts"]), "price": sig(pt["price"]), "poolTao": round(pt["tao"], 2)})

        subnets.append({
            "netuid": n,
            "name": name_of(p, n) or f"Subnet {n}",
            "symbol": to_text(M["TokenSymbol"].get(n)),
            "registeredAt": reg,
            "ageDays": round((head - reg) / DAY, 1),
            "cols": cols,
            "flags": flags_of(p, n, head),
            "depth": depth,
            "shares": {k: round(w[k], 4) for k in ["owner", "validator", "miner", "burn", "recycle", "gamma",
                                                   "minerBurned"]},
            "history": {"daily": daily, "hourly": hourly},
            "prev24h": prev24h(prev, gate_prev, prune_prev, n, head - DAY, reg),
        })

    med7 = statistics.median(ch7s) if ch7s else None
    for s in subnets:
        c = s["cols"]
        c["vsMed7"] = fig(c["ch7"]["v"] - med7, nd=2) if c["ch7"]["v"] is not None and med7 is not None \
            else fig(None, "blank", c["ch7"].get("note"))
        order_keys = ["poolTao", "price", "ch7", "ch30", "vsMed7", "dd90", "flow7", "flow30", "flowRank", "rev30",
                      "sellSupplyPct", "chainBuysPct", "gateMult", "pruneRank", "immune", "liqRatio", "lockedPct",
                      "unlock30Pct", "shortCapUsedPct", "longCapUsedPct", "openShortsPct"]
        c["immune"] = immune[s["netuid"]]
        s["cols"] = {k: c[k] for k in order_keys}

    # change list against the pass 24 h back
    changes = []
    prev_nets = set(prev["nets"])
    for s in subnets:
        n = s["netuid"]
        if n not in prev_nets or prev["maps"]["NetworkRegisteredAt"].get(n) != s["registeredAt"]:
            changes.append({"netuid": n, "kind": "registered", "detail": f"registered at block {s['registeredAt']:,}"})
            continue
        old_flags = set(flags_of(prev, n, head - DAY))
        for f in s["flags"]:
            if f not in old_flags:
                changes.append({"netuid": n, "kind": "flagSet", "detail": f})
        for f in sorted(old_flags - set(s["flags"])):
            changes.append({"netuid": n, "kind": "flagCleared", "detail": f})
        ow_old = (weights(prev, n) or {}).get("owner")
        ow_new = s["shares"]["owner"]
        if ow_old is not None and ow_new - ow_old >= 0.005:
            changes.append({"netuid": n, "kind": "ownerShareRose", "detail": "owner share rose",
                            "old": f"{ow_old * 100:.1f}%", "new": f"{ow_new * 100:.1f}%"})
        if prev["owner_tag"].get(n) != p["owner_tag"].get(n):
            changes.append({"netuid": n, "kind": "ownerChanged", "detail": "subnet owner changed"})
        on, nn = name_of(prev, n), name_of(p, n)
        if on and nn and norm_name(on) != norm_name(nn):
            changes.append({"netuid": n, "kind": "renamed", "detail": "renamed", "old": on, "new": nn})
    recent = [x for x in params if x[0]["recent"]]
    chosen = recent if recent else sorted(params, key=lambda x: -x[0]["block"])[:1]
    for f, detail, old, new in chosen:
        changes.append({"netuid": None, "kind": "parameterChanged", "detail": detail, "old": old, "new": new})

    tao_usd = V["TaoUsdPrice"]
    strip = {
        "subnetCount": len(nets),
        "subnetLimit": V["SubnetLimit"],
        "flowGateOn": bool(V["FlowGateEnabled"]),
        "priceGateOn": bool(V["PriceGateEnabled"]),
        "median7dPct": fig(med7, nd=2),
        "taoUsd": fig(tao_usd["accepted"] / 1e9, nd=2) if tao_usd else fig(None, "blank", "oracle unset"),
        "shortCapBps": short_bps,
        "longCapBps": long_bps,
        "shortingOn": bool(V["IsShortingEnabled"]),
        "plainLongsOn": bool(V["IsLongingEnabled"]),
        "buyLongsOn": bool(V["IsBuyLongingEnabled"]),
        "unreviewedCount": 0,
    }

    injected = inject(subnets, head, spec)
    strip["unreviewedCount"] = sum(1 for s in subnets for f in s["cols"].values()
                                   if isinstance(f, dict) and f.get("s") == "unreviewed")

    out = {"block": head, "time": iso(ts_raw), "spec": spec, "reviewedSpec": spec - 1, "strip": strip,
           "subnets": subnets, "changes": changes, "injected": injected}
    validate(out)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, separators=(",", ":")))

    report = {
        "seconds": round(time.time() - t0),
        **STATS,
        "subnets": len(subnets),
        "bytes": OUT.stat().st_size,
        "history_fallback_points": fallbacks,
        "revenue_error": rev_err,
        "revenue_days": [rev_days[0], rev_days[-1], len(rev_days)] if rev_days else None,
        "revenue_top": sorted(((n, round(v, 2)) for n, v in (rev or {}).items()), key=lambda x: -x[1])[:10],
        "revenue_total": round(sum((rev or {}).values()), 2),
        "params": [(d, o, nw) for _, d, o, nw in params],
        "changes": len(changes),
        "flag_counts": {f: sum(f in s["flags"] for s in subnets) for f in
                        ["ownerShareHigh", "gammaDiverted", "emissionBurnHigh", "emissionOff", "registrationOff",
                         "transfersOff", "nullConsensus", "newSubnet", "contested"]},
        "contested": [s["netuid"] for s in subnets if "contested" in s["flags"]],
        "emissionBurnHigh": [s["netuid"] for s in subnets if "emissionBurnHigh" in s["flags"]],
    }
    print(json.dumps(report, indent=1, default=str))


def prev24h(prev, gate_prev, prune_prev, n, block, reg):
    """The same subnet at the pass about 7,200 blocks back. Null where that block cannot give it."""
    nul = {"flowRank": None, "gateMult": None, "openShortsPct": None, "pruneRank": None, "price": None, "flags": []}
    if n not in prev["nets"] or prev["maps"]["NetworkRegisteredAt"].get(n) != reg:
        return nul  # not registered then, or another subnet held the netuid
    g = (gate_prev or {}).get(n)
    y = prev["maps"]["SubnetTAO"].get(n, 0)
    lift = prev["maps"]["ShortLiftTotal"].get(n, 0) + prev["maps"]["ShortProceedsTotal"].get(n, 0)
    pr = spot_price(prev, n)
    return {
        "flowRank": g["flow_rank"] if g and g["flow_rank"] > 0 else None,
        "gateMult": round(g["price_gate_mult"] * g["flow_gate_mult"], 4) if g else None,
        "openShortsPct": round(lift / y * 100, 3) if y else None,
        "pruneRank": prune_prev.get(n),
        "price": sig(pr) if pr else None,
        "flags": flags_of(prev, n, block),
    }


def iso(ms):
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


INJECT_PLAN = [
    ("stale", ["price", "poolTao", "liqRatio"]),
    ("mismatch", ["poolTao", "lockedPct", "openShortsPct"]),
    ("unreviewed", ["gateMult", "flowRank", "shortCapUsedPct", "sellSupplyPct"]),
    ("break", ["ch30", "ch7", "ch30"]),
    ("blank", ["rev30", "unlock30Pct"]),
]


def inject(subnets, head, spec):
    rng = random.Random(head)
    pool = [s for s in subnets if s["cols"]["ch30"]["v"] is not None and s["cols"]["flowRank"]["v"] is not None
            and s["cols"]["shortCapUsedPct"]["v"] is not None]
    picks = rng.sample(pool, sum(len(c) for _, c in INJECT_PLAN))
    out = []
    i = 0
    for status, cols in INJECT_PLAN:
        for col in cols:
            s = picks[i]
            i += 1
            f = s["cols"][col]
            v = f["v"]
            if status == "stale":
                note = f"last read at block {head - 3 * HOUR:,}, 3 passes ago"
            elif status == "mismatch":
                other = v * (1 + rng.choice([-1, 1]) * rng.uniform(0.02, 0.08))
                note = f"TaoStats has {other:.4g} at the same block"
            elif status == "unreviewed":
                note = f"source changed at spec {spec}; reviewed spec {spec - 1}"
            elif status == "break":
                note = "window crosses the upgrade to spec 600 at block 9,751,811, where the reading changed meaning"
            else:
                note = "no chain endpoint answered for this figure"
                v = None
            s["cols"][col] = {"v": v, "s": status, "note": note, "injected": True}
            out.append(f"netuid {s['netuid']} {col}: {status}")
    return out


SS58 = re.compile(r"\b5[1-9A-HJ-NP-Za-km-z]{47}\b")
STATUSES = {"blank", "stale", "mismatch", "unreviewed", "break", "ok"}
FLAGS = {"ownerShareHigh", "gammaDiverted", "emissionBurnHigh", "emissionOff", "registrationOff", "transfersOff",
         "nullConsensus", "newSubnet", "contested"}


def validate(out):
    for s in out["subnets"]:
        assert s["netuid"] != 0
        assert len(s["cols"]) == 21, (s["netuid"], len(s["cols"]))
        for k, f in s["cols"].items():
            if k == "immune":
                assert isinstance(f, bool)
                continue
            assert f["s"] in STATUSES, (k, f)
            assert set(f) <= {"v", "s", "note", "injected"}, f
            if f["s"] == "blank":
                assert f["v"] is None, (s["netuid"], k, f)
        assert set(s["flags"]) <= FLAGS
        assert set(s["prev24h"]) == {"flowRank", "gateMult", "openShortsPct", "pruneRank", "price", "flags"}
        assert set(s["prev24h"]["flags"]) <= FLAGS
    counts = {}
    for line in out["injected"]:
        st = line.rsplit(" ", 1)[1]
        counts[st] = counts.get(st, 0) + 1
    assert counts == {"stale": 3, "mismatch": 3, "unreviewed": 4, "break": 3, "blank": 2}, counts
    assert out["strip"]["unreviewedCount"] == 4
    text = json.dumps(out)
    assert not SS58.search(text), "address-like string in output"


if __name__ == "__main__":
    main()
