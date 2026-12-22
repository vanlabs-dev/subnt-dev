# How leveraged longs and shorts move subnet prices

Research for [issue #23](https://github.com/vanlabs-dev/subnt-dev/issues/23). Map: [issue #1](https://github.com/vanlabs-dev/subnt-dev/issues/1). Terms: [`GLOSSARY.md`](../../GLOSSARY.md). Net flow terms: [issue #18](https://github.com/vanlabs-dev/subnt-dev/issues/18).

Measured 2026-12-22, 19:55 to 21:30 UTC, head blocks 9,780,417 to 9,780,760, spec 601. Evidence block 9,780,255 (2026-12-22 19:25 UTC).

Citations are to Subtensor tag [`v601`][st] (commit `26b0fa5`). Paths drop `pallets/lending/src/` (`ln/`) and `pallets/subtensor/src/` (`st/`).

## Answer

**There is no 7-day limit today.** Both sides launched with one (50,400 blocks, ended at a random block of day 8). Root raised both to one chain year at blocks 9,751,856 and 9,751,858 (2026-12-18 20:45 UTC), before any position reached day 7. No position has ever been ended by the chain. Nothing on the price forces a close either: there is no liquidation price for longs or shorts at spec 601. The earliest forced end of an open buying long is block 12,365,728, about mid-December 2027, unless root shortens the term again. Then every older position ends at once, at most 64 a block.

- **Mechanics.** A buying long lifts TAO from the pool and spends it on the same pool's alpha. Pool TAO ends where it started, pool alpha falls, so the price rises with no money in. A close, a default and an expiry all put the pool back the same way: the price falls by what the long added, in one block. Longs pay a flat 18% a year; shorts pay the measured staker yield, scaled up to 200% as their cap fills. Confidence: high (source, and every open and close tested).
- **Unwind price.** Exact formula from storage, below. Error against 41 real closes and 12 real opens: under 0.0001% of price where no other trade hit the subnet in that block, bar one at 0.004%. At block 9,780,255 the longs hold 9 prices up by more than 5%; the most is 16.9% (netuid 22), 16.8% (13), 15.0% (Teutonic, 3). Shorts hold prices down by up to 15.4% (netuid 140). Short form: price after the longs close is about `price * (1 - LongLiftTotal / SubnetTAO)^2`, within 0.35 points. Confidence: high.
- **Why the 8 high-cap subnets look good.** Take the longs out and their 7d price minus Net flow 7d goes from a median +11.3 points to -1.7, the same as the other 131 subnets (-1.2). Teutonic goes from +19.0% to +1.2%, against a flow of 0.0%. One wallet opened 8 of these longs in one block, right after three parameter changes: long rate cap 100% to 18%, cover halved, long cap 5% to 10%. Confidence: high.
- **History.** No large long has closed yet: through block 9,780,760, of 11 buying longs that ended, the largest was 0.45% of its pool. So there is no record of a long-held price falling back, only the algebra and the tested small closes. The 12 large opens put the price up 3% to 20% in one block, and it held (median +10.2% at the last pass). Shorts over 1.5% of the pool lifted the price by about the size of the short at the close, then gave the gain back within a day (median +1.9% at 1 hour, -0.5% at 24 hours). Confidence: high for what happened, low as a guide to a first large long close.
- **Edge figures.** All but one come from the chain: the long-held premium, the short-held discount, carry, cap room, collateral, closeability and term. TaoStats is needed only for the liquidation ratio, already decided in [#9](https://github.com/vanlabs-dev/subnt-dev/issues/9). TaoStats `lifted_tao_long` and `lifted_tao_short` matched the chain to the rao on all 140 subnets (1 call used of 200).

## 1. Mechanics at spec 601

### What is switched on

Read at the head (`head.py`):

| Switch or parameter | Value | Meaning |
|---|---|---|
| `IsShortingEnabled` | true | Shorts open |
| `IsBuyLongingEnabled` | true | Buying longs open |
| `IsLongingEnabled` | false | Plain longs (borrow TAO, keep it) are off. Off at every daily sample since launch; none open |
| `ShortFunding` | `Lift` | Every short lifts its alpha out of the pool |
| `max_long_duration_blocks`, `max_short_duration_blocks` | 2,628,000 | One chain year (`BLOCKS_PER_YEAR`, [st/staking/lending.rs:53][slend]) |
| Long cap `max_long_share_bps` | 1,000 | Lifted TAO of all longs at most 10% of pool TAO |
| Long rate `apr_bps`, `rate_cap_bps` | 1,800, 1,800 | A flat 18% a year on the lifted TAO |
| Long cover `dump_cover_bps` | 7,500 | Collateral rule, see below |
| Short cap `max_short_share_bps` | 2,000 | Short principal and lift at most 20% of pool TAO |
| Short cover `cover_bps` | 40,000 | Collateral plus proceeds at least 4x the sale value |
| Short rate cap `rate_cap_bps` | 20,000 | Short rate up to 200% a year |
| `FlowShortMinHold` | 50,400 | A short closed by its holder pays at least 7 days of interest |
| Open positions | 92 shorts on 50 subnets, 24 buying longs on 21 subnets | |

### Buying long

What the holder does: locks alpha as collateral. The chain lifts `L` TAO and `a = L * R / T` alpha out of the pool in its own ratio, so the price does not move. In the same call it spends all of `L` buying alpha from the same pool. The bought alpha is locked with the collateral. The holder never holds the TAO ([ln/buy_longs.rs:1-17,76-99][bl]; [st/staking/lending.rs:282-311,933-947][slend]).

The effect on the pool: pool TAO ends where it started (`L` out, `L` back in by the buy). Pool alpha falls by the lifted alpha and the bought alpha. So the price rises and no TAO came in. This is why Net flow shows about zero while the price jumps.

- **Borrowed from:** the subnet's own pool. Lifted TAO is capped at 10% of pool TAO, checked on the pool at the start of the block and on the live pool ([ln/params.rs:91-94][params]; [ln/buy_longs.rs:132-138][bl]).
- **Collateral (dump cover):** collateral plus lifted alpha must reach `X * (1 - (1 - l)^(1/w_alpha)) * dump_cover_bps / 10,000 + h`. `X` is the subnet's whole alpha supply, `l = L / T`, and `h` is the alpha that pays a full term of interest at the cap ([ln/longs.rs:178-250][longs]). On an even pool the factor is `2l - l^2`. At `l` = 8% and 7,500 bps that is 11.5% of all alpha.
- **Interest:** `min(cap, max(apr, long staker yield))` on `L`, stretched by `L / sale(collateral)` but never above the cap ([ln/math.rs:226-228,543-557][math]). With apr and cap both 1,800 bps it is a flat 18% a year. It is charged once every 1,800 blocks at a random block. The chain sells collateral alpha into the pool for it, with no swap fee, and burns the TAO ([ln/longs.rs:30-44][longs]; [ln/interest.rs:29-40][interest]). Each charge lowers the price a little.
- **Fees:** the opening buy pays the normal swap fee, 33/65,535. Trades the chain makes for lending (interest, close sale, default, expiry) pay none ([ln/lib.rs:32-33][lib]).
- **Term limit:** one year now. See [Is there a 7-day limit?](#is-there-a-7-day-limit).
- **Close by the holder:** settles interest, sells locked alpha for exactly `L` (no fee), puts `L` and the lifted alpha back into the pool, and returns the rest to the holder's stake ([ln/buy_longs.rs:244-390][bl]). If all the locked alpha would sell for less than `L`, the close is refused. `close_buy_long_v2` (new in 601) lets the holder add free TAO to cover the gap ([ln/buy_longs.rs:232-242,269-302][bl]).
- **Expiry or default:** the pool keeps the alpha whose sale would pay `L`, or all of it, plus the lifted alpha. The rest goes back to the holder ([ln/buy_longs.rs:438-553][bl]). The pool ends in the same state as after a close: TAO unchanged, alpha up by the same amount. The holder takes the loss of the kept alpha either way.
- **What forces a close:** only three things. A charge that leaves no collateral, the end of the term, or the subnet's dissolution ([ln/longs.rs:46-50][longs]; [ln/buy_longs.rs:416-426][bl]). **No price triggers a close.** There is no liquidation price.

### Plain long

Off now (`IsLongingEnabled` false at every daily sample since launch, `params_daily.json`) and none open at the head. It can be switched on by root at any time.

- **Open:** locks collateral, lifts `L` and `a` in the pool's ratio, and pays `L` to the holder ([ln/longs.rs:5-8,819-914][longs]; [st/staking/lending.rs:933-947][slend]). The price does not move, but the pool is thinner. The chain's credited flow counts `L` as outflow ([ln/longs.rs:866-872][longs]; [st/coinbase/credited_flow.rs:269-274][cflow]).
- **Close:** the holder pays back exactly `L` and the lifted alpha ([ln/longs.rs:922-981][longs]; [st/staking/lending.rs:949-966][slend]). On an unmoved pool the price does not move.
- **Default or expiry:** the pool keeps the alpha whose sale would pay `L` and gets the lifted alpha back, but the TAO stays with the holder ([ln/longs.rs:46-50,666-708][longs]). This is the one lending path that takes TAO out of a pool for good. The price falls to `(wb / wq) * y / (x + a + kept)`.
- Interest, cover, cap and term are shared with buying longs.

### The price each trigger reads

- **Long default or expiry** (both kinds): the kept alpha is sized by `sale_value`, the swap's own fee-free simulation of a sale on the live pool ([ln/longs.rs:152-154][longs]; [st/staking/lending.rs:402-431][slend]).
- **Short expiry:** a full buy-back on the live pool with no slippage bound; a force settle if custody cannot pay ([ln/expiry.rs:16-26][expiry]).
- **Short charge default:** custody buys back what it can on the live pool ([ln/interest.rs:42-58][interest]).
- **Short rate stretch:** the slow cover price `ShortSlowPrice`, a 25-block average, never one-block spot ([ln/interest.rs:4-10][interest]).
- **Dissolution:** shorts settle at the slow buy-back average `ShortSettlePrice`, or spot if it was never seeded ([ln/dissolution.rs:23-31,209-215][dis]).
- **Opens:** the cap and cover are checked on the pool at the start of the block and on the live pool ([ln/longs.rs:16-22][longs]).

### Short

- **Open:** lifts `q` alpha and `L = q * T / R` TAO out of the pool in ratio, then sells the `q` into the pool. Pool TAO falls by `L + P`, where `P` is the sale proceeds. `L`, `P` and the collateral sit in custody ([ln/positions.rs:12-20][pos]; [st/staking/lending.rs:171-202][slend]).
- **Borrowed from:** the pool's alpha. Principal plus lift at most 20% of pool TAO ([ln/params.rs:51-67][params]; [ln/views.rs:73-81][views]).
- **Collateral:** `C + P >= 4 * max(P, q * spot)` at the open ([ln/math.rs:100-103][math]).
- **Interest:** on the opening value, at `min(cap, measured staker yield)` scaled up toward the 200% cap by how full the short cap is, and stretched further if `q * slow price / (C + P)` passes 1. It is burned from custody; the pool is not touched ([ln/interest.rs:4-16][interest]; [ln/positions.rs:186-221][pos]). A holder's close pays at least 7 days of it (`FlowShortMinHold`, [ln/positions.rs:1037-1069][pos]; [st/lib.rs:2782-2790][stlib]).
- **Close:** buys `q` back from custody funds, puts the bought alpha and `L` back into the pool, and burns any TAO the pool would gain above `L + P` (the squeeze burn) ([ln/positions.rs:1019-1179,655-707][pos]; [st/staking/lending.rs:225-250][slend]). So pool alpha ends unchanged and pool TAO rises by `L + min(cost, P)`. A short can never lift a pool above its pre-open TAO.
- **What forces a close:** a charge that leaves collateral at zero with interest due, the end of the term, or dissolution. "No price alone defaults a short" ([ln/interest.rs:42-58][interest]). A default buys back what custody can pay for, returns it and `L`, and pays the holder nothing.

### Is there a 7-day limit?

**Not today.** There was one at launch, and it never fired.

| Block | Time (UTC) | Change |
|---|---|---|
| 9,736,601 | 2026-12-16 17:52 | Buying longs switched on. Both durations 50,400 blocks (7 days) |
| 9,751,811 | 2026-12-18 20:36 | Spec 600 live |
| 9,751,856 | 2026-12-18 20:45 | Short duration 50,400 to 2,628,000 |
| 9,751,858 | 2026-12-18 20:45 | Long duration 50,400 to 2,628,000 |

Found by bisection on the archive and confirmed by the `ShortParamsSet` and `LongParamsSet` events in those blocks (`bisect_field.py`, `field_changes.jsonl`). The oldest open short dates from block 9,729,764 and the oldest buying long from 9,737,728. Seven days after them is 9,780,164 and 9,788,128, both after the raise. So no position has ever reached its end. None of the 41 ends tested below was an expiry or a default.

How the end works when it comes ([ln/expiry.rs:1-33][expiry]; [ln/schedule.rs:1-55,65,72][schedule]):

- Nothing ends before `opened_at + duration`. Then the chain ends the position at a random block within one day ("day 8" under the old setting). The block is drawn from the parent block's hash, so no one can know it ahead.
- A long's end is a default: the pool keeps alpha worth `L`. A short's end is a full buy-back with no slippage bound, or a force settle if custody cannot pay.
- **The duration is read when the hook runs.** If root lowers it again, every position older than the new limit ends at once. Since 601 at most 64 ends run per block; the rest spill to the next block ([ln/lib.rs:1284-1291][lib]). That is the scenario the owner asked about. It needs a parameter change, which the Network band already reports as a Parameter change.

Other lending parameter changes since launch, same method:

| Block | Time (UTC) | Change |
|---|---|---|
| 9,750,398 | 2026-12-18 15:53 | Short cap 5% to 10% |
| 9,751,683 | 2026-12-18 20:10 | Long cap 1% to 5% |
| 9,766,673 | 2026-12-20 22:08 | Long cover 10,000 to 5,000 bps; long rate cap 200% to 100% |
| 9,773,892 | 2026-12-21 22:12 | Spec 601 live |
| 9,774,179 | 2026-12-21 23:10 | Long cover 5,000 to 2,500 bps; long rate cap 100% to 18% |
| 9,774,197 | 2026-12-21 23:13 | Long cap 5% to 10% |
| 9,774,200 | 2026-12-21 23:14 | Short cap 10% to 20% |
| 9,778,924 | 2026-12-22 14:59 | Long cover 2,500 to 7,500 bps |

### What 601 changed for lending

From `git diff v600 v601 -- pallets/lending pallets/subtensor/src/staking/lending.rs` and the 601 release note (`.github/release-notes/runtime/601.json`):

- **Locked alpha as buying-long collateral.** Alpha under a conviction lock can now back a buying long. A side table (`BuyLongLockedCollateral`) keeps the lock through close, expiry and default. Such an open is refused when the spot price is more than 2% above the slow average `ShortSlowPrice` ([ln/buy_longs.rs:150-170][bl]). Plain-stake collateral has no such guard.
- **`close_buy_long_v2`.** A holder can top up with free TAO when the locked alpha no longer sells for `L` ([ln/buy_longs.rs:232-304][bl]). Before 601 such a long could not be closed by its holder.
- **Per-block limits.** At most 64 charges and 64 ends run per block; the rest wait for the next block ([ln/lib.rs:1284-1291][lib]; [ln/schedule.rs:452-540][schedule]). In 600 every due item ran in its block.
- **Wallet limit in storage.** `MaxPositionsPerHolderStore`, 256 now, root can lower it.
- **Fees.** Native and swap fees are tunable and paid to the block author.
- Nothing in the pool algebra of an open, close, default or expiry changed. The formulas below hold for 600 and 601.

## 2. Unwind price

### Formula

For one subnet at one block. Inputs: `y = SubnetTAO`, `x = SubnetAlphaIn`, `wq = Swap.SwapBalancer` quote weight (parts of 10^18), `wb = 1 - wq`, and every open position in `Lending.BuyLongPositions` and `Lending.Positions` for the subnet. The pool's price is `p = (wb / wq) * y / x` ([bal:416-438][bal]; reserves are `SubnetTAO` and `SubnetAlphaIn`, [st/lib.rs:4854-4875][stlib]).

**Every buying long closes.** Take the longs one at a time. For each, with `L` its `lifted_tao`, `a` its `lifted_alpha` and `C` its `collateral`:

```
s  = x * ((y / (y - L))^(wq / wb) - 1)      alpha whose sale pays L (ln/longs.rs:351-379)
x <- x + min(s, C) + a                       sold or kept alpha, and the lifted alpha, back in the pool
y unchanged                                  the sale's L is put back (ln/buy_longs.rs:252-267)
p_long = (wb / wq) * y / x_final
long-held premium = 1 - p_long / p
```

On an even pool, for longs opened on a pool that has not moved since, this is `p_long = p * (1 - Λ)^2` with `Λ = LongLiftTotal / SubnetTAO`. So 10% of pool TAO lifted (the cap) holds the price up by about 19%.

**Every short buys back.** For each short, with `q`, `P` (`proceeds`) and `L` (`lifted_tao`):

```
c  = y * ((x / (x - q))^(wb / wq) - 1)      TAO that buys q back, no fee (ln/positions.rs:540-586)
y <- y + L + min(c, P)                       L returned, buy-back kept up to P, the rest burned
x unchanged                                  the bought alpha goes back to the reserve
p_short = (wb / wq) * y_final / x
short-held discount = p_short / p - 1        at most (ShortLiftTotal + ShortProceedsTotal) / SubnetTAO
```

The cap at `P` is the squeeze burn. The upper bound is the screener's Open shorts figure.

**Gap to spot**, as a % of price: `100 * (p_long / p - 1)` and `100 * (p_short / p - 1)`. Both at once: run the longs, then the shorts on the result. That differs from multiplying the two gaps by at most 0.02 points.

Interest due at the moment of close is left out. A long is charged every 1,800 blocks, so at most 1,800 blocks of 18% a year is unpaid: 0.012% of `L`. A short's interest is burned from custody and never touches the pool.

### Tests against the chain

Every buying long that ended since launch (11), the 30 largest short closes (1.6% to 5.1% of the pool), and the 12 buying-long opens over 1% of the pool. For each, the pool in the block before was put through the algebra and compared with the pool the chain wrote (`test_closes.py`, `test_opens.py`, `test_summary.json`). The exact block of each close was found by bisection on the position's storage key, and its events read. An open is the same algebra run forward: lift `L` and `a`, then buy with `L` less the 33/65,535 fee.

| Case | Tested | Price move in the block | Clean blocks | Worst error, clean, % of price |
|---|---|---|---|---|
| Buying long close | 11 | -0.90% to 0.00% | 8 | 0.00008 |
| Short close | 30 | +1.4% to +4.9% | 23 | 0.004 (0.00008 bar one) |
| Buying long open | 12 | +5.0% to +20.3% | 4 | 0.00003 |

"Clean" means no other stake trade on that subnet in that block. The price move column is over clean blocks. The one clean short at 0.004% (netuid 131) shared its block with that subnet's epoch, whose pool tax moved the pool. In the other blocks, the remaining error is the other trades: up to 0.78 points on an open and 4.5 points on a short close (netuid 134, two shorts closed in one block, one modelled). In every open, the alpha the formula says the buy gets matched the `BuyLongOpened` event within 0.0001%, except netuid 120, where trades before the open in the same block moved the pool (1.4%). 11 of the short closes burned a squeeze. On the 8 of them in clean blocks the `min(c, P)` term held within 0.00008% of price. No close was a default or an expiry.

Order does not matter in practice. Closing the longs in reverse order moved the result by at most 0.0015 points, and one joint sale by 0.0005 points.

### At block 9,780,255

`unwind_now.py`, all 140 subnets. 21 have buying longs, 47 have shorts. The book totals equal the sum over positions on every subnet.

| Netuid | Long cap used | Price 7d | Net flow 7d | (1 + flow)^2 - 1 | Price 7d, longs out | Long-held premium | Short-held discount |
|---|---|---|---|---|---|---|---|
| 22 | 88% | +6.9 | -5.7 | -11.0 | -11.2 | 16.9 | 0.2 |
| 13 | 88% | +18.0 | -0.9 | -1.7 | -1.8 | 16.8 | 0.5 |
| 3 | 80% | +19.0 | -0.0 | -0.0 | +1.2 | 15.0 | 0.0 |
| 17 | 70% | +3.1 | -5.6 | -10.9 | -10.8 | 13.4 | 0.0 |
| 81 | 61% | +9.1 | -1.8 | -3.6 | -3.7 | 11.7 | 0.0 |
| 56 | 55% | +10.5 | -1.1 | -2.3 | -1.1 | 10.5 | 0.0 |
| 120 | 48% | +3.8 | -4.1 | -8.1 | -5.7 | 9.1 | 0.0 |
| 68 | 47% | -2.7 | -6.6 | -12.7 | -11.3 | 8.9 | 0.0 |
| 97 | 39% | +14.2 | +1.8 | +3.7 | +5.7 | 7.5 | 0.6 |
| 75 | 25% | +1.5 | -2.9 | -5.7 | -3.6 | 5.0 | 0.0 |

All figures in % and points. 7d is 50,400 blocks back (9,729,855), as the prototype pass read it. Net flow is the #18 formula (`evidence.py`).

The largest short-held discounts: netuid 140 15.4%, 35 10.2%, 95 5.7%. Elsewhere under 4%.

**Price follows flow once the longs are out.** On an even pool with no lifts, `price 7d ≈ (1 + Net flow 7d)^2 - 1`. Across the 131 subnets under 40% long cap use, the median gap is 0.12 points (90% within 3.5). On the 8 at 40% or more it is 13.4 points with the longs in, and 0.65 with them out. That reproduces the evidence in the ticket: 7d price minus Net flow 7d, median +11.3 points (the ticket had +11.7 from a slightly different pass), falls to -1.7 with the longs out. The other 131: -1.2.

### Who holds them

On 2026-12-21 at 23:19 UTC (block 9,774,227), one coldkey opened buying longs on 8 subnets in one block: 3, 13, 17, 56, 64, 68, 75 and 81. It came 48 blocks after the long rate cap fell from 100% to 18% and the long cover halved, and 30 blocks after the long cap rose from 5% to 10%. Parameter change, then a large open, then a price jump in the same block: that is the pattern to watch. Together with 3 smaller ones it holds 11 of the 24 open buying longs. One decision by that holder would unwind 8 subnets at once.

## 3. History since lending went live

Source: an hourly pass of every subnet from block 9,729,400 (2026-12-15 17:52 UTC) to 9,780,400 (2026-12-22 19:54 UTC) (171 passes, `series.py`), on the OnFinality and OTF archives. Positions opened and closed within one hour are missed.

| | Seen opened | Seen ended | Ended over 1% of pool | Largest end |
|---|---|---|---|---|
| Buying longs | 35 | 11 | 0 | 0.45% of pool (100 TAO, netuid 11) |
| Shorts | 587 | 495 | 49 | 5.1% of pool |

**No large long has ended**, through the last pass and through block 9,780,760 (`head_diff.py`). So there is no record yet of a price held up by longs falling back. The tests above show what a close does: the price falls by the long-held premium of that position, in the block of the close.

**Speed.** A close is one extrinsic. All its effect lands in one block (12 seconds). There is no gradual unwind. An expiry, when one is due, fires at a random block in a one-day window, at most 64 a block.

**Large buying-long opens** (12, 1.5% to 8.8% of the pool). The price rose 3.3% to 20.3% in the block. Price against the pass before the open:

| | 1 hour | 6 hours | 24 hours | 48 hours | Last pass |
|---|---|---|---|---|---|
| Median | +10.2% | +10.0% | +8.1% (2 opens) | +8.7% (2 opens) | +10.2% |
| Range | +3.5 to +20.3 | +5.0 to +22.6 | +6.2, +10.1 | +6.0, +11.4 | +2.5 to +21.0 |

Most opens are younger than 24 hours. The two older ones (netuid 120 and 97, 2026-12-18) kept most of the jump after 4 days (+5.8%, +12.6%). Nothing closed them, so nothing took the premium away.

**Large short closes** (the 30 tested, 1.6% to 5.1% of the pool). The close lifted the price by about the short's size (median +2.6% in the block). Then the gain faded:

| | 1 hour | 6 hours | 24 hours | 48 hours |
|---|---|---|---|---|
| Median price against the pass before | +1.9% | +2.0% | -0.5% | -2.5% |
| Above the pre-close price | 24 of 30 | 23 of 30 | 13 of 29 | 12 of 29 |

Most of these were small new subnets (netuid 129 to 141). Read it as: a short close is a one-block push, not a turn.

**Defaults, expiries, dissolutions.** None. The 41 end blocks read held none, and none was possible over the window:

- Expiry: no position reached day 7 before the raise (see [Is there a 7-day limit?](#is-there-a-7-day-limit)).
- Charge default: a short opens with `C >= 3P` (4x cover). At the 200% rate cap, interest takes over 1.5 years to empty that; the window is 7 days. A buying long's interest over 7 days at the old 200% cap is 3.8% of `L`; the thinnest open long's locked alpha sells for 1.11 `L`.
- Dissolution: `NetworkRegisteredAt` is unchanged on every netuid between blocks 9,729,400 and 9,780,400 (`dissolved.py`). Netuids 140, 141 and 142 were new registrations, not re-registrations.

## 4. Edge figures

What a trader needs for each trade on one subnet, and where it comes from. "Chain" means storage or a runtime view, no TaoStats.

| Trade | Figure | How | Source |
|---|---|---|---|
| Buy | **Long-held premium**: how much of the price open longs hold up | Section 2 | Chain: pool, `SwapBalancer`, `BuyLongPositions` |
| Buy | **Unbacked 7d move**: price 7d less `(1 + Net flow 7d)^2 - 1` | Section 2. Near 0 means flow explains the move | Chain |
| Buy, sell | Slippage | Depth formula of #16, or `SwapRuntimeApi.sim_swap_*` | Chain |
| Sell | **Short-held discount**: how much open shorts hold the price down | Section 2 | Chain: pool, `Positions` |
| Sell | Who can push the price down at will | Long-held premium, and how many holders own it | Chain |
| Long | Carry | 18% a year on `L`, plus the 0.05% swap fee on the opening buy. `LendingRuntimeApi.market_v2` gives `long_base_rate_bps` | Chain |
| Long | Cap room | `market_v2.long_cap_room` | Chain |
| Long | Collateral needed | `LendingRuntimeApi.quote_open_buy_long(netuid, L, C)`: `required_alpha`, `alpha_bought` | Chain |
| Long | Liquidation distance | None by price. Two figures replace it: **closeable headroom**, the fall in price before the locked alpha no longer sells for `L` (from 10.5% to 97% on the open longs today, median 79%), and **interest runway**, years until interest eats the collateral (6.2 to 175, median 25, so the one-year term comes first) | Chain: `quote_close_buy_long`, or `long_risk.py` |
| Long | Own exit | A close sells back what the open bought. On an unmoved pool the round trip is flat less fee and interest. The profit is only what others' buying added | Chain |
| Long | Term left | `opened_at + max_long_duration_blocks - now`. Today every open long reaches its end before interest empties it. The earliest is block 12,365,728 | Chain |
| Short | Carry | `market_v2.base_rate_bps` (measured staker yield, scaled up to 200% as the short cap fills), with at least 7 days charged on a holder's close | Chain |
| Short | Collateral needed | `quote_open_short(netuid, q)`: `cover`, `min_collateral`, `proceeds` | Chain |
| Short | Liquidation distance | None by price. **Closeable headroom**: the price rise before buying back `q` costs more than custody `C + P`, after which the holder's close is refused (232% to 816% on the open shorts today, median 320%). **Rate stretch**: the rise at which `q * slow price` passes `C + P` and the rate climbs toward 200%, about the same point | Chain: `quote_close_short` cost against `C + P`, or `short_risk.py` |
| Short | Cap room | `market_v2.cap_room` | Chain |
| Short | Squeeze limit | The shorts' own buy-back lifts the price by at most the short-held discount | Chain |
| Short | Long overhang | The long-held premium is downside that a long close releases at once | Chain |
| All | Liquidation ratio (what a holder gets at dissolution) | TaoStats `liquidation_price`, primary per #9 | TaoStats |

TaoStats is not needed for any lending figure. As a cross-check, `subnets/pools` at block 9,780,504 matched `LongLiftTotal`, `ShortLiftTotal`, `SubnetTAO` and `SubnetAlphaIn` to the rao on all 140 subnets (`taostats_compare.json`).

**What this means for the page.** The owner's worry holds. A price held up by a buying long has no TAO behind it, and the chain does not force it down on any schedule: the holder closes when they like, and an underwater long cannot close without topping up. The long-held premium is the size of the drop waiting on that choice. A screener that shows price change should show it beside the premium, or show the price with the longs taken out. On the evidence block, "price 7d, longs out" agrees with Net flow 7d on every high-cap subnet.

## Open questions for the owner

1. **Market map up axis.** Price 7d with the longs taken out tracks Net flow 7d (median gap 0.12 points without longs, 0.65 with longs out) and keeps price units. Raw price 7d shows the 8 long-held subnets as risers. Which should the map use, or should it show raw price with the premium marked?
2. **Show the long-held premium as a Red signal?** For example, a premium over 5% (9 subnets today). One holder owning longs on 8 subnets could be its own flag.
3. **Concentration.** Name nothing, but show "one holder" when a single coldkey holds most of a subnet's long lift?
4. **Short-held discount.** It is the upside a short close gives a buyer. Turning point, or only a Subnet view figure?

## What I could not verify

- A large long close on the chain. None has happened. The close algebra is tested on 11 small ones (to 0.45% of pool) and on 12 large opens, which run the same algebra forward.
- Expiry and default paths on the chain. None has fired. They are checked from source only; their pool effect equals a close (`ln/buy_longs.rs:466-553`).
- That tag `v601` is the code the chain runs. Matched by spec number and release note, not by code hash.
- Opens and closes inside one hour. The hourly passes miss them; reading every block's events would not.
- Holder behaviour. When the large holder will close is not knowable from the chain.

## Method

Scripts and data are in [`leverage/`](leverage/). Python with `substrate-interface`: `cd docs/research/leverage && uv run python <script>`. Holder accounts are kept only as an 8-character hash.

- `head.py`: switches, parameters and positions at the head.
- `params_history.py` (`params_daily.json`), `bisect_field.py` (`field_changes.jsonl`): parameter history, and the block of each change with its event. `block_times.py` (`block_times.txt`): block times.
- `series.py`, then `fill_nets.py` (netuids 141 to 160, added late), then `merge.py`: the hourly passes, in `series.jsonl.gz`. `ends.py` (`ends.json`): opens and ends between passes. A position is matched by subnet, opening block and size, because a coldkey swap re-keys it.
- `unwind.py`: the formulas. `unwind_now.py` (`unwind_9780255.json`): every subnet at one block. `evidence.py` (`evidence_9780255.json`): 7d price, 7d price with longs out, Net flow 7d. `long_risk.py` (`long_risk_9780255.json`), `short_risk.py` (`short_risk_9780255.json`): closeable headroom, runway and stretch point. `dissolved.py`: re-registrations. `head_diff.py`: buying longs since the last pass.
- `test_closes.py`, `test_opens.py`: the tests, each run as workers whose result lines `merge.py` gathers into `tests.jsonl`. `summarize_tests.py` (`test_summary.json`), `history.py` (`history.json`): errors and price paths.
- `taostats_check.py`, `taostats_compare.py` (`taostats_compare.json`): the one TaoStats call and its comparison. The raw response is not kept.

The OTF archive took about 40 seconds a close test and OnFinality about 25. Neither refused requests at one a second.

## Sources

- Runtime: [Subtensor `v601`][st], commit `26b0fa5`; diff against `v600` (`e51a541`) for the 601 changes.
- Chain: `https://entrypoint-finney.opentensor.ai` (head), `https://bittensor-finney.api.onfinality.io/public` and `https://archive.chain.opentensor.ai` (past blocks).
- Earlier research: `docs/research/screener-formulas.md` (branch `research/screener-formulas`), `docs/research/past-chain-data.md` (branch `research/past-chain-data`), the prototype pass `web/scripts/prototype_capture_pass.py` (branch `prototype/screener`).
- TaoStats `GET /v1/subnets/pools`, 1 call.

[st]: https://github.com/RaoFoundation/subtensor/tree/v601
[lib]: https://github.com/RaoFoundation/subtensor/blob/v601/pallets/lending/src/lib.rs
[params]: https://github.com/RaoFoundation/subtensor/blob/v601/pallets/lending/src/params.rs
[bl]: https://github.com/RaoFoundation/subtensor/blob/v601/pallets/lending/src/buy_longs.rs
[longs]: https://github.com/RaoFoundation/subtensor/blob/v601/pallets/lending/src/longs.rs
[pos]: https://github.com/RaoFoundation/subtensor/blob/v601/pallets/lending/src/positions.rs
[interest]: https://github.com/RaoFoundation/subtensor/blob/v601/pallets/lending/src/interest.rs
[expiry]: https://github.com/RaoFoundation/subtensor/blob/v601/pallets/lending/src/expiry.rs
[schedule]: https://github.com/RaoFoundation/subtensor/blob/v601/pallets/lending/src/schedule.rs
[math]: https://github.com/RaoFoundation/subtensor/blob/v601/pallets/lending/src/math.rs
[views]: https://github.com/RaoFoundation/subtensor/blob/v601/pallets/lending/src/views.rs
[slend]: https://github.com/RaoFoundation/subtensor/blob/v601/pallets/subtensor/src/staking/lending.rs
[stlib]: https://github.com/RaoFoundation/subtensor/blob/v601/pallets/subtensor/src/lib.rs
[bal]: https://github.com/RaoFoundation/subtensor/blob/v601/pallets/swap/src/pallet/balancer.rs
[dis]: https://github.com/RaoFoundation/subtensor/blob/v601/pallets/lending/src/dissolution.rs
[cflow]: https://github.com/RaoFoundation/subtensor/blob/v601/pallets/subtensor/src/coinbase/credited_flow.rs
