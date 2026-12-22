"""Positions that ended between two hourly passes, from series.jsonl.gz. A position is its map, subnet, opening
block and size. Writes ends.json: one row per ended position with its size against the pool."""
import gzip
import json


def load():
    """The hourly passes, merged from the series*.jsonl reads into series.jsonl.gz, in block order."""
    with gzip.open("series.jsonl.gz", "rt") as f:
        return [json.loads(line) for line in f]


def pid(k, v):
    """Map, subnet, opening block and size. The holder is left out: a coldkey swap re-keys a position."""
    m, n, _ = k.split(":")
    return f"{m}:{n}:{v['opened_at']}:{v['lifted_tao']}:{v.get('q', 0)}"


if __name__ == "__main__":
    rows = load()
    ends, opens = [], []
    for a, b in zip(rows, rows[1:]):
        pa = {pid(k, v): (k, v) for k, v in a["positions"].items()}
        pb = {pid(k, v): (k, v) for k, v in b["positions"].items()}
        for p in pa.keys() - pb.keys():
            k, v = pa[p]
            m, n, who = k.split(":")
            y = a["subnets"].get(n, {}).get("SubnetTAO") or float("nan")
            size = v["lifted_tao"] if m == "BuyLongPositions" else v["lifted_tao"] + v["proceeds"]
            ends.append({"map": m, "netuid": int(n), "who": who, "opened_at": v["opened_at"], "after": a["block"],
                         "before": b["block"], "size_tao": size / 1e9, "size_pct_pool": 100 * size / y, "pos": v})
        for p in pb.keys() - pa.keys():
            k, v = pb[p]
            m, n, who = k.split(":")
            y = b["subnets"].get(n, {}).get("SubnetTAO") or float("nan")
            size = v["lifted_tao"] if m == "BuyLongPositions" else v["lifted_tao"] + v["proceeds"]
            opens.append({"map": m, "netuid": int(n), "who": who, "opened_at": v["opened_at"], "size_pct_pool": 100 * size / y,
                          "size_tao": size / 1e9})
    json.dump({"blocks": [rows[0]["block"], rows[-1]["block"]], "ends": ends, "opens": opens}, open("ends.json", "w"), indent=1)
    for m in ["BuyLongPositions", "Positions"]:
        e = [x for x in ends if x["map"] == m]
        o = [x for x in opens if x["map"] == m]
        print(m, "opened", len(o), "ended", len(e), "ends over 1% of pool", sum(1 for x in e if x["size_pct_pool"] > 1))
    for x in sorted(ends, key=lambda x: -x["size_pct_pool"])[:15]:
        print(x["map"][:3], x["netuid"], x["opened_at"], x["after"], f"{x['size_tao']:.1f} TAO {x['size_pct_pool']:.2f}%")
