"""Cross-check against TaoStats: lifted TAO of longs and shorts per subnet (subnets/pools), against the chain
at the nearest block. Counts every call; reads the key from the environment, never prints it.
Usage: set -a; . ../../../.env; set +a; taostats_check.py"""
import json
import os
import time
import urllib.parse
import urllib.request

CALLS_FILE = "taostats_calls.txt"


def taostats(path, params):
    n = int(open(CALLS_FILE).read()) if os.path.exists(CALLS_FILE) else 0
    if n >= 200:
        raise RuntimeError("TaoStats budget of 200 calls reached")
    url = "https://api.taostats.io" + path + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"Authorization": os.environ["TAOSTATS_API_KEY"],
                                               "Accept": "application/json", "User-Agent": "research-script/0.1"})
    open(CALLS_FILE, "w").write(str(n + 1))
    with urllib.request.urlopen(req, timeout=60) as r:
        data = json.load(r)
    time.sleep(4)
    return data


if __name__ == "__main__":
    d = taostats("/v1/subnets/pools", {"limit": 200})
    json.dump(d, open("taostats_pools.json", "w"))
    rows = d.get("data", [])
    print(len(rows), sorted(rows[0].keys()) if rows else d)
