"""Lending parameters, switches and open positions at one block. Usage: head.py [block]"""
import json
import sys
from collections import Counter

from chain import HEAD, OTF, qmap, qval, rpc, si_for

url = OTF if len(sys.argv) > 1 else HEAD
si = si_for(url)
h = rpc(url, "chain_getBlockHash", [int(sys.argv[1])]) if len(sys.argv) > 1 else rpc(url, "chain_getFinalizedHead", [])
num = int(rpc(url, "chain_getHeader", [h])["number"], 16)
spec = rpc(url, "state_getRuntimeVersion", [h])["specVersion"]
out = {"block": num, "spec": spec}
for v in ["IsShortingEnabled", "IsLongingEnabled", "IsBuyLongingEnabled", "ShortFunding", "ShortParamsStore",
          "LongParamsStore", "LendingParamsStore", "MaxPositionsPerHolderStore", "TotalPositions"]:
    try:
        out[v] = qval(si, "Lending", v, h)
    except Exception as e:  # noqa: BLE001
        out[v] = f"n/a: {str(e)[:60]}"
out["FlowShortMinHold"] = qval(si, "SubtensorModule", "FlowShortMinHold", h)
for m in ["Positions", "LongPositions", "BuyLongPositions"]:
    d = qmap(si, "Lending", m, h)
    out[m] = {"count": len(d), "subnets": len({k[0] for k in d}),
              "opened_at_min": min((v["opened_at"] for v in d.values()), default=None),
              "by_netuid": dict(Counter(k[0] for k in d).most_common(10))}
print(json.dumps(out, indent=1, default=str))
