"""Merge the raw reads into the committed files: series*.jsonl into series.jsonl.gz (one pass a block, in
block order), and the result lines of the test workers' logs (test_*.log) into tests.jsonl."""
import glob
import gzip
import json

seen = {}
for f in sorted(glob.glob("test_*.log")):
    for line in open(f):
        if '{"netuid"' in line:
            t = json.loads(line[line.index("{"):])
            t["kind"] = "buy-long open" if "opens_in_block" in t else (
                "buy-long close" if any(e.startswith("BuyLong") for e in t["events"]) else "short close")
            seen[(t["kind"], t["netuid"], t["block"])] = t
if seen:
    with open("tests.jsonl", "w") as out:
        for k in sorted(seen):
            out.write(json.dumps(seen[k]) + "\n")
rows = {}
for f in glob.glob("series*.jsonl"):
    for line in open(f):
        r = json.loads(line)
        r.pop("filled", None)
        rows[r["block"]] = r
if rows:
    with gzip.open("series.jsonl.gz", "wt") as out:
        for b in sorted(rows):
            out.write(json.dumps(rows[b]) + "\n")
print(len(seen), "tests,", len(rows), "passes")
