# subnt-dev

The owner's single platform for everything Bittensor, rebuilt from scratch to replace every earlier system.

## Language

**subnt-dev**:
The new platform defined in this repo.
_Avoid_: Atlas, subnt, the rebuild

**Atlas**:
The old platform on the Raspberry Pi. It runs separately from **subnt-dev** until it is retired.
_Avoid_: The original, the Pi system

**Grokbot**:
The owner's team of Grok Bot agents, which looks after **subnt-dev** from its own cloud computer.
_Avoid_: Hermes, the bot, the agent

**Alert**:
A fault in **subnt-dev** that the owner must hear about, reported to the owner by **Grokbot**. Not a **Red signal**, which is about a subnet.
_Avoid_: Notification, alarm, incident

**Routine**:
A job **Grokbot** runs on its own schedule: the hourly check for **Alerts**, the daily message that shows it is alive, and the weekly check of Dependabot advisories. Not a **Request**, which **Grokbot** sends to **subnt-dev**.
_Avoid_: Cron job, task, schedule

**Screener**:
The front page: **Changed** over the **Market map**, with the **Network figures** and search. On a phone, **Changed** and the map's four quadrants are pages of their own, with no map. It shows where to look closer, to decide where to buy alpha, when to exit, and what to avoid. It is the main thing **subnt-dev** exists to show.
_Avoid_: Dashboard, board, table

## Chain

**Spec**:
The version of the chain's runtime that produced a block. Every **Pass** records it.
_Avoid_: Runtime version, release, chain version

**Upgrade**:
The block at which a new **Spec** goes live. Testnet runs each spec before the main chain does.
_Avoid_: Runtime upgrade, release, fork

**Shape change**:
An **Upgrade** that changes, renames or removes something **subnt-dev** reads: a storage item, a runtime view, an event or a constant. An addition is not a shape change.
_Avoid_: Breaking change, schema change

**Meaning change**:
An **Upgrade** that changes what something **subnt-dev** reads means while its shape stays the same, as when flow rank began to weigh pool size.
_Avoid_: Logic change, semantic drift

**Reviewed spec**:
The newest **Spec** whose changes the owner has accepted by merging a review. It can run ahead of the live spec when testnet showed the upgrade first.
_Avoid_: Supported spec, grounded spec, pinned spec

**Unreviewed**:
A figure whose source changed in an **Upgrade** past the **Reviewed spec**. It still shows, marked.
_Avoid_: Unverified, suspect, stale

**Break**:
The **Upgrade** at which a raw chain reading changed its meaning, so a 7d or 30d figure whose window crosses it compares unlike values. The figure still shows, marked, until its window has passed the break.
_Avoid_: Discontinuity, reset

## Screener

**Subnet**:
One registration of a netuid, from the block it was registered until it is deregistered. A new registration on the same netuid is a new subnet, with its own history.
_Avoid_: Netuid (as an identity), network

**Subnet view**:
The page for one subnet, opened from its mark on the **Market map**, from **Changed**, from search or from **All subnets**. It shows that subnet's history, flags and **Change log** in depth, to judge it on its own.
_Avoid_: Evaluation page, detail page, subnet page

**Pass**:
One reading of every subnet at one block. The **Screener** shows the latest pass.
_Avoid_: Poll, snapshot, run

**Gap**:
Chain readings that were missed: a **Pass** that did not run, or blocks whose events were not read, because the host was offline or no chain endpoint answered.
_Avoid_: Outage, hole, missing data

**Late**:
The state of the **Screener** when the newest **Pass** it shows is more than 90 minutes old. The page still shows that **Pass**, marked.
_Avoid_: Stale, outdated, offline

**Stale**:
The state of a figure when the last **Pass** is more than one hour old. The figure still shows, marked. A figure from TaoStats is also stale when a newer value is over 2 hours late. It is about one figure, where **Late** is about the whole **Screener** and starts at 90 minutes.
_Avoid_: Late, old, expired

**Backfill**:
Reading a past **Pass** from an archive node, at the block it would have read, the events of missed blocks, or the time a **Subnet** was registered: to fill a **Gap**, to build history at first start, or to replace a **Pass** on request. A backfilled **Pass** is exact but has no **Cross-check**.
_Avoid_: Import, rebuild, estimate

**Request**:
One of three named jobs **Grokbot** can ask **subnt-dev** to carry out: restart the collector, rerun a **Pass**, or **Backfill** a range. They run one at a time, in order.
_Avoid_: Command, action, job

**Cross-check**:
A comparison of the chain with TaoStats at the same block, once an hour. For **Revenue** it compares whole UTC days. A disagreement marks the figures of the passes after it, but never hides or replaces them.
_Avoid_: Validation, conflict check, verification

**Network figures**:
The figures of the whole network that change a per-subnet decision: the live **Spec** and whether it is reviewed, the emission gates, the **Lending caps**, the **Lending term** and the long rate, the TAO price, the median 7d change, the subnet count and the latest **Parameter change**.
_Avoid_: Network band, strip, header, vitals

**All subnets**:
The table of every subnet's figures, one link away from the **Screener**. It can be narrowed to the subnets with a **Red signal** or to the **Watchlist**. It is for checking, not for the first look.
_Avoid_: Table view, grid, list

**Market map**:
Every subnet placed by its 30d price change across and a 7d change up, sized by its **Pool**. The viewer picks the up axis: 7d price change (the default), 7d change of the **Longs-out price**, or **Net flow** over 7 days. With the Longs-out price up, the 30d change across is on it too. Its four quadrants are **Turning up**, **Strong**, **Turning down** and **Weak**, read on the axes shown, so a subnet can change quadrant with the axis. A subnet with a large **Long-held premium** or **Short-held discount** carries a line to where it would sit without them. With the Longs-out price up, the longs line runs back to where the price shows the subnet. A subnet too young for both changes is not placed.
_Avoid_: Bubble chart, scatter, heatmap

**Turning up**:
The **Market map** quadrant of subnets down over 30 days but up over 7.
_Avoid_: Recovering, bottoming

**Strong**:
The **Market map** quadrant of subnets up over both 30 and 7 days.
_Avoid_: Leaders, winners

**Turning down**:
The **Market map** quadrant of subnets up over 30 days but down over 7.
_Avoid_: Topping, fading

**Weak**:
The **Market map** quadrant of subnets down over both 30 and 7 days.
_Avoid_: Losers, laggards

**Turning point**:
A subnet whose latest move runs against its trend by a published rule: the **Longs-out price** turning up or down, **Flow rank** climbing fast, or the **Gate multiplier** opening. It marks a subnet to look into, not a call to buy or sell.
_Avoid_: Signal, opportunity, setup

**Red signal**:
One published risk on a subnet: a risk flag, a **Prune rank** near the front, the **Gate multiplier** falling below 0.9, or **Owner sold**. It is never turned into a score. **Owner share high** and **Owner free alpha high** are not red signals, because they are too common to stand out. Neither is **Standing leverage**, which can last for months.
_Avoid_: Red flag score, risk score, alert

**Usual move**:
A subnet's median daily price change over 30 days, up or down. A 24h price move is judged against it, because a small **Pool** moves far more often than a deep one.
_Avoid_: Volatility, normal, baseline

**Network event**:
One cause, such as an **Upgrade** or a **Parameter change**, that sets or clears the same signal on many subnets in one **Pass**. It is news about the network, not about any one of those subnets.
_Avoid_: Mass signal, burst

**Watchlist**:
The subnets a viewer has starred, kept in that viewer's browser only. **subnt-dev** never shows a wallet or holdings.
_Avoid_: Favourites, portfolio, holdings

**Changed**:
The subnets with a change in the last 24 hours that a published rule counts as large or important enough to look into. It is the same for every viewer, and a standing condition never puts a subnet in it.
_Avoid_: Movers, attention list, highlights, what changed

**Change log**:
Everything that changed on one subnet since the **Pass** of about 24 hours ago, large or small, shown in its **Subnet view**: flags set or cleared, owner and name changes, its registration, large lending opens and closes, each **Owner outflow**, and an owner's **Lock** made to decay, its auto-lock switched off, or its locked alpha falling faster than decay allows. A subnet can have entries here and not be in **Changed**.
_Avoid_: Change list, diff, alerts, feed

**Network news**:
Any **Upgrade**, **Parameter change** or **Network event** of the last 24 hours, shown above **Changed** and never counted in it.
_Avoid_: Announcements, network alerts

**Parameter change**:
A change in a chain setting the **Screener** depends on, such as a **Lending cap**, a lending switch, the flow gate or a flow setting. It is shown with its old and new value.
_Avoid_: Cap change, config change

## Price and trading

**Pool**:
A subnet's reserves of TAO and alpha, which set the alpha price.
_Avoid_: Liquidity pool, AMM

**Depth**:
The TAO a buy (or sell) can trade before it moves the alpha spot price by a fixed amount.
_Avoid_: Slippage, liquidity

**Drawdown**:
How far the alpha price is below its highest daily price of the last 90 days.
_Avoid_: Dip, max drawdown

## Flow

**Net flow**:
The TAO that investors moved into or out of a **Pool** over a window, counted as the chain counts flow. Emission and the pool tax are taken out. A short's sale and buy-back count; the TAO it borrows from the **Pool** does not. A **Buying long** nets to nothing.
_Avoid_: Flow, TaoFlow, investor flow

**Credited flow**:
The chain's own running score of how much TAO a subnet attracts and keeps. New stake counts only as it matures; **Revenue** counts at once.
_Avoid_: Net flow, TaoFlow, EMA flow

**Flow rank**:
A subnet's place among all subnets by **Credited flow** against the size of its **Pool**. The same inflow ranks a small pool higher. Once the flow gate is on, a lower rank shrinks the subnet's emission weight smoothly. There is no cutoff.
_Avoid_: Flow position

**Gate multiplier**:
The share of its price-based emission weight a subnet keeps after the emission gates, from 0 to 1.
_Avoid_: Gate ratio, gate distance

**Revenue**:
The TAO paid to buy and burn a subnet's alpha for **Gamma**, by users and by other subnets.
_Avoid_: Gamma emission, income, sales

**Gamma**:
A subnet's service credit, valued in US dollars and minted by burning the subnet's alpha.
_Avoid_: Credits, tokens

## Sell pressure

**Sell supply**:
The alpha a subnet's emission puts in hands free to sell each day, valued in TAO. It is supply that can be sold, not sells that happened.
_Avoid_: Sell pressure, dilution

**Chain buys**:
The TAO the chain itself spends buying a subnet's alpha each day.
_Avoid_: Excess TAO, buybacks

## Risk

**Prune rank**:
A subnet's place in the queue for deregistration among subnets that are not immune. Rank 1 goes first.
_Avoid_: Dereg rank, risk rank

**Immune**:
A subnet young enough that it cannot be deregistered. It has no **Prune rank**.
_Avoid_: Protected, new

**Liquidation ratio**:
What a holder would receive per alpha if the subnet were dissolved, against the alpha spot price.
_Avoid_: Recovery ratio, dissolution value

## Conviction and countervoting

**Lock**:
Alpha that a holder has committed to a subnet and can only withdraw slowly, or never.
_Avoid_: Conviction lock, stake lock

**Conviction**:
The weight of a **Lock**, which grows as the lock matures. A lock on the subnet owner's own hotkey has full Conviction at once, so an owner's Conviction says only how much is locked, not for how long.
_Avoid_: Lock size, stake, owner conviction

**Contested**:
A subnet whose hotkey with the most **Conviction** belongs to a coldkey other than its owner.
_Avoid_: King is owner, takeover risk

**Open shorts**:
The TAO that open short positions have taken out of a subnet's **Pool**, as a share of it. It is the market's countervote on the subnet.
_Avoid_: Short interest, cap used

**Lending cap**:
The network-wide limit on shorts (or longs), set as a share of each subnet's **Pool**.
_Avoid_: Short cap, max share

**Lending term**:
The longest a short or long may stay open before the chain ends it. Shortening it ends every older position at once.
_Avoid_: Duration, expiry, 7-day limit

## Leverage

**Buying long**:
A long that borrows TAO from a subnet's **Pool** and spends it on the same pool's alpha. The price rises with no TAO coming in, and falls back in one block when the long ends.
_Avoid_: Leveraged long, long position

**Long-held premium**:
How much of a subnet's alpha price its open **Buying longs** hold up: the fall if every one closed now.
_Avoid_: Long premium, leverage premium

**Longs-out price**:
The alpha price with every open **Buying long** closed: the price less its **Long-held premium**. A 7d change on it takes the longs out at both ends.
_Avoid_: Real price, fair price, unleveraged price

**Short-held discount**:
How much open shorts hold a subnet's alpha price down: the rise if every one bought back now.
_Avoid_: Squeeze potential, short pressure

**Shorts-out price**:
The alpha price with every open short bought back: the price plus its **Short-held discount**. The price does not tend to return to it: a short's close lifts the price in one block, and the lift fades within a day.
_Avoid_: Real price, fair price, squeeze price

**Standing leverage**:
Open shorts or **Buying longs** large enough to move a subnet's price 5% or more if every one closed. The subnet is "held up by longs" or "held down by shorts". It is a condition, not news and not a **Red signal**.
_Avoid_: Squeeze, leverage warning, shorts at the cap

**Cap used**:
How much of its **Lending cap** a subnet has taken on one side, as the chain counts it. The short side can stay high for weeks after shorts close.
_Avoid_: Utilisation, open shorts

## Owner

**Free alpha**:
Alpha not under a **Lock**, which its holder can sell at once.
_Avoid_: Liquid alpha, unlocked stake

**Owner locked share**:
The part of the alpha a subnet's owner holds on its own subnet that is under a **Lock**.
_Avoid_: Owner conviction, lock ratio

**Owner exit drop**:
How far a subnet's alpha price would fall if its owner sold all its **Free alpha** now.
_Avoid_: Exit impact, rug risk, dump risk

**Owner outflow**:
Alpha leaving the owner's coldkey on its own subnet between **Passes**: a sale, a transfer to another coldkey, collateral for a **Buying long**, or a burn. A transfer is marked sold when the alpha reached the **Pool** the same day.
_Avoid_: Owner exit, dump

**Owner sold**:
A large **Owner outflow** that reached the **Pool**, sold by the owner or by the coldkey it was sent to. It is a **Red signal** for 7 days after, because prices kept falling after such sales more often than the market did.
_Avoid_: Rug, dump, owner exit

## Flags

**Owner share high**:
An owner that takes 30% or more of its subnet's emission. It marks owners near the most the chain allows, not those a little over the standard 18%.
_Avoid_: Owner cut high

**Owner free alpha high**:
An owner that keeps more than 30% of its alpha as **Free alpha**, with an **Owner exit drop** of 20% or more. The 30% leaves room for wages and costs.
_Avoid_: Owner conviction low, rug risk

**Emission burn**:
The part of a subnet's emission that is destroyed or recycled, through miner burn, the direct burn share or the recycle share.
_Avoid_: Miner burn

**Gamma diverted**:
A subnet that sends part of its own emission to buy other subnets' **Gamma**.
_Avoid_: Gamma flag, gamma share
