# PROTOTYPE, throwaway (issue #22). Compare the market map's up axis on one pass: 7d price change, 7d with the
# longs out (30d longs out across), and Net flow 7d. Run scripts/prototype_add_longs_out.py first.
# Usage: python3 scripts/prototype_compare_axes.py [public/prototype-pass.json]
# Rules copied from src/prototype/market.ts: quadrant(), acrossKey() and the price Turning points in turns(),
# which read the Longs-out price since issue #24.
AXES = [("ch7", "7d price"), ("ch7LongsOut", "longs out"), ("flow7", "flow 7d")]
ACROSS = {"ch7": "ch30", "ch7LongsOut": "ch30LongsOut", "flow7": "ch30"}
import json, sys

MIN_AGE_DAYS = 14
NAMES = {"turningUp": "Turning up", "strong": "Strong", "turningDown": "Turning down", "weak": "Weak", None: "not placed"}


def v(s, k):
    f = s["cols"].get(k)
    return f.get("v") if isinstance(f, dict) else None


def quadrant(s, up):
    y, x = v(s, up), v(s, ACROSS[up])
    if y is None or x is None:
        return None
    if x < 0:
        return "turningUp" if y >= 0 else "weak"
    return "strong" if y >= 0 else "turningDown"


def price_turn(s):
    ch7, ch30 = v(s, "ch7LongsOut"), v(s, "ch30LongsOut")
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
    if not any(v(s, "ch7LongsOut") is not None for s in subs):
        sys.exit("No Longs-out figures: run scripts/prototype_add_longs_out.py first.")
    print(f"Pass: block {p['block']}, {p['time']}, {len(subs)} subnets\n")

    print("Placed and per quadrant")
    print(f"  {'':14}" + "".join(f"{n:>12}" for _, n in AXES))
    for q in ["turningUp", "strong", "turningDown", "weak", None]:
        print(f"  {NAMES[q]:14}" + "".join(f"{sum(quadrant(s, k) == q for s in subs):>12}" for k, _ in AXES))

    print("\nAgreement, subnets in the same quadrant")
    for i, (a, na) in enumerate(AXES):
        for b, nb in AXES[i + 1:]:
            both = [s for s in subs if quadrant(s, a) and quadrant(s, b)]
            same = sum(quadrant(s, a) == quadrant(s, b) for s in both)
            print(f"  {na} and {nb}: {same} of {len(both)}")

    moved = [s for s in subs if len({quadrant(s, k) for k, _ in AXES}) > 1]
    print(f"\nSubnets not in one quadrant on all three axes: {len(moved)} of {len(subs)}")
    print(f"  {'SN':>4}  {'name':16}{'prem':>6}{'30d':>8}{'30d LO':>8}{'7d':>8}{'7d LO':>8}{'flow':>8}  price / longs out / flow")
    for s in sorted(moved, key=lambda s: -(v(s, "longPremium") or 0)):
        qs = " / ".join(NAMES[quadrant(s, k)] for k, _ in AXES)
        print(f"  {s['netuid']:>4}  {s['name'][:15]:16}{(v(s, 'longPremium') or 0):>6.1f}{fmt(v(s, 'ch30')):>8}{fmt(v(s, 'ch30LongsOut')):>8}"
              f"{fmt(v(s, 'ch7')):>8}{fmt(v(s, 'ch7LongsOut')):>8}{fmt(v(s, 'flow7')):>8}  {qs}")

    print("\nPrice Turning points (Longs-out rules) against each axis")
    for kind in ["turningUp", "turningDown"]:
        hits = [s for s in subs if price_turn(s) == kind]
        print(f"  {NAMES[kind]:14} {len(hits):>3} on the rail; in that quadrant: "
              + ", ".join(f"{n} {sum(quadrant(s, k) == kind for s in hits)}" for k, n in AXES))
    ft = [s for s in subs if flow_turn(s)]
    print(f"  {'Flow turning':14} {len(ft):>3} on the rail; in the upper half: "
          + ", ".join(f"{n} {sum((v(s, k) or -1) >= 0 for s in ft)}" for k, n in AXES))

    held = [s for s in subs if (v(s, "longPremium") or 0) >= 5]
    print(f"\nHeld up by longs (premium 5% or more): {len(held)}. Upper half on each axis: "
          + ", ".join(f"{n} {sum((v(s, k) or -1) >= 0 for s in held)}" for k, n in AXES))

    for k, n in AXES[:2]:
        both = [s for s in subs if v(s, k) is not None and v(s, "flow7") is not None]
        same = sum((v(s, k) >= 0) == (v(s, "flow7") >= 0) for s in both)
        print(f"Same sign as 7d flow: {n} {same} of {len(both)}")


main()
