# Runtime upgrades 491 to 600

Measured 2026-12-22 for [Keep formulas right after a runtime upgrade](https://github.com/vanlabs-dev/subnt-dev/issues/14). Scripts and small outputs are in [`runtime-upgrades/`](runtime-upgrades/). Per-spec metadata and fingerprints are not kept: `fetch_metadata.py` and `fingerprint.py` rebuild them from the OTF archive.

## 1. Upgrades

"First block" is the first block whose state reports the new spec. It holds `CodeUpdated` (checked on all 15) and ran the old code. `LastRuntimeUpgrade` flips one block later. Lead is go-live minus GitHub release time. Times are UTC, 2026.

| Spec | First block | Live | Release | Lead | Testnet ahead |
|---|---|---|---|---|---|
| 491 | 9,520,960 | 11-16 18:54 | 11-16 17:16 | 1h38 | 1h49 |
| 492 | 9,542,321 | 11-19 18:06 | 11-19 17:20 | 0h46 | 18h26 |
| 493 | 9,549,412 | 11-20 17:46 | 11-20 17:13 | 0h32 | 0h41 |
| 494 | 9,570,596 | 11-23 16:27 | 11-23 14:59 | 1h27 | 1h43 |
| 495 | 9,578,500 | 11-24 18:47 | 11-24 18:08 | 0h39 | 2h39 |
| 497 | 9,587,045 | 11-25 23:16 | 11-25 22:58 | 0h18 | 0h27 |
| 498 | 9,638,795 | 12-03 03:46 | 12-02 19:44 | 8h02 | 8h08 |
| 499 | 9,679,903 | 12-08 20:50 | 12-05 01:36 | 3d19h | 3d20h |
| 501 | 9,693,957 | 12-10 19:41 | 12-10 19:20 | 0h21 | 2h03 |
| 502 | 9,695,241 | 12-10 23:58 | 12-15 00:11 | -4d0h | 1h37 |
| 506 | 9,729,425 | 12-15 17:57 | 12-15 16:20 | 1h36 | 1h55 |
| 507 | 9,730,747 | 12-15 22:21 | 12-15 23:34 | -1h13 | 0h51 |
| 508 | 9,737,440 | 12-16 20:40 | 12-16 20:37 | 0h03 | 0h24 |
| 509 | 9,750,433 | 12-18 16:00 | 12-18 15:51 | 0h08 | 0h18 |
| 600 | 9,751,811 | 12-18 20:36 | 12-18 19:41 | 0h55 | 1h03 |

- 491 went live 11-16. 11-19 is when 492 went live.
- Median lead is 39 min.
- 502 and 507 were published after go-live. Their tag commits were also written after go-live: v502 at 12-11 00:13, v507 at 12-15 23:03 on branch `release-507-deployed`. Their diffs may not be the code that ran.
- Testnet ran every spec first: median 1h43, minimum 18 min.

## 2. Shape changes

One metadata sample per spec (V15, SDK codec).

What was fingerprinted:
- 59 storage items: keys, hashers, value type, default bytes
- 12 API methods
- 7 events: field names and types, plus index
- 76 constants

| Upgrade | Changed | Added |
|---|---|---|
| 493 | `GammaMinted`, `GammaEmissionMinted` fields | |
| 498 | | `get_subnet_emission_weights_v2` |
| 506 | | 6 Lending items, `SubnetCumulativeTaoEmission`, `market_v2` |
| 508 | `Lending.Positions` | `PoolLiquidityTaxBps`, `PoolLiquidityTaxed`, `PoolLiquidityTaxBpsSet` |
| 509 | `PoolLiquidityTaxed` fields | `PendingPoolLiquidityTax`, 5 gate and flow views |
| other 10 (incl. 600) | none | none |

- Nothing was removed.
- No constant, default or event index changed.
- `System.Events` changed in 8 of the 15 upgrades.

## 3. Meaning changes (diff skim)

- 13 of 15 upgrades touched the implementation files.
- 497 and 507 only bumped the spec number.
- 7 upgrades changed logic behind a read item without changing its shape.

| Upgrade | Item: change | Conf. |
|---|---|---|
| 491 | Lock rows: owner locks migrated into `HotkeyLock` | high |
| 499 | `PendingGammaEmission`: a removed target's share moves to server | medium |
| 502 | `SubnetAlphaOut`: root-only validator alpha recycled | low (tag) |
| 506 | Gate shares: (1-MinerBurned) weight dropped (checked) | high |
| 506 | `SubnetEmissionWeights`: 33% burn cap and miner floor dropped | high |
| 508 | `SubnetAlphaOut`: one-shot reconcile migration (checked) | high |
| 508 | `market_v2`: `staker_yield_bps` is now an EMA | high |
| 508 | `SubnetAlphaIn`, lending totals: residual burns, forced settles | medium/low |
| 509 | Gate fields: same at defaults; root toggles change them | high |
| 600 | `flow_rank`: divided by sqrt(`SubnetTAO`) | high |

Migrations sit outside the cited files.

## 4. Upgrade signal

| Signal | SDK | RPC calls |
|---|---|---|
| `state_getRuntimeVersion` | `client.spec_version()`, `snapshot.spec_version()` | Head: 0 within the 12 s TTL, else 1. Past block: 1 |
| `LastRuntimeUpgrade` | storage descriptor | 1, lags one block |
| `CodeUpdated` | `System.Events` of that block | 1 per block |

- Each new block hash already costs the SDK a `state_getRuntimeVersion(parent)` call.
- The SDK has no subscription to runtime changes.

## 5. SDK 11.3.15

- **Decoding:** per-block live metadata (`_transport/runtime.py:178-198`). No pinned spec; reads do no spec check.
- **Loud:**
  - A renamed or removed storage item raises `StorageFunctionNotFound`. Verified.
  - A renamed or removed runtime API raises `RuntimeApiNotFound`.
  - Both are `ValueError`. Bytes that do not match the metadata raise `ValueError`. One bad event fails the whole event list.
- **Silent:**
  - A type change decodes cleanly into new keys or widths.
  - A missing key returns the item's default: `SubnetTAO[65000]` returned 0.
  - `reads/` helpers swallow errors into defaults.
  - Meaning changes give no signal.
- **Unverified:** the head codec is cached for 12 s. At the first block, a runtime call may decode with the old metadata.

## Files

In [`runtime-upgrades/`](runtime-upgrades/), run with `uv run`:

- `bisect_specs.py`, `boundary_details.py`: spec boundaries on Finney. Output `boundaries.json`, `boundary_details.json`.
- `testnet_times.py`, `testnet_probe.py`: the same on testnet. Output `testnet_boundaries.json`, `testnet_times.json`.
- `fetch_metadata.py`, `fingerprint.py`: metadata per spec and the shape fingerprint of every item subnt-dev reads. The item list is in `fingerprint.py`. Output `fingerprint_diff.txt`.
- `files.txt`, `diffstat.txt`: the Subtensor paths behind the items read, and `git diff --stat` per upgrade.
- `table.py`, `rpc.py`, `probe_head.py`: the upgrade table, the RPC helper, an SDK probe at the head.
