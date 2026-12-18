# Screener formulas at the live runtime

Research for [issue #16](https://github.com/vanlabs-dev/subnt-dev/issues/16). Columns and sources: [issue #8](https://github.com/vanlabs-dev/subnt-dev/issues/8). Terms: [`GLOSSARY.md`](../../GLOSSARY.md).

Measured 2026-12-18, 21:00 to 23:30 UTC, near block 9,752,000.

**The runtime moved again.** Spec 600 has been live since block 9,751,811 (2026-12-18 20:36 UTC), 1,378 blocks and 4.6 hours after spec 509. Live check: `state_getRuntimeVersion` at `https://entrypoint-finney.opentensor.ai`; boundary found by bisection on the OTF archive. Citations are to tag [`v600`][st] (commit `e51a541`). Every file cited here is byte-identical at `v509`, except `subnet_emissions.rs` and `block_step.rs` (`git diff v509 v600`). Only the flow rank changed. See [Flow rank changed meaning](#flow-rank-changed-meaning).

## Answer

- **Net flow 7d, 30d.** `(ΔSubnetTAO - ΔSubnetCumulativeTaoEmission + f x sum of SubnetTAO + Δ(ShortLiftTotal + LongLiftTotal)) / SubnetTAO(start)`, `f` from `PoolLiquidityTaxBps`. Error: in W1, outside the 42 root-claim blocks, every block-subnet pair with no event closes to 0 rao, bar 9 netuid 3 buys (2.0 TAO). The two-read tax is within 0.001 points of pool on windows of a day or less; use the hourly trapezoid for 30 days. No event reads needed. The Atlas terms overstate outflow by 0.11 points (median) and up to 4.8 over 3.1 days. 7d is possible from 2026-12-22, 30d from 2027-01-14. Confidence: high for the terms; what else to take out is the owner's call.
- **Depth.** Buy `y((1.005)^w1 - 1)/(1 - fee)`, sell `y(1 - 0.995^w1)`, `w1 = 1 - SwapBalancer.quote`. Error: matches the runtime's swap simulation within 4 x 10^-9 on 140 subnets. Confidence: high. Today it is 0.2498% and 0.2503% of pool TAO on every subnet.
- **Sell supply.** `alpha emission x 7,200 x (miner x (1 - MinerBurned) + validator - root_share + gamma + owner if not auto-locked) x price`. Error: the per-block split matches the chain within 5 x 10^-7 of emission. Not measured: what the epoch takes later. Confidence: medium. Root share is now sold when claimed: owner's call.
- **Liquidation ratio.** `(SubnetTAO + shorts' L and debt + LongLiftTotal) / N / price`, with `N ≈ SubnetAlphaOut - AlphaBurned - pending emission`, plus `SubnetAlphaIn` on subnets newer than the refund block. Error: `N` within 0.002% of true stake (median), 4.7% worst. Differs from Atlas by 0.73% (median) and 6.0% (worst) where shorts are open. Confidence: medium. No dissolution to test against.
- **Emission burn high.** `burn + recycle + miner x MinerBurned > 0.5`. Error: the burn slot equals the change in `AlphaBurned` within 2 rao on 136 subnets. Confidence: high. It flags 4 subnets; the Atlas rule flags 38.
- **Contested.** **Read the view**: `Owner(get_most_convicted_hotkey_on_subnet(netuid)) != SubnetOwner(netuid)`. Error: none, it is the runtime's answer. 3 subnets now: 4, 74, 92. Confidence: high.
- **Revenue 30d.** Sum `GammaMinted.tao` by `netuid` and `GammaEmissionMinted.tao` by `target`. Error: exact against events; 0.05% above the TAO that reached the pool (swap fee). Stake-paid mints: 1 in 10,323 blocks, 1.29 TAO of `value`, 0.9% of the revenue in those blocks. 30 days not run: a 7 to 32 hour backfill. Confidence: high for the formula.
- **Open shorts % of pool.** `(ShortLiftTotal + ShortProceedsTotal) / SubnetTAO`. Error: the totals equal the sum over all 96 positions to the rao. Confidence: high. TaoStats shows `L` alone, half of it.
- **Plan changes.** Contested and root's share move to runtime views. Spec 600 went live at block 9,751,811. It changed only the flow rank: credited flow over the square root of pool TAO.

## How to read this

- Chain items are in `SubtensorModule` unless another pallet is named. Paths drop `pallets/subtensor/src/` (`st/`), `pallets/lending/src/` (`ln/`), `pallets/alpha-assets/src/` (`aa/`) and `pallets/swap/src/pallet/` (`sw/`). `rt/` is `runtime/src/lib.rs`.
- Shares of emission are fractions of 1. Weights on the chain are `u64` parts of `2^64 - 1`.
- **W1** is the test window from block 9,750,433 (first v509 block, 16:00 UTC) to 9,751,980 (21:10 UTC): 1,548 blocks, every block read. It spans v509 and v600. It is the only window with v509 pool tax events.
- **Snapshot** is block 9,751,981 (spec 600), with 9,751,980 for one-block tests.
- Scripts and data are in the scratchpad `formulas/` folder named in [Method](#method).

## Runtime views

The rule from #8: read the chain's own view where one exists. Three new ones turned up.

| Figure | View | Effect on the plan |
|---|---|---|
| Contested | `StakeInfoRuntimeApi.get_most_convicted_hotkey_on_subnet(netuid)` ([rt:3187-3189][rt]), then `Owner(hotkey)` | **Switch to the view.** It returns the runtime's own king (`subnet_king`, [st/staking/lock.rs:961-1003][lock]). No lock rolling in our code |
| Sell supply, root share | `SubnetInfoRuntimeApi.get_subnet_emission_weights_v2(netuid)` returns `root_share` and `root_baseline_share` ([st/rpc_info/subnet_info.rs:203-215,516-527][sinfo]) | **Read root's share from the view.** Do not rebuild `min(V, V0 x/(x+A))`. On 6 subnets checked it equalled root's actual alpha in block 9,751,981 to 6 digits |
| Open shorts | `LendingRuntimeApi.market_v2(netuid)` returns `short_proceeds_total` and pool TAO ([ln/views.rs:60-101][views]) | Partial. It has no short lift total, so open shorts still read `ShortLiftTotal` |
| Depth | `SwapRuntimeApi.sim_swap_tao_for_alpha`, `sim_swap_alpha_for_tao` ([rt:3493-3552][rt]) | No change. They answer "what does this size do", not "what size moves the price 0.5%". Depth stays derived. The simulation is the test oracle |

No view exists for net flow, revenue, liquidation ratio or emission burn. `get_credited_flow` is a decayed, credited score ([st/coinbase/credited_flow.rs:1-60][cf]), not a windowed net flow.

### Flow rank changed meaning

v600 ranks the flow gate by credited flow divided by the square root of `SubnetTAO`, not by credited flow ([st/coinbase/subnet_emissions.rs:9-48,557-569][se]; release note `.github/release-notes/runtime/600.json`). Flow rank is still read from `get_all_emission_gate_info`, so no formula changes. The meaning did: the same TAO inflow now ranks a small pool higher, and the same outflow ranks it lower. The flow gate stays off.

## Net flow 7d and 30d

**Formula.** For a window from block `a` to block `b`:

```
flow  = (SubnetTAO(b) - SubnetTAO(a))
      - (SubnetCumulativeTaoEmission(b) - SubnetCumulativeTaoEmission(a))
      + tax(a, b)
      + (ShortLiftTotal + LongLiftTotal)(b) - (ShortLiftTotal + LongLiftTotal)(a)
flow % = flow / SubnetTAO(a) x 100

tax(a, b) = f x sum over the blocks of SubnetTAO
f = 1 - (1 - PoolLiquidityTaxBps / 10,000)^(1 / 2,628,000)       7.5514 x 10^-8 at 1,800 bps
```

With hourly passes, take the tax sum over the passes (trapezoid, 300 blocks a step). Two ends alone also work: `f x (b - a) x (SubnetTAO(a) + SubnetTAO(b)) / 2`. At 1,800 bps the tax is 0.380% of a pool in 7 days and 1.618% in 30 days.

The exact tax, if events are read:

```
tax(a, b) = sum of PoolLiquidityTaxed.tao_burned with end_block in (a, b]      from v509; before, one event a block
          + PendingPoolLiquidityTax(b).tao - PendingPoolLiquidityTax(a).tao
```

**Inputs.**

| Term | Item | Source |
|---|---|---|
| Pool TAO | `SubnetTAO` | [st/lib.rs:2241][lib] |
| Emission into the pool | `SubnetCumulativeTaoEmission`: grows by the TAO that became pool reserve plus the chain's buys, each block | [st/lib.rs:2282][lib]; [st/coinbase/run_coinbase.rs:265-280][rc]; [st/staking/basket_sell_cap.rs:115-133][bsc] |
| Tax rate | `PoolLiquidityTaxBps`, 1,800 since block 9,737,500 | [st/lib.rs:3733][lib]; fraction at [st/coinbase/pool_liquidity_tax.rs:62-78][tax] |
| Tax taken | Every block, after emission, on every non-root pool ([st/coinbase/block_step.rs:48][bstep]; [st/coinbase/pool_liquidity_tax.rs:80-118,138-183][tax]). Pending total in `PendingPoolLiquidityTax` ([st/lib.rs:3739][lib]). One `PoolLiquidityTaxed` per subnet at its epoch ([st/coinbase/run_coinbase.rs:581][rc]; [st/coinbase/pool_liquidity_tax.rs:122-135][tax]) | |
| Lifts | `Lending.ShortLiftTotal`, `Lending.LongLiftTotal`. A lift takes TAO out of the pool with no trade; its return puts it back ([st/staking/lending.rs:169-202,585-619][slend]; [ln/lib.rs:396-413][llib]) | |

**What stays in the figure.** Everything that moves `SubnetTAO` through a swap. The chain does not mark these as investor or not, so the owner decides (see [Open questions](#open-questions-for-the-owner)):

- holder buys and sells, including owner buy-and-burn (`AddStakeBurn`);
- a short's sale and its buy-back. They are real trades. The lift beside them is taken out;
- the buy of a buying long. It spends lifted TAO, so the pool barely moves, but the formula shows it as an inflow;
- root claims. They sell basket alpha on every subnet at once and emit no per-subnet event ([st/staking/claim_root.rs:896,2269-2289][claim]);
- registration fees. They are swapped into the pool ([st/subnets/collateral.rs:287-340][coll]);
- gamma buys (revenue) and gamma-diverted sales;
- lending's direct pool moves: unspent TAO paid in, and the squeeze burn ([st/staking/lending.rs:377-385][slend]; [ln/positions.rs:641-688][pos]).

**Window.** `SubnetCumulativeTaoEmission` started at 0 on every subnet at block 9,729,425 (2026-12-15 17:57 UTC, spec 506). Two reads give the figure from then on. A 7-day window is possible from 2026-12-22 18:00 UTC, a 30-day window from 2027-01-14. Before that, the emission term needs the Atlas sampling estimate for the part before 9,729,425. A dissolution removes the counter ([st/subnets/dissolution.rs:431][sdis]), so keep the Atlas rule on `NetworkRegisteredAt`.

**Test 1: per-block closure, W1.** Every block and subnet of W1: 216,720 pairs, storage read at every block. For each pair, the change in pool TAO less emission, plus tax, plus the lift change, was put against that block's events for the subnet.

| Block-subnet pairs | Count | Over 1,000 rao | Sum of the remainder, TAO |
|---|---|---|---|
| No event for the subnet | 206,867 | 9 | +2.0, all netuid 3: TAO sent to the subnet's account was bought into the pool, with the 33/65535 fee to the author and no stake event |
| Root claim in the block, no event for the subnet | 5,914 | 4,142 | -81.2: 0.96 of the 84.6 TAO claimed in those 42 blocks |
| Stake trades | 2,600 | 2,324 | -951.4 (gross 8,384.6) |
| Lending | 374 | 292 | +3,718.9. Of that, +3,527.0 is one buying long on netuid 120 at block 9,751,789 |
| Registration | 209 | 209 | +9.4 |
| Gamma | 137 | 137 | -6.6 (gross 84.5) |
| Other events (epochs, gamma spends, burns) | 619 | 13 | -0.4 |

Outside root-claim blocks, every pair with no event closes to 0 rao, except the 9 on netuid 3. Root-claim blocks are attributed, not closed pair by pair. A claim sells the root basket's alpha on many subnets at once and emits one event with the total. Per block, the subnets with no other event lost 0.69 to 1.0007 of the claimed TAO (median 0.92). The rest falls on subnets that also traded in that block. TAO a claimer keeps staked on root lands in netuid 0's `SubnetTAO`, so leave root out of the flow figure.

**Test 2: tax closed form against the chain's own tax.**

| Window | Tax shape | Closed form | Median error | Worst |
|---|---|---|---|---|
| W1, 1,548 blocks | v509, per epoch, plus pending | Per block | 1.3 x 10^-6 of the tax | 8.4 x 10^-5 |
| W1 | Same | Two ends | 3.7 x 10^-4 | 3.9% (pool moved 8.5%) |
| 9,743,233 to 9,746,999, 3,766 blocks | v508, one event a block | Two ends | 9.3 x 10^-4 | 2.0% |

As a share of pool TAO, the worst two-end error is under 0.001 points in these windows, which are a day or less. The error grows with the window: over 30 days the tax is 1.6 points, so a 3.9% error is 0.06 points. Use the hourly trapezoid in production.

**Test 3: longest window possible.** 9,729,425 to 9,751,980: 22,555 blocks, 3.1 days, 139 subnets. Tax by the closed form from 9,737,500.

| | Median | Range |
|---|---|---|
| Net flow, % of pool | -1.58 | -28.9 to +68.5 |
| Same without tax and lifts (Atlas terms, exact emission) | -1.94 | -29.0 to +68.3 |
| Tax, % of pool | 0.108 | 0.079 to 0.169 |
| Lift change, % of pool | 0.000 | 0 to 4.68 (netuid 120) |

The Atlas terms overstate outflow by 0.11 points at the median and up to 4.8 points over 3 days. At 7 days the tax alone is 0.38 points.

**Error.** The formula is exact for what it removes: emission and lifts to the rao, the tax to under 0.001 points of pool over a day. What it leaves in is the list above. In W1 the non-holder parts were root claims (-81 TAO), registrations (+9 TAO) and the buying long (+3,527 TAO, one trade), against 8,385 TAO of gross stake trades.

## Depth

**Formula.** Buy depth is the TAO a buyer pays to move the spot price up 0.5%. Sell depth is the TAO that leaves the pool when a sale moves it down 0.5%.

```
w1 = 1 - SwapBalancer.quote / 10^18      base (alpha) weight
r  = FeeRate / 65535                     33 / 65535 unless set
d  = 0.005
buy depth  = y x ((1 + d)^w1 - 1) / (1 - r)
sell depth = y x (1 - (1 - d)^w1)
```

`y` is `SubnetTAO`.

**Inputs.** `SubnetTAO` ([st/lib.rs:2241][lib]); `Swap.SwapBalancer` and `Swap.FeeRate` ([sw/mod.rs:97,110][swmod]).

**Source.**
- Price is `(w1/w2)(y/x)`. The TAO a price move needs is `y((p'/p)^w1 - 1)` ([sw/balancer.rs:9-22,421-439,506-575][bal]).
- A buy's fee is cut from the input and paid to the block author. It never reaches the reserve ([sw/impls.rs:274-292,333-344][impls]; [st/staking/stake_utils.rs:1018-1026][su]). Hence the `/(1 - r)`.
- A sale's fee alpha is sold into the same pool for the author ([st/staking/stake_utils.rs:1133-1165][su]). The whole input moves the price, so sell depth has no fee term. The seller gets 99.76% to 100% of it.

**Test.** At the snapshot, all 140 dynamic subnets. Each depth was run through the runtime's own simulation (`sim_swap_tao_for_alpha`, `sim_swap_alpha_for_tao` by `state_call`). The price after the trade was rebuilt from the simulated amounts.

| | Price move, worst subnet | Median error |
|---|---|---|
| Buy | 0.5% within 4.1 x 10^-9 relative | 2.3 x 10^-11 |
| Sell | 0.5% within 2.1 x 10^-9 relative | 1.9 x 10^-11 |

Fee plus net input equalled the gross input on every buy.

**Error.** None found. The formula matches the runtime to 9 digits.

**Finding for the owner.** Every pool weight is between 0.5000000 and 0.5000004. So buy depth is 0.24981% of pool TAO on every subnet, and sell depth 0.25031%. The column carries no information beyond Pool TAO while the weights stay at 0.5. Protocol injection that is out of ratio moves the weights ([sw/balancer.rs:24-40][bal]), so this can change.

## Sell supply

**Formula.** Alpha that emission puts in hands free to sell, valued in TAO, per day.

```
E      = SubnetAlphaOutEmission x 7,200                alpha a day
[b, c, o, v, m] = SubnetEmissionWeights                burn, recycle, owner, validator, miner
g      = sum of SubnetGammaEmission shares
root   = root_share from get_subnet_emission_weights_v2
mb     = MinerBurned                                    fraction of the miner slot
liquid = m x (1 - mb) + (v - root) + g + (o if OwnerCutAutoLockEnabled is false, else 0)
sell supply = E x liquid x price
```

**Inputs.** `SubnetAlphaOutEmission` ([st/lib.rs:2263][lib]), `SubnetEmissionWeights` (2920), `OwnerCutAutoLockEnabled` (2577), `MinerBurned` (3137), `SubnetGammaEmission` (4664); for the test, `PendingServerEmission`, `PendingValidatorEmission`, `PendingRootAlphaDivs`, `PendingOwnerCut` (3095-3110) and `PendingGammaEmission` (4670). Root share from the view.

**What changed since Atlas** ([st/coinbase/run_coinbase.rs:362-480][rc]):

- **Owner cut can be locked.** Where `OwnerCutAutoLockEnabled` is true, the epoch locks the owner's cut ([st/coinbase/run_coinbase.rs:740][rc], [st/staking/lock.rs:1679-1701][lock]). It is not free to sell. True on 12 subnets: 17, 31, 53, 64, 70, 73, 76, 87, 90, 122, 132, 135. Their liquid share falls by the owner share, for example from 0.946 to 0.766 on netuid 17.
- **Gamma share is sold, not just sellable.** The epoch sells the giver's gamma alpha for TAO and buys the target's alpha with it ([st/subnets/gamma.rs:345-394][gamma]). It is a certain sale. 11 subnets give.
- **Root share is sold when claimed.** Root's alpha goes to validator baskets. A staker's claim sells it for TAO ([st/staking/claim_root.rs:896,2269-2289][claim]). A validator's own basket sale is capped by the subnet's TAO emission ([st/staking/basket_sell_cap.rs:1-40][bsc]). Atlas counted root as not liquid. That is no longer true, only delayed. Left out of the formula above: see [Open questions](#open-questions-for-the-owner).
- **Burn and recycle slots** leave issuance at once ([st/coinbase/run_coinbase.rs:394-419][rc]). Not liquid. Atlas already left them out.
- **Root's cut** is `min(V, V0 x / (x + A))`, `A` the alpha issuance with the swap's alpha reservoir ([st/subnets/emission_weights.rs:383-390][ew], [st/staking/stake_utils.rs:34-38][su]). Atlas used `RootProp`. Read the view instead.

**Test.** One block, 9,751,980 to 9,751,981, every subnet that ran no epoch (136). The formula's split of that block's emission against the change in `PendingServerEmission`, `PendingValidatorEmission`, `PendingRootAlphaDivs`, `PendingOwnerCut` and `PendingGammaEmission`.

| | Result |
|---|---|
| Worst slot error, share of the block's emission | 4.9 x 10^-7 (root against validator, about 500 rao) |
| Median | 1.2 x 10^-8 |
| Root's cut, median over subnets | 0.064 of emission. Up to 0.36 on new subnets (131 to 136) |

**Error.** The split is exact to 5 x 10^-7. Not measured: what the epoch takes after the split. That is miner collateral capture ([st/coinbase/run_coinbase.rs:792][rc]), validator take, and the childkey burn. All three lower the liquid share. None has a per-subnet total in storage.

**Effect.** Median liquid share across subnets: 0.824 with the Atlas rule, 0.767 with the v600 rule, 1.000 if root counts.

## Liquidation ratio

**Formula.** What a holder gets per alpha at dissolution, over the spot price.

```
pot    = SubnetTAO + sum over lift shorts of min(custody, L + debt) + LongLiftTotal
debt   = floor(q x slow price) x slow alpha / (slow alpha - q)        per short
N      = staked alpha value + SubnetProtocolAlpha + LongCollateralTotal
         + SubnetAlphaIn (and the longs' lifted alpha) if NetworkRegisteredAt > TaoInRefundDeploymentBlock
ratio  = (pot / N) / spot price
```

**Source.**
- The pot is `SubnetTAO` ([st/staking/remove_stake.rs:588-704][rs]). Shorts pay `L` plus their debt into it first. Longs' lifted TAO counts in the split ([ln/dissolution.rs:21-66][ldis]).
- `N` is the stakers' alpha value, plus protocol alpha, plus pool alpha on subnets newer than the refund block ([st/staking/remove_stake.rs:709-711,725-823][rs]). Long collateral joins `N` ([ln/dissolution.rs:36-50][ldis]).

**Inputs.** `SubnetTAO`, `SubnetAlphaIn`, `SubnetAlphaOut`, `SubnetProtocolAlpha` ([st/lib.rs:2241,2341,2346,2350][lib]); `NetworkRegisteredAt` (3078); `TaoInRefundDeploymentBlock` (4358), 8,334,450 on chain; `AlphaAssets.AlphaBurned` ([aa/lib.rs:319][aa]); `Lending.Positions`, `LongCollateralTotal`, `LongLiftTotal` ([ln/lib.rs:238,413,420][llib]).

**Cheap form of N.** The staked value is a walk over 45,856 `TotalHotkeyAlpha` rows (about 3 minutes on the public node). A cheap form is close:

```
staked ≈ SubnetAlphaOut - SubnetProtocolAlpha - AlphaBurned - pending emission - LongCollateralTotal
pending emission = PendingServerEmission + PendingValidatorEmission + PendingRootAlphaDivs
                 + PendingOwnerCut + PendingGammaEmission
```

Pending emission is minted into `SubnetAlphaOut` every block but is not stake until the epoch.

**Test.** At the snapshot, cheap form against the sum of `TotalHotkeyAlpha`, 136 subnets:

| Stake estimate | Median gap | Worst |
|---|---|---|
| `SubnetAlphaOut - protocol - burned` (Atlas) | 0.018% | 30.4% |
| Less pending emission and long collateral | 0.002% | 4.7% (netuid 120). 15 subnets over 0.1% |

The rest of the gap on netuid 120 was not traced.

New ratio against the Atlas ratio, same block:

| Subnets | Median difference | Worst |
|---|---|---|
| All 136 | 0.04% | 7.8% (netuid 120, pending emission) |
| With open shorts (53) | 0.73% | 6.0% (netuid 35) |
| No shorts | 0.02% | |

Ratios run from 0.171 to 3.861. Pool alpha counts on 32 of 136 subnets.

**Error.** Not measured against a real dissolution: no subnet was removed or scheduled to dissolve in the 10,323 blocks of events read. The debt uses the spot price, not the slow averages the settlement reads (`ShortSlowPrice`), so it is off while the price moves. Shorts are 5.9% of the pool at most, so the effect is small.

## Emission burn high

**Formula.** Share of a subnet's emission that is destroyed. Flag above 0.5.

```
emission burn = b + c + m x MinerBurned
```

`b` and `c` are the burn and recycle slots. `m` is the miner slot. `MinerBurned` is a fraction of the miner slot ([st/lib.rs:3128-3138][lib]; [st/coinbase/run_coinbase.rs:760-827][rc]). It is not a fraction of emission, so it must be scaled by `m`.

**Test.**
- In the block 9,751,980 to 9,751,981, on all 136 subnets with no epoch, the change in `AlphaAssets.AlphaBurned` equalled `b x SubnetAlphaOutEmission` within 2 rao.
- `MinerBurned` is set once an epoch from what owner hotkeys took ([st/coinbase/run_coinbase.rs:819-827][rc]). Not tested over an epoch.

**Result.** 4 subnets flagged: 60 (0.94, burn slot), 66 (0.94, burn slot), 115 and 119 (0.58 each, miner slot fully withheld). The Atlas rule (`MinerBurned > 0.5`) flags 38. Most of those have a 0.41 miner slot, so even full withholding is 0.41 of emission. Only netuid 76 uses the recycle slot today. Dropping recycle changes no flag.

**Error.** Exact for the burn slot. `MinerBurned` lags by up to one epoch.

## Contested

**Read the view.** Contested is true when the owning coldkey of the runtime's king hotkey is not the subnet owner:

```
king = get_most_convicted_hotkey_on_subnet(netuid)
contested = king exists and Owner(king) != SubnetOwner(netuid)
```

Inputs: the view, `Owner` and `SubnetOwner` ([st/lib.rs:1910,3177][lib]).

This is the takeover rule's own test ([st/staking/lock.rs:1123-1131][lock], [st/staking/helpers.rs:208-210][helpers]). A takeover also needs the subnet to be a year old and the king to hold more than 18% of eligible alpha ([st/staking/lock.rs:1065-1121][lock]). "Contested" does not test those.

**Test.** At the snapshot, 140 subnets: 23 have no lock, 3 are contested (4, 74, 92). The hotkey rule (king is not the owner hotkey) disagrees on 4, 92 and 126, as found in #2.

**Error.** None. It is the runtime's own answer.

## Revenue 30d

**Formula.**

```
revenue(subnet) = sum of GammaMinted.tao where netuid = subnet
                + sum of GammaEmissionMinted.tao where target = subnet
```

A `GammaEmissionMinted` names the giver in `netuid` and the receiver in `target` ([st/macros/events.rs:943-960,1057-1074][ev]). Its TAO comes from selling the giver's emission ([st/subnets/gamma.rs:345-394][gamma]). A user's mint pays TAO from the coldkey ([st/subnets/gamma.rs:397-433][gamma]). Both buy and burn the target's alpha through one swap ([st/subnets/gamma.rs:217-237][gamma]).

`tao` is the gross TAO: the pool gets `tao` less the swap fee, and the fee goes to the block author.

**Stake-paid mints.** `mint_gamma_with_stake` burns the holder's staked alpha and records `tao = 0` ([st/subnets/gamma.rs:434-472][gamma]). Its `value` field is the TAO value of the alpha at the gamma mark. No TAO enters the pool. Counting it would add `value`, which is a valuation, not a payment.

**Test.** Events decoded block by block, every block of each window.

| Window | Blocks | Mints by users | Mints from emission | Revenue, TAO | From emission | Stake-paid (`value`) |
|---|---|---|---|---|---|---|
| 9,729,425 to 9,730,999 (spec 506) | 1,575 | 123 | 58 | 33.911 | 13.439 | 1 mint, 1.289 TAO, netuid 24 |
| 9,743,233 to 9,750,432 (spec 508, one day) | 7,200 | 210 | 254 | 74.174 | 32.043 | none |
| W1 (specs 509 and 600) | 1,548 | 73 | 55 | 30.320 | 6.243 | none |

Against the pool, in W1 blocks with no other trade on the subnet:
- The receiving pool gained 0.999496 of `tao` (median of 83). The rest is the 33/65535 fee.
- The giving pool lost 1.000504 of `tao` (median of 41). The fee alpha is also sold, for the author.

**Error.** Exact against the events. As a measure of TAO that reached the pool it is 0.05% high, the swap fee. Revenue is concentrated: 9 subnets had any, and 51, 135 and 64 took 83% of the spec 508 day. Stake-paid mints were 1 in 10,323 blocks, worth 1.29 TAO, on netuid 24.

**30 days was not run.** It is about 216,000 blocks of events. The free archive served 1,000 blocks in 2 to 9 minutes under its work limit, so a backfill is 7 to 32 hours. Read forward instead: each hourly pass reads the events of its about 300 new blocks (12 batched calls of 25) and adds to a stored per-subnet total. A 30-day figure is then complete 30 days after the start. TaoStats gamma endpoints could fill the first 30 days. They were not checked here.

## Open shorts % of pool

**Formula.**

```
open shorts % = (Lending.ShortLiftTotal + Lending.ShortProceedsTotal) / SubnetTAO x 100
```

Inputs: `Lending.ShortLiftTotal`, `Lending.ShortProceedsTotal` ([ln/lib.rs:385,400][llib]), `SubnetTAO` ([st/lib.rs:2241][lib]).

A lift-funded short takes `L` and `q` alpha out of the pool in ratio, then sells the `q` back. Pool TAO falls by `L + P` ([ln/positions.rs:727-795][pos], [st/staking/lending.rs:169-202][slend]). Both stay in custody until the short ends ([ln/lib.rs:381-401][llib]).

**Test.** At the snapshot, the two book totals against a sum over `Lending.Positions`:

| | Result |
|---|---|
| Positions | 96, on 53 subnets, all lift-funded |
| Book totals against the positions | Equal on every subnet, to the rao |
| Network `L` and `P` | 2,632.6 and 2,612.4 TAO. `L / (L + P)` = 0.502 |
| Highest | Netuid 35: 5.94% (`L` alone 3.00%), 113: 4.45%, 135: 4.21% |

**Error.** None against storage. `L` is half of what a short takes out. So TaoStats `lifted_tao_short`, which is `L` alone, shows about half. Cap used counts something else again: the protected principal plus `L` plus pending covers ([ln/positions.rs:330-349][pos]).

## Open questions for the owner

1. **Net flow: which swaps are investor flow?** The formula keeps every swap. These are not holder trades, with their W1 size (5.2 hours):
   - root claims, -81.2 TAO over all subnets. They sell root's alpha on every subnet at once and emit no per-subnet event;
   - registration fees, +9.4 TAO;
   - buying longs, +3,527 TAO in one trade on netuid 120. The buy spends lifted pool TAO;
   - gamma buys and gamma-diverted sales, 84.5 TAO gross. Revenue is already its own column;
   - short sales and buy-backs.

   Taking any of them out needs every block's events. The figure then loses its two-read form.
2. **Sell supply: count root's share?** Root's alpha is sold when stakers claim. Root's share is 0.064 of emission at the median, and up to 0.37 on new subnets. Counting it takes the median liquid share from 0.767 to 1.000. The gamma share is counted, because the chain sells it at every epoch.
3. **Revenue: count stake-paid mints at `value`?** They pay in staked alpha, which is burned. No TAO is paid. One was found in 10,323 blocks: 1.29 TAO of `value` on netuid 24. Counting it adds 0.9% to revenue over the blocks scanned, and doubles netuid 24's revenue in its window. This doc leaves them out and reports them apart.
4. **Emission burn: share of emission or raw?** #8 says "miner burn plus the direct burn share". `MinerBurned` is a share of the miner slot, so this doc scales it by the miner slot. Adding it raw flags 39 subnets instead of 4. Also: does recycle count as burn? Only netuid 76 uses it, and no flag changes.
5. **Depth: keep the column?** It is pool TAO times 0.0025 on every subnet today.
6. **Open shorts: which pool?** The live pool already lacks `L + P`. On netuid 35, 5.94% of the live pool is 5.61% of the pool before the shorts.
7. **Contested or takeover-ready?** The chain's takeover also needs one year of age and 18% of eligible alpha in the king's conviction. The flag tests only the owner.
8. **Flow rank changed meaning** in v600. It is still read from the view.

## What I could not verify

- Net flow over 7 or 30 days. The emission counter is 3.1 days old. Tested per block over W1 and by the two ends over 3.1 days.
- Revenue over 30 days. Tested over 10,323 blocks in three windows, 1.4 days.
- Liquidation ratio against a real dissolution. No `NetworkRemoved` event in the 10,323 blocks scanned. The short debt uses spot, not the slow price the settlement reads.
- Why the cheap stake estimate is 4.7% above the sum of `TotalHotkeyAlpha` on netuid 120.
- Sell supply after the epoch: miner collateral capture, validator take, childkey burn. `MinerBurned` was not followed over an epoch.
- Which call buys netuid 3's alpha with TAO sent to its subnet account, with no stake event (2.0 TAO in W1). Event-based flow would miss these buys; the two-read formula counts them.
- TaoStats cross-checks (`liquidation_price`, `lifted_tao_short`, gamma endpoints). No key was used.
- That tags `v509` and `v600` are the code the chain runs. Matched by spec number and release notes, not by the on-chain code hash.
- The v600 part of W1 is 169 blocks. Every figure here reads code that v600 left unchanged.

## Method

Scripts and data: `/tmp/claude-1000/s/803815801159/scratchpad/formulas/` (scratch, not kept). Python with `substrate-interface`, run with `-I`.

- Snapshot: `snap.py` (storage maps at one block, public Finney node).
- Depth: `depth.py` (runtime swap simulation by `state_call`).
- Sell supply split: `split.py`. Emission burn: `burn.py`. Contested: `contested.py`. Open shorts: `shorts.py`. Liquidation: `liq.py`, `liq2.py`.
- Events: `fetch_events.py` (raw `System.Events` by block from the OTF archive), decoded offline with each spec's metadata (`dec.py`). The events of block `n` are decoded with the runtime of block `n - 1`.
- Net flow: `series.py` (storage at every block of W1, OnFinality archive), `closure.py`, `netflow.py` (Test 1, Test 2 on W1), `tax508.py` (Test 2 on spec 508), `flow3d.py` (Test 3), `rootclose.py` (root-claim blocks). Revenue: `revenue.py`, `gammacheck.py`.

The OTF archive answered `Historical work rate limit exceeded` under steady load. Batches of 25 with a 1 second pause kept it working, at 1,000 blocks of events in 2 to 9 minutes. OnFinality refused batches over 4.

## Sources

- Runtime: [Subtensor `v600`][st], cited files identical at `v509`.
- Chain: `https://entrypoint-finney.opentensor.ai` (head), `https://archive.chain.opentensor.ai` and `https://bittensor-finney.api.onfinality.io/public` (past blocks).
- Earlier research: `docs/research/screener-field-sources.md` (branch `research/screener-field-sources`), `docs/research/past-chain-data.md` (branch `research/past-chain-data`).
- Atlas formulas: `docs/screener-metrics.md`, cites `v498`.

[st]: https://github.com/RaoFoundation/subtensor/tree/v600
[rt]: https://github.com/RaoFoundation/subtensor/blob/v600/runtime/src/lib.rs
[lib]: https://github.com/RaoFoundation/subtensor/blob/v600/pallets/subtensor/src/lib.rs
[tax]: https://github.com/RaoFoundation/subtensor/blob/v600/pallets/subtensor/src/coinbase/pool_liquidity_tax.rs
[bstep]: https://github.com/RaoFoundation/subtensor/blob/v600/pallets/subtensor/src/coinbase/block_step.rs
[rc]: https://github.com/RaoFoundation/subtensor/blob/v600/pallets/subtensor/src/coinbase/run_coinbase.rs
[cf]: https://github.com/RaoFoundation/subtensor/blob/v600/pallets/subtensor/src/coinbase/credited_flow.rs
[se]: https://github.com/RaoFoundation/subtensor/blob/v600/pallets/subtensor/src/coinbase/subnet_emissions.rs
[bsc]: https://github.com/RaoFoundation/subtensor/blob/v600/pallets/subtensor/src/staking/basket_sell_cap.rs
[claim]: https://github.com/RaoFoundation/subtensor/blob/v600/pallets/subtensor/src/staking/claim_root.rs
[su]: https://github.com/RaoFoundation/subtensor/blob/v600/pallets/subtensor/src/staking/stake_utils.rs
[rs]: https://github.com/RaoFoundation/subtensor/blob/v600/pallets/subtensor/src/staking/remove_stake.rs
[lock]: https://github.com/RaoFoundation/subtensor/blob/v600/pallets/subtensor/src/staking/lock.rs
[helpers]: https://github.com/RaoFoundation/subtensor/blob/v600/pallets/subtensor/src/staking/helpers.rs
[slend]: https://github.com/RaoFoundation/subtensor/blob/v600/pallets/subtensor/src/staking/lending.rs
[ew]: https://github.com/RaoFoundation/subtensor/blob/v600/pallets/subtensor/src/subnets/emission_weights.rs
[gamma]: https://github.com/RaoFoundation/subtensor/blob/v600/pallets/subtensor/src/subnets/gamma.rs
[coll]: https://github.com/RaoFoundation/subtensor/blob/v600/pallets/subtensor/src/subnets/collateral.rs
[ev]: https://github.com/RaoFoundation/subtensor/blob/v600/pallets/subtensor/src/macros/events.rs
[sdis]: https://github.com/RaoFoundation/subtensor/blob/v600/pallets/subtensor/src/subnets/dissolution.rs
[sinfo]: https://github.com/RaoFoundation/subtensor/blob/v600/pallets/subtensor/src/rpc_info/subnet_info.rs
[llib]: https://github.com/RaoFoundation/subtensor/blob/v600/pallets/lending/src/lib.rs
[pos]: https://github.com/RaoFoundation/subtensor/blob/v600/pallets/lending/src/positions.rs
[ldis]: https://github.com/RaoFoundation/subtensor/blob/v600/pallets/lending/src/dissolution.rs
[views]: https://github.com/RaoFoundation/subtensor/blob/v600/pallets/lending/src/views.rs
[bal]: https://github.com/RaoFoundation/subtensor/blob/v600/pallets/swap/src/pallet/balancer.rs
[impls]: https://github.com/RaoFoundation/subtensor/blob/v600/pallets/swap/src/pallet/impls.rs
[swmod]: https://github.com/RaoFoundation/subtensor/blob/v600/pallets/swap/src/pallet/mod.rs
[aa]: https://github.com/RaoFoundation/subtensor/blob/v600/pallets/alpha-assets/src/lib.rs
