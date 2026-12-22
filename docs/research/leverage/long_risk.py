"""Per open buying long at one block: size against the pool, how far the price can fall before its locked
alpha no longer sells for L (the holder can no longer close without free TAO), and how long its collateral
pays the 18% interest. Pool moves are taken along the pool's own curve (others selling). Usage: long_risk.py B"""
import json
import statistics
import sys

from chain import ONF, qmap, rpc, si_for
from series import read_block

B = int(sys.argv[1])
si = si_for(ONF)
h = rpc(ONF, "chain_getBlockHash", [B])
row = read_block(ONF, si, B)
rows = []
for (n, _), v in qmap(si, "Lending", "BuyLongPositions", h).items():
    s = row["subnets"][str(n)]
    y, x, wq = s["SubnetTAO"], s["SubnetAlphaIn"], s["SwapBalancer"] / 1e18
    wb = 1 - wq
    L, A = v["lifted_tao"], v["collateral"]

    def sale(yy, xx):  # TAO a fee-free sale of A pays on pool (yy, xx)
        return yy * (1 - (xx / (xx + A)) ** (wb / wq))

    def pool_at(r):  # pool after others move the price by factor r along the curve x^wb y^wq = k
        return y * r ** wb, x * r ** (-wq)

    lo, hi = 1e-6, 1.0
    if sale(y, x) < L:
        drop = 0.0
    else:
        for _ in range(100):
            mid = (lo + hi) / 2
            if sale(*pool_at(mid)) >= L:
                hi = mid
            else:
                lo = mid
        drop = 100 * (1 - hi)
    rows.append({"netuid": n, "lift_pct_pool": 100 * L / y, "sale_over_L": sale(y, x) / L,
                 "price_drop_to_uncloseable_pct": drop, "interest_runway_years": sale(y, x) / (0.18 * L),
                 "age_days": (B - v["opened_at"]) / 7200})
json.dump({"block": B, "rows": rows}, open(f"long_risk_{B}.json", "w"), indent=1)
for k in ["lift_pct_pool", "sale_over_L", "price_drop_to_uncloseable_pct", "interest_runway_years", "age_days"]:
    vals = [r[k] for r in rows]
    print(k, "min %.2f median %.2f max %.2f" % (min(vals), statistics.median(vals), max(vals)))
