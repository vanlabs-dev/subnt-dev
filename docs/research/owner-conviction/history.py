"""Daily pass of every subnet from block A back D days (optionally from day START, on otf or onf, into OUT): owner, owner holdings and lock on its own subnet,
pool. Appends to history.jsonl (one line per day). Accounts only as tags."""
import json
import os
import sys
import time

from chain import ONF, OTF, log, qmap, si_for
from owner import DAY, Reader, tag

A, D = int(sys.argv[1]), int(sys.argv[2])
START = int(sys.argv[3]) if len(sys.argv) > 3 else 0
URL = {"otf": OTF, "onf": ONF}[sys.argv[4]] if len(sys.argv) > 4 else OTF
OUT = sys.argv[5] if len(sys.argv) > 5 else "history.jsonl"
si = si_for(URL)
r = Reader(si, URL)
done = set()
if os.path.exists(OUT):
    done = {json.loads(l)["block"] for l in open(OUT)}

def day(d):
    b = A - d * DAY
    if b in done:
        return
    h = r.hash(b)
    own = qmap(si, "SubtensorModule", "SubnetOwner", h)
    tao = qmap(si, "SubtensorModule", "SubnetTAO", h)
    ain = qmap(si, "SubtensorModule", "SubnetAlphaIn", h)
    reg = qmap(si, "SubtensorModule", "NetworkRegisteredAt", h)
    try:
        bal = qmap(si, "Swap", "SwapBalancer", h)
    except Exception:  # noqa: BLE001  pallet item absent at older specs
        bal = {}
    nets = sorted(n for n in tao if n != 0)
    owners = sorted({own[n] for n in nets if n in own})
    av = {}
    for i in range(0, len(owners), 40):
        part = r.availability_many(owners[i:i + 40], h, nets)
        if part is None:
            av = None
            break
        av.update(part)
    rows = {}
    for n in nets:
        o = own.get(n)
        t = av.get(o, {}).get(n) if av is not None else None
        rows[n] = {"owner": tag(o), "reg": reg.get(n), "tao": tao[n], "alpha_in": ain.get(n, 0),
                   "quote": (bal.get(n) or {}).get("quote"),
                   "owner_total": t[0] if t else None, "owner_locked": t[1] if t else None}
    with open(OUT, "a") as f:
        f.write(json.dumps({"block": b, "nets": rows}) + "\n")
    log(d, b, len(nets), "api" if av is not None else "no-api")


for d in range(START, D + 1):
    for t in range(6):
        try:
            day(d)
            break
        except Exception as e:  # noqa: BLE001  archive rate limit: wait and retry the day
            log("day", d, "retry", t, str(e)[:100])
            time.sleep(60 * (t + 1))
