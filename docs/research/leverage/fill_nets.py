"""Add pool and lending values of netuids 141 to 160 to rows of series*.jsonl read before NETS covered them."""
import glob
import json

from chain import ONF, rpc
from series import LEND, SUB, key, le

for f in glob.glob("series*.jsonl"):
    rows = [json.loads(l) for l in open(f)]
    for r in rows:
        if r.get("filled"):
            continue
        h = rpc(ONF, "chain_getBlockHash", [r["block"]])
        keys, names = [], []
        for n in range(141, 161):
            for i in SUB:
                keys.append(key("SubtensorModule", i, n)); names.append((i, n))
            for i in LEND:
                keys.append(key("Lending", i, n)); names.append((i, n))
            keys.append(key("Swap", "SwapBalancer", n, "t64")); names.append(("SwapBalancer", n))
        ch = dict(rpc(ONF, "state_queryStorageAt", [keys, h])[0]["changes"])
        for (i, n), k in zip(names, keys):
            if ch.get(k) is not None:
                r["subnets"].setdefault(str(n), {})[i] = le(ch[k])
        r["subnets"] = {n: d for n, d in r["subnets"].items() if "SubnetTAO" in d}
        r["filled"] = True
    with open(f, "w") as out:
        for r in rows:
            out.write(json.dumps(r) + "\n")
