"""Per open short at one block: how far the price can rise before buying back q costs more than custody
(C + P), when the holder's close is refused; and the rise at which the rate stretch starts
(q * price / (C + P) passes 1, spot used for the slow price). Pool moves along its own curve. Usage: short_risk.py B"""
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
for (n, _), v in qmap(si, "Lending", "Positions", h).items():
    s = row["subnets"][str(n)]
    y, x, wq = s["SubnetTAO"], s["SubnetAlphaIn"], s["SwapBalancer"] / 1e18
    wb = 1 - wq
    q, hold = v["q"], v["collateral"] + v["proceeds"]
    p = wb / wq * y / x

    def cost(r):  # buy-back cost of q after others move the price by factor r
        yy, xx = y * r ** wb, x * r ** (-wq)
        return float("inf") if q >= xx else yy * ((xx / (xx - q)) ** (wb / wq) - 1)

    lo, hi = 1.0, 1e6
    if cost(lo) > hold:
        rise = 0.0
    else:
        for _ in range(200):
            mid = (lo * hi) ** 0.5
            if cost(mid) <= hold:
                lo = mid
            else:
                hi = mid
        rise = 100 * (lo - 1)
    rows.append({"netuid": n, "q_value_pct_pool": 100 * q * p / y, "holdings_over_cost": hold / cost(1.0),
                 "price_rise_to_uncloseable_pct": rise, "price_rise_to_stretch_pct": 100 * (hold / (q * p) - 1)})
json.dump({"block": B, "rows": rows}, open(f"short_risk_{B}.json", "w"), indent=1)
for k in ["q_value_pct_pool", "holdings_over_cost", "price_rise_to_uncloseable_pct", "price_rise_to_stretch_pct"]:
    vals = [r[k] for r in rows]
    print(k, "min %.2f median %.2f max %.2f" % (min(vals), statistics.median(vals), max(vals)))
