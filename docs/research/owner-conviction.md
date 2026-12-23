# How owner holdings, locks and wallet moves show on the chain

Research for [issue #25](https://github.com/vanlabs-dev/subnt-dev/issues/25). Map: [issue #1](https://github.com/vanlabs-dev/subnt-dev/issues/1). Terms: [`GLOSSARY.md`](../../GLOSSARY.md). Earlier: [`leverage-and-unwind.md`](https://github.com/vanlabs-dev/subnt-dev/blob/research/leverage-and-unwind/docs/research/leverage-and-unwind.md) (branch `research/leverage-and-unwind`).

Measured 2026-12-22 23:40 to 2026-12-23 02:35 UTC, spec 602. Head evidence block 9,781,596 (2026-12-22 23:53 UTC). Subnet 12 exit block 9,780,377 (2026-12-22 19:49:36 UTC).

Citations are to Subtensor tag [`v602`][st] (commit `2b776f2`). Paths drop `pallets/subtensor/src/` (`st/`) and `pallets/admin-utils/src/` (`au/`).

## Answer

**The chain shows every owner coldkey's holdings, locks and sales exactly, at about 6 calls a pass; subnet 12's owner held alpha worth 59% of the pool's reserve, none of it locked, and sold it all in one block (9,780,377), taking 60.5% off the price.** Across 150 days nothing on the chain warned before such a sale, but after one the price kept falling well above the base rate.

- **Subnet 12.** At block 9,780,377 the owner coldkey sold 1,607,711 alpha, all it held on the subnet, in one `Utility.batch_all` sent through MEV Shield: `remove_stake` on four hotkeys, plus a root claim and a root unstake. It got 4,508.4 TAO. The pool's alpha reserve was 2,719,009, so the sale was 59% of it. The price fell 60.5% in that block (0.004462 to 0.001762 TAO). Seven blocks later, at 9,780,384, the owner sent 4,510.8 TAO to an account created in that transfer. No lock existed, owner-cut auto-lock was off, and no identity or emission setting changed around the exit. In the 150 days before, the owner never sold: holdings grew from 1.145M to 1.609M alpha, every alpha of it unlocked. Confidence: high (extrinsic, events and pool read at each block; TaoStats shows the same four unstakes).
- **Owner holdings.** One runtime call, `StakeInfoRuntimeApi.get_stake_availability_for_coldkeys`, gives each owner's alpha on its subnet, how much is locked and how much is free, for every owner in 4 calls. At the head: 138 of 142 owners hold alpha on their own subnet. 74 hold none of it locked; 25 hold half or more locked. 13 subnets have owner-cut auto-lock on. The median owner holds alpha worth 24% of the pool's alpha reserve, and could sell alpha worth 13% of the reserve today without touching a lock; for 25 owners it is more than half the reserve, as on subnet 12. Confidence: high (decoded against the `Lock` rows and TaoStats).
- **Owner Conviction is not a time signal.** A lock on the owner hotkey has Conviction equal to its locked alpha from the first block (`st/staking/lock.rs:470-472`). So the useful figure is the owner locked share. Locks decay by default: a missing `DecayingLock` row means decaying, and auto-lock defaults to off. Secondary sources that say owner locks are perpetual and auto-locked by default are wrong at spec 602. Confidence: high (source, and 64 owner locks read).
- **Owner moves.** A sale shows as `StakeRemoved` with the owner coldkey, the netuid and a fee, and in storage as a fall in the owner's total with the pool's alpha reserve rising. A transfer to another coldkey also emits `StakeRemoved`, with fee 0, then `StakeTransferred`. Unlocking raises no event: `StakeUnlocked` exists but nothing emits it. Decay frees alpha silently, 5.2% of a decaying lock in 7 days and 50% in 90 days. The one explicit unlock signal is `PerpetualLockUpdated { enabled: false }`. Turning auto-lock off raises no event. A storage diff of the owner coldkey's total and locked alpha each pass catches every change at about 6 extra calls a pass. Confidence: high (source).
- **History.** Over 150 days (151 daily passes, all subnets), 71 owner outflows of 5% of the pool or more, on 46 subnets: 49 transfers to another coldkey, 16 sales by the owner coldkey, 5 buying-long collateral, 1 burn. The 19 that reached the pool the same day took a median 37% off the price. **Before:** no warning. Prices were not rising before a sale, and only 4 of 151 falls of 30% in 7 days had an owner outflow finished before the fall began, about chance (2.6% against 2.2%). **After:** in the 7 days after a sale, 3 of 15 fell another 30% or more, against 2.8% of all subnet-days; 30 days after, median -19% against -10.6%. A high owner free share is only a weak lead: where it was 50% of the pool or more, an owner sale followed within 30 days 4.5% of the time, against 3.0% elsewhere. Confidence: high for the counts, medium as a guide (19 sales).
- **Figures.** All owner figures come from the chain. TaoStats is needed for none; it was used 5 times as a cross-check and matched to the rao.

## 1. Subnet 12

Subnet 12 is Horde (renamed from Compute Horde at block 9,630,235, 2026-12-01 23:14 UTC). Its owner coldkey `3f0c3d54` is also its owner hotkey.

### What the owner did

Found by reading the owner's alpha every 100 blocks over the 12 hours before the head (`sn12_series.py`), then bisecting on the owner coldkey's nonce and reading each block's extrinsics and events (`sn12_events.py`, `sn12_events.json`).

| Block | Time (UTC) | What | Detail |
|---|---|---|---|
| 9,780,377 | 2026-12-22 19:49:36 | `MevShield.submit_encrypted`, then the decrypted `Utility.batch_all` (nonce 781) | Claim root dividends (0.07 TAO), unstake all root stake (4.75 TAO), then `remove_stake` on netuid 12 from four hotkeys |
| | | `remove_stake`, owner hotkey `3f0c3d54` | 1,580,107.6 alpha for 4,459.43 TAO |
| | | `remove_stake`, owner's second hotkey `a8b30976` | 23,124.3 alpha for 41.00 TAO |
| | | `remove_stake`, two other validators' hotkeys | 2,584.1 and 1,894.9 alpha for 4.55 and 3.38 TAO |
| 9,780,384 | 2026-12-22 19:51:00 | `submit_encrypted`, then `Balances.transfer_keep_alive` | 4,510.76 TAO to a new account `d4318631` (`System.NewAccount` in the same call) |
| 9,780,390 | 2026-12-22 19:52:12 | `submit_encrypted` (nonce 784) | No owner-signed call followed it: the owner nonce stayed at 785 through block 9,781,500 |

In all, 1,607,710.8 alpha sold for 4,508.36 TAO, after 809.97 alpha of swap fees (`StakeRemoved` field 6, `st/staking/stake_utils.rs:1454-1461`). The owner's alpha on the subnet went from 1,608,520.8 to 200.5 (`sn12_detail.json`; the 200 is owner cut paid since). By block 9,781,632 the new account had sent 2,255 TAO onward in 2 calls and held 2,255.76 TAO.

**Nothing else changed.** At 9,780,377 - 7,200 and + 3,600: same owner coldkey and hotkey, auto-lock off, emission split unchanged (owner 18%, validators 41%, miners 41%, no burn), same identity, emission on, no dissolution queued (`sn12_detail.json`, `settings_before`, `settings_after`). The owner did not lock, unlock or deregister anything. It sold.

**Nothing was ever locked.** Every 10 days back to 150 days before (block 8,700,376): owner auto-lock off, no `Lock` row for the owner on netuid 12, locked 0. Holdings grew in a straight line from 1,144,821 to 1,608,521 alpha, the 18% owner cut, with no sale.

### What the price and pool did

| Block | After the exit | Pool TAO | Pool alpha | Price (TAO) | Change |
|---|---|---|---|---|---|
| 9,780,376 | before | 12,131.5 | 2,719,009 | 0.004462 | |
| 9,780,377 | same block | 7,622.7 | 4,327,305 | 0.001762 | -60.5% |
| 9,780,384 | 7 blocks | 7,879.0 | 4,186,401 | 0.001882 | -57.8% |
| 9,780,677 | 1 hour | 8,069.2 | 4,087,603 | 0.001974 | -55.8% |
| 9,783,977 | 12 hours | 8,337.4 | 4,019,329 | 0.002074 | -53.5% |

Buyers put back about 715 TAO in the next 12 hours. Most of the fall held.

**The sale was a forecastable size.** Selling `A` alpha into a pool with alpha reserve `x` and quote weight `wq` moves the price by `p'/p = (x / (x + A))^(1 + wb/wq)`, `wb = 1 - wq` (the balancer price of [`leverage-and-unwind.md`](https://github.com/vanlabs-dev/subnt-dev/blob/research/leverage-and-unwind/docs/research/leverage-and-unwind.md#formula); on an even pool the power is 2). With the pool at 9,780,376 and the sold alpha from the events: predicted -60.508%, chain -60.519%, an error of 0.011 points (`sn12_test.py`, `sn12_test.json`). The same figure from the pass before the exit, with `A` the owner's free alpha, gives the drop an owner can cause at will.

**TaoStats cross-check.** `GET /v1/subnets/stake-events` for the owner coldkey on netuid 12 lists the same four unstakes in block 9,780,377 with the same TAO and alpha to the rao (`taostats_v1_subnets_stake-events_12.json`).

### What const said

Not found. Searched: "const bittensor subnet 12 owner conviction lock December 2026", "ComputeHorde subnet 12 owner exit alpha dump const conviction", "Horde bittensor SN12 owner sold alpha December 2026", and two searches limited to x.com for `const_reborn` with "conviction", "owner", "Horde" and "subnet 12". Nothing dated 22 or 23 December 2026 came back. The results were his April 2026 posts on the Covenant exit and lock-based ownership ([status 2042427496751063191](https://x.com/const_reborn/status/2042427496751063191), [status 2042508660723581079](https://x.com/const_reborn/status/2042508660723581079)). Those are about other subnets and are not used here. The owner should paste the link into the issue.

## 2. Owner holdings

### Where the owner's alpha is

- **Owner coldkey:** `SubnetOwner(netuid)` ([st/lib.rs:3177-3181][stlib]). **Owner hotkey:** `SubnetOwnerHotkey(netuid)` (3183-3186).
- **Owner cut:** paid each epoch as stake to (owner hotkey, owner coldkey) ([st/coinbase/run_coinbase.rs:746-766][coinbase]). Miner incentive that lands on the owner's own registered hotkeys also accrues to the owner coldkey.
- **Owner alpha on its subnet:** the sum over the coldkey's `StakingHotkeys` of its share of each hotkey's pool, `total_coldkey_alpha_on_subnet` ([st/staking/lock.rs:743-751][lock]). That includes alpha delegated to other validators: 4,479 of subnet 12's 1.6M sat on two other validators' hotkeys.
- **One call for all of it:** `StakeInfoRuntimeApi.get_stake_availability_for_coldkeys(coldkeys, netuids)` returns `(total, locked, available)` per coldkey per subnet ([runtime-api/src/lib.rs:101][rtapi]; [st/rpc_info/stake_info.rs:25-31,160-200][stakeinfo]). `available` takes off locked alpha, miner collateral and lending root locks (`stake_availability`, [st/staking/lock.rs:787-812][lock]). The `substrate-interface` registry does not know this call; `owner.py` encodes it by hand. It answers at spec 438 (150 days back), not at 415 (200 days).

### Locks

Storage ([st/lib.rs:2513-2603][stlib]):

| Item | Key | Holds |
|---|---|---|
| `Lock` | (coldkey, netuid, hotkey) | `LockState { locked_mass, conviction, last_update }`, one row per coldkey per subnet |
| `LockingColdkeys` | (netuid, hotkey, coldkey) | Reverse index |
| `HotkeyLock`, `DecayingHotkeyLock` | (netuid, hotkey) | Perpetual and decaying totals per hotkey, used for the king and Contested |
| `DecayingLock` | (coldkey, netuid) | Present and `false` means perpetual. **Missing means the lock decays** |
| `OwnerCutAutoLockEnabled` | netuid | Default `false` |
| `UnlockRate`, `MaturityRate` | value | Decay time constants in blocks: 934,866 and 311,622 at the head |

How a lock behaves ([st/staking/lock.rs:293-476][lock]):

- **Locked mass** decays as `m * exp(-dt / UnlockRate)` unless perpetual. The alpha it frees becomes free stake. A decaying lock frees 5.2% in 7 days, 20.6% in 30 days and half in 90 days.
- **A perpetual lock** never decays, but the holder can switch it off at any time with `set_perpetual_lock(netuid, false)` ([st/macros/dispatches.rs:2973][disp]; [st/staking/lock.rs:685-740][lock]). Decay starts at that block.
- **Owner Conviction equals locked mass, at once.** When the lock targets the subnet owner hotkey, conviction is set to the locked mass on every roll and every top-up (`lock.rs:470-472, 940-944`). There is no maturing. So owner Conviction says how much is locked, not for how long. `MaturityRate` (311,622, not the 934,866 default) only shapes other holders' Conviction, so it matters for Contested, not here.
- **Auto-lock.** When `OwnerCutAutoLockEnabled` is on, each epoch's owner cut is locked to the owner's existing lock hotkey, else to the owner hotkey (`lock.rs:2244-2280`; `run_coinbase.rs:765`). Only the owner or root can set it, through `AdminUtils.sudo_set_owner_cut_auto_lock_enabled` (call 95, [au/lib.rs:3357-3378][au]). It is off by default (`st/lib.rs:2571-2580`).
- **How fast an owner can sell.** The free part at once, in one block. A decaying lock adds 5.2% of itself in 7 days. A perpetual lock adds nothing until the owner switches it off, then the same.
- **Ownership by Conviction.** A hotkey whose own Conviction passes 18% of `SubnetAlphaOut - SubnetProtocolAlpha - AlphaBurned` can take a subnet that is at least one year old (`ONE_YEAR`, `lock.rs:1386-1490`). That is the rule behind Contested.

Secondary sources ([TaoStats docs](https://docs.taostats.io/docs/conviction), tao.media) say owner locks are perpetual by default and owner emission auto-locks. At spec 602 neither holds: missing `DecayingLock` means decaying, and `OwnerCutAutoLockEnabled` defaults to false. At the head, 45 of the 64 owners with a lock had chosen perpetual, and auto-lock was on for 13 subnets.

### At block 9,781,596

`head_owners.py` (`owners_9781596.json`), then `figures.py` (`figures_9781596.json`). 142 subnets.

| | Subnets |
|---|---|
| Owner holds alpha on its own subnet | 138 |
| Owner holds none of it locked | 74 |
| Owner locked share 50% or more | 25 (11 at 90% or more) |
| Owner has a lock (63 to the owner hotkey, 45 perpetual) | 64 |
| Auto-lock on | 13 (17, 31, 53, 64, 70, 73, 76, 87, 90, 122, 132, 135, 140) |
| Auto-lock on but under half locked (owner sold or moved past it) | 3 (17, 76, 135) |
| Owner's free alpha 10% of the pool's alpha reserve or more | 77 |
| ... 50% or more, the subnet 12 case | 25 |
| Contested | 3 |

The median owner holds alpha worth 24% of its pool's alpha reserve; the free part is worth 13% of the reserve. Selling the free part would move the price by a median -22%; on 30 subnets by -50% or more (the formula above). Subnet 12 sat at 59% before its exit.

Checks: on every owner with a lock, the API's rolled `locked` is at or below the stored `locked_mass` (no decoder mismatch). TaoStats `GET /v1/subnets/conviction` for the owners of netuids 79 and 88, the two largest owner locks, matched `amount_locked` and `conviction` to the rao and flags them perpetual and on the owner hotkey (`taostats_v1_subnets_conviction_79.json`, `_88.json`).

### What the chain cannot see

- **Owner alpha on other coldkeys.** The chain links a coldkey to the subnet only through `SubnetOwner`. Team wallets, a second coldkey, or alpha sent away with `transfer_stake` before an exit do not show as the owner's. Subnet 12's TAO went to a fresh account; nothing on the chain ties that account to the owner except the transfer itself.
- **Owner hotkeys' delegated stake** is other people's alpha. Only the owner coldkey's own share counts.
- **Intent.** A lock shows commitment in alpha; it does not show what the team is doing. Subnet 12 changed nothing in its settings before the exit.

## 3. Owner moves: events, storage and cost

| Move | Event (pallet `SubtensorModule` unless noted) | Storage change |
|---|---|---|
| Sale | `StakeRemoved(coldkey, hotkey, tao, alpha, netuid, fee)` with a fee above 0; `remove_stake_limit`, `unstake_all` and batches emit the same | Owner total falls; pool alpha reserve rises by about the same |
| Move to another subnet | `StakeMoved`, `StakeSwapped` | Owner total on this subnet falls, pool reserve rises (it is sold for TAO first) |
| Transfer to another coldkey | `StakeAndHotkeyTransferred`, or `StakeRemoved` with fee 0 and `StakeAdded` (`st/staking/stake_utils.rs:1811-1828`), then `StakeTransferred(from, to, hotkey, netuid, netuid, tao)`. A reader that counts every `StakeRemoved` as a sale is wrong here | Owner total falls, pool unchanged. Locked alpha moves only to a coldkey that opted in with `set_reject_locked_alpha(false)` (`lock.rs:507-524`), and its lock goes with it |
| Collateral for a buying long | `Lending.BuyLongOpened` | Owner total falls, pool alpha falls (the long buys) |
| Burn or recycle | `AlphaBurned`, `AlphaRecycled` | Owner total falls, pool flat |
| Lock or top-up | `StakeLocked` (also on each auto-lock) | `Lock` row up |
| Lock moved to another hotkey | `LockMoved`; Conviction kept only if both hotkeys belong to the same coldkey (`lock.rs:2104-2113`) | `Lock` key changes |
| Perpetual on or off | `PerpetualLockUpdated { enabled }` | `DecayingLock` row added or removed |
| Decay | **None**. `StakeUnlocked` is declared ([st/macros/events.rs:649-660][events]) but nothing in v602 emits it | `locked` from the API falls each block |
| Auto-lock on or off | **None** (the admin call only logs) | `OwnerCutAutoLockEnabled` |
| Owner changed | `SubnetOwnerChanged` (by Conviction), `ColdkeySwapped` | `SubnetOwner` |
| Identity | `SubnetIdentitySet`, `SubnetIdentityRemoved` | `SubnetIdentitiesV3` |

**What to read each pass.** The storage diff is the primary method, because events miss decay and auto-lock, and an owner can act through a proxy or multisig whose call is not signed by the owner coldkey (5 of the outflows in section 4 ran through a multisig). Per pass:

- `get_stake_availability_for_coldkeys` for all owners: 4 `state_call`s of 40 coldkeys.
- `OwnerCutAutoLockEnabled` and `DecayingLock`: 2 to 3 more paged reads. `SubnetOwner` is read already.
- About 6 calls in all. A drop then names the window; reading the events of that window by bisection on the owner's total takes about 15 to 30 calls, only when something moved.

Reading every block's events instead costs 2 calls a block, 14,400 a day. Not needed.

## 4. History: do owner exits come before price falls?

Source: a daily pass of every subnet from block 8,700,000 (about 2026-07-25) to 9,780,000 (2026-12-22 18:34 UTC), 151 passes, 19,528 subnet-days (`history.py`, `history.jsonl.gz`). Each pass reads the owner coldkey, its total and locked alpha on its own subnet (the availability call), and the pool. The subnet 12 exit is 377 blocks after the last pass, so it is not in these counts.

Thresholds, fixed before reading the results (`analyze_history.py`):

- **Outflow (exit in the scripts):** the same owner coldkey's alpha on its own subnet falls by 5% or more of the pool's alpha reserve from one pass to the next (2% for a medium outflow). Pairs where the owner coldkey or the registration block changed are skipped.
- **Sale or move, by the pool:** a sale if the pool's alpha reserve rose by at least half the drop.
- **Fall:** price down 30% or more over 7 passes. Overlapping windows on one subnet count as one episode.
- **Baseline:** the same price change over every subnet-day.

### Owner outflows

71 outflows of 5% or more, on 46 subnets. By the daily pool rule, 19 were sales into the pool and 52 left the pool flat.

| Price change, median | 7 days before | Pass to pass (the exit day) | 7 days after the exit pass | 30 days after the exit pass |
|---|---|---|---|---|
| Sales (19) | -7.4% | -37.0% | -12.7% | -19.0% |
| Moves (52) | -5.4% | +1.1% | -5.2% | -12.6% |
| All subnet-days | -2.6% | -0.3% | -2.6% | -10.6% |

Share that fell 30% or more: sales 63% on the day, 20% in the 7 days after; moves 0% on the day, 5% after; all subnet-days 0.2% in a day, 2.8% in 7 days.

Read it as:

- **A sale is the collapse, and more often follows.** The median sale took 37% off the price on its own day, as the formula in section 1 says it must. After it, the price kept falling faster than the market (median -12.7% against -2.6% in 7 days), and 3 of 15 fell another 30% or more in those 7 days, against 2.8% of all subnet-days. The spread is wide: the 90th percentile was +189%. 11 sales have 30 days after: median -19% against -10.6%. Small sample.
- **Owners did not sell into strength.** Before a sale the price was a little weaker than the market (median -7.4% against -2.6% over 7 days). There is no run-up to warn of it.
- **A move is not a sale.** On the day the pool did not move. Afterwards moves track the market closely.
- **The 2% to 5% outflows** (51) took a median 1.6% off on the day; over 30 days from the pass before, median -20% against -10.6%.

**What the outflows were, from the events.** For each of the 71, the block where the owner's total crossed half its drop was found by bisection, and the owner's events in it read (`exit_events.py`, `exit_events.jsonl`, `exit_events_b.jsonl`; `classify_exits.py`, `exits_classified.json`).

| Class | Exits | Pool rose (sold that day) | Price on the day, median | 7 days after the exit pass | 30 days after the exit pass |
|---|---|---|---|---|---|
| Sale signed by the owner coldkey (`StakeRemoved`, fee above 0) | 16 | 10 | -33.9% | -8.1% (13) | -57.3% (8) |
| Transfer to another coldkey (`StakeTransferred`, `StakeAndHotkeyTransferred`) | 49 | 9 | +0.3% | -5.0% (43) | -12.4% (32) |
| Buying-long collateral (`Lending.BuyLongOpened`) | 5 | 0 | +10.2% | too recent | too recent |
| Burn (`AlphaBurned`) | 1 | 0 | +6.7% | -51.1% (1) | |

- **Most owner outflows are transfers, not sales.** 49 of 71 moved the alpha to another coldkey. In 9 of them the pool's reserve rose the same day: the alpha was sold from the new coldkey. An owner-coldkey reader sees those as transfers. Only a pool check, or following the new coldkey, shows the sale.
- **MEV Shield.** 41 of the 71 were sent through MEV Shield (`EncryptedSubmitted`), as subnet 12's was; 5 through a multisig. An encrypted call cannot be read before its block. How often other stake calls use MEV Shield was not measured, so this is not evidence of intent.
- **The class is the class of the block that crossed half the drop.** 6 owner-signed sales did not lift the pool's reserve by half the drop that day; the sale in the block was real (13,570 to 249,874 alpha), and buyers or the chain's own pool injection offset it by the next pass. So by events 25 outflows reached the pool (16 sales and 9 transfers sold the same day); by the daily pool rule 19.
- **Buying-long collateral lifts the price.** The 5 owners who put alpha into a buying long on their own subnet raised its price a median 10% that day, with no TAO coming in.

### Falls

151 fall episodes (30% or more in 7 days) on 59 subnets.

- **Beside the fall:** 23 (15%) had an owner outflow of 5% or more inside the window or in the 7 days before; in 19 the pool's reserve rose, a sale. A random 7-day window has one 4.5% of the time (805 of 17,943). Most of these 23 are the sale that made the fall.
- **Before the fall only:** 4 (2.6%) had an outflow that finished before the window's first pass, 2 of them sales. A random window has one 2.2% of the time (395 of 17,943). So owner outflows did not lead falls by more than chance. When an owner sale is part of a collapse, it is the collapse.
- 85% of falls had no owner outflow at all.

### Unlocks

Owner locks were stable over the window: 52 owners had a lock at the first pass, 63 at the last. 63 times an owner's locked alpha fell by more than decay allows (2% in a day against 0.77%), against 732 rises (`unlocks.py`, `unlocks.json`). None of those falls can be a sale of locked alpha, which the chain refuses (`ensure_available_to_unstake`, `lock.rs:843-852`). The largest were:

- **Locked alpha sent to another coldkey.** Netuids 31, 25 and 109: total and locked both fell to near zero with the pool flat, and the events show `StakeTransferred` to another coldkey. The lock follows the stake to a coldkey that accepts locked alpha, with its Conviction reset (`transfer_lock`, `lock.rs:2276-2290`). So the subnet's owner loses the lock, but the alpha stays locked somewhere.
- **Locked alpha used as buying-long collateral.** Netuid 114 at the last pass: 100,000 locked alpha went into a buying long on its own subnet (spec 601 lets locked alpha back a buying long).
- Netuid 49: 281,489 locked and 708,402 total, then 1,159 total and nothing locked one pass later, with the pool reserve up 566,380. The events at block 9,637,471 show the owner coldkey sending 427,840 alpha to another coldkey (`StakeTransferred`, fee 0), its lock with it. The pool reserve rose by 80% of the owner's drop before the next pass, so most of the alpha reached the pool, but not as a sale signed by the owner coldkey. To an owner-coldkey reader it is a transfer.

### Owners in lending

At the head 7 owners hold a buying long on their own subnet (netuids 3, 22, 66, 82, 97, 114, 120; `owner_lending.py`, `owner_lending_9781791.json`). The largest, netuid 120, lifted 3,527 TAO. A buying long raises the price with no TAO coming in ([`leverage-and-unwind.md`](https://github.com/vanlabs-dev/subnt-dev/blob/research/leverage-and-unwind/docs/research/leverage-and-unwind.md#1-mechanics-at-spec-601)). An owner who holds one can lift its own price and drop it again at will. No owner holds a short on its own subnet.

## 5. Candidate figures

All from the chain, at about 6 extra calls a pass (section 3). History windows (7d, 30d) need the owner's total kept in each pass's store, as the other 7d and 30d figures are.

| Figure | How | Subnet 12 before the exit | Head, median (range) | Source |
|---|---|---|---|---|
| **Owner locked share** | locked / owner total on its own subnet | 0% | 0% (0 to 100%) | Chain |
| **Owner free alpha, % of pool** | available / `SubnetAlphaIn` | 59% | 13% (0 to 217%) | Chain |
| **Owner exit impact** | `(x / (x + A))^(1 + wb/wq) - 1`, `A` = free alpha | -60.5% | -22% | Chain |
| Owner unlock in 7d, 30d | decaying lock x 5.2% and 20.6%; 0 if perpetual | 0 | 19 owners have a decaying lock | Chain |
| Owner alpha sold or moved, 7d and 30d | fall in owner total over the window, split into sale (pool reserve rose) and move | 0 before, 1.6M on the day | 71 outflows of 5% in 150 days | Chain, from the pass store |
| Auto-lock | `OwnerCutAutoLockEnabled` | off | on for 13 | Chain |
| Perpetual | `DecayingLock` row false | none | 45 of 64 locks | Chain |
| Owner holdings, % of pool | owner total / `SubnetAlphaIn` | 59% | 24% | Chain |
| Owner alpha on other coldkeys | not knowable | | | Neither |

TaoStats is not needed for any of them. `GET /v1/subnets/conviction` and `/v1/subnets/stake-events` hold the same data and can serve as a Cross-check.

## Open questions for the owner

1. **Red signal or flag?** The owner exit impact (or owner free alpha as a share of the pool) is the figure that would have stood out on subnet 12 before the sale: -60%, 59%. Show it as a Red signal with a published threshold (for example impact worse than -50%: 30 subnets today), or as a flag like Owner share high?
2. **Which threshold?** "Owner free alpha 50% or more of the pool" holds on 25 subnets today and would have caught subnet 12. Tested on the history it is a weak lead: owner sale within 30 days 4.5% against 3.0%, price 30 days later median -13.3% against -10.4% (`history_summary.json`, `threshold_free_50pct`). It sizes the damage an owner can do, not the odds. "Owner locked share under 50%" holds on 113 of 138, too common to stand out, like Owner share high. Which, or both?
3. **Owner outflow in the Change list.** A fall in the owner's total of 2% of the pool or more between passes, marked sale (pool rose) or transfer (pool flat). Show it as a Change list entry, as owner changes are? Naming transfer against buying-long collateral needs the events, about 30 calls per exit.
4. **Owners in lending.** 7 owners hold a buying long on their own subnet and can drop its price at will by closing it. Mark that on the Subnet view, or count it in the long-held premium of #23?
5. **const's comment.** Not found on the web. Can you paste the link?

## What I could not verify

- const's statement on subnet 12 (see section 1).
- What the third encrypted submission at 9,780,390 carried. No owner-signed call followed it.
- Where subnet 12's TAO went past the first new account, and whether that account belongs to the owner. The chain shows only the transfer.
- Owner alpha held on other coldkeys, on any subnet. Not linkable on the chain.
- That tag `v602` is the code the chain runs. Matched by spec number and release note, not by code hash.
- History before spec 438 (about 150 days back): the availability call does not exist there, and reading `AlphaV2` shares by hand was not attempted.
- Outflows inside one day. The daily passes see the net change between passes; an owner that sold and bought back within a day is missed.

## Method

Scripts and data are in [`owner-conviction/`](owner-conviction/). Python with `substrate-interface`: `cd docs/research/owner-conviction && uv run python <script>`. Holder accounts are kept only as an 8-character hash.

- `chain.py`: JSON-RPC with throttle and retries (from the leverage research). `owner.py`: the availability call encoder and decoder, `Lock` rows, price, tags.
- `sn12_series.py` (`sn12_series.jsonl`): subnet 12 owner and pool every 100 blocks. `sn12_events.py` (`sn12_events.json`): the owner's extrinsics and events, found by nonce bisection. `sn12_detail.py` (`sn12_detail.json`): pool at the exit, the new account, 150 days of owner state, settings before and after, the rename. `sn12_test.py` (`sn12_test.json`): the exit formula test.
- `head_owners.py` (`owners_9781596.json`), `figures.py` (`figures_9781596.json`): every subnet at the head.
- `history.py`: the daily passes, run on both archives and merged into `history.jsonl.gz`. `analyze_history.py` (`history_summary.json`, `exits.json`): exits, falls, base rates. `exit_events.py` (`exit_events.jsonl`, `exit_events_b.jsonl`), `classify_exits.py` (`exits_classified.json`): each large exit's block and events. `unlocks.py` (`unlocks.json`): lock falls beyond decay. `owner_lending.py` (`owner_lending_9781791.json`): owners with lending positions on their own subnet.
- `taostats_check.py` (`taostats_*.json`, `taostats_calls.txt`): the TaoStats calls, addresses replaced by tags (`scrub.py`).

## Sources

- Runtime: [Subtensor `v602`][st], commit `2b776f2`, release note `.github/release-notes/runtime/602.json`.
- Chain: `https://entrypoint-finney.opentensor.ai` (head), `https://bittensor-finney.api.onfinality.io/public` and `https://archive.chain.opentensor.ai` (past blocks).
- Earlier research: `docs/research/leverage-and-unwind.md` (branch `research/leverage-and-unwind`), the prototype pass `web/scripts/prototype_capture_pass.py` (branch `prototype/screener`).
- TaoStats API (`https://api.taostats.io/openapi.json`): `/v1/subnets/stake-events` 1 call, `/v1/subnets/conviction` 2 calls, 2 calls to retired paths that failed. 5 of 200.

[st]: https://github.com/RaoFoundation/subtensor/tree/v602
[stlib]: https://github.com/RaoFoundation/subtensor/blob/v602/pallets/subtensor/src/lib.rs
[lock]: https://github.com/RaoFoundation/subtensor/blob/v602/pallets/subtensor/src/staking/lock.rs
[coinbase]: https://github.com/RaoFoundation/subtensor/blob/v602/pallets/subtensor/src/coinbase/run_coinbase.rs
[disp]: https://github.com/RaoFoundation/subtensor/blob/v602/pallets/subtensor/src/macros/dispatches.rs
[events]: https://github.com/RaoFoundation/subtensor/blob/v602/pallets/subtensor/src/macros/events.rs
[rtapi]: https://github.com/RaoFoundation/subtensor/blob/v602/pallets/subtensor/runtime-api/src/lib.rs
[stakeinfo]: https://github.com/RaoFoundation/subtensor/blob/v602/pallets/subtensor/src/rpc_info/stake_info.rs
[au]: https://github.com/RaoFoundation/subtensor/blob/v602/pallets/admin-utils/src/lib.rs
