"""Test the close algebra of unwind.py against real ends on the chain.

For each ended position in ends.json (filtered by map and minimum size), find the exact block it ended in by
bisection on its storage key, read that block's events, and put the pool of the block before through the
algebra. Compare with the pool the chain wrote. Blocks with another trade on the same subnet are marked.
Usage: test_closes.py MAP MIN_PCT [LIMIT]  -> test_closes_<MAP>.json"""
import hashlib
import json
import sys

import os

from chain import ONF, OTF, log, qmap, rpc, si_for

if os.environ.get("ARCHIVE") == "otf":
    ONF = OTF  # noqa: F811
from series import key, le

si = si_for(ONF)
LENDING_EVENTS = {"BuyLongClosed", "BuyLongDefaulted", "BuyLongExpired", "PositionClosed", "ShortDefaulted",
                  "ShortExpired", "ShortLiftReturned", "ShortSqueezeBurned", "InterestCharged", "LongInterestCharged",
                  "CollateralReturnedToOwnerHotkey"}


def acct(a):
    return hashlib.sha256(str(a).encode()).hexdigest()[:8]


def pool(b, n):
    h = rpc(ONF, "chain_getBlockHash", [b])
    ks = [key("SubtensorModule", "SubnetTAO", n), key("SubtensorModule", "SubnetAlphaIn", n),
          key("Swap", "SwapBalancer", n, "t64")]
    ch = dict(rpc(ONF, "state_queryStorageAt", [ks, h])[0]["changes"])
    return le(ch[ks[0]]), le(ch[ks[1]]), le(ch[ks[2]]) / 1e18


def price(y, x, wq):
    return (1 - wq) / wq * y / x


def exists(raw_key, b):
    return rpc(ONF, "state_getStorage", [raw_key, rpc(ONF, "chain_getBlockHash", [b])]) is not None


def events_for(b, n):
    h = rpc(ONF, "chain_getBlockHash", [b])
    mine, other = [], []
    for e in si.get_events(block_hash=h):
        v = e.value
        name, attrs = v["event_id"], v["attributes"]
        on_subnet = (isinstance(attrs, dict) and attrs.get("netuid") == n) or \
                    (isinstance(attrs, (list, tuple)) and v["module_id"] == "SubtensorModule" and n in attrs)
        if v["module_id"] == "Lending" and on_subnet:
            mine.append({"event": name, **{k: val for k, val in attrs.items() if k not in ("who", "hotkey")}})
        elif on_subnet:
            other.append(f"{v['module_id']}.{name}")
    return mine, other


if __name__ == "__main__":
    MAP, MIN_PCT = sys.argv[1], float(sys.argv[2])
    LIMIT = int(sys.argv[3]) if len(sys.argv) > 3 else 999
    ends = [e for e in json.load(open("ends.json"))["ends"] if e["map"] == MAP and e["size_pct_pool"] >= MIN_PCT]
    ends.sort(key=lambda e: -e["size_pct_pool"])
    if os.environ.get("PART") == "tail":  # second worker: the smaller half, written to its own file
        ends = ends[LIMIT // 2:LIMIT][::-1]
    results = []
    for e in ends[:LIMIT]:
        n = e["netuid"]
        h = rpc(ONF, "chain_getBlockHash", [e["after"]])
        raw = None
        for (k, who), v in qmap(si, "Lending", MAP, h).items():
            if k == n and acct(who) == e["who"] and v["opened_at"] == e["opened_at"]:
                sk = si.create_storage_key("Lending", MAP, [n, who])
                raw = sk.to_hex()
        if raw is None:
            log("not found", e)
            continue
        lo, hi = e["after"], e["before"]
        while hi - lo > 1:
            mid = (lo + hi) // 2
            if exists(raw, mid):
                lo = mid
            else:
                hi = mid
        blk = hi
        mine, other = events_for(blk, n)
        y0, x0, wq = pool(blk - 1, n)
        y1, x1, _ = pool(blk, n)
        ym, xm, _ = pool(blk - 2, n)
        pos = e["pos"]
        wb = 1 - wq
        if MAP == "BuyLongPositions":
            ev = next((m for m in mine if m["event"].startswith("BuyLong")), {})
            I = ev.get("interest_burned") or ev.get("tao_burned") or 0
            yp, xp = y0, x0
            if I:
                xp = xp * (yp / (yp - I)) ** (wq / wb); yp = yp - I
            L, a = pos["lifted_tao"], pos["lifted_alpha"]
            s = xp * ((yp / (yp - L)) ** (wq / wb) - 1)
            s_kept = min(s, pos["collateral"])
            xp = xp + s_kept + a
            pred_sold = s_kept
            got_sold = ev.get("alpha_sold", ev.get("alpha_kept"))
        else:
            ev = next((m for m in mine if m["event"] in ("PositionClosed", "ShortExpired", "ShortDefaulted")), {})
            q, P, L = pos["q"], pos["proceeds"], pos["lifted_tao"]
            c = y0 * ((x0 / (x0 - q)) ** (wb / wq) - 1)
            fee = 33 / 65535 if ev.get("event") == "PositionClosed" else 0
            c_net = c  # the pool gets the net input that buys q; the fee goes to the author
            yp, xp = y0 + L + min(c_net, P), x0
            pred_sold, got_sold = c * (1 + fee) / (1 - fee) if fee else c, ev.get("cost", ev.get("tao_spent"))
        p0, p1, pp = price(y0, x0, wq), price(y1, x1, wq), price(yp, xp, wq)
        drift = abs(price(y0, x0, wq) / price(ym, xm, wq) - 1)
        r = {"netuid": n, "block": blk, "size_pct_pool": e["size_pct_pool"], "events": [m["event"] for m in mine],
             "other_trades": other, "price_move_pct": 100 * (p1 / p0 - 1), "predicted_move_pct": 100 * (pp / p0 - 1),
             "error_pct_of_price": 100 * (pp / p1 - 1), "tao_error_rao": yp - y1, "alpha_error_rao": xp - x1,
             "block_before_drift_pct": 100 * drift, "pred_amount": pred_sold, "event_amount": got_sold}
        log(json.dumps(r))
        results.append(r)
    suffix = "_tail" if os.environ.get("PART") == "tail" else ""
    json.dump(results, open(f"test_closes_{MAP}{suffix}.json", "w"), indent=1)
