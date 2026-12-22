"""Price around large lending ends and opens, from the hourly passes (series.jsonl.gz) and the exact end blocks
(tests.jsonl). Writes history.json and prints the tables of the doc."""
import json

from ends import load

rows = load()
blocks = [r["block"] for r in rows]


def price_at(i, n):
    s = rows[i]["subnets"].get(str(n))
    if not s or not s.get("SubnetAlphaIn"):
        return None
    wq = s["SwapBalancer"] / 1e18
    return (1 - wq) / wq * s["SubnetTAO"] / s["SubnetAlphaIn"]


def idx_before(b):
    i = max(k for k, x in enumerate(blocks) if x < b)
    return i


def path(n, b, hours=(-24, -1, 1, 6, 24, 48)):
    i0 = idx_before(b)
    p0 = price_at(i0, n)
    out = {}
    for h in hours:
        j = i0 + h if h < 0 else i0 + h  # i0 is the pass before b; i0 + 1 is the first after
        if 0 <= j < len(rows) and p0:
            p = price_at(j, n)
            out[h] = None if p is None else round(100 * (p / p0 - 1), 2)
    if p0 and price_at(len(rows) - 1, n):
        out["last"] = round(100 * (price_at(len(rows) - 1, n) / p0 - 1), 2)
        out["last_hours"] = len(rows) - 1 - i0
    return out


res = {}
for m in ["BuyLongPositions", "Positions"]:
    kind = "buy-long close" if m == "BuyLongPositions" else "short close"
    tests = [t for t in map(json.loads, open("tests.jsonl")) if t["kind"] == kind]
    tests.sort(key=lambda t: -t["size_pct_pool"])
    res[m] = []
    for t in tests:
        res[m].append({**{k: t[k] for k in ["netuid", "block", "size_pct_pool", "events", "price_move_pct",
                                            "predicted_move_pct", "error_pct_of_price"]},
                       "path": path(t["netuid"], t["block"])})
ends = json.load(open("ends.json"))
opens = [o for o in ends["opens"] if o["map"] == "BuyLongPositions" and o["size_pct_pool"] >= 1]
res["buy_long_opens"] = []
for o in opens:
    res["buy_long_opens"].append({"netuid": o["netuid"], "opened_at": o["opened_at"], "size_pct_pool": o["size_pct_pool"],
                                  "path": path(o["netuid"], o["opened_at"] + 1)})
json.dump(res, open("history.json", "w"), indent=1)
for k, v in res.items():
    print("==", k, len(v))
    for r in v:
        print(r)
