"""Compare TaoStats subnets/pools (taostats_pools.json) with the chain at the same block."""
import json
from collections import Counter

from chain import ONF, si_for
from series import read_block

d = json.load(open("taostats_pools.json"))["data"]
blocks = Counter(r["block_number"] for r in d)
b = blocks.most_common(1)[0][0]
row = read_block(ONF, si_for(ONF), b)
diff = {"lifted_tao_long": [], "lifted_tao_short": [], "tao_in_pool": [], "alpha_in_pool": []}
chain_of = {"lifted_tao_long": "LongLiftTotal", "lifted_tao_short": "ShortLiftTotal", "tao_in_pool": "SubnetTAO",
            "alpha_in_pool": "SubnetAlphaIn"}
for r in d:
    if r["block_number"] != b or str(r["netuid"]) not in row["subnets"] or r["netuid"] == 0:
        continue
    s = row["subnets"][str(r["netuid"])]
    for f, c in chain_of.items():
        diff[f].append(int(r[f] or 0) - s.get(c, 0))
out = {"block": b, "subnets": len(diff["tao_in_pool"])}
for f, v in diff.items():
    out[f] = {"exact": sum(1 for x in v if x == 0), "max_abs_rao": max(abs(x) for x in v)}
print(json.dumps(out, indent=1))
json.dump(out, open("taostats_compare.json", "w"), indent=1)
