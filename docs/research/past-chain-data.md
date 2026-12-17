# Past chain data

Ticket: [#3](https://github.com/vanlabs-dev/subnt-dev/issues/3). Map: [#1](https://github.com/vanlabs-dev/subnt-dev/issues/1).
Checked on 2026-12-17 from 20:10 UTC, near block 9,744,489 (runtime spec 508).

Marks used below: **live** means read in this session without a key. **docs** means only the operator's own pages say so. **calc** means worked out here.

## Answer

**What fills a gap after the laptop sleeps.** A keyless archive RPC node. It returns the exact chain state at any missed block, so a missed hour can be rebuilt, not estimated.

1. Gap under about 50 minutes: the normal Finney node still has the state.
2. Longer gap: `https://archive.chain.opentensor.ai`.
3. If that is down: `https://bittensor-finney.api.onfinality.io/public`. Two test passes from it were identical to the first archive.
4. If both are down: TaoStats history, for price and flow only, about 146 calls for an 8 hour gap (docs, calc). TaoSwap only has candles and daily rows.

No TaoStats calls are needed for steps 1 to 3.

**Can 7, 30 and 90 days be rebuilt without Atlas?** Yes. All three, from the archive node alone. The rebuild was tested across all subnets: see [Proof](#proof). It takes about 1 hour for the passes v1 needs, or about 3 hours for every hour of the last 30 days (calc).

**What is lost if not collected live.** No chain input. The only loss is the cross-check against TaoSwap at that hour, so a rebuilt row cannot be marked `conflicting`.

**Main risk.** The archive nodes are free, with no uptime promise found. A free-tier or paid key elsewhere is the backup. Running our own archive node is not possible on the laptop.

## The 256 block claim

Confirmed (live). Both `entrypoint-finney` and `lite.chain` answered at 255 blocks behind the finalized head and failed at 256, at 20:31 and 20:32 UTC. The error is code 4003, `State already discarded`. With the head itself that is 256 blocks of state, about 51 minutes.

The official docs say "roughly the last 300 blocks" [1]. That is slightly too high. Plan on 250.

Old block hashes still work on these nodes. Only the state is gone.

## Live read: one value at five depths

`SubtensorModule.SubnetTAO` for netuid 64, by `state_getStorage` at a block hash. Raw values are little-endian u64 in rao. The "archive" columns are separate reads a few blocks apart, so the values differ slightly.

| Age | Finney and lite nodes | OTF archive: block, raw, TAO | OnFinality: block, raw, TAO |
|---|---|---|---|
| Head | Value returned | 9744489, `0x875c762379a70000`, 184,138.728 | 9744494, `0x4e5bf42979a70000`, 184,138.837 |
| 1 hour | Error 4003 | 9744189, `0x3e35bc4e80a70000`, 184,169.519 | 9744194, `0xd110f14181a70000`, 184,173.599 |
| 24 hours | Error 4003 | 9737289, `0xcc2c8a3c2ea90000`, 186,016.049 | 9737294, `0x4d1f87442ea90000`, 186,016.183 |
| 7 days | Error 4003 | 9694089, `0x0cf11c2fbca90000`, 186,625.709 | 9694094, `0x2d125639bca90000`, 186,625.881 |
| 30 days | Error 4003 | 9528489, `0x9db399ea78af0000`, 192,933.867 | 9528494, `0x0d5f95f778af0000`, 192,934.085 |
| 90 days | Error 4003 | 9096489, `0x8d9d408d19b60000`, 200,220.860 | 9096494, `0x5905259b19b60000`, 200,221.093 |

Both archives also returned state at block 1 and block 1,000,000, with the same values.

Blocks are not exactly 12 seconds. 648,000 blocks took 90 days and about 70 minutes, so counting blocks goes back too far. Pick reference blocks by their `Timestamp.Now` value, not by counting.

## Proof

All from the OTF archive, compared with the TaoSwap panel of the same minutes. TaoSwap's lock figures were for the same block, 9744489.

| Check | Result |
|---|---|
| One call for 24 items x 160 netuids by `state_queryStorageAt` | Worked at head, 7, 30 and 90 days. 373 to 390 KB, 3.6 to 4.9 s. `SwapBalancer` and `AlphaBurned` use another key format and were read in a second call at head, 30 and 90 days |
| Same 24 items on OnFinality, at head and 30 days | Identical to the OTF archive |
| 24 hour price change | 139 subnets. Median gap under 0.001 points, 90% within 0.04, worst 1.4 |
| 7 day price change | 136 subnets. Median gap 0.001 points, 90% within 0.06, worst 1.8 |
| 30 day price change | 124 subnets. Median gap 0.002 points, 90% within 0.26, worst 2.3 |
| 90 day price change | 109 subnets. Median gap 0.08 points, 90% within 0.83, worst 8.1. The 70 minute offset above explains part of it |
| Emission weights, gamma shares | 139 of 139 equal to 5 decimals |
| Locked and perpetual alpha | 139 of 139 equal to 5 digits, after rolling locks forward with the chain's own formula [2] |
| Immunity, prune rank | 139 of 139 and 114 of 114 equal |
| Root share | 139 of 139 within 0.0013 points, from the formula. The stored `RootProp` item was wrong or unset for 3 new subnets, so use the formula [3]: `r / (r + SubnetAlphaIn + SubnetAlphaOut)`, where `r` is root's `SubnetTAO` times `TaoWeight / u64::MAX`. The source also adds a protocol alpha reservoir term. It was left out here |
| Top lock holder is the owner | 114 of 117 equal. See [Surprises](#surprises) |
| TAO the chain added, sampled every 6 hours for 48 hours | Error at most 0.034% of pool TAO, against the chain's own running total |
| Same, with only the two ends of the 48 hours | Median error 0.002% of pool TAO, worst 0.91% |

The last row shows why gaps should be backfilled hourly even though Atlas bridges 48 hours.

Not tested: a full 30 day hourly backfill, and rows for an hour in which the runtime was upgraded.

## Sources

Budget for TaoStats: 14 calls a minute and 21,000 a month. 139 subnets.

| Source | Operator | Cost and limits | Terms | Depth | History fields | Interval |
|---|---|---|---|---|---|---|
| `entrypoint-finney`, `lite.chain` | Opentensor Foundation | Free. "Roughly 1 request per second per IP" [1] | None found | 256 blocks (live) | All chain state | Every block |
| `archive.chain.opentensor.ai` | Opentensor Foundation | Free, keyless. Same limit [1]. No 429 at about 1 call per 1.2 s (live) | None found. Docs suggest it for "occasional" history [1] | Block 1 (live) | All chain state | Every block |
| `bittensor-finney.api.onfinality.io/public` | OnFinality | Free, keyless, 5 requests a second [4]. Free key: 400,000 response units a day, 40 a second. Paid from $49 a month. Archive on every plan [5] | Free service is "as is". It can be changed or stopped without notice [6] | Block 1 (live) | All chain state | Every block |
| Dwellir | Dwellir AB | Key needed. Free: 20 responses a second, 100,000 a day. Paid from $49 a month [7]. Says its shared plans run on archive nodes [8] | Not read | Docs: full archive | All chain state | Every block |
| Blockmachine | Blockmachine (subnet 19) | Keyless: 60 calls a minute, **no archive**. Archive on paid plans, from $9 a month [9] | Not read | Docs: archive on paid plans | All chain state | Every block |
| GetBlock | GetBlock | Its Bittensor page names no archive access [10] | Not read | Not stated | Not stated | Not stated |
| TaoStats REST `/v1` | T34 Corporation FZCO | Key needed. Limits depend on the plan and show only after login [11] | No bypassing limits. No resale of API data without written consent. No uptime promise [12] | Not stated. Field notes mention blocks back to 8,283,784 | See below | By hour (every 300th block) or by day (every 7,200th) [13] |
| TaoStats RPC `WS /v1/rpc/ws/finney_archive` | Same | Same key. Cost per call not stated [13] | Same | Docs: archive | All chain state | Every block |
| TaoSwap `api.taoswap.org` | Kusanagi Ventures | Free, keyless. 300 a minute for subnets, 2,000 for candles, 10 a second overall [14] | Terms ban "automated means" without permission [15]. The API page invites bots and dashboards [14] | Candles from 2025-02-13 (live). Daily rows up to 730 days or `all` (docs), 101 days read (live) | See below | Candles from 1 minute. Reserves and emission: one row a day |
| Our own archive node | Us | At least 3.5 TB and growing, 4 CPUs, 16 GB RAM or more. First sync takes days [1] | None | Everything | All chain state | Every block |

The laptop disk is under 1 TB, so an archive node does not fit. A lite node needs about 128 GB [1], but it would stop when the laptop sleeps.

### TaoStats history fields

From its OpenAPI file [13]. Nothing here was tested: the API answered 401 without a key (live).

| Endpoint | Fields the screener can use | Shape of a call |
|---|---|---|
| `/v1/subnets/pools/history` | Pool TAO, pool alpha, price, alpha out, protocol alpha, root proportion, emission switch | Up to 20 netuids, 200 rows |
| `/v1/subnets/history` | TAO injected, excess TAO, owner, miner, validator and root shares | 1 netuid, 200 rows |
| `/v1/subnets/deregistrations/history` | Rank, immunity, moving price, registration block | All netuids, 200 rows. Interval not stated |
| `/v1/subnets/conviction/history` | Each lock: amount, perpetual or not, owner or not | All netuids, 200 rows. Interval not stated |
| `/v1/subnets/identities/history`, `/v1/subnets/owners` | Every name change and owner change | All netuids, 200 rows |
| `/v1/tradingview/udf/history` | Price candles from 1 minute | 1 netuid |

It has no history for transfers, registration switch, consensus mode, quote weight or miner burn. The hyperparameters endpoint gives only the latest values. So TaoStats can fill price and flow, not every flag.

Its rank counts immune subnets too. TaoSwap's and the chain's do not. Re-rank before use.

### TaoSwap history fields

| Endpoint | Fields | Live result |
|---|---|---|
| `/v2/subnets/{netuid}/history/` | Pool TAO and alpha, moving price, TAO injected, excess TAO, alpha emission, protocol alpha, gamma shares (from 2026-11-10) | 101 daily rows in one call for netuid 64 |
| `/subnet-price-history/` | Open, high, low, close, volume | Hourly candles at 30 and 90 days matched the chain price. First candle 2025-02-13 |
| `/price-history/` | TAO in USD, one row a day | 2 recent rows read |

It has no history of locks, prune rank, immunity or emission weights. Today's panel has `price_evolution` for 1, 7, 30 and 90 days, so one call can fill price change during an outage.

### Calls needed

All calc. TaoStats counts cover pools and subnet history only.

| Job | Archive node | TaoStats | TaoStats share of a month | TaoSwap |
|---|---|---|---|---|
| 8 hour gap, hourly | 8 passes, 80 calls, about 2 min | 7 + 139 = 146 calls, 11 min | 0.7%. Every night: 21% | 139 calls, candles only |
| 7 days, hourly | 168 passes, about 45 min | 119 + 139 = 258 | 1.2% | Candles only |
| 30 days, hourly | 720 passes, about 3 h | 504 + 556 = 1,060, 76 min | 5% | Candles only |
| 90 days, hourly | 2,160 passes, about 10 h | 1,512 + 1,529 = 3,041, 3.6 h | 14% | Candles only |
| 90 days, daily | 90 passes, about 25 min | 63 + 139 = 202, 15 min | 1% | 139 calls |
| **What v1 needs** | About 225 passes, about 1 h | | | |

One archive pass used 10 calls here: block hash, one large storage read, owner hotkeys, lock keys, lock values and three single values. Merging the single reads brings it to about 6. One pass is about 0.4 MB.

"What v1 needs" follows from the Atlas rules [16]:

- The 7 and 30 day figures need a reference pass at most 6 hours older than the window. To have them in every hour from day one, the last 30 days need a pass every 5 hours: about 145.
- Drawdown needs one price a day for days 31 to 90: 60.
- Chain buys average the last 24 hours, hourly: about 20 more.

Filling all 30 days hourly is simpler and still only takes one evening.

## Screener inputs for a past hour

| Input | Rebuild from | Note |
|---|---|---|
| Pool TAO, pool alpha, quote weight, price, slippage | Archive | Exact |
| Alpha out, protocol alpha, burned alpha | Archive | Exact |
| TAO injected, excess TAO | Archive: `SubnetTaoInEmission`, `SubnetExcessTao` | TaoSwap gave these to Atlas. The chain has them |
| Owner, validator and miner weights | Archive: `SubnetEmissionWeights` | The item was set at 30 days and unset at 90. v1 needs at most 30 |
| Gamma shares | Archive: `SubnetGammaEmission` | Unset at 30 days. TaoSwap dates it from 2026-11-10 |
| Root share | Archive: formula with `TaoWeight` and root TAO | Do not use `RootProp` |
| Locks, perpetual locks, top holder | Archive: `HotkeyLock`, `DecayingHotkeyLock` | Read by key listing. 239 rows now |
| Prune rank, immunity | Archive: moving price, registration block, `NetworkImmunityPeriod` | Exact |
| Flags, owner, registration, name | Archive | Name is in `SubnetIdentitiesV3` |
| Gate bar, its rank, subnet limit | Archive | Read at head, 30 and 90 days |
| TAO in USD | TaoStats or TaoSwap daily rows | The chain's `TaoUsdPrice` was set at 30 days and unset at 90 |
| Check against TaoSwap at that hour | **Lost** | TaoSwap keeps no hourly panel. A daily check is possible |
| TaoSwap's fallback name | **Lost** | Used only when the chain has no name |

A rebuilt row should carry a mark that it was backfilled and not cross-checked.

## Surprises

- **The Atlas import adds little.** The hourly screener pass was added to Atlas on 2026-12-07 (its git history), so it can hold at most 10 days of passes. Older rows are TaoSwap panel copies. The archive gives better data for the full 90 days.
- **Flow no longer needs estimating.** Since block 9,729,425 (spec 506, about 2026-12-15) the chain keeps `SubnetCumulativeTaoEmission`, a running sum of exactly what Atlas estimates from samples [17]. Two reads give an exact figure and gaps stop mattering. The 7 day window is covered from about 2026-12-22, the 30 day window from about 2027-01-14.
- **The chain has every provider field tested here.** The map allows TaoSwap as sole source for some fields. Ticket #2 should confirm, but past data does not need it.
- **TaoSwap now documents its limits.** The map says they are undocumented.
- **TaoStats replaced its API.** Paths of the form `/api/<name>/v1` are retired [11]. Old Atlas calls will not work.
- **"Contested" has two meanings.** For netuids 4 and 92 the top lock is on the owner's hotkey, but another coldkey owns that hotkey. The chain's rule says owner. TaoSwap says not owner. Netuid 126 differs the other way and was not traced.

## Could not verify

- Anything behind a TaoStats key: depth, real limits, values, and the cost of archive RPC calls.
- Terms, uptime or ownership details for the Opentensor endpoints. No terms page was found.
- How the public archives behave under hours of steady backfill. Only about 200 light calls were made.
- Dwellir and Blockmachine archive access. Both need a key.
- How many "response units" OnFinality charges for a large storage read on a keyed plan.

## Sources cited

Pages were read on 2026-12-17.

1. [Running a node](https://www.bittensor.com/llms.mdx/docs/guides/running-a-node/content.md) and [The network](https://www.bittensor.com/llms.mdx/docs/concepts/network/content.md), Bittensor docs
2. Subtensor source at [`2ef149c`](https://github.com/RaoFoundation/subtensor/tree/2ef149c0960e9e5495af2833b35574cb4e69ee8a), `pallets/subtensor/src/staking/lock.rs:246-350,952-1000`. Prune rule: `coinbase/root.rs:394-426`
3. Same commit, `subnets/emission_weights.rs:110-128` and `staking/stake_utils.rs:34-38`
4. [OnFinality Bittensor Finney](https://onfinality.io/en/networks/bittensor-finney)
5. [OnFinality RPC pricing](https://onfinality.io/en/pricing/rpc)
6. [OnFinality terms](https://onfinality.io/en/terms), clause 5
7. [Dwellir pricing](https://www.dwellir.com/pricing.md)
8. [Dwellir provider comparison](https://www.dwellir.com/blog/best-bittensor-rpc-providers), used only for what Dwellir says of itself
9. [Blockmachine pricing](https://blockmachine.io/pricing)
10. [GetBlock Bittensor](https://getblock.io/nodes/tao/)
11. [TaoStats API quickstart](https://taostats.io/docs/api-reference/quickstart.md)
12. [TaoStats terms](https://taostats.io/terms), sections 3 and 7
13. [TaoStats OpenAPI file](https://api.taostats.io/openapi.json)
14. [TaoSwap OpenAPI file](https://api.taoswap.org/schema/) and [limits](https://api.taoswap.org/changelog/#rate-limits)
15. [TaoSwap terms](https://taoswap.org/terms)
16. Atlas `docs/screener-metrics.md` at `8e83fe4`
17. Subtensor `2ef149c`, `pallets/subtensor/src/lib.rs:2276-2283`
