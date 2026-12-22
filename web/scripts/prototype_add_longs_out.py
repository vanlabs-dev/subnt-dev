# PROTOTYPE, throwaway (issue #22). Add Longs-out figures to the pass from the leverage research's unwind run.
# Usage: python3 scripts/prototype_add_longs_out.py UNWIND_JSON [public/prototype-pass.json]
# UNWIND_JSON: git show research/leverage-and-unwind:docs/research/leverage/unwind_9780255.json > /tmp/...
# Exact only while both window starts predate buying longs (switched on at block 9,736,601): the start
# price then has no long-held premium, so the Longs-out change needs the head unwind alone. The spec
# reads the lending storage at both ends.
import json, sys

LONGS_ON = 9_736_601
DAY = 7200


def fig(x, nd=2):
    return {"v": None if x is None else round(x, nd), "s": "ok" if x is not None else "blank"}


def main():
    unwind = json.load(open(sys.argv[1]))
    path = sys.argv[2] if len(sys.argv) > 2 else "public/prototype-pass.json"
    p = json.load(open(path))
    if unwind["block"] != p["block"]:
        sys.exit(f"unwind block {unwind['block']} is not the pass block {p['block']}")
    if p["block"] - 7 * DAY >= LONGS_ON:
        sys.exit("7d start is after buying longs switched on: read the unwind at the start block too")
    rows = {r["netuid"]: r for r in unwind["rows"]}
    for s in p["subnets"]:
        r = rows.get(s["netuid"])
        c = s["cols"]
        gap = r["long_unwind_gap_pct"] if r else None  # p_long / p - 1, in %
        disc = r["short_unwind_gap_pct"] if r else None
        c["longPremium"] = fig(None if gap is None else -gap)
        c["shortDiscount"] = fig(disc)
        for raw, out in (("ch7", "ch7LongsOut"), ("ch30", "ch30LongsOut")):
            x = c[raw]["v"]
            c[out] = fig(None if x is None or gap is None else ((1 + x / 100) * (1 + gap / 100) - 1) * 100)
    json.dump(p, open(path, "w"), separators=(",", ":"))
    held = sorted((s["cols"]["longPremium"]["v"], s["netuid"]) for s in p["subnets"] if (s["cols"]["longPremium"]["v"] or 0) >= 5)
    print(f"block {p['block']}: {len(rows)} unwind rows; premium 5% or more on {len(held)}: {[n for _, n in held[::-1]]}")


main()
