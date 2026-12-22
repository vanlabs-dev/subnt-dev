"""Netuids dissolved and re-registered in the window: NetworkRegisteredAt differs between two blocks.
Usage: dissolved.py a b"""
import sys

from chain import ONF, rpc
from series import key, le

a, b = int(sys.argv[1]), int(sys.argv[2])
keys = [key("SubtensorModule", "NetworkRegisteredAt", n) for n in range(1, 161)]
vals = []
for blk in (a, b):
    h = rpc(ONF, "chain_getBlockHash", [blk])
    vals.append(dict(rpc(ONF, "state_queryStorageAt", [keys, h])[0]["changes"]))
for n, k in zip(range(1, 161), keys):
    ra, rb = le(vals[0].get(k)), le(vals[1].get(k))
    if ra != rb:
        print(n, "registered at", ra, "->", rb)
