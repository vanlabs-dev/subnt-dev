# How often each candidate change fires

Answers [issue #120](https://github.com/vanlabs-dev/subnt-dev/issues/120). Measured on 2026-12-31 on a copy of the collector's store. Facts only: no rule or threshold is chosen here.

## Short answer

- The **Change list** is mostly short openings and closings. A median **Pass** lists 48 subnets. Without lending entries it lists 4.
- 62% of the large short entries (601 of 975) are a short opened and closed in the same block. For the 2026-12-30 21:59 UTC pass it is 132 of 230.
- With those pairs removed, the median list falls from 48 subnets to 22. With shorts and longs netted per subnet at 1% of the **Pool**, it falls to 16.
- A median pass has 48 subnets with a **Red signal**. 3 have one that was not there 24 hours before.
- A 24h price move of 10% or more is on 9 subnets at a median hour, and on 4 of those with a Pool of 1,000 TAO or more. The market median barely moves, so measuring against it changes little.
- 24h **Market map** quadrant moves are common: 16 subnets on a typical day, 5 when both sides of the line must be at least 2 points away.
- The pairs also reach the Red signals. Shorts at the cap made 36 of 44 new Red signals at the six day ends. In 56% of its firings, **Open shorts** were under 1% of the Pool.
- Two network events look like subnet news. The cap change of 29 December cleared 29 **Red signals** at once. The spec 603 **Upgrade** set 12 "Gate opening" and 12 "Flow turning" at once.

## Coverage

| History | Origin | From (UTC) | To (UTC) | Passes |
| --- | --- | --- | --- | --- |
| Daily | backfilled | 2026-09-27 | 2026-11-24 | 59 |
| Hourly | backfilled | 2026-11-25 | 2026-12-24 20:00 | 717 |
| Half-hourly | live | 2026-12-24 20:59 | 2026-12-31 00:59 | 271 |
| **Gap** fill, inside the live span | backfilled | 2026-12-28 | 2026-12-30 21:00 | 13 |

The store has 1,060 passes: 789 backfilled and 271 live. It holds 163 subnets (netuid plus registration block), 146 of them in the newest pass.

| Measure | Usable from | Full UTC days | Origin |
| --- | --- | --- | --- |
| 24h price move | 27 November | 33 | mostly backfilled |
| Turning up, Turning down | 28 October, once a day | 65 midnights | mostly backfilled |
| Longs taken out | 15 December, when lending began. Before it, the same as raw | 15 | mostly backfilled |
| 24h **Net flow** | 16 December | 14 | mostly backfilled |
| 24h **Flow rank** move | 19 December. Older ranks do not compare | 11 | mostly backfilled |
| Flags, caps, **Prune rank**, stored signals | 24 December | 6 | live only |
| Lending and owner events | 24 December | 6 | live, every block read |
| Change list, new against standing | 25 December | 6 day ends, 222 to 223 passes | live only |

30 December is thin. The chain made no block from 06:22 to 09:50 UTC, and no live pass ran for about 11.5 hours. Backfill gives prices for that time but no flags or signals.

## How to read the numbers

- **Listed**: subnets that meet the rule at one pass. Shown as median, then lowest to highest.
- **Starts**: times a subnet begins to meet a rule it did not meet at the pass before. One subnet can start more than once a day.
- **Lasts**: median and 90th percentile, for spells with both ends in the data.
- **Quiet, typical, busy**: with 11 or more full days, the 10th percentile, median and 90th percentile day. With six days, the lowest, median and highest day.
- **Pool** is the TAO side at the same pass.

Pool sizes in the newest pass, of 146 subnets:

| Minimum Pool, TAO | none | 1,000 | 2,500 | 5,000 | 10,000 | 25,000 |
| --- | --- | --- | --- | --- | --- | --- |
| Subnets left | 146 | 115 | 97 | 74 | 38 | 15 |

## The last six days side by side

Subnets listed at the last pass of each UTC day, all Pool sizes. Every comparison here is live against live.

| Candidate | 25 | 26 | 27 | 28 | 29 | 30 |
| --- | --- | --- | --- | --- | --- | --- |
| Change list, as now | 17 | 20 | 48 | 55 | 50 | 51 |
| Change list, no lending entries | 4 | 4 | 5 | 4 | 7 | 5 |
| Large short entries (not subnets) | 21 | 34 | 165 | 334 | 168 | 232 |
| The same, same-block pairs removed | 15 | 18 | 65 | 51 | 96 | 108 |
| Net short change of 1% of Pool or more | 9 | 8 | 15 | 4 | 20 | 13 |
| Net short change of 2% or more | 5 | 6 | 10 | 1 | 15 | 8 |
| Any Red signal | 44 | 42 | 48 | 64 | 43 | 48 |
| A new Red signal | 1 | 1 | 9 | 23 | 3 | 7 |
| Any **Turning point** | 8 | 5 | 15 | 8 | 11 | 9 |
| A new Turning point | 7 | 2 | 12 | 6 | 7 | 3 |
| 24h price move, 10% or more | 3 | 5 | 8 | 13 | 9 | 7 |
| 24h Net flow, 5% of Pool or more | 3 | 6 | 6 | 13 | 9 | 7 |
| Flow rank 20 places better | 3 | 0 | 11 | 5 | 5 | 2 |
| Flow rank 20 places worse | 3 | 11 | 9 | 8 | 9 | 3 |
| Quadrant move | 29 | 15 | 16 | 25 | 26 | 23 |
| Quadrant move, 2 point margin | 11 | 5 | 3 | 9 | 9 | 9 |

25 and 26 December were quiet for lending. Short openings went from 55 on the 26th to 293 on the 27th and 618 on the 28th. The rise began at about 15:00 UTC on the 27th, before spec 603 went live. The store does not say why.

## 24h price moves

Hourly, 33 full days. Up and down count together.

| Move | Listed | Subnets a day: quiet, typical, busy, highest | Starts a day: quiet, typical, busy | Lasts |
| --- | --- | --- | --- | --- |
| 5% | 21 (8 to 44) | 33, 41, 58, 70 | 35, 46, 63 | 5h, 25h |
| 10% | 9 (2 to 22) | 14, 21, 31, 43 | 15, 23, 36 | 5h, 24h |
| 15% | 5 (0 to 11) | 7, 12, 17, 24 | 7, 12, 21 | 4h, 24h |
| 20% | 3 (0 to 7) | 4, 8, 12, 13 | 2, 7, 14 | 4h, 24h |
| 30% | 1 (0 to 5) | 1, 4, 6, 8 | 1, 4, 6 | 6h, 24h |

- **Longs out:** nearly the same. Of 7,552 subnet-hours with a raw move of 10% or more, 228 fall below 10% with the longs out. 12 go the other way.
- **Against the median move:** nearly the same. The median 24h move was between -1.55% and +0.10% in every hour. At 10% the typical day has 21 subnets either way.
- **Up and down:** at 10%, each side has a median of 4 listed. Falls spread more: a busy day has 21 fallers and 15 risers.
- **Flicker:** the move crosses its threshold again and again. At 10%, 528 of 826 spells began under 24 hours after the last one of the same subnet ended.
- **Overlap:** over the live days, 132 of 1,029 subnet-hours (13%) with a 10% move also had a Turning point.

Minimum Pool, as subnets on a typical day, with the busy day in brackets:

| Move | none | 1,000 | 2,500 | 5,000 | 10,000 | 25,000 |
| --- | --- | --- | --- | --- | --- | --- |
| 5% | 41 (58) | 28 (41) | 22 (35) | 18 (27) | 9 (15) | 2 (6) |
| 10% | 21 (31) | 10 (17) | 8 (14) | 6 (14) | 3 (9) | 0 (2) |
| 15% | 12 (17) | 4 (8) | 2 (7) | 2 (7) | 1 (4) | 0 (1) |
| 20% | 8 (12) | 2 (5) | 2 (4) | 1 (4) | 1 (3) | 0 (0) |

## Turning points

Stored signals, live, 25 to 30 December. Starts are per UTC day, lowest, median and highest.

| Rule | Listed | Subnets in all | Starts a day | Lasts |
| --- | --- | --- | --- | --- |
| Turning up | 2 (0 to 9) | 13 | 1, 3.5, 10 | 2h, 22h |
| Turning down | 3 (1 to 5) | 8 | 0, 2.5, 6 | 6h, 27h |
| Flow turning | 2 (0 to 18) | 44 | 0, 10, 26 | 4h, 24h |
| Gate opening | 0 (0 to 15) | 19 | 0, 0, 15 | 2.5h, 2.5h |
| Any | 9 (5 to 26) | 66 | 8, 20, 34 | 3h, 24h |

- **Longer history:** at 65 midnights from 28 October, Turning up lists a median of 2 (highest 8) and Turning down 2 (highest 5). New ones come 1.1 and 0.6 times a day. A spell is seen at a median of 1 midnight for Turning up and 2 for Turning down. The recomputed lists equal the stored signals at all six live midnights compared.
- **Gate opening:** it fired in two bursts only. 12 subnets started in the first pass of spec 603 (27 December 20:29), 15 were listed by 21:59, and all were gone at 22:59. 4 fired exactly 24 hours later.
- **Flow turning:** its count went from 0 to 12 in that same pass. The median subnet moved 10 places between two passes, against 0 to 1 normally.

Any Turning point, by minimum Pool, listed at a pass: 8 with no minimum, 6 at 1,000, 5 at 2,500 and at 5,000, 2 at 10,000, 1 at 25,000.

## Red signals

Live, 25 to 30 December. "New" means listed now and not listed in the pass 24 hours before.

| Rule | Listed | Listed all along | New at a pass | Starts in 6 days | Lasts |
| --- | --- | --- | --- | --- | --- |
| Shorts at the cap | 2 (0 to 33) | 0 | 1 (0 to 25) | 55 | 24h, 46h |
| Held up by longs | 10 (10 to 12) | 10 | 0 (0 to 2) | 5 | most never ended |
| Near deregistration | 10 (always 10) | 8 | 0 (0 to 1) | 3 | most never ended |
| Gamma diverted | 9 (8 to 11) | 8 | 0 (0 to 1) | 1 | most never ended |
| Emission burn high | 8 (7 to 9) | 7 | 0 (0 to 2) | 2 | most never ended |
| Contested | 3 | 3 | 0 | 0 | never ended |
| Emission off | 2 (2 to 3) | 2 | 0 | 0 | most never ended |
| Transfers off | 2 | 2 | 0 | 0 | never ended |
| Owner sold | 2 (1 to 2) | 1 | 0 | 0 | 7 days by rule |
| Gate fell below 0.9 | 0 (0 to 3) | 0 | 0 (0 to 3) | 11 | 1.5h, 17h |

- **New against standing, per subnet:** at the 222 passes that can be compared, a median of 48 subnets have a Red signal (41 to 66). 3 have a new one (0 to 28). 41 have only standing ones (36 to 55).
- 36 subnets had a Red signal in every live pass.
- **What makes them new:** over the six day ends there were 44 new entries. 36 were Shorts at the cap.
- **The cap change:** Shorts at the cap went from 29 subnets to 0 in one pass when the Short cap rose from 20% to 30% (29 December 19:59). It was the cap that moved, not the shorts: the median cap used on those 29 went from 99% to 66%, and their Open shorts did not change. The Long cap rose from 10% to 20% in the same pass.
- **Shorts at the cap often marks a subnet with almost no shorts open.** In 56% of the 2,468 stored firings, Open shorts were under 1% of the Pool. In 45% they were zero. At the end of 28 December it was 23 of 31 subnets. The chain keeps counting closed shorts against the cap for a time.
- **Same-block pairs come before it.** For 33 subnets with events in the 24 hours before their first firing, a median of 90% of the short size opened in that time was in same-block pairs. It was over half on 28 of them.
- **Owner sold is rare:** a rerun of the rule over 34 days finds 10 sales on 7 subnets. This is approximate, because owner changes before 24 December are not in the store.

| Minimum Pool, TAO | none | 1,000 | 2,500 | 5,000 | 10,000 | 25,000 |
| --- | --- | --- | --- | --- | --- | --- |
| Any Red signal, median | 48 | 37 | 32 | 23 | 13 | 6 |
| A new one, median | 3 | 2 | 2 | 1 | 1 | 0 |
| A new one, highest | 28 | 14 | 9 | 8 | 5 | 1 |
| Near deregistration, median | 10 | 7 | 5 | 1 | 0 | 0 |

## Change list

The collector's own `changes.read` was run again for 223 live passes. It gives 54 subnets, 49 of them with shorts only, and 230 short entries for the 21:59 pass of 30 December. That matches the map.

At a median pass 48 subnets are listed (9 to 66) with 175 entries (17 to 370). 41 have shorts only (5 to 59).

| Entry | Subnets listed at a pass | Subnets in all | Times it appeared |
| --- | --- | --- | --- |
| Short opened | 42 (4 to 61) | 94 | see Lending |
| Short closed | 38 (5 to 60) | 97 | see Lending |
| Buying long opened | 0 (0 to 2) | 3 | 3 |
| Buying long closed | 0 (0 to 3) | 3 | 4 |
| Owner free alpha high, set or cleared | 0 (0 to 2) | 3 | 9 |
| Owner share rose | 0 (0 to 2) | 3 | 5 |
| Emission burn high, set or cleared | 0 (0 to 2) | 2 | 5 |
| Gamma diverted, set or cleared | 0 (0 to 3) | 3 | 4 |
| Owner changed | 0 (0 to 1) | 3 | 3 |
| Registered | 1 (0 to 1) | 3 | 3 |
| Owner transfer | 0 (0 to 1) | 2 | 2 |
| Owner opened a Buying long | 0 (0 to 1) | 1 | 1 |
| Owner lock fell | 0 (0 to 1) | 1 | 1 |
| Renamed | 0 (0 to 1) | 1 | 1 |
| Emission off cleared, New subnet cleared, Owner share high set, Registration off set | 0 (0 to 1) | 1 each | 1 each |
| Parameter change | not a subnet | | 2, both caps |

- An entry lasts about 24 hours by design. It goes sooner when the change is undone. The Emission burn high clears lasted a median of 2.5 hours.
- Never seen in this window: Owner auto-lock switched off, Owner lock now decays, Owner burn, Owner sale, Owner sold, and changes of Contested, Transfers off or Null consensus.
- Owner outflows of 2% or more: 43 on 34 subnets over 34 days, about 1.3 a day. Only 2 fell in the live days. The same limit on owner changes applies.

Subnets listed at a median pass, by minimum Pool and treatment of lending:

| Treatment | none | 1,000 | 2,500 | 5,000 | 10,000 | 25,000 |
| --- | --- | --- | --- | --- | --- | --- |
| As now | 48 | 32 | 22 | 13 | 7 | 2 |
| Same-block pairs removed | 22 | 15 | 10 | 7 | 4 | 1 |
| Netted, 1% or more | 16 | 12 | 9 | 6 | 4 | 1 |
| Netted, 2% or more | 12 | 9 | 6 | 4 | 2 | 1 |
| Netted, 5% or more | 5 | 4 | 3 | 2 | 1 | 1 |
| No lending entries | 4 | 3 | 2 | 1 | 1 | 0 |

## Lending: pairs and nets

The store has 3,675 short events and 65 **Buying long** events. 975 and 8 of them are 1% of the Pool or more, the size the Change list shows.

A pair is an opening followed by a closing of the same side, on the same netuid, in the same block, with sizes within 2% of each other. The store has no holder, so a pair is a match on size and order, not proof of one trader. The count is firm: a tolerance of 0.5% gives 565 entries of the 975, and 5% gives 609.

| Close comes within | Large short entries in pairs | Share of 975 |
| --- | --- | --- |
| the same block | 601 | 62% |
| 1 block | 620 | 64% |
| 10 blocks (2 minutes) | 653 | 67% |
| 300 blocks (1 hour) | 709 | 73% |
| 7,200 blocks (1 day) | 743 | 76% |

- Beyond the same block, a match by size is less sure.
- Same-block pairs of 1% or more touched 78 subnets, with no subnet above 12 pairs. It is not a few subnets.
- No Buying long pairs were in the same block. In one block a long closed and a larger one opened on the same subnet, which is a change of size and not a pair.
- **The first count was close.** Matching on price move gave 138 of 230. Matching on block, order and size gives 132, on the same pass. That leaves 98 entries on 34 subnets, from 52 subnets with short entries.

Net change per subnet, as openings less closings over 24 hours, in percent of the Pool:

| Net short change | Listed | With 1,000 TAO | With 5,000 TAO | With 10,000 TAO | Lasts |
| --- | --- | --- | --- | --- | --- |
| 1% or more | 12 (2 to 25) | 9.5 | 5 | 2 | 3h, 24h |
| 2% or more | 8 (1 to 18) | 7 | 3 | 1 | 12h, 24h |
| 5% or more | 1 (0 to 5) | 1 | 0 | 0 | not measured |

Each event's size is a share of the Pool before its own block, so a net is a close estimate, not exact.

**Open shorts** gives another net, with history from 15 December. A 24h change of 2 points or more lists 6 subnets (0 to 19): 4 on a quiet day, 13 typical, 23 busy. It lasts 9h, 24h.

Net Buying longs of 1% or more: 0 at a median pass, 3 at most.

## 24h Net flow and Flow rank

24h Net flow uses the collector's own formula over one day, in percent of the Pool at the start. The same code over 7 days equals the stored 7d figure for all 18,747 values. Net flow covers 14 full days and Flow rank 11.

| Move in 24h | Listed | Subnets a day: quiet, typical, busy | Lasts |
| --- | --- | --- | --- |
| Net flow, 2% of Pool | 27 (9 to 53) | 42, 53, 72 | 5h, 25h |
| Net flow, 5% | 7 (2 to 23) | 13, 20, 32 | 4h, 24h |
| Net flow, 10% | 2 (0 to 7) | 1, 6, 10 | 4h, 24h |
| Net flow, 20% | 0 (0 to 3) | 0, 1, 2 | 21h, 25h |
| Rank 10 better | 19 (1 to 50) | 23, 50, 58 | 4h, 24h |
| Rank 20 better | 3 (0 to 34) | 3, 13, 26 | 5h, 24h |
| Rank 30 better | 1 (0 to 17) | 2, 4, 12 | 6h, 24h |
| Rank 20 worse | 9 (2 to 29) | 16, 20, 29 | 11h, 24h |
| Rank 30 worse | 5 (1 to 22) | 9, 14, 18 | 8h, 24h |

- Net flow of 5% or more by minimum Pool, on a typical day (busy): 20 (32) with none, 9 (17) at 1,000, 7 (14) at 5,000, 3 (8) at 10,000, 0.5 (1) at 25,000.
- Rank moves of 20 places either way: 35 (51) with none, 26 (41) at 1,000, 15 (28) at 5,000, 8 (15) at 10,000, 3 (5) at 25,000. A minimum Pool cuts rank moves less than price moves.
- A 24h change of 5 points or more in 7d Net flow is on 15 subnets at a median hour (7 to 25), over 7 full days.
- Ranks right after spec 600 (18 December) were unsettled. The first midnight had 22 subnets up 20 places. Later midnights had 0 to 11.
- 6 to 9 subnets have no Flow rank at any pass.

## Moves between Market map quadrants

Compared at midnights from 28 October to 31 December: 64 day pairs, 7d price axis.

| Rule | Moves a day: quiet, typical, busy, highest |
| --- | --- |
| Any move | 9, 16, 25, 29 |
| 1 point past the line on both days | 4, 8, 14, 19 |
| 2 points | 2, 5, 9, 17 |
| 5 points | 0, 2, 4, 5 |
| 10 points | 0, 0, 2, 3 |

- 71% of moves cross only the 7d axis.
- 19% of moves are back in the old quadrant a day later. A subnet that moved stays a median of 3 days before its next move (90th percentile 13).
- With the **Longs-out price** up, the counts are the same within 1 a day.
- By the hour, on 26 to 30 December, 22 subnets are in another quadrant than 24 hours before (12 to 35). With a 2 point margin it is 8 (2 to 17). There are 52 to 83 hour-to-hour flips a day.
- With Net flow up, those are 22 (12 to 32) and 5 (2 to 10).

Moves on a typical day, with the busy day in brackets:

| Rule | none | 1,000 | 2,500 | 5,000 | 10,000 | 25,000 |
| --- | --- | --- | --- | --- | --- | --- |
| Any move | 16 (25) | 15 (23) | 13 (20) | 11 (18) | 5 (10) | 2 (5) |
| 2 point margin | 5 (9) | 5 (8) | 4 (7) | 3 (6) | 1 (3) | 0 (2) |

## What the store cannot answer

- **What is normal for lending, flags, Red signals and the Change list.** There are six days, over a holiday, with four Upgrades and a cap change. "Quiet" and "busy" here are the lowest and highest of six days, not a season.
- **How long standing Red signals last.** Most began before the first live pass and have not ended.
- **Who traded.** No holder is stored, so pairs are matched and not proved.
- **Lending events before 24 December.** The first history read no events. Only the totals, such as Open shorts, go back to 15 December.
- **Flags, Prune rank and cap use before 24 December.** Backfilled passes do not have them.
- **Owner changes before 24 December.** The older Owner sold and outflow counts can include a change of owner.
- **Moves between hourly passes** in the backfilled history, or inside a day before 25 November.
- **Whether any candidate is useful to a trader.** This counts how often, not what followed.

## Method

The store was streamed read-only as the database file with its WAL. Both files had the same size and time before and after the copy, and `PRAGMA integrity_check` returned `ok`. Nothing was changed on the host. The code is that of commit `4014a11`. The rules did not change during the live days.

- **24 hours ago** is the pass nearest to 24 hours before, as in `store.block_near`. All joins use netuid and registration block, except lending events, which have a netuid only.
- **Price:** `alpha_price` at hourly slots. Longs out: `price * (100 - long_held_premium)` at both ends, as in `windows._longs_out`. Against the median: the move less the median move of all subnets at that hour.
- **Net flow:** `flow.net_flow` on `pool_tao`, `emission_counter` and `short_lift`, with the pool tax averaged over the passes of the window.
- **Quadrants:** `quadrantOf` in `web/src/market.ts`, on 30d and 7d changes. A subnet without both changes is not counted. A margin means the figure that crossed zero is at least that far from zero on both days.
- **Signals:** the `signal` table of live passes. The Turning up and Turning down counts start at 25 December 00:59, because the first passes had no window figures.
- **Change list:** `changes.read` for each live pass, with the event and network queries cut off at that pass, as they have no upper bound of their own.
- **Pairs:** go through the events by block and position. Match each closing with an opening of the same netuid and side, earlier in the same block, not yet matched, and with a `pool_share` within 2%.

The live and backfilled split:

```sql
SELECT origin, count(*), datetime(min(time_ms) / 1000, 'unixepoch'),
       datetime(max(time_ms) / 1000, 'unixepoch')
FROM pass GROUP BY origin;
```

A quick check of the pairs, without the one-to-one matching. It gives 300 openings:

```sql
SELECT count(*) FROM leverage_event o JOIN leverage_event c USING (block, netuid)
WHERE o.kind = 'short_opened' AND c.kind = 'short_closed'
  AND o.position < c.position AND o.pool_share >= 1
  AND abs(c.pool_share / o.pool_share - 1) <= 0.02;
```
