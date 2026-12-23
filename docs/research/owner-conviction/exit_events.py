"""For each owner exit in exits.json (drop of 5% of the pool or more), find the block where the owner's alpha on
its subnet fell past half the drop, and list the owner's events in that block. Tells a sale from a transfer
to another coldkey, a move to another subnet, or lending collateral. Appends to exit_events.jsonl.
Accounts only as tags; whether the counterparty is the owner itself is kept as a flag."""
import json
import os
import sys
import time

from chain import ONF, OTF, log, si_for
from owner import Reader, tag

URL = {"otf": OTF, "onf": ONF}[sys.argv[1]] if len(sys.argv) > 1 else ONF
PART = int(sys.argv[2]) if len(sys.argv) > 2 else None  # 0 or 1: take every other exit
si = si_for(URL)
r = Reader(si, URL)
OUT = sys.argv[3] if len(sys.argv) > 3 else "exit_events.jsonl"
seen = set()
for p in ["exit_events.jsonl", "exit_events_b.jsonl"]:
    if os.path.exists(p):
        seen |= {(x["netuid"], x["block_after"]) for x in map(json.loads, open(p))}

def one(e):
    n, lo, hi = e["netuid"], e["block_before"], e["block_after"]
    if (n, hi) in seen:
        return
    own = r.q("SubnetOwner", [n], r.hash(hi))
    total = lambda b: r.availability(own, n, r.hash(b))[0]
    start = total(lo)
    target = start - e["drop_alpha"] / 2
    while hi - lo > 1:
        mid = (lo + hi) // 2
        if total(mid) > target:
            lo = mid
        else:
            hi = mid
    h = r.hash(hi)
    evs = []
    for ev in si.get_events(block_hash=h):
        v = ev.value
        attrs = v["attributes"]
        flat = json.dumps(attrs, default=str)
        if own not in flat:
            continue
        accts = []
        def walk(a):
            if isinstance(a, str) and len(a) == 48 and a.startswith("5"):
                accts.append("owner" if a == own else tag(a))
            elif isinstance(a, dict):
                [walk(x) for x in a.values()]
            elif isinstance(a, (list, tuple)):
                [walk(x) for x in a]
        walk(attrs)
        nums = [a for a in (attrs if isinstance(attrs, (list, tuple)) else attrs.values()) if isinstance(a, int)]
        evs.append({"module": v["module_id"], "event": v["event_id"], "accounts": accts, "numbers": nums})
    rec = {"netuid": n, "block_after": e["block_after"], "drop_pool_share": e["drop_pool_share"], "kind": e["kind"],
           "block": hi, "events": evs}
    with open(OUT, "a") as f:
        f.write(json.dumps(rec) + "\n")
    log(n, hi, sorted({x["event"] for x in evs}))


todo = [e for e in json.load(open("exits.json")) if e["drop_pool_share"] >= 0.05]
order = list(enumerate(todo))
if len(sys.argv) > 4 and sys.argv[4] == "reverse":  # a second reader can work the same half from the other end
    order.reverse()
for k, e in order:
    if PART is not None and k % 2 != PART:
        continue
    for t in range(6):
        try:
            one(e)
            break
        except Exception as ex:  # noqa: BLE001  archive rate limit: wait and retry this exit
            log("exit", e["netuid"], "retry", t, str(ex)[:100])
            time.sleep(60 * (t + 1))
            si = si_for(URL)  # a failed metadata load leaves the old client unusable
            r = Reader(si, URL)
