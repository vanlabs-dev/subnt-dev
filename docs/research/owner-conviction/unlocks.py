"""Owner lock falls between daily passes beyond decay (more than 2% of the lock in a day; decay alone is 0.77%),
and lock rises. From history.jsonl.gz. Writes unlocks.json."""
import gzip
import json

days = [json.loads(l) for l in gzip.open("history.jsonl.gz", "rt")]
falls, rises = [], 0
for a, b in zip(days, days[1:]):
    for n, x in a["nets"].items():
        y = b["nets"].get(n)
        if not y or x["owner"] != y["owner"] or x["owner_locked"] is None or y["owner_locked"] is None:
            continue
        if x["owner_locked"] > 0 and y["owner_locked"] < 0.98 * x["owner_locked"]:
            falls.append({"netuid": int(n), "block_after": b["block"], "locked_before": x["owner_locked"],
                          "locked_after": y["owner_locked"], "pool_share": (x["owner_locked"] - y["owner_locked"]) / x["alpha_in"]})
        if y["owner_locked"] > x["owner_locked"] * 1.02 + 10**9:
            rises += 1
json.dump({"falls": falls, "rises": rises}, open("unlocks.json", "w"), indent=1)
print("lock falls beyond decay:", len(falls), "of which to zero:", sum(f["locked_after"] == 0 for f in falls), "rises:", rises)
for f in sorted(falls, key=lambda f: -f["pool_share"])[:10]:
    print(f["netuid"], f["block_after"], round(f["pool_share"] * 100, 2), f["locked_before"] / 1e9, f["locked_after"] / 1e9)
