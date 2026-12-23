"""Candidate owner figures for every subnet from owners_<block>.json. Writes figures_<block>.json.

- owner_locked_share: locked / owner alpha on its own subnet.
- owner_free_pool: alpha the owner can unstake now, as a share of the pool's alpha reserve.
- exit_impact: price change if the owner sold all free alpha now, p'/p - 1 = (x / (x + A))^(1 + wb/wq) - 1.
- unlock_7d, unlock_30d: alpha a decaying lock frees in 7 and 30 days, 1 - exp(-t / UnlockRate) of it.
"""
import glob
import json
import math
import sys

p = sys.argv[1] if len(sys.argv) > 1 else sorted(glob.glob("owners_*.json"))[-1]
d = json.load(open(p))
ur = d["unlock_rate"]
out = []
for s in d["subnets"]:
    x, A = s["alpha_in"], s["owner_available"]
    wq = (s["quote_weight"] or 5e17) / 1e18
    decaying = 0 if s["owner_perpetual"] else s["owner_locked"]
    out.append({
        "netuid": s["netuid"], "auto_lock": s["auto_lock"], "owner_share": s["owner_share"],
        "owner_total": s["owner_total"], "owner_locked": s["owner_locked"], "perpetual": s["owner_perpetual"],
        "owner_locked_share": s["owner_locked"] / s["owner_total"] if s["owner_total"] else None,
        "owner_hold_pool": s["owner_total"] / x if x else None,
        "owner_free_pool": A / x if x else None,
        "exit_impact": (x / (x + A)) ** (1 + (1 - wq) / wq) - 1 if x else None,
        "unlock_7d": decaying * (1 - math.exp(-50400 / ur)),
        "unlock_30d": decaying * (1 - math.exp(-216000 / ur)),
        "contested": s["king_is_owner"] is False,
    })
json.dump({"block": d["block"], "subnets": out}, open(p.replace("owners_", "figures_"), "w"), indent=1)
imp = sorted(o["exit_impact"] for o in out if o["exit_impact"] is not None)
print("exit impact median", imp[len(imp) // 2], "worse than -50%:", sum(i <= -0.5 for i in imp), "-25%:", sum(i <= -0.25 for i in imp))
print("auto-lock on but locked share < 50%:", [o["netuid"] for o in out if o["auto_lock"] and (o["owner_locked_share"] or 0) < 0.5])
