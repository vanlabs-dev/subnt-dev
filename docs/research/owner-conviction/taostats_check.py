"""TaoStats cross-check of the SN12 exit: the owner's stake events on SN12. Counts every call; reads the
key from the environment, never prints it. Accounts kept only as tags.
Usage: set -a; . ../../../.env; set +a; taostats_check.py <path> [k=v ...]"""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

from chain import HEAD, si_for
from owner import tag

CALLS_FILE = "taostats_calls.txt"
SS58 = re.compile(r"5[1-9A-HJ-NP-Za-km-z]{47}")


def taostats(path, params):
    n = int(open(CALLS_FILE).read()) if os.path.exists(CALLS_FILE) else 0
    if n >= 200:
        raise RuntimeError("TaoStats budget of 200 calls reached")
    url = "https://api.taostats.io" + path + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"Authorization": os.environ["TAOSTATS_API_KEY"],
                                               "Accept": "application/json", "User-Agent": "research-script/0.1"})
    open(CALLS_FILE, "w").write(str(n + 1))
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            data = json.load(r)
    except urllib.error.HTTPError as e:
        data = {"http_error": e.code}
    time.sleep(4)
    return data


def scrub(v, own):
    if isinstance(v, dict):
        if "ss58" in v:
            return "acct:" + tag(v["ss58"])
        return {k: scrub(x, own) for k, x in v.items() if k != "id"}
    if isinstance(v, list):
        return [scrub(x, own) for x in v]
    if isinstance(v, str) and v.startswith("5") and len(v) == 48:
        return "acct:" + tag(v)
    if isinstance(v, str):
        return SS58.sub(lambda m: "acct:" + tag(m.group(0)), v)
    return v


if __name__ == "__main__":
    params = dict(a.split("=", 1) for a in sys.argv[2:])
    own = si_for(HEAD).query("SubtensorModule", "SubnetOwner", [int(params.get("netuid", 12))]).value
    params = {k: (own if v == "OWNER" else v) for k, v in params.items()}
    d = scrub(taostats(sys.argv[1], params), own)
    name = "taostats_" + sys.argv[1].strip("/").replace("/", "_") + "_" + params.get("netuid", "") + ".json"
    json.dump(d, open(name, "w"), indent=1)
    print(json.dumps(d)[:1500])
