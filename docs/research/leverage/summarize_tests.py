"""Error summary of the open and close tests, from tests.jsonl. Clean = no other trade on the subnet in the block."""
import json

tests = {}
for line in open("tests.jsonl"):  # every test result, merged from the worker logs
    t = json.loads(line)
    tests[(t["kind"], t["netuid"], t["block"])] = (t["kind"], t)
TRADES = ("StakeAdded", "StakeRemoved", "StakeMoved", "StakeSwapped", "StakeTransferred")
out = {}
for kind in ["buy-long open", "buy-long close", "short close"]:
    ts = [t for k, t in tests.values() if k == kind]
    clean = [t for t in ts if not any(o.split(".")[-1] in TRADES for o in t["other_trades"])]
    events = sorted({e for t in ts for e in t.get("events", [])})
    out[kind] = {"tested": len(ts), "clean": len(clean),
                 "move_range_pct": [round(min(t["price_move_pct"] for t in ts), 3), round(max(t["price_move_pct"] for t in ts), 3)],
                 "worst_abs_error_clean_pct_of_price": max(abs(t["error_pct_of_price"]) for t in clean) if clean else None,
                 "worst_abs_error_all_pct_of_price": max(abs(t["error_pct_of_price"]) for t in ts),
                 "events": events}
json.dump(out, open("test_summary.json", "w"), indent=1)
print(json.dumps(out, indent=1))
