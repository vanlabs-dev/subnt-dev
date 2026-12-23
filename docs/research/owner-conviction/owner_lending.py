"""Owners with lending positions on their own subnet at the head: buying longs (alpha collateral, lifts the
price) and shorts. Writes owner_lending_<block>.json. Accounts only as tags."""
import json

from chain import HEAD, rpc, si_for
from owner import Reader, price, tag

si = si_for(HEAD)
r = Reader(si, HEAD)
block = int(rpc(HEAD, "chain_getHeader", [])["number"], 16) - 2
h = r.hash(block)
own = {k.value if not isinstance(k, (list, tuple)) else k[0].value: v.value
       for k, v in si.query_map("SubtensorModule", "SubnetOwner", block_hash=h, page_size=1000)}
rows = []
for item in ["BuyLongPositions", "LongPositions", "Positions"]:
    for k, v in si.query_map("Lending", item, block_hash=h, page_size=1000):
        n, holder = k[0].value, k[1].value
        if own.get(n) == holder:
            x = v.value
            rows.append({"netuid": n, "kind": item, "holder": tag(holder),
                         "lifted_tao": x.get("lifted_tao"), "collateral": x.get("collateral"), "q": x.get("q"),
                         "opened_at": x.get("opened_at")})
json.dump({"block": block, "rows": rows}, open(f"owner_lending_{block}.json", "w"), indent=1)
for x in rows:
    print(x)
