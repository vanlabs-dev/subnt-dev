"""SN12 around the exit block: pool and price, block times, where the TAO went, and the owner's
lock, auto-lock, identity and emission split over the prior 150 days. Writes sn12_detail.json."""
import json

from chain import ONF, log, rpc, si_for
from owner import DAY, Reader, price, tag

N, EXIT, SEND = 12, 9780377, 9780384
si = si_for(ONF)
r = Reader(si, ONF)
u = lambda x: int.from_bytes(x[:8], "little") if x else 0
own = r.q("SubnetOwner", [N], r.hash(EXIT))
out = {"exit_block": EXIT, "send_block": SEND, "pool": {}, "history": []}


def ts(b):
    return r.q("Now", [], r.hash(b), pallet="Timestamp") // 1000


for b in [EXIT - 1, EXIT, SEND, EXIT + 300, EXIT + 7200 // 2]:
    h = r.hash(b)
    tao, ain, q = r.raw([("SubtensorModule", "SubnetTAO", [N]), ("SubtensorModule", "SubnetAlphaIn", [N]),
                         ("Swap", "SwapBalancer", [N])], h)
    out["pool"][b] = {"time": ts(b), "tao": u(tao), "alpha_in": u(ain), "price": price(u(tao), u(ain), u(q))}
    log(b, out["pool"][b])

# where the 4,510 TAO went: the new account's state at the newest block we can read
dest_block = int(rpc(ONF, "chain_getHeader", [])["number"], 16) - 5
blk = si.get_block(block_hash=r.hash(SEND))
dest = None
for ex in blk["extrinsics"]:
    v = ex.value
    if v.get("address") == own and v["call"]["call_function"] == "transfer_keep_alive":
        dest = v["call"]["call_args"][0]["value"]
acct = si.query("System", "Account", [dest], block_hash=r.hash(dest_block)).value
out["destination"] = {"tag": tag(dest), "block": dest_block, "nonce": acct["nonce"], "free": acct["data"]["free"]}
log("dest", out["destination"])

# 150 days back, every 10 days: lock, auto-lock, identity name, owner share, owner holdings
for d in range(0, 151, 10):
    b = EXIT - 1 - d * DAY
    h = r.hash(b)
    av = r.availability(own, N, h)
    try:
        ew = r.q("SubnetEmissionWeights", [N], h)
    except Exception:  # noqa: BLE001  item absent at older specs
        ew = None
    ident = r.q("SubnetIdentitiesV3", [N], h)
    out["history"].append({
        "block": b, "days_before": d, "owner": tag(r.q("SubnetOwner", [N], h)),
        "auto_lock": r.q("OwnerCutAutoLockEnabled", [N], h), "lock_rows": len(r.locks(own, N, h)),
        "owner_total": av[0] if av else None, "owner_locked": av[1] if av else None,
        "owner_share": ew[2] / 2**64 if ew and len(ew) > 2 else None,
        "name": ident["subnet_name"] if ident else None})
    log(out["history"][-1])


def settings(b):
    h = r.hash(b)
    ident = r.q("SubnetIdentitiesV3", [N], h)
    return {"block": b, "owner": tag(r.q("SubnetOwner", [N], h)), "owner_hotkey": tag(r.q("SubnetOwnerHotkey", [N], h)),
            "auto_lock": r.q("OwnerCutAutoLockEnabled", [N], h), "emission_weights": r.q("SubnetEmissionWeights", [N], h),
            "identity": ident, "registered_at": r.q("NetworkRegisteredAt", [N], h),
            "emission_enabled": r.q("SubnetEmissionEnabled", [N], h),
            "dissolve_queue": r.q("DissolveCleanupQueue", [], h)}


out["settings_before"] = settings(EXIT - 7200)
out["settings_after"] = settings(EXIT + 3600)
log(out["settings_before"])
log(out["settings_after"])

# block of the rename seen between 30 and 20 days before
lo, hi = EXIT - 1 - 30 * DAY, EXIT - 1 - 20 * DAY
name = lambda b: (r.q("SubnetIdentitiesV3", [N], r.hash(b)) or {}).get("subnet_name")
first = name(lo)
while hi - lo > 1:
    mid = (lo + hi) // 2
    if name(mid) == first:
        lo = mid
    else:
        hi = mid
out["rename"] = {"block": hi, "time": ts(hi), "from": first, "to": name(hi)}
log(out["rename"])
json.dump(out, open("sn12_detail.json", "w"), indent=1)
