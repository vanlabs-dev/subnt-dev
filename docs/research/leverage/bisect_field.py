"""First block in (lo, hi] at which one field of a Lending value (or the runtime spec) differs from lo,
and the lending events of that block. Usage: bisect_field.py Item field lo hi  (Item 'spec' for the spec)"""
import json
import sys

from chain import ONF, qval, rpc, si_for

item, field, lo, hi = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
si = si_for(ONF)


def at(b):
    h = rpc(ONF, "chain_getBlockHash", [b])
    if item == "spec":
        return rpc(ONF, "state_getRuntimeVersion", [h])["specVersion"]
    v = qval(si, "Lending", item, h)
    return v[field] if field != "-" else v


base = at(lo)
assert at(hi) != base, "no change"
while hi - lo > 1:
    mid = (lo + hi) // 2
    if at(mid) == base:
        lo = mid
    else:
        hi = mid
h = rpc(ONF, "chain_getBlockHash", [hi])
ev = []
if item != "spec":
    for e in si.get_events(block_hash=h):
        v = e.value
        if v["module_id"] == "Lending":
            ev.append({"event": v["event_id"], "attrs": v["attributes"]})
print(json.dumps({"item": item, "field": field, "first_block": hi, "before": base, "after": at(hi), "events": ev}, default=str))
