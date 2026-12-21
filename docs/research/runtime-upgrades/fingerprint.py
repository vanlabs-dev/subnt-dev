"""Shape fingerprints of the items subnt-dev reads, per spec, and diffs per upgrade.

Input: metadata/<spec>.json (from fetch_metadata.py). Decodes with the SDK's own
codec (bittensor_core), so the shapes are what the SDK sees.
Shape = SCALE-relevant structure: field names, variant names and indices,
primitive widths, compact/seq/array/tuple. Docs, Rust paths and typeName aliases
are excluded. Storage also fingerprints key types, hashers, modifier, and the
default bytes (reported apart, since a default change is a meaning change).
Usage: uv run python -I fingerprint.py  -> fingerprints.json, prints diff table.
"""
import glob, hashlib, json, os, sys
from bittensor._transport.codec import RuntimeCodec, strip_option_opaque_metadata

HERE = os.path.dirname(os.path.abspath(__file__))

STORAGE = {
    "SubtensorModule": [
        "SubnetTAO", "SubnetAlphaIn", "SubnetAlphaOut", "SubnetProtocolAlpha", "SubnetMovingPrice",
        "SubnetTaoInEmission", "SubnetExcessTao", "SubnetCumulativeTaoEmission", "SubnetEmissionWeights",
        "SubnetGammaEmission", "RootProp", "TaoWeight", "HotkeyLock", "DecayingHotkeyLock", "Owner",
        "SubnetOwner", "NetworkRegisteredAt", "NetworkImmunityPeriod", "SubnetAlphaOutEmission",
        "MinerBurned", "SubnetEmissionEnabled", "NetworkRegistrationAllowed", "TransferToggle",
        "SubnetEpochConsensus", "SubtokenEnabled", "FirstEmissionBlockNumber", "SubnetMechanism",
        "SubnetIdentitiesV3", "TaoInRefundDeploymentBlock", "SubnetworkN", "TotalNetworks", "SubnetLimit",
        "UnlockRate", "EmissionGateBar", "EmissionBarRank", "EmissionBarQuantile", "TaoUsdPrice",
        "PoolLiquidityTaxBps", "PendingPoolLiquidityTax", "OwnerCutAutoLockEnabled",
        "PendingServerEmission", "PendingValidatorEmission", "PendingRootAlphaDivs", "PendingOwnerCut",
        "PendingGammaEmission", "TotalHotkeyAlpha",
    ],
    "AlphaAssets": ["AlphaBurned"],
    "Swap": ["SwapBalancer", "FeeRate"],
    "Lending": ["ShortLiftTotal", "LongLiftTotal", "ShortProceedsTotal", "Positions",
                "LongCollateralTotal", "ShortSlowPrice"],
    "System": ["Events", "LastRuntimeUpgrade", "Number"],
    "Timestamp": ["Now"],
}
APIS = {
    "SubnetInfoRuntimeApi": ["get_all_emission_gate_info", "get_emission_gate_info", "get_credited_flow",
                             "get_all_credited_flow", "get_flow_params", "get_subnet_to_prune",
                             "get_subnet_emission_weights_v2"],
    "StakeInfoRuntimeApi": ["get_most_convicted_hotkey_on_subnet"],
    "LendingRuntimeApi": ["market_v2"],
    "SwapRuntimeApi": ["current_alpha_price_all", "sim_swap_tao_for_alpha", "sim_swap_alpha_for_tao"],
}
EVENTS = {
    ("pallet_subtensor", "pallet", "Event"): [
        "PoolLiquidityTaxed", "PoolLiquidityTaxBpsSet", "GammaMinted", "GammaEmissionMinted",
        "NetworkRemoved", "NetworkAdded"],
    ("frame_system", "pallet", "Event"): ["CodeUpdated"],
}
CONST_PALLETS = ["SubtensorModule", "Swap", "Lending", "AlphaAssets"]


def shape(reg, tid, stack=()):
    if tid is None:
        return "?"
    if tid in stack:
        return f"rec{stack.index(tid)}"
    t = reg[tid]["type"]
    d = t["def"]
    st = stack + (tid,)
    k = next(iter(d))
    v = d[k]
    if k == "primitive":
        return v
    if k == "composite":
        fs = v.get("fields", [])
        return "{" + ",".join(f"{f.get('name') or ''}:{shape(reg, f['type'], st)}" for f in fs) + "}"
    if k == "variant":
        vs = v.get("variants", [])
        return "<" + "|".join(
            f"{x['index']}.{x['name']}(" + ",".join(f"{f.get('name') or ''}:{shape(reg, f['type'], st)}"
                                                for f in x.get("fields", [])) + ")" for x in vs) + ">"
    if k == "sequence":
        return f"[{shape(reg, v['type'], st)}]"
    if k == "array":
        return f"[{shape(reg, v['type'], st)};{v['len']}]"
    if k == "tuple":
        return "(" + ",".join(shape(reg, x, st) for x in (v if isinstance(v, list) else v.get("fields", []))) + ")"
    if k == "compact":
        return f"Compact<{shape(reg, v['type'], st)}>"
    if k in ("bitSequence", "bit_sequence"):
        return "BitSeq"
    return f"{k}:{json.dumps(v, sort_keys=True)}"


def tstr(reg, s):
    """Shape of an SDK type string like 'scale_info::42'."""
    if s.startswith("scale_info::"):
        return shape(reg, int(s.split("::")[1]))
    return s


def fp_spec(path):
    d = json.load(open(path))
    mb = strip_option_opaque_metadata(bytes.fromhex(d["hex"][2:]))
    c = RuntimeCodec(mb, spec_version=d["spec"], transaction_version=1)
    reg = {t["id"]: t for t in c.registry_types()}
    out = {"storage": {}, "defaults": {}, "api": {}, "event": {}, "event_index": {}, "const": {}}
    for pal, names in STORAGE.items():
        for n in names:
            key = f"{pal}.{n}"
            try:
                e = c.storage_entry(pal, n)
            except Exception:
                out["storage"][key] = None
                continue
            out["storage"][key] = json.dumps({
                "keys": [tstr(reg, p) for p in e.param_types], "hashers": e.param_hashers,
                "modifier": e.modifier, "value": tstr(reg, e.value_type)})
            out["defaults"][key] = e.default_bytes.hex()
    ram = c.runtime_api_map
    for api, ms in APIS.items():
        for m in ms:
            key = f"{api}.{m}"
            x = ram.get(api, {}).get(m)
            out["api"][key] = None if x is None else json.dumps({
                "inputs": [(i[0], tstr(reg, i[1])) for i in x["inputs"]], "output": tstr(reg, x["output"])})
    for path_, evs in EVENTS.items():
        t = next((t for t in reg.values() if tuple(t["type"].get("path", [])) == path_), None)
        variants = {v["name"]: v for v in t["type"]["def"]["variant"]["variants"]} if t else {}
        for ev in evs:
            key = f"{path_[0]}.{ev}"
            v = variants.get(ev)
            out["event"][key] = None if v is None else json.dumps(
                [(f.get("name"), shape(reg, f["type"])) for f in v.get("fields", [])])
            out["event_index"][key] = None if v is None else v["index"]
    ir = c.metadata_ir()
    for p in ir.pallets:
        if p.name in CONST_PALLETS:
            for cn in p.constants:
                name = cn if isinstance(cn, str) else cn.get("name")
                try:
                    val = c.constant(p.name, name)
                except Exception as ex:  # noqa: BLE001
                    val = f"ERR {ex}"
                out["const"][f"{p.name}.{name}"] = json.dumps(val, default=str, sort_keys=True)
    return d["spec"], d["block"], out


def h(s):
    return None if s is None else hashlib.sha256(s.encode()).hexdigest()[:12]


def main():
    specs = []
    for p in glob.glob(os.path.join(HERE, "metadata", "*.json")):
        specs.append(fp_spec(p))
    specs.sort()
    json.dump({str(s): {"block": b, "fp": f} for s, b, f in specs}, open(os.path.join(HERE, "fingerprints.json"), "w"), indent=1)
    rows = []
    for (s0, _, a), (s1, _, b) in zip(specs, specs[1:]):
        changes = []
        for cat in ("storage", "api", "event", "event_index", "const", "defaults"):
            for k in sorted(set(a[cat]) | set(b[cat])):
                x, y = a[cat].get(k), b[cat].get(k)
                if x == y:
                    continue
                kind = "added" if x is None else "removed" if y is None else "changed"
                changes.append(f"{cat}:{k}:{kind}")
        rows.append((s0, s1, changes))
        print(f"{s0}->{s1}: {len(changes)}")
        for ch in changes:
            print("   ", ch)
    # items absent at every spec
    last = specs[-1][2]
    for cat in ("storage", "api", "event"):
        never = [k for k in last[cat] if all(sp[2][cat].get(k) is None for sp in specs)]
        if never:
            print("absent in every spec:", cat, never)


if __name__ == "__main__":
    main()
