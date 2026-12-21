"""Timestamp.Now at each testnet boundary; compare with mainnet live time.
Usage: uv run python -I testnet_times.py
"""
import asyncio, json, os, sys, datetime as dt
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from rpc import Rpc, TESTNET, storage_key


async def main():
    tb = json.load(open(os.path.join(HERE, "testnet_boundaries.json")))["bounds"]
    main_ = {x["spec"]: x for x in json.load(open(os.path.join(HERE, "boundary_details.json")))}
    rpc = Rpc(TESTNET)
    k = storage_key("Timestamp", "Now")
    out = []
    print("| Spec | Testnet block | Testnet UTC | Mainnet UTC | Testnet ahead by |")
    print("|---|---|---|---|---|")
    for x in tb:
        h = await rpc.block_hash(x["first_block_new_state"])
        ts = int.from_bytes(bytes.fromhex((await rpc.call("state_getStorage", [k, h]))[2:]), "little") / 1000
        t = dt.datetime.fromtimestamp(ts, dt.UTC)
        m = main_.get(x["spec"])
        mt = dt.datetime.strptime(m["utc"], "%Y-%m-%d %H:%M:%S").replace(tzinfo=dt.UTC) if m else None
        ahead = (mt - t) if mt else None
        out.append({"spec": x["spec"], "block": x["first_block_new_state"], "utc": t.isoformat(),
                    "mainnet_utc": mt.isoformat() if mt else None,
                    "ahead_hours": round(ahead.total_seconds() / 3600, 2) if ahead else None})
        print(f"| {x['spec']} | {x['first_block_new_state']:,} | {t:%Y-%m-%d %H:%M} | {mt:%Y-%m-%d %H:%M} | {ahead} |" if mt
              else f"| {x['spec']} | {x['first_block_new_state']:,} | {t:%Y-%m-%d %H:%M} | not on mainnet | |")
    json.dump(out, open(os.path.join(HERE, "testnet_times.json"), "w"), indent=1)
    await rpc.close()

asyncio.run(main())
