"""UTC time of blocks. Usage: block_times.py b1 b2 ..."""
import sys
from datetime import datetime, timezone

from chain import ONF, rpc
from series import le, tw128

for b in map(int, sys.argv[1:]):
    h = rpc(ONF, "chain_getBlockHash", [b])
    t = le(rpc(ONF, "state_getStorage", ["0x" + (tw128("Timestamp") + tw128("Now")).hex(), h])) // 1000
    print(b, datetime.fromtimestamp(t, timezone.utc).strftime("%Y-%m-%d %H:%M"))
