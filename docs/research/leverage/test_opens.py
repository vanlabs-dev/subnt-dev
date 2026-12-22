"""Test the open algebra of a buying long against the chain: lift L and a in the pool's ratio, then buy with L
less the swap fee. Reads the pool in the block before and the block of each open of 1% of the pool or more,
and that block's events. Usage: test_opens.py MIN_PCT  -> test_opens.json"""
import json
import os
import sys

from chain import ONF, OTF, log
from test_closes import events_for, pool, price

URL = OTF if os.environ.get("ARCHIVE") == "otf" else ONF
MIN_PCT = float(sys.argv[1])
opens = json.load(open("ends.json"))["opens"]
seen, out = set(), []
for o in sorted(opens, key=lambda o: -o["size_pct_pool"]):
    if o["map"] != "BuyLongPositions" or o["size_pct_pool"] < MIN_PCT or (o["netuid"], o["opened_at"]) in seen:
        continue
    seen.add((o["netuid"], o["opened_at"]))
    n, b = o["netuid"], o["opened_at"]
    y0, x0, wq = pool(b - 1, n)
    y1, x1, _ = pool(b, n)
    mine, other = events_for(b, n)
    ev = [m for m in mine if m["event"] == "BuyLongOpened"]
    wb = 1 - wq
    fee = 33 / 65535
    yp, xp = y0, x0
    for e in ev:  # every buying long opened on this subnet in this block, in order
        L, a = e["lifted_tao"], e["lifted_alpha"]
        yp, xp = yp - L, xp - a
        dy = L * (1 - fee)
        xn = xp * (yp / (yp + dy)) ** (wq / wb)
        e["pred_bought"] = xp - xn
        yp, xp = yp + dy, xn
    r = {"netuid": n, "block": b, "size_pct_pool": o["size_pct_pool"], "opens_in_block": len(ev), "other_trades": other,
         "price_move_pct": 100 * (price(y1, x1, wq) / price(y0, x0, wq) - 1),
         "predicted_move_pct": 100 * (price(yp, xp, wq) / price(y0, x0, wq) - 1),
         "error_pct_of_price": 100 * (price(yp, xp, wq) / price(y1, x1, wq) - 1),
         "bought_rel_error": [(e["pred_bought"] - e["alpha_bought"]) / e["alpha_bought"] for e in ev]}
    log(json.dumps(r))
    out.append(r)
json.dump(out, open("test_opens.json", "w"), indent=1)
