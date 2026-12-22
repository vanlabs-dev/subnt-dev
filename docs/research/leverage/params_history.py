"""Lending switches and duration parameters at blocks from the launch of lending to now, read from the
OTF archive, to find when each changed. Usage: params_history.py start end step"""
import json
import sys

from chain import ONF, qval, rpc, si_for, log

start, end, step = map(int, sys.argv[1:4])
url = ONF
si = si_for(url)
rows = []
for b in list(range(start, end, step)) + [end]:
    h = rpc(url, "chain_getBlockHash", [b])
    row = {"block": b, "spec": rpc(url, "state_getRuntimeVersion", [h])["specVersion"]}
    for v in ["IsShortingEnabled", "IsLongingEnabled", "IsBuyLongingEnabled", "ShortParamsStore", "LongParamsStore"]:
        try:
            row[v] = qval(si, "Lending", v, h)
        except Exception:  # noqa: BLE001
            row[v] = None
    log(json.dumps(row))
    rows.append(row)
print(json.dumps(rows))
