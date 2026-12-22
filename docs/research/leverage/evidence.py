"""7d price change (50,400 blocks, as the prototype pass), 7d price change with the buying longs taken out, and Net flow 7d (the #18 formula), for
every subnet, ending at block B. Usage: evidence.py B  -> evidence_<B>.json"""
import json
import statistics
import sys

from chain import ONF, qmap, rpc, si_for
from series import key, le, read_block, tw128
from unwind import price, unwind

B = int(sys.argv[1])
si = si_for(ONF)


def ts(b):
    h = rpc(ONF, "chain_getBlockHash", [b])
    return le(rpc(ONF, "state_getStorage", ["0x" + (tw128("Timestamp") + tw128("Now")).hex(), h])) // 1000


def block_at(t, lo, hi):
    while hi - lo > 1:
        mid = (lo + hi) // 2
        if ts(mid) <= t:
            lo = mid
        else:
            hi = mid
    return lo


A = B - 7 * 7200  # as the prototype pass did: 50,400 blocks, not a clock week


def state(b):
    h = rpc(ONF, "chain_getBlockHash", [b])
    row = read_block(ONF, si, b)
    bl = qmap(si, "Lending", "BuyLongPositions", h)
    keys = [key("SubtensorModule", "SubnetCumulativeTaoEmission", int(n)) for n in row["subnets"]]
    ch = dict(rpc(ONF, "state_queryStorageAt", [keys, h])[0]["changes"])
    tax = le(rpc(ONF, "state_getStorage", [key("SubtensorModule", "PoolLiquidityTaxBps", 0)[:66], h]))
    for n, k in zip(row["subnets"], keys):
        row["subnets"][n]["CumEm"] = le(ch.get(k))
        s = row["subnets"][n]
        longs = [(v["lifted_tao"], v["lifted_alpha"], v["collateral"]) for (k2, _), v in bl.items() if k2 == int(n)]
        s["p"] = price(s["SubnetTAO"], s["SubnetAlphaIn"], s["SwapBalancer"] / 1e18) if s["SubnetAlphaIn"] else None
        s["p_ex"] = unwind(s["SubnetTAO"], s["SubnetAlphaIn"], s["SwapBalancer"] / 1e18, longs, [])[0] if s["SubnetAlphaIn"] else None
    row["tax_bps"] = tax
    return row


sa, sb = state(A), state(B)
f = 1 - (1 - 1800 / 10000) ** (1 / 2_628_000)
out = []
for n, b in sb["subnets"].items():
    a = sa["subnets"].get(n)
    if not a or not a["p"] or not b["p"] or not a["CumEm"] and a["CumEm"] != 0:
        continue
    ya, yb = a["SubnetTAO"], b["SubnetTAO"]
    flow = (yb - ya) - (b["CumEm"] - a["CumEm"]) + f * (B - A) * (ya + yb) / 2 + (b.get("ShortLiftTotal", 0) - a.get("ShortLiftTotal", 0))
    out.append({"netuid": int(n), "price_7d": 100 * (b["p"] / a["p"] - 1), "price_ex_longs_7d": 100 * (b["p_ex"] / a["p_ex"] - 1),
                "flow_7d": 100 * flow / ya, "long_cap_used_pct": 100 * b.get("LongLiftTotal", 0) / (0.10 * yb)})
hi = [r for r in out if r["long_cap_used_pct"] >= 40]
lo = [r for r in out if r["long_cap_used_pct"] < 40]
summary = {}
for name, grp in [("cap>=40", hi), ("cap<40", lo)]:
    summary[name] = {"n": len(grp),
                     "median price-flow": statistics.median(r["price_7d"] - r["flow_7d"] for r in grp),
                     "median ex_longs-flow": statistics.median(r["price_ex_longs_7d"] - r["flow_7d"] for r in grp)}
json.dump({"A": A, "B": B, "tA": sa["ts"], "tB": sb["ts"], "tax_bps": sb["tax_bps"], "summary": summary, "rows": out},
          open(f"evidence_{B}.json", "w"), indent=1)
print(A, B, json.dumps(summary, indent=1))
for r in sorted(hi, key=lambda r: -r["long_cap_used_pct"]):
    print(r["netuid"], *(f"{r[k]:.1f}" for k in ["long_cap_used_pct", "price_7d", "price_ex_longs_7d", "flow_7d"]))
