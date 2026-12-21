"""Probe testnet: head spec, and whether old block state is served (archive)."""
import asyncio, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rpc import Rpc, TESTNET
async def main():
    r = Rpc(TESTNET)
    hdr = await r.call("chain_getHeader"); head = int(hdr["number"], 16)
    print("head", head, (await r.spec_at(head))[0])
    for back in (100, 1000, 10000, 100000):
        try:
            print(back, (await r.spec_at(head - back))[0])
        except Exception as e:
            print(back, "ERR", str(e)[:100]); break
    await r.close()
asyncio.run(main())
