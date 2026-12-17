# Which source supplies each screener field

Research for [issue #2](https://github.com/vanlabs-dev/subnt-dev/issues/2). Measured 2026-12-17, 20:13 to 20:30 UTC, at about block 9,744,500. The chain ran spec 508. Source citations are to Subtensor tag `v508` (commit `2ef149c`).

## Answer

- **The chain supplies every current value on the screener.** One pass over all 139 subnets takes about 12 batched HTTP requests to the public RPC, with no key.
- **No field needs TaoSwap.** Every field Atlas takes from TaoSwap is in chain storage, or follows from it by a short rule. The TaoSwap-only list is empty.
- **The chain cannot supply history.** The public RPC answered 300 blocks back (1 hour) and failed 1,000 blocks back. TaoStats fills that gap, with hourly data since February 2025.
- **TaoStats is broad, but not complete.** It supplies most fields for all subnets in one call, and most equal the chain exactly. It has no gate bar, no subnet limit, no unlock rate, no swap fee rate, no liquidity tax rate and no chain-equal miner burn.
- **The call budget fits.** A full hourly refresh from TaoStats alone is 10 calls, about 7,440 a month. With the chain as primary it can be 1 or 2 calls an hour.
- **Three Atlas formulas and one flag no longer match the chain**: gate ratio, net flow, liquidation ratio and the miner burn flag. The chain changed on or before 16 December 2026. See [Formulas that changed](#formulas-that-changed).

Recommended order: chain for current values, TaoStats for history and cross-check, TaoSwap as the spare.

## How to read the tables

- **Live =**: read live and equal to the chain at the same block, on every non-root subnet, unless the row says otherwise.
- **Live ~**: read live and close, with the difference stated.
- **Docs**: the provider documents it. Not checked against the chain.
- **Direct**: one storage read. **Derived**: computed from the items named.
- Chain items are in pallet `SubtensorModule` unless another pallet is named. Line numbers are in [`pallets/subtensor/src/lib.rs`][lib] unless another file is named.
- Chain amounts are rao (10^-9). TaoStats amounts are rao as decimal strings. TaoSwap amounts are whole TAO or alpha, unless the row says rao.
- TaoStats endpoints are short for `https://api.taostats.io/v1/...`. TaoSwap means one call to `https://api.taoswap.org/v2/subnets/`, which returns every subnet.

## Inputs Atlas takes from TaoSwap today

| Field | Chain | TaoStats | TaoSwap | Units and differences |
|---|---|---|---|---|
| `tao_in_emission` | `SubnetTaoInEmission`, line 2268. Direct | `subnets/metrics` `emission`. Live = | `tao_in_emission`. Live ~ (under 0.3%, other block) | TAO per block, last block only. Also `subnets/epochs`, one row per block |
| `excess_tao_emission` | `SubnetExcessTao`, line 2273. Direct | `subnets/metrics` `excess_tao`. Live = | `excess_tao_emission`. Live ~ (up to 2%, other block) | TAO per block the chain spends on buys |
| Both, summed over time | `SubnetCumulativeTaoEmission`, line 2282. Direct. Live since spec 506 | None | None | Grows by exactly `tao_in + excess` each block (134 of 134 subnets). Started at 0 at block 9,729,425 |
| `emission_weights` owner, validator, miner | `SubnetEmissionWeights`, line 2789. Direct | `subnets/metrics` `owner_share`, `validator_share`, `miner_share`. Live = | `emission_weights`. Live = | Chain: five `u64` parts of 2^64-1, in the order burn, recycle, owner, validator, miner. Providers: 0 to 1. TaoSwap omits burn and recycle. TaoStats has both |
| `gamma_emission_shares` (sum) | `SubnetGammaEmission`, line 4527. Direct, then sum | `subnets/metrics` `gamma_share`. Live =. Per target: `gamma/subnets` | `gamma_emission_shares`. Live = | Chain: `u64` parts per target. 11 subnets have one |
| `root_proportion` | `RootProp`, line 2231. Direct | `subnets/pools` `root_prop`. Live = on 136 | `root_proportion`. Live = within 0.01%, except the 3 below | 0 to 1. Both providers give a value for the 3 subnets that have not started (109, 134, 138), where the chain has no value, or a stale one from the netuid's last occupant (109). Derive: `x / (x + A)`, `x` = root TAO x `TaoWeight`, `A` = alpha issuance ([block_step.rs:132][bs]) |
| `conviction.total_locked` | `HotkeyLock` + `DecayingHotkeyLock`, lines 2540, 2552. Derived: decay each row to the current block, then sum ([lock.rs:266][lock]) | `subnets/conviction`, sum `amount_locked` per subnet. Live = after summing | `conviction.total_locked`. Live = | TaoStats has one row per lock: 506 rows, 3 pages. A subnet with no row has no lock |
| `conviction.total_locked_perpetual` | `HotkeyLock` only. Derived | Same rows where `perpetual` is true. Live = after summing | `total_locked_perpetual`. Live = | Alpha |
| `conviction.as_of_block` | The block read. Direct | `block_number`. Live | `as_of_block`. Live | TaoStats conviction stood still for over 45 minutes (block 9,744,317). Other TaoStats snapshots were 1 to 2 minutes old |
| `conviction.king_is_owner` | Derived: hotkey with the highest conviction ([lock.rs:959][lock]), its `Owner` (line 1910), compared with `SubnetOwner` | Partial. Highest conviction hotkey is derivable. `is_owner_hotkey` answers a different question | `king_is_owner`. Live = (117 of 117 subnets with a lock) | See [Two meanings of "king is owner"](#two-meanings-of-king-is-owner) |
| `dereg.prune_rank` | Derived: non-immune subnets by `SubnetMovingPrice`, then `NetworkRegisteredAt` ([root.rs:394][root]) | `subnets/deregistrations` `rank`. Live =, **but it counts immune subnets** | `prune_rank`. Live = | 1 goes first. For TaoStats, drop immune rows and number again. The runtime call `get_subnet_to_prune` gives rank 1 only |
| `dereg.is_immune` | Derived: block < `NetworkRegisteredAt` + `NetworkImmunityPeriod` ([root.rs:409][root]) | `subnets/deregistrations` `is_immune`. Live = | `is_immune`. Live = | 25 subnets immune. Period is 432,000 blocks |

## Inputs Atlas takes from the chain today

| Field | Chain | TaoStats | TaoSwap | Units and differences |
|---|---|---|---|---|
| Pool TAO | `SubnetTAO`, line 2241. Direct | `subnets/pools` `tao_in_pool`. Live = | `root_in_pool`. Live ~ (up to 2.9%) | TaoSwap rows lag its own stated block by a little |
| Pool alpha | `SubnetAlphaIn`, line 2341. Direct | `alpha_in_pool`. Live = | `alpha_in_pool`. Live ~ (0.2%) | |
| Alpha out of the pool | `SubnetAlphaOut`, line 2346. Direct | Use `total_alpha - alpha_in_pool`. Live = | `total_supply - alpha_in_pool`. Live ~ (0.02%) | **Trap:** TaoStats `alpha_out` is a different figure: stake plus protocol alpha, up to 61% lower |
| Protocol alpha | `SubnetProtocolAlpha`, line 2350. Direct | `subnet_protocol_alpha`. Live = | `alpha_chain_owned` (rao). Live ~ (0.1%) | Unset means 0 |
| Burned alpha | `AlphaAssets.AlphaBurned` ([alpha-assets:319][aa]). Direct | `subnets/burns/total` `amount`. Live = | `alpha_burned_counter` (rao). Live ~ (0.02%) | TaoSwap `alpha_burned_all_time` is a corrected figure, not the counter |
| Circulating alpha | Derived: out, less protocol, less burned | `alpha_staked`. Live ~ (up to 2.6% lower, median 0.01%) | `conviction.eligible_alpha`. Live ~ (0.7%) | TaoStats counts actual stake |
| Moving price | `SubnetMovingPrice`, line 2215. Direct | `subnets/deregistrations` `moving_price`. Live = | `moving_price`. Live ~ (0.2%) | Chain and TaoStats: raw I96F32, divide by 2^32 |
| Quote weight | `Swap.SwapBalancer` ([swap mod.rs:110][swap]). Direct | Derived from price and reserves. Live = within 10^-6 | Same derivation. Docs | 0 to 1. All are within 0.49999 to 0.5 |
| Alpha price | Derived: `(1-w)/w x TAO/alpha` ([balancer.rs:421][bal]), or runtime call `current_alpha_price_all` | `subnets/pools` `price`. Live = within 10^-6 | `price`. Live ~ (up to 2.9%) | TAO per alpha |
| Swap fee rate | `Swap.FeeRate` ([swap mod.rs:97][swap]). Direct | None as a rate. `subnets/slippage` gives the fee of one trade | None | Default 33/65535. One subnet has an explicit entry, also 33 |
| Alpha emission | `SubnetAlphaOutEmission`, line 2263. Direct | `subnets/epochs` `alpha_out_emission`. Live | `alpha_out_emission`. Live = | Alpha per block. `limit=200`, newest first, gives all subnets of the last block |
| Miner burn | `MinerBurned`, line 3006. Direct | `subnets/metrics` `incentive_burn`. Live ~ | `emission_miner_burn` (percent). Live ~ | **Not the same figure.** The providers sum the owner's incentive. The chain counts what it withheld. They disagree on 7 subnets, and the over-50% flag flips on 6: 33, 69, 109, 134, 138, 139 |
| Emission on | `SubnetEmissionEnabled`, line 2258. Direct | `subnets/pools` `subnet_emission_enabled`. Live = | `emission_is_enabled`. Live = | Unset means true |
| Registration allowed | `NetworkRegistrationAllowed`, line 2931. Direct | `subnets/hyperparameters` `registration_allowed`. Live = | Not in `/v2/subnets/`. Per subnet only. Docs | |
| Transfers on | `TransferToggle`, line 2826. Direct | `subnets/hyperparameters` `transfers_enabled`. Live = | Per subnet only. Docs | Unset means true |
| Consensus | `SubnetEpochConsensus`, line 3287. Direct | `subnets/hyperparameters` `epoch_consensus`. Live = | None found | `Yuma` or `Null`. Unset means Yuma |
| Subtoken enabled | `SubtokenEnabled`, line 3291. Direct | `subnets/hyperparameters` `subnet_is_active`. Live = | None in the list | |
| First emission set | `FirstEmissionBlockNumber`, line 2891. Presence | `subnets/pools` `startup_mode`. Live: true on the same 3 subnets | `dereg.started`. Live = | |
| Mechanism | `SubnetMechanism`, line 2896. Direct | None | None | 1 on every subnet today |
| Registered at block | `NetworkRegisteredAt`, line 2947. Direct | `subnets/deregistrations` `registered_at_block`. Live = | `first_block`. Live = | **Trap:** `subnets/metrics` `registration_block_number` differs for netuid 1 (172,898, against 1,497,824 on the chain) |
| Owner | `SubnetOwner`, line 3046. Direct | `subnets/metrics` `owner`. Live = | `owner`. Live = | Coldkey. Used only to detect a change |
| Name | `SubnetIdentitiesV3`, line 3557. Direct | `subnets/identities` `subnet_name`. Live | `name`. Live | TaoStats gives `Unknown` for the 4 subnets with no identity |
| Refund block | `TaoInRefundDeploymentBlock`, line 4221. Direct | None. Not needed with `liquidation_price` | None | |
| Subnet count | `SubnetworkN`, line 2901, less root. Derived | Row count of any list. Live = | Row count. Live = | 139 |
| Subnet limit | `SubnetLimit`, line 2157. Direct | None | `dereg_context.subnet_limit`. Live = | 160 |
| Unlock rate | `UnlockRate`, line 2598. Direct | None | `conviction.unlock_half_life_days`. Live: rate x ln 2 / 7,200 | Blocks. Unset, so the default 934,866 applies |
| Gate bar, mode, active | `EmissionGateBar`, `EmissionBarRank`, `EmissionBarQuantile`, lines 2700, 2682, 2667. Direct | None | None | Bar is U64F64. 0 means no gate. Rank is 48 today |
| TAO/USD | `TaoUsdPrice`, line 4561. Direct. A price fed by an on-chain oracle | `price/simple` for now, `price/ohlc` for daily closes. Live | `gamma_context.tao_usd_price`, `/price-history/` | USD x 10^9 on the chain: 164.16. TaoStats: 164.34, five minutes later. No CoinGecko needed. TaoStats `price` comes from CoinMarketCap |

## Screener figures

| Figure | Current inputs | History it needs | Who has the history |
|---|---|---|---|
| `poolTao`, `alphaPrice`, `buy*`, `sell*` | Chain | None | |
| `change7dPct`, `change30dPct`, `vsMedian7dPct`, `median7dPct`, `breadthPct` | Price | Price 7 and 30 days ago | TaoStats `subnets/pools/history` |
| `drawdownPct` | Price | Daily price, 90 days | TaoStats `subnets/pools/history` |
| `flow7dPct`, `flow30dPct` | Pool TAO, emission counter | Pool TAO and chain TAO, 30 days | TaoStats `subnets/pools/history` and `subnets/history`. Chain counter from 15 December on |
| `rootSharePct`, `liquidSharePct`, `sellSupplyTao`, `sellSupplyPct` | Weights, gamma, `RootProp`, `MinerBurned`, emission, price | None | |
| `chainBuysTao`, `chainBuysPct` | `SubnetExcessTao` | 24 hours | TaoStats `subnets/history` `excess_tao` |
| `gateRatio`, `bar`, `barMode`, `barActive` | Moving price, emit-to set, bar | None | Gate crossings have no provider history. They must be recorded |
| `pruneRank`, `immune`, `flagNew` | Moving price, registration block | None | |
| `liquidationRatio` | Pool, claims, lending totals | None | |
| `lockedPct`, `perpetualPct`, `unlock30dPct` | Locks, circulating alpha, `UnlockRate` | None | |
| `rootMargin` | Moving price, emit-to set, mechanism | None | It was +0.091 |
| Flags and change list | Chain | One pass 24 hours old | TaoStats has owner, identity and share history |

TaoStats `subnets/slippage` runs the chain's own swap simulation. For 100 TAO on netuid 5 the Atlas formula gave the same output to 6 digits. TaoStats divides by the expected output and Atlas by the actual output, so the two percentages differ slightly (0.3555 and 0.3568). It serves one trade per call: 3 sizes, 2 directions and 139 subnets would cost 834 calls an hour. Compute slippage locally.

## Formulas that changed

Atlas cites tag `v498`. The chain moved to spec 506 on 15 December and to 508 on 16 December (TaoStats `network/runtime-version/history`, live).

1. **Gate ratio: miner burn no longer counts.** At v502 the runtime weighted each share by `1 - MinerBurned`. At v508 the shares are moving price only ([subnet_emissions.rs:357-378][se]). Checked live: with price-only shares, the 48th share is within 0.003% of the bar, and 48 subnets are at or above it. With Atlas's weighting only 46 are. Atlas still uses the old rule in `livedata/atlas_live_gate.py`.
2. **Net flow: a pool tax now removes TAO.** Each block the chain burns a small equal share of TAO and alpha from every pool ([pool_liquidity_tax.rs][tax]). Root set it to 1,800 basis points a year at block 9,737,500, on 16 December (`PoolLiquidityTaxBpsSet`, live). That is about 0.38% of a pool in 7 days and 1.6% in 30 days. Atlas's formula reports it as investor outflow. Over one block, the pool change less emission equalled the tax, within 2,000 rao, on 129 of 139 subnets.
3. **Net flow: lending moves pool TAO without a trade.** Opening a short or a long lifts TAO and alpha out of the pool ([lending lib.rs:1-34][lend]). 58 subnets have open shorts, with 2,739 TAO lifted. The largest share is 2.5% of a pool. `Lending.ShortLiftTotal` and `LongLiftTotal` hold the amounts, and TaoStats gives them as `lifted_tao_short` and `lifted_tao_long` (both live =).
4. **Liquidation ratio: lending adds to the payout.** TaoStats `liquidation_price` calls itself chain-exact. It is up to 5.4% above Atlas's formula where shorts are open. Where there is no lending the two agree within 0.53%.
5. **The miner burn flag misses a burn slot.** A subnet can burn part of its emission directly. The 33% cap on that, present at v498, is gone at v508 ([emission_weights.rs:9-13][ew]). Netuids 66 and 120 burn 94% and 93% this way while `MinerBurned` reads 0, so Atlas's flag is off for them.

A better flow figure is now possible, with no sampling estimate:

```
flow = change in SubnetTAO
     - change in SubnetCumulativeTaoEmission
     + TAO taken by the tax
     + change in lifted TAO (shorts + longs)
```

This is a proposal from the source code. It has not been tested over a full window.

### Two meanings of "king is owner"

TaoSwap documents it as "the king's coldkey already owns the subnet". The runtime's takeover rule tests the same thing ([lock.rs:1071][lock]). Comparing the king with the owner *hotkey*, which is all TaoStats allows, gives a different answer on 3 subnets: 4, 92 and 126. Use the coldkey rule.

## Call budget

Limits from the map: 14 calls a minute and 21,000 a month. The tested key returned no rate-limit headers, and the [TaoStats docs][tsq] say only that limits depend on the plan. So the app must count its own calls.

Hourly refresh of all subnets from TaoStats alone. `limit=200` is the maximum page size and covers 140 subnets.

| Endpoint | Calls | Supplies |
|---|---|---|
| `subnets/pools` | 1 | Reserves, price, supply, root proportion, emission switch, lifts, liquidation price |
| `subnets/metrics` | 1 | Emission, chain buys, shares, gamma share, owner |
| `subnets/deregistrations` | 1 | Rank, immunity, moving price, registration block |
| `subnets/hyperparameters` | 1 | Registration, transfers, consensus, active |
| `subnets/burns/total` | 1 | Burned alpha |
| `subnets/identities` | 1 | Names |
| `subnets/epochs` | 1 | Alpha emission |
| `subnets/conviction` | 3 | Locks. Grows by 1 call for each 200 more locks |
| **Total per hour** | **10** | |

| Plan | Per hour | Per 31-day month | Share of 21,000 |
|---|---|---|---|
| TaoStats alone | 10 | 7,440 | 35% |
| Chain primary, `pools` and `metrics` as cross-check | 2 | 1,488 | 7% |
| Chain primary, `pools` only | 1 | 744 | 4% |

A daily TAO price adds 31 a month. All 10 calls fit in one minute under the cap of 14. At one call each 7 seconds they take about 70 seconds.

One-off backfill, also inside the budget:

| Data | Calls |
|---|---|
| Daily pools, 90 days, all subnets (20 netuids a call) | about 70 |
| Hourly pools, 30 days, all subnets | about 510 |
| Hourly emission and chain buys, 30 days (1 netuid a call) | about 560 |

Together that is about 1,140 calls, or 82 minutes at 14 a minute. The page counts come from the totals the API reported, not from a full run.

Chain cost: the 33 subnet maps took 40 JSON-RPC calls in 7 batched HTTP requests. Locks took 2 more. Single values, king owners, lending totals and the block header add about 3. The public RPC publishes no limit that I found.

TaoSwap limits **are** documented: 300 requests a minute for subnet routes, and 10 a second per address ([llms.txt][tsw]). The map says they are undocumented. `/v2/subnets/` is marked stable, with 180 days of notice before removal.

## Lists

**Only TaoSwap has it:** none.

**Only the chain has it:** gate bar, rank and quantile; swap fee rate; mechanism; emission counter; liquidity tax rate (TaoStats has the event that set it); the withheld miner burn; refund block.

**The chain has it and TaoStats does not, but TaoSwap does:** subnet limit, unlock rate (as a half-life), the coldkey form of `king_is_owner`.

**No source has it:** no current field. Past gate crossings and past chain-side miner burn have no history that I found, so they must be recorded from day one or imported from Atlas.

## TaoStats history

For the history ticket. All live.

| Endpoint | Interval | First data | Notes |
|---|---|---|---|
| `subnets/pools/history` | 300 blocks (hour) or 7,200 (day) | 2025-02-14 | Up to 20 netuids a call. Lending, gamma and protocol fields are null before they existed |
| `subnets/history` | 300 blocks or 7,200 | 2025-02-13 | One netuid a call. Emission, chain buys, shares |
| `subnets/deregistrations/history` | 7,200 blocks | About February 2025 (670 daily rows for netuid 5) | Rank, moving price, immunity |
| `subnets/conviction/history` | Daily, near midnight UTC | 2026-05-28 | One row per lock |
| `subnets/epochs` | Every block | 2025-02-13 | No chain buys in it |
| `subnets/identities/history`, `subnets/owners` | On change | Older than 2026-07-28 and 2026-01-03 | Start not checked. Serves the rename and owner-change entries |
| `price/ohlc` | 1 minute, hour, day | 1,636 daily rows | TAO/USD |

## What I could not verify

- TaoStats over time. This was one 15-minute session and 40 calls. Uptime and behaviour at the limit are unknown.
- The real TaoStats plan limits. Nothing in the responses states them.
- TaoStats `POST /v1/rpc/http` and its archive WebSocket. Docs only. I made GET requests only.
- Why `liquidation_price` differs by up to 0.53% on subnets with no lending. A likely cause is that the runtime counts actual stake and Atlas counts `SubnetAlphaOut` less burned.
- TaoSwap per-subnet routes and its history routes.
- The new flow formula over 7 or 30 days.

## Sources

- Runtime: [Subtensor v508][st]. Live spec read with `state_getRuntimeVersion` at `https://entrypoint-finney.opentensor.ai`.
- TaoStats: [API reference][tsr], [OpenAPI spec][tso], [quickstart][tsq].
- TaoSwap: [operation list and limits][tsw], [schema][tss].
- Atlas at `8e83fe4`: `docs/screener-metrics.md`, `livedata/atlas_live_screener.py`, `livedata/atlas_live_gate.py`, `sitedata/screener.py`, `sitedata/allowlist.json`.

[st]: https://github.com/RaoFoundation/subtensor/tree/v508
[lib]: https://github.com/RaoFoundation/subtensor/blob/v508/pallets/subtensor/src/lib.rs
[bs]: https://github.com/RaoFoundation/subtensor/blob/v508/pallets/subtensor/src/coinbase/block_step.rs#L132-L151
[lock]: https://github.com/RaoFoundation/subtensor/blob/v508/pallets/subtensor/src/staking/lock.rs
[root]: https://github.com/RaoFoundation/subtensor/blob/v508/pallets/subtensor/src/coinbase/root.rs#L394-L426
[se]: https://github.com/RaoFoundation/subtensor/blob/v508/pallets/subtensor/src/coinbase/subnet_emissions.rs#L357-L378
[ew]: https://github.com/RaoFoundation/subtensor/blob/v508/pallets/subtensor/src/subnets/emission_weights.rs#L9-L13
[tax]: https://github.com/RaoFoundation/subtensor/blob/v508/pallets/subtensor/src/coinbase/pool_liquidity_tax.rs
[lend]: https://github.com/RaoFoundation/subtensor/blob/v508/pallets/lending/src/lib.rs#L1-L34
[aa]: https://github.com/RaoFoundation/subtensor/blob/v508/pallets/alpha-assets/src/lib.rs#L319
[swap]: https://github.com/RaoFoundation/subtensor/blob/v508/pallets/swap/src/pallet/mod.rs#L88-L111
[bal]: https://github.com/RaoFoundation/subtensor/blob/v508/pallets/swap/src/pallet/balancer.rs#L421
[tsr]: https://taostats.io/docs/api-reference
[tso]: https://api.taostats.io/openapi.json
[tsq]: https://taostats.io/docs/api-reference/quickstart
[tsw]: https://api.taoswap.org/llms.txt
[tss]: https://api.taoswap.org/schema/
