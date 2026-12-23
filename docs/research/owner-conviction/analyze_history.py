"""Base rates from history.jsonl: owner exits on their own subnet and what the price did after, and how many
large price falls had an owner exit before them. Writes history_summary.json and exits.json.

Rules fixed before reading results:
- Exit: from one daily pass to the next, the same owner coldkey's alpha on its own subnet fell by at least
  T% of the pool's alpha reserve (SubnetAlphaIn) at the first pass. T = 5 (large) and 2 (medium).
- Sale or move: a sale if the pool's alpha reserve rose by at least half the drop; otherwise a move
  (to another coldkey, another subnet's stake via a swap, or a lock-free transfer).
- Fall: price down 30% or more over 7 passes.
- Pairs are skipped where the owner coldkey or the registration block changed.
"""
import json
import os
import statistics as st

from owner import price

_by_block = {}
import gzip

for p in ["history.jsonl.gz", "history.jsonl", "history_b.jsonl"]:
    if os.path.exists(p):
        for l in (gzip.open(p, "rt") if p.endswith(".gz") else open(p)):
            d = json.loads(l)
            _by_block[d["block"]] = d
days = sorted(_by_block.values(), key=lambda d: d["block"])
days = [d for d in days if any(x["owner_total"] is not None for x in d["nets"].values())]  # passes with the availability call
B = [d["block"] for d in days]
nets = sorted({int(n) for d in days for n in d["nets"]})


def series(n):
    out = []
    for d in days:
        x = d["nets"].get(str(n))
        if x:
            x = dict(x, price=price(x["tao"], x["alpha_in"], x["quote"]))
        out.append(x)
    return out


def same(a, b):
    return a and b and a["owner"] == b["owner"] and a["reg"] == b["reg"]


def ret(s, i, k):
    """Price change from pass i to pass i+k, same owner and registration throughout; None if not available."""
    j = i + k
    if j >= len(s) or not s[i] or not s[j] or not s[i]["price"] or not s[j]["price"]:
        return None
    if not all(same(s[i], s[t]) for t in range(i, j + 1)):
        return None
    return s[j]["price"] / s[i]["price"] - 1


exits, base = [], {1: [], 7: [], 30: []}
falls = []
for n in nets:
    s = series(n)
    for i in range(len(s) - 1):
        a, b = s[i], s[i + 1]
        for k in base:
            r = ret(s, i, k)
            if r is not None:
                base[k].append(r)
        if not same(a, b) or a["owner_total"] is None or b["owner_total"] is None or not a["alpha_in"]:
            continue
        drop = a["owner_total"] - b["owner_total"]
        share = drop / a["alpha_in"]
        if share >= 0.02:
            sold = (b["alpha_in"] - a["alpha_in"]) >= 0.5 * drop
            exits.append({
                "netuid": n, "block_before": B[i], "block_after": B[i + 1], "drop_alpha": drop,
                "drop_pool_share": share, "drop_holding_share": drop / a["owner_total"] if a["owner_total"] else None,
                "kind": "sale" if sold else "move", "owner_locked_before": a["owner_locked"],
                "price_day": ret(s, i, 1), "price_7d": ret(s, i, 7), "price_30d": ret(s, i, 30),
                "price_7d_after": ret(s, i + 1, 7), "price_30d_after": ret(s, i + 1, 30),
                "price_7d_before": ret(s, i - 7, 7) if i >= 7 else None})
    for i in range(len(s) - 7):
        r = ret(s, i, 7)
        if r is not None and r <= -0.30:
            falls.append({"netuid": n, "i": i, "block_start": B[i], "change": r})


def exit_near(n, i, before=7, kind=None):
    """An exit (5% or more) whose pair starts within the fall window or up to `before` passes before it."""
    return any(e["netuid"] == n and e["drop_pool_share"] >= 0.05 and (kind is None or e["kind"] == kind)
               and B[max(0, i - before)] <= e["block_before"] <= B[min(len(B) - 1, i + 6)] for e in exits)


def q(xs):
    xs = sorted(x for x in xs if x is not None)
    if not xs:
        return None
    pick = lambda p: xs[min(len(xs) - 1, int(p * len(xs)))]
    return {"n": len(xs), "p10": pick(0.1), "median": st.median(xs), "p90": pick(0.9),
            "share_down_30": sum(x <= -0.30 for x in xs) / len(xs)}


def exit_before(n, i, before=7, kind=None):
    """Lead only: an exit (5% or more) finished by the fall window's first pass and at most `before` passes earlier."""
    return any(e["netuid"] == n and e["drop_pool_share"] >= 0.05 and (kind is None or e["kind"] == kind)
               and B[max(0, i - before)] <= e["block_before"] and e["block_after"] <= B[i] for e in exits)


# chance that a random 7-pass window has a 5% exit within it or the 7 passes before (base rate for falls)
win_hits, win_all, win_lead = 0, 0, 0
for n in nets:
    s = series(n)
    for i in range(len(s) - 7):
        if ret(s, i, 7) is None:
            continue
        win_all += 1
        win_hits += exit_near(n, i)
        win_lead += exit_before(n, i)

# fall episodes: runs of consecutive fall windows on one subnet count once, dated by their first window
episodes = []
for f in sorted(falls, key=lambda f: (f["netuid"], f["i"])):
    if episodes and episodes[-1]["netuid"] == f["netuid"] and f["i"] <= episodes[-1]["last"] + 1:
        episodes[-1]["last"] = f["i"]
    else:
        episodes.append({"netuid": f["netuid"], "i": f["i"], "last": f["i"]})

large = [e for e in exits if e["drop_pool_share"] >= 0.05]
KEYS = ["price_7d_before", "price_day", "price_7d", "price_30d", "price_7d_after", "price_30d_after"]
summary = {
    "passes": len(days), "first_block": B[0], "last_block": B[-1],
    "subnet_days": sum(1 for d in days for _ in d["nets"]),
    "exits_2pct": len(exits), "exits_5pct": len(large),
    "exits_5pct_sales": sum(e["kind"] == "sale" for e in large),
    "after_exit_5pct": {k: q([e[k] for e in large]) for k in KEYS},
    "after_exit_5pct_sales": {k: q([e[k] for e in large if e["kind"] == "sale"]) for k in KEYS},
    "after_exit_5pct_moves": {k: q([e[k] for e in large if e["kind"] == "move"]) for k in KEYS},
    "after_exit_2to5pct": {k: q([e[k] for e in exits if e["drop_pool_share"] < 0.05]) for k in ["price_day", "price_7d", "price_30d"]},
    "all_subnet_days": {f"price_{k}d": q(v) for k, v in base.items()},
    "falls_30pct_7d": len(falls),
    "fall_episodes": len(episodes),
    "fall_episodes_with_exit_near": sum(exit_near(f["netuid"], f["i"]) for f in episodes),
    "fall_episodes_with_sale_near": sum(exit_near(f["netuid"], f["i"], kind="sale") for f in episodes),
    "fall_episodes_with_exit_before": sum(exit_before(f["netuid"], f["i"]) for f in episodes),
    "fall_episodes_with_sale_before": sum(exit_before(f["netuid"], f["i"], kind="sale") for f in episodes),
    "random_windows_with_exit_before": {"hits": win_lead, "windows": win_all},
    "falls_with_exit_near": sum(exit_near(f["netuid"], f["i"]) for f in falls),
    "falls_with_sale_near": sum(exit_near(f["netuid"], f["i"], kind="sale") for f in falls),
    "falls_with_move_near": sum(exit_near(f["netuid"], f["i"], kind="move") for f in falls),
    "subnets_with_fall": len({f["netuid"] for f in falls}),
    "subnets_with_exit_5pct": len({e["netuid"] for e in large}),
    "random_windows_with_exit_near": {"hits": win_hits, "windows": win_all},
    "owners_with_lock_by_pass": [{"block": d["block"], "owners_locked": sum(1 for x in d["nets"].values() if (x["owner_locked"] or 0) > 0),
                                  "subnets": len(d["nets"])} for d in days[:: max(1, len(days) // 12)]],
}
json.dump(exits, open("exits.json", "w"), indent=1)
json.dump(summary, open("history_summary.json", "w"), indent=1)
print(json.dumps({k: v for k, v in summary.items() if k != "owners_with_lock_by_pass"}, indent=1))
for e in sorted(large, key=lambda e: -e["drop_pool_share"]):
    print(e["netuid"], e["block_after"], e["kind"], round(e["drop_pool_share"] * 100, 1), round((e["drop_holding_share"] or 0) * 100), e["price_day"], e["price_7d"], e["price_30d"])


# Threshold test: subnet-passes where the owner's free alpha (total less locked) is 50% or more of the pool's
# alpha reserve, against the rest. What followed within 30 passes: an owner exit or sale of 5% or more, and price.
def threshold_test(cut=0.5, horizon=30):
    groups = {"at_or_above": {"passes": 0, "exit": 0, "sale": 0, "ret30": []}, "below": {"passes": 0, "exit": 0, "sale": 0, "ret30": []}}
    by_net = {}
    for e in large:
        by_net.setdefault(e["netuid"], []).append(e)
    for n in nets:
        s_ = series(n)
        for i, x in enumerate(s_):
            if not x or x["owner_total"] is None or not x["alpha_in"] or i + horizon >= len(s_):
                continue
            free = (x["owner_total"] - (x["owner_locked"] or 0)) / x["alpha_in"]
            g = groups["at_or_above" if free >= cut else "below"]
            g["passes"] += 1
            nxt = [e for e in by_net.get(n, []) if B[i] <= e["block_before"] < B[i + horizon]]
            g["exit"] += bool(nxt)
            g["sale"] += any(e["kind"] == "sale" for e in nxt)
            g["ret30"].append(ret(s_, i, horizon))
    out = {}
    for k, g in groups.items():
        out[k] = {"passes": g["passes"], "exit_within_30": g["exit"] / g["passes"], "sale_within_30": g["sale"] / g["passes"],
                  "price_30d": q(g["ret30"])}
    return out


summary["threshold_free_50pct"] = threshold_test()
json.dump(summary, open("history_summary.json", "w"), indent=1)
print(json.dumps(summary["threshold_free_50pct"], indent=1))
print("lead-only:", summary["fall_episodes_with_exit_before"], summary["fall_episodes_with_sale_before"], summary["random_windows_with_exit_before"])
