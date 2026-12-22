# PROTOTYPE, throwaway (issue #22). Compare the market map's up axis, 7d price change against Net flow 7d, on one pass.
# Usage: python3 scripts/prototype_compare_axes.py [public/prototype-pass.json]
# Rules copied from src/prototype/market.ts: quadrant() and the price Turning points in turns().
import json, sys

MIN_AGE_DAYS = 14
NAMES = {"turningUp": "Turning up", "strong": "Strong", "turningDown": "Turning down", "weak": "Weak", None: "not placed"}


def v(s, k):
    f = s["cols"].get(k)
    return f.get("v") if isinstance(f, dict) else None


def quadrant(s, up):
    y, x = v(s, up), v(s, "ch30")
    if y is None or x is None:
        return None
    if x < 0:
        return "turningUp" if y >= 0 else "weak"
    return "strong" if y >= 0 else "turningDown"


def price_turn(s):
    ch7, ch30 = v(s, "ch7"), v(s, "ch30")
    if s["ageDays"] < MIN_AGE_DAYS or ch7 is None or ch30 is None:
        return None
    if ch30 <= -20 and ch7 >= 5:
        return "turningUp"
    if ch30 >= 20 and ch7 <= -10:
        return "turningDown"
    return None


def flow_turn(s):
    fr, prev = v(s, "flowRank"), (s.get("prev24h") or {}).get("flowRank")
    return s["ageDays"] >= MIN_AGE_DAYS and fr is not None and prev is not None and prev - fr >= 20


def fmt(x):
    return "blank" if x is None else f"{x:+.1f}%"


def main():
    p = json.load(open(sys.argv[1] if len(sys.argv) > 1 else "public/prototype-pass.json"))
    subs = p["subnets"]
    if not any(v(s, "flow7") is not None for s in subs):
        sys.exit(f"Net flow 7d is blank in every subnet of block {p['block']}: recapture after the flow window opens.")
    print(f"Pass: block {p['block']}, {p['time']}, {len(subs)} subnets\n")

    print("Placed and per quadrant")
    print(f"  {'':14}{'7d price':>10}{'Net flow 7d':>13}")
    for q in ["turningUp", "strong", "turningDown", "weak", None]:
        a = sum(quadrant(s, "ch7") == q for s in subs)
        b = sum(quadrant(s, "flow7") == q for s in subs)
        print(f"  {NAMES[q]:14}{a:>10}{b:>13}")

    moved = [s for s in subs if quadrant(s, "ch7") != quadrant(s, "flow7")]
    print(f"\nSubnets in a different quadrant: {len(moved)} of {len(subs)}")
    print(f"  {'SN':>4}  {'name':18}{'30d':>9}{'7d price':>10}{'flow 7d':>10}  price quadrant -> flow quadrant")
    for s in sorted(moved, key=lambda s: -(v(s, "poolTao") or 0)):
        print(f"  {s['netuid']:>4}  {s['name'][:17]:18}{fmt(v(s, 'ch30')):>9}{fmt(v(s, 'ch7')):>10}{fmt(v(s, 'flow7')):>10}"
              f"  {NAMES[quadrant(s, 'ch7')]} -> {NAMES[quadrant(s, 'flow7')]}")

    print("\nTurning points against each axis")
    print("  A price Turning point agrees with the price axis by construction; the flow column is the test.")
    for kind in ["turningUp", "turningDown"]:
        hits = [s for s in subs if price_turn(s) == kind]
        a = sum(quadrant(s, "ch7") == kind for s in hits)
        b = sum(quadrant(s, "flow7") == kind for s in hits)
        print(f"  {NAMES[kind]:14} {len(hits):>3} on the rail; in that quadrant: price {a}, flow {b}")
    ft = [s for s in subs if flow_turn(s)]
    a = sum(v(s, "ch7") is not None and v(s, "ch7") >= 0 for s in ft)
    b = sum(v(s, "flow7") is not None and v(s, "flow7") >= 0 for s in ft)
    print(f"  {'Flow turning':14} {len(ft):>3} on the rail; in the upper half: price {a}, flow {b}")

    both = [s for s in subs if v(s, "ch7") is not None and v(s, "flow7") is not None]
    same = sum((v(s, "ch7") >= 0) == (v(s, "flow7") >= 0) for s in both)
    print(f"\nSame sign of 7d price and 7d flow: {same} of {len(both)}")


main()
