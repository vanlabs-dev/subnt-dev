"""Find every spec boundary on Finney between LO and head.

Boundary n = first block whose post-state (state_getRuntimeVersion at hash(n))
reports the new spec. Specs increase monotonically, so bisect on spec > spec(lo).
Usage: uv run python -I bisect_specs.py [lo] [url] [outfile]
"""
import asyncio, json, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rpc import Rpc, ARCHIVES

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), sys.argv[3] if len(sys.argv) > 3 else "boundaries.json")


async def main():
    lo = int(sys.argv[1]) if len(sys.argv) > 1 else 9_500_000
    urls = [sys.argv[2]] if len(sys.argv) > 2 else ARCHIVES
    rpc = Rpc(urls)
    head = int((await rpc.call("chain_getHeader"))["number"], 16)
    cache = {}

    async def spec(n):
        if n not in cache:
            cache[n] = (await rpc.spec_at(n))[0]
        return cache[n]

    s_lo, s_hi = await spec(lo), await spec(head)
    print(f"lo {lo} spec {s_lo}; head {head} spec {s_hi}", flush=True)
    bounds = []
    cur = lo
    while await spec(cur) != s_hi:
        a, b = cur, head  # spec(a) = s, spec(b) > s
        s = await spec(a)
        while b - a > 1:
            m = (a + b) // 2
            if await spec(m) > s:
                b = m
            else:
                a = m
        new = await spec(b)
        bounds.append({"spec_before": s, "spec": new, "first_block_new_state": b})
        print(f"  {s} -> {new} at {b}", flush=True)
        json.dump({"lo": lo, "head": head, "bounds": bounds}, open(OUT, "w"), indent=1)
        cur = b
    json.dump({"lo": lo, "head": head, "head_spec": s_hi, "bounds": bounds, "calls": rpc.calls}, open(OUT, "w"), indent=1)
    print("calls", rpc.calls)
    await rpc.close()

asyncio.run(main())
