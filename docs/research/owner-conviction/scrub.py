"""Replace every SS58 address in JSON files with its 8-character tag and drop TaoStats `id` fields.
Usage: scrub.py <file.json> ..."""
import json
import re
import sys

from owner import tag

SS58 = re.compile(r"5[1-9A-HJ-NP-Za-km-z]{47}")


def sc(v):
    if isinstance(v, dict):
        return {k: sc(x) for k, x in v.items() if k != "id"}
    if isinstance(v, list):
        return [sc(x) for x in v]
    if isinstance(v, str):
        return SS58.sub(lambda m: "acct:" + tag(m.group(0)), v)
    return v


for p in sys.argv[1:]:
    json.dump(sc(json.load(open(p))), open(p, "w"), indent=1)
