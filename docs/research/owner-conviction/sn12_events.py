"""SN12: find each block where the owner coldkey's nonce rose between A and B, and dump its
extrinsics and the events they caused. Accounts are written as tags. Writes sn12_events.json."""
import json
import sys

from chain import OTF, log, rpc, si_for
from owner import Reader, tag

N = 12
A, B = int(sys.argv[1]), int(sys.argv[2])
si = si_for(OTF)
r = Reader(si, OTF)
own = r.q("SubnetOwner", [N], r.hash(B))
cache = {}


def nonce(b):
    if b not in cache:
        raw = r.raw([("System", "Account", [own])], r.hash(b))[0]
        cache[b] = int.from_bytes(raw[:4], "little")
    return cache[b]


def first_block_with(n, lo, hi):
    """Smallest block in (lo, hi] whose state has nonce >= n."""
    while hi - lo > 1:
        mid = (lo + hi) // 2
        if nonce(mid) >= n:
            hi = mid
        else:
            lo = mid
    return hi


def scrub(v):
    if isinstance(v, str) and len(v) == 48 and v[0] == "5":
        return "acct:" + tag(v)
    if isinstance(v, str) and v.startswith("0x") and len(v) == 66:
        try:
            return "acct:" + tag(si.ss58_encode(v))
        except Exception:  # noqa: BLE001
            return v
    if isinstance(v, dict):
        return {k: scrub(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [scrub(x) for x in v]
    return v


n0, n1 = nonce(A), nonce(B)
log("nonce", n0, n1)
blocks = sorted({first_block_with(n, A, B) for n in range(n0 + 1, n1 + 1)})
out = []
for b in blocks:
    h = r.hash(b)
    blk = si.get_block(block_hash=h)
    evs = si.get_events(block_hash=h)
    for i, ex in enumerate(blk["extrinsics"]):
        v = ex.value
        if v.get("address") != own:
            continue
        mine = [scrub({"module": e.value["module_id"], "event": e.value["event_id"], "attrs": e.value["attributes"]})
                for e in evs if e.value.get("extrinsic_idx") == i]
        call = scrub(v["call"])
        if call["call_function"] == "submit_encrypted":
            call["call_args"] = "ciphertext omitted"
        rec = {"block": b, "idx": i, "nonce": v.get("nonce"), "call": call, "events": mine}
        out.append(rec)
        log(b, v["call"]["call_module"], v["call"]["call_function"])
json.dump(out, open("sn12_events.json", "w"), indent=1, default=str)
