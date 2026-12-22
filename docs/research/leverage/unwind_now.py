"""Unwind gap of every subnet at one block. Usage: unwind_now.py block  -> unwind_<block>.json"""
import json
import sys

from chain import ONF, qmap, rpc, si_for
from series import read_block
from unwind import long_joint, price, unwind

b = int(sys.argv[1])
si = si_for(ONF)
h = rpc(ONF, "chain_getBlockHash", [b])
row = read_block(ONF, si, b)
bl = qmap(si, "Lending", "BuyLongPositions", h)
sh = qmap(si, "Lending", "Positions", h)
out = []
for n, s in row["subnets"].items():
    n = int(n)
    y, x, wq = s["SubnetTAO"], s["SubnetAlphaIn"], s["SwapBalancer"] / 1e18
    if not x:
        continue
    longs = [(v["lifted_tao"], v["lifted_alpha"], v["collateral"]) for (k, _), v in bl.items() if k == n]
    longs.sort(key=lambda t: -t[0])
    shorts = [(v["q"], v["proceeds"], v["lifted_tao"]) for (k, _), v in sh.items() if k == n]
    shorts.sort(key=lambda t: -t[0])
    p = price(y, x, wq)
    pl, ps, pb = unwind(y, x, wq, longs, shorts)
    pl_rev = unwind(y, x, wq, longs[::-1], [])[0]
    pj = long_joint(y, x, wq, longs)
    L = s.get("LongLiftTotal", 0)
    out.append({
        "netuid": n, "pool_tao": y / 1e9, "price": p,
        "long_lift_pct": 100 * L / y, "long_cap_used_pct": 100 * L / (0.10 * y),
        "short_lift_proceeds_pct": 100 * (s.get("ShortLiftTotal", 0) + s.get("ShortProceedsTotal", 0)) / y,
        "n_longs": len(longs), "n_shorts": len(shorts),
        "long_unwind_gap_pct": 100 * (pl / p - 1), "long_unwind_order_spread_pct": 100 * abs(pl_rev - pl) / p,
        "long_unwind_joint_gap_pct": 100 * (pj / p - 1),
        "long_unwind_approx_pct": 100 * ((1 - L / y) ** 2 - 1) if L else 0.0,
        "short_unwind_gap_pct": 100 * (ps / p - 1),
        "both_unwind_gap_pct": 100 * (pb / p - 1),
        "check_sum_totals": [sum(t[0] for t in longs) == L,
                             sum(t[2] for t in shorts) == s.get("ShortLiftTotal", 0)],
    })
json.dump({"block": b, "ts": row["ts"], "rows": out}, open(f"unwind_{b}.json", "w"), indent=1)
top = sorted(out, key=lambda r: r["long_unwind_gap_pct"])[:12]
for r in top:
    print(r["netuid"], f"cap {r['long_cap_used_pct']:.0f}%  long gap {r['long_unwind_gap_pct']:.2f}  joint {r['long_unwind_joint_gap_pct']:.2f}  approx {r['long_unwind_approx_pct']:.2f}  order {r['long_unwind_order_spread_pct']:.3f}  short gap {r['short_unwind_gap_pct']:.2f}  both {r['both_unwind_gap_pct']:.2f}", r["check_sum_totals"])
