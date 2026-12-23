"""SN12: owner stake, lock, free TAO and pool every STEP blocks from A to B. Writes sn12_series.jsonl."""
import json
import sys

from chain import OTF, log, rpc, si_for
from owner import Reader, price, tag

N = 12
A, B, STEP = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3])
OUT = sys.argv[4] if len(sys.argv) > 4 else "sn12_series.jsonl"
si = si_for(OTF)
r = Reader(si, OTF)
h0 = r.hash(B)
own = r.q("SubnetOwner", [N], h0)


def row(b):
    h = r.hash(b)
    raw = r.raw([("SubtensorModule", "SubnetTAO", [N]), ("SubtensorModule", "SubnetAlphaIn", [N]),
                 ("SubtensorModule", "SubnetOwner", [N]), ("System", "Account", [own]),
                 ("Swap", "SwapBalancer", [N])], h)
    u = lambda x: int.from_bytes(x[:8], "little") if x else 0
    tao, ain = u(raw[0]), u(raw[1])
    owner_now = si.ss58_encode(raw[2].hex()) if raw[2] else None
    free = int.from_bytes(raw[3][16:32], "little") if raw[3] else 0  # AccountInfo: nonce, consumers, providers, sufficients, then free
    wq = int.from_bytes(raw[4][:8], "little") if raw[4] else None
    av = r.availability(own, N, h)
    return {"block": b, "tao": tao, "alpha_in": ain, "price": price(tao, ain, wq), "owner": tag(owner_now),
            "owner_free_tao": free, "owner_total": av[0] if av else None, "owner_locked": av[1] if av else None,
            "nonce": int.from_bytes(raw[3][:4], "little") if raw[3] else None}


with open(OUT, "a") as f:
    for b in range(A, B + 1, STEP):
        x = row(b)
        f.write(json.dumps(x) + "\n")
        f.flush()
        log(b, x["price"], x["owner_total"], x["owner_free_tao"], x["nonce"])
