import asyncio, json, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rpc import Rpc, PUBLIC
async def main():
    r = Rpc(PUBLIC)
    h = await r.call("chain_getBlockHash", [])
    v = await r.call("state_getRuntimeVersion", [h])
    raw = await r.call("state_call", ["Metadata_metadata_at_version", "0x0f000000", h])
    json.dump({"spec": v["specVersion"], "hash": h, "hex": raw}, open("head_meta.json","w"))
    print(v["specVersion"], len(raw))
asyncio.run(main())
