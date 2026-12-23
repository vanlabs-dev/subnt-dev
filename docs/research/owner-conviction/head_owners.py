"""Every subnet at one block: owner holdings on its own subnet, the owner's lock, auto-lock, conviction king.
Usage: head_owners.py [block]. Writes owners_<block>.json. Accounts kept only as tags."""
import json
import struct
import sys

from chain import HEAD, OTF, log, qmap, rpc, si_for
from owner import Reader, price, tag

url = OTF if len(sys.argv) > 1 else HEAD
si = si_for(url)
r = Reader(si, url)
block = int(sys.argv[1]) if len(sys.argv) > 1 else int(rpc(HEAD, "chain_getHeader", [])["number"], 16) - 2
h = r.hash(block)
M = {i: qmap(si, "SubtensorModule", i, h) for i in [
    "SubnetOwner", "SubnetOwnerHotkey", "OwnerCutAutoLockEnabled", "NetworkRegisteredAt", "SubnetTAO",
    "SubnetAlphaIn", "SubnetAlphaOut", "SubnetProtocolAlpha", "SubnetEmissionWeights", "SubnetAlphaOutEmission"]}
bal = qmap(si, "Swap", "SwapBalancer", h)
ur = si.query("SubtensorModule", "UnlockRate", block_hash=h).value
mr = si.query("SubtensorModule", "MaturityRate", block_hash=h).value
nets = sorted(n for n in M["SubnetTAO"] if n != 0)
owners = sorted({M["SubnetOwner"][n] for n in nets})
av = {}
for i in range(0, len(owners), 40):
    av.update(r.availability_many(owners[i:i + 40], h, nets))


def call(method, args):
    return rpc(url, "state_call", [method, "0x" + args.hex(), h])


def conviction(hk, n):
    out = call("StakeInfoRuntimeApi_get_hotkey_conviction", bytes.fromhex(si.ss58_decode(hk)) + struct.pack("<H", n))
    return int.from_bytes(bytes.fromhex(out[2:])[:16], "little") / 2**64


rows = []
for n in nets:
    own, ohk = M["SubnetOwner"][n], M["SubnetOwnerHotkey"].get(n)
    tot, locked, avail = av.get(own, {}).get(n, (0, 0, 0))
    locks = r.locks(own, n, h)
    perpetual = si.query("SubtensorModule", "DecayingLock", [own, n], block_hash=h).value is False
    kb = bytes.fromhex(call("StakeInfoRuntimeApi_get_most_convicted_hotkey_on_subnet", struct.pack("<H", n))[2:])
    king = si.ss58_encode(kb[1:33].hex()) if kb and kb[0] == 1 else None
    king_owner = si.query("SubtensorModule", "Owner", [king], block_hash=h).value if king else None
    ew = M["SubnetEmissionWeights"].get(n) or [0, 0, 0, 0, 0]
    q = (bal.get(n) or {}).get("quote")
    rows.append({
        "netuid": n, "owner": tag(own), "owner_hotkey": tag(ohk), "registered_at": M["NetworkRegisteredAt"].get(n),
        "auto_lock": bool(M["OwnerCutAutoLockEnabled"].get(n, False)),
        "owner_share": ew[2] / 2**64 if len(ew) > 2 else None,
        "alpha_out_emission": M["SubnetAlphaOutEmission"].get(n),
        "tao": M["SubnetTAO"][n], "alpha_in": M["SubnetAlphaIn"].get(n, 0), "alpha_out": M["SubnetAlphaOut"].get(n, 0),
        "protocol_alpha": M["SubnetProtocolAlpha"].get(n, 0), "quote_weight": q,
        "price": price(M["SubnetTAO"][n], M["SubnetAlphaIn"].get(n, 0), q),
        "owner_total": tot, "owner_locked": locked, "owner_available": avail,
        "owner_lock_rows": [{"hotkey": x["hotkey"], "to_owner_hotkey": x["hk_raw"] == ohk, "locked": x["locked"],
                             "conviction": x["conviction"], "last_update": x["last_update"]} for x in locks],
        "owner_perpetual": perpetual,
        "owner_hotkey_conviction": conviction(ohk, n) if ohk else None,
        "king": tag(king), "king_conviction": conviction(king, n) if king else None,
        "king_is_owner": king_owner == own if king else None,
    })
    log(n, rows[-1]["owner_total"] / 1e9, rows[-1]["owner_locked"] / 1e9)
json.dump({"block": block, "unlock_rate": ur, "maturity_rate": mr, "subnets": rows},
          open(f"owners_{block}.json", "w"), indent=1)
