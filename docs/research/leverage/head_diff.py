"""Buying longs that ended or opened between the last hourly pass and a later block. Usage: head_diff.py B"""
import sys

from chain import ONF, qmap, rpc, si_for
from ends import load

B = int(sys.argv[1])
last = load()[-1]
si = si_for(ONF)
now = qmap(si, "Lending", "BuyLongPositions", rpc(ONF, "chain_getBlockHash", [B]))
a = {(int(k.split(":")[1]), v["opened_at"], v["lifted_tao"]) for k, v in last["positions"].items() if k.startswith("BuyLong")}
b = {(n, v["opened_at"], v["lifted_tao"]) for (n, _), v in now.items()}
y = {int(n): s["SubnetTAO"] for n, s in last["subnets"].items()}
print("pass", last["block"], "->", B)
print("ended:", [(n, o, round(100 * L / y[n], 3)) for n, o, L in sorted(a - b)])
print("opened:", [(n, o, round(100 * L / y.get(n, 1), 3)) for n, o, L in sorted(b - a)])
