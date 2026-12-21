"""Fetch V15 metadata once per spec at a block inside that spec's window.

Reads boundaries.json; for each spec picks first_block_new_state + 20.
Writes metadata/<spec>.json ({block, hash, spec, hex}).
Usage: uv run python -I fetch_metadata.py
"""
import asyncio, json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from rpc import Rpc, ARCHIVES

os.makedirs(os.path.join(HERE, "metadata"), exist_ok=True)


async def main():
    b = json.load(open(os.path.join(HERE, "boundaries.json")))
    picks = [(b["bounds"][0]["spec_before"], b["lo"])]
    picks += [(x["spec"], x["first_block_new_state"] + 20) for x in b["bounds"]]
    rpc = Rpc(ARCHIVES)
    for spec, blk in picks:
        out = os.path.join(HERE, "metadata", f"{spec}.json")
        if os.path.exists(out):
            continue
        s, h = await rpc.spec_at(blk)
        assert s == spec, (s, spec, blk)
        raw = await rpc.call("state_call", ["Metadata_metadata_at_version", "0x0f000000", h])
        json.dump({"spec": spec, "block": blk, "hash": h, "hex": raw}, open(out, "w"))
        print(spec, blk, len(raw) // 2, "bytes", flush=True)
    await rpc.close()

asyncio.run(main())
