"""Join exits.json (5% or more of the pool) with the owner's events in the block where half the drop happened
(exit_events*.jsonl), name each exit by what the events show, and give price paths per class.
Writes exits_classified.json."""
import json
import statistics as st

ev = {}
for p in ["exit_events.jsonl", "exit_events_b.jsonl"]:
    for l in open(p):
        x = json.loads(l)
        ev[(x["netuid"], x["block_after"])] = x


def cls(x, n):
    """Name an exit by the owner's events on its own subnet. StakeRemoved numbers are [tao, alpha, netuid, fee]."""
    evs = x["events"]
    names = {e["event"] for e in evs}
    on_net = lambda e: n in e["numbers"][:3]
    if "BuyLongOpened" in names:
        return "lending collateral"
    if "ColdkeySwapped" in names:
        return "coldkey swap"
    if "StakeAndHotkeyTransferred" in names or any(
            e["event"] == "StakeTransferred" and e["accounts"][:1] == ["owner"] and e["accounts"][1] != "owner" for e in evs):
        return "transfer to another coldkey"
    if any(e["event"] == "StakeRemoved" and len(e["numbers"]) >= 4 and e["numbers"][2] == n and e["numbers"][3] > 0 for e in evs):
        return "sale"
    if any(e["event"] in ("AlphaBurned", "AlphaRecycled") and on_net(e) for e in evs):
        return "burn or recycle"
    if any(e["event"] in ("StakeMoved", "StakeSwapped") for e in evs):
        return "moved to another subnet"
    return "other"


rows = []
for e in json.load(open("exits.json")):
    if e["drop_pool_share"] < 0.05:
        continue
    x = ev.get((e["netuid"], e["block_after"]))
    rows.append(dict(e, event_class=cls(x, e["netuid"]) if x else "not read", event_block=x["block"] if x else None,
                     via_multisig=bool(x and any(v["event"] == "MultisigExecuted" for v in x["events"])),
                     via_mev_shield=bool(x and any(v["event"] == "EncryptedSubmitted" for v in x["events"]))))
json.dump(rows, open("exits_classified.json", "w"), indent=1)


def med(xs):
    xs = [v for v in xs if v is not None]
    return (round(st.median(xs) * 100, 1), len(xs)) if xs else None


print("class | n | pool kind sale | price day | 7d after the pass | 30d after the pass")
for c in sorted({r["event_class"] for r in rows}):
    rs = [r for r in rows if r["event_class"] == c]
    print(c, len(rs), sum(r["kind"] == "sale" for r in rs), med([r["price_day"] for r in rs]),
          med([r["price_7d_after"] for r in rs]), med([r["price_30d_after"] for r in rs]))
for r in rows:
    if r["event_class"] == "sale" and r["kind"] != "sale":
        print("  sale without a daily pool rise:", r["netuid"], r["event_block"], round(r["drop_pool_share"] * 100, 1), r["price_day"])
    if r["event_class"] in ("other", "burn or recycle"):
        print("  ", r["event_class"], r["netuid"], r["event_block"], sorted({e["event"] for e in ev[(r["netuid"], r["block_after"])]["events"]}))
print("transfer then sold the same day (pool rose):", sum(r["event_class"] == "transfer to another coldkey" and r["kind"] == "sale" for r in rows))
print("multisig:", sum(r["via_multisig"] for r in rows), "mev shield:", sum(r["via_mev_shield"] for r in rows))
