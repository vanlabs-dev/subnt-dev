# PROTOTYPE, throwaway (issue #27). Writes a worst-case pass from the real one, for ?data=stress:
#   python3 scripts/prototype_make_stress.py public/prototype-pass.json public/prototype-pass.stress.json
# Long, CJK, emoji and one-letter names, extreme 30d and 7d moves, blank 7d figures, a large long-held premium,
# both owner flags (issue #28).
import json, sys

src, out = sys.argv[1], sys.argv[2]
p = json.load(open(src))
by = {s["netuid"]: s for s in p["subnets"]}

def put(n, key, v):
    if n in by:
        by[n]["cols"][key]["v"] = v

names = {
    35: "TTedu Decentralised Inference Collective",
    86: "ラックスドック分散計算ネットワーク",
    50: "🚀🚀 Synth",
    92: "R",
    64: "Chutes AI Serverless Compute For Everyone",
    99: "Axonry-Axonry-Axonry-Axonry",
}
for n, name in names.items():
    if n in by:
        by[n]["name"] = name
put(1, "ch30", 2400.0); put(1, "ch7", 95.0)
put(2, "ch30", -99.0); put(2, "ch7", -90.0)
for n in (3, 4, 5):
    put(n, "ch7", None)
put(8, "longPremium", 45.0)
# issue #28: both owner flags, alone and together, on long names and next to red signals
def flag(n, *fs):
    if n in by:
        by[n]["flags"] = [f for f in by[n]["flags"] if f not in fs] + list(fs)
flag(64, "ownerShareHigh", "ownerFreeAlphaHigh")
flag(35, "ownerFreeAlphaHigh")
flag(8, "ownerFreeAlphaHigh")
flag(4, "ownerShareHigh", "ownerFreeAlphaHigh", "gammaDiverted", "emissionBurnHigh")
json.dump(p, open(out, "w"))
