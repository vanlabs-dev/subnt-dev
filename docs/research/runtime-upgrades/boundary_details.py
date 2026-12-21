"""For each boundary n (first block whose post-state has the new spec):
Timestamp.Now at n, System.LastRuntimeUpgrade at n-1, n, n+1, and whether
System.Events at n holds System.CodeUpdated (decoded with the old spec's
metadata, since block n executed under the old runtime).
Writes boundary_details.json. Usage: uv run python -I boundary_details.py
"""
import asyncio, json, os, sys, datetime
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from rpc import Rpc, ARCHIVES, storage_key
from bittensor._transport.codec import RuntimeCodec, strip_option_opaque_metadata

_codecs = {}


def codec(spec):
    if spec not in _codecs:
        d = json.load(open(os.path.join(HERE, "metadata", f"{spec}.json")))
        mb = strip_option_opaque_metadata(bytes.fromhex(d["hex"][2:]))
        _codecs[spec] = RuntimeCodec(mb, spec_version=spec, transaction_version=1)
    return _codecs[spec]


def lru(c, raw):
    if raw is None:
        return None
    e = c.storage_entry("System", "LastRuntimeUpgrade")
    return c.decode(e.value_type, bytes.fromhex(raw[2:]))


async def main():
    b = json.load(open(os.path.join(HERE, "boundaries.json")))
    rpc = Rpc(ARCHIVES)
    k_now, k_lru, k_ev = storage_key("Timestamp", "Now"), storage_key("System", "LastRuntimeUpgrade"), storage_key("System", "Events")
    out = []
    for x in b["bounds"]:
        n, old, new = x["first_block_new_state"], x["spec_before"], x["spec"]
        hs = {m: await rpc.block_hash(m) for m in (n - 1, n, n + 1)}
        ts = int.from_bytes(bytes.fromhex((await rpc.call("state_getStorage", [k_now, hs[n]]))[2:]), "little")
        l = {}
        for m in (n - 1, n, n + 1):
            raw = await rpc.call("state_getStorage", [k_lru, hs[m]])
            l[m] = lru(codec(new if m >= n + 1 else old), raw)
        evraw = await rpc.call("state_getStorage", [k_ev, hs[n]])
        c = codec(old)
        evs = c.decode(c.storage_entry("System", "Events").value_type, bytes.fromhex(evraw[2:]))
        names = []
        for e in evs:
            ev = e.get("event") if isinstance(e, dict) else e
            names.append(json.dumps(ev, default=str)[:80])
        code_updated = any("CodeUpdated" in s for s in names)
        row = {"spec_before": old, "spec": new, "block": n,
               "utc": datetime.datetime.fromtimestamp(ts / 1000, datetime.UTC).strftime("%Y-%m-%d %H:%M:%S"),
               "lru_prev": str(l[n - 1]), "lru_n": str(l[n]), "lru_next": str(l[n + 1]),
               "code_updated_in_n": code_updated}
        print(row, flush=True)
        out.append(row)
    json.dump(out, open(os.path.join(HERE, "boundary_details.json"), "w"), indent=1)
    print("calls", rpc.calls)
    await rpc.close()

asyncio.run(main())
