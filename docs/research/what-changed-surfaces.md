# How market and monitoring products show what changed

Research for [issue #121](https://github.com/vanlabs-dev/subnt-dev/issues/121). Feeds [issue #124](https://github.com/vanlabs-dev/subnt-dev/issues/124). Read 2026-12-31 from New Zealand. The layout is not chosen here.

## Answer

The best surfaces show 4 to 6 items at once, each with one reason, one change figure and one small chart, under a line that states the window and the rule. No product studied does the whole job. Four parts come from four places:

- **The row** from Polymarket Breaking: rank, name, value now, change, sparkline.
- **New against standing** from Google Trends: when it started, and whether it is still active or how long it lasted.
- **What counts as unusual** from Barchart: a move measured against that asset's own last 20 days, not raw percent.
- **The quiet day** from status pages and Downdetector: say plainly that nothing is wrong, and keep the charts on the page.

Three findings to carry into the next tickets:

1. **Phones lose the chart.** Polymarket and Google Trends both drop the sparkline at 390 px. Downdetector keeps it. `DESIGN.md` requires it, so our phone cannot copy the first two.
2. **New against standing needs a start time.** A label alone does not do it. Each signal needs the time it began.
3. **Followed items are the weakest part everywhere.** Only one product was seen marking a followed item inside the main view.

## How this was measured

| Mark | Meaning |
|---|---|
| **M** | Measured: read from the live page's DOM in headless Chromium 159, at 1440 x 900 and 390 x 844 CSS px (scale 2, touch, iPhone user agent) |
| **S** | Seen in my own screenshot of the live page. Sizes with this mark are estimates |
| **D** | Read from the maker's docs or the page's own text |
| **I** | Inferred by me from what the page showed |

All live pages were opened on 2026-12-31 NZDT, signed out. "First screen" is what shows with no scroll. Ads and cookie bars were left in, because a visitor sees them. Counts and values change by the minute; the layout does not.

## References

| Product | Kind | Source |
|---|---|---|
| Polymarket Breaking | 24h movers | [page](https://polymarket.com/breaking), [culture](https://polymarket.com/breaking/culture) |
| Google Trends, Trending now | What is new, by start time | [US](https://trends.google.com/trending?geo=US), [NZ](https://trends.google.com/trending?geo=NZ&hours=24), [help](https://support.google.com/trends/answer/3076011?hl=en) |
| Downdetector | Triage grid | [US](https://downdetector.com/), [NZ](https://downdetector.co.nz/) |
| Finviz home | Screener front page with signals | [page](https://finviz.com/), [signal rules](https://finviz.com/help/screener.ashx) |
| Barchart Price Surprises | Movers against own history | [page](https://www.barchart.com/stocks/price-surprises) |
| Grafana Alert activity | Alert triage | [public demo](https://play.grafana.org/alerting/alerts), [docs](https://grafana.com/docs/grafana/latest/alerting/monitor-status/alerts-page/) |
| Sentry Issues | New against standing, by rule | Docs only: [states](https://docs.sentry.io/product/issues/states-triage/), [escalating](https://docs.sentry.io/product/issues/states-triage/escalating-issues/), [list](https://docs.sentry.io/product/issues/) |
| GitHub Status | The quiet day | [page](https://www.githubstatus.com/) |
| Crypto Bubbles | Followed items on a map | [page](https://cryptobubbles.net/) |

Opened and left out: CoinGecko Highlights and DEX Screener (tables with no sparkline in the first screen), CoinMarketCap home (a table by size), Yahoo Finance and Google Finance (news first), TradingView Markets (one index chart first), Kalshi (a sign-up box covered it). Stocktwits, CoinMarketCap and DEX Screener are used below for followed items only.

## What takes the first screen

| Product | Desktop, 1440 x 900 | Phone, 390 x 844 |
|---|---|---|
| Polymarket | The list, from y 388: 57% of the height, 874 px wide. A 168 px banner sits above it (M, banner S) | The list, from y 332, to a tab bar at about y 784: about 54% (M, tab bar S) |
| Google Trends | The list, y 217 to 825: 68% (M, bottom S) | Cards from about y 224 (S). A cookie bar covered the last 96 px |
| Downdetector | Search and an ad first. The grid starts at y 657: 27% (M) | The grid starts at about y 498: 41% (S) |
| Finviz | Three index charts (320 x 190), a strip of breadth bars, then signals from y 600 beside a 400 x 377 market map (M) | No phone layout. The page lays out 1205 px wide, so 12 px text draws at about 3.9 px (M, computed) |
| Barchart | A table from y 327: 64% (S) | The same table from about y 515, cut off at the right (S) |
| Grafana | A chart of all firing alerts, 160 px tall, over a list from y 721. Counts by state on the left (S) | Filters fill the screen. The chart shrinks to about 82 px wide and no list row shows (S) |
| GitHub Status | One status bar at y 321, then the grid of 90-day bars from y 479 (S) | The same bar at y 347, then the grid in one column with 30 days of history, not 90 (M) |

## How many items, in what order

| Product | Full items in the first screen | Row height | Order |
|---|---|---|---|
| Polymarket | Desktop 5, phone 4 (M) | 93 px desktop, 89 to 111 px phone (M) | Size of the 24h move, up and down mixed: 88, 68, 67, 51, 48, 43 (M). The page says "the polymarkets that moved the most in the last 24 hours" (D) |
| Google Trends | Desktop 6, phone 3 (S) | 96 px desktop, 133 px phone (M) | "Relevance" by default, with no rule given. Title, recency and search volume are options (D). 440 trends sit behind the first 25 (S) |
| Downdetector | 4 on both (M desktop, S phone) | Cards 256 x 238 desktop (M) | "Most reported right now" (D). The exact rule is not published on the page |
| Finviz | 26 rows in two columns (S) | 20 px (M) | Grouped by signal, gains left and losses right (S) |
| Barchart | 20 rows (S) | About 29 px (S) | Standard deviations "compared to their past 20 days of data", with up and down in separate tabs (D) |
| Grafana | 3 rules in 2 groups (S) | 34 px (M) | By folder, not by urgency (I) |

**Raw percent and "unusual" give different lists.** On the same day, JLHL rose 77% and scored 2.42 deviations. AVPT rose 13.5% and scored 3.42, so Barchart ranks it higher (S). This matters for us: a thin **Pool** moves 10% often, a deep one rarely.

**One asset can fill several rows.** Finviz's signal panel has 38 rows for 32 tickers. DFLI holds three: Top Gainers, Unusual Volume, Most Volatile (M). Our **Change list** has the same fault with shorts opening and closing.

**Size of move alone lets the calendar win.** Several top Polymarket rows were questions about to expire on that day, such as "by December 31" (S).

## How an item states its reason and carries a chart

| Product | Reason | Chart |
|---|---|---|
| Polymarket | None per row. The page title is the reason for every row. Value 22 px, change 13 px with an arrow (M) | Line, 80 x 30, at the right of the row, red or green (M). **Gone on the phone** (M) |
| Google Trends | "200K+" and "up 1,000%" against a predicted baseline (S, D) | Line, 128 x 48, titled "Past 24 hours" (M). **Gone on the phone** (M) |
| Downdetector | None. The spike is the reason | Line, 208 x 40 desktop, 127 x 24 phone, stroke 1.8 px (M). No axis or figure |
| Finviz | A two-word signal name per row, with a public rule: "New High", "Unusual Volume" (S, D) | None in the row (S) |
| Barchart | One figure: +4.35 deviations (S) | None in the row. A link opens charts (S) |
| Grafana | Rule name and a count (S) | A bar per rule over the window: solid is on all the time, broken is on and off (S) |

The Finviz label is the shortest reason that still reads alone. The Downdetector and Polymarket lines show why a chart earns its place: a step, a spike and a slow slide look different at 30 px tall.

## How new is told from standing

| Product | Method |
|---|---|
| Google Trends | A "Started" column: "6 hours ago" with an "Active" tag, or "Lasted 5 hr" once it ends (M). Active means still searched more than usual; ended means back to typical, and it can become active again (D) |
| Sentry | Five named states by rule. New: created in the last 7 days. Ongoing: older than 7 days, or 7 days in an escalating or regressed state. Regressed: resolved, then back. Escalating: above its own forecast. Archived: hidden until it escalates, by default (D) |
| Sentry, the threshold | Each issue is compared with its own previous week, not with other issues. A second limit stops bursty issues from being flagged each time (D) |
| Datadog Watchdog | Ongoing, resolved or expired. An anomaly expires after 48 hours ongoing ([docs](https://docs.datadoghq.com/watchdog/alerts/), D) |
| Grafana | The bar per rule. On the 24h view one rule is solid, one flickers, one fires a few times (S). No "new" label was seen |
| Polymarket, Finviz, Barchart, Downdetector | Not told. Only the shape of the line hints at it |

Two ways to end "new" appear. Sentry and Datadog use a clock: 7 days and 48 hours. Google uses the data: the trend ends when searches are back to typical. In Sentry and Google an old item can come back, when it gets worse or starts again.

Grafana's bar fits our short opened and closed in one block. It would show as a thin tick, not as two entries.

## What a quiet day shows

| Product | Quiet state |
|---|---|
| GitHub Status | "All Systems Operational" in one bar, then the 90-day history as usual (S) |
| Downdetector | The list stays full and colour drops out. US: 6 red, 6 amber, 36 teal of 48 lines. NZ, a quieter market: 0 red, 1 amber, 47 teal (M). I read teal as normal; no legend was found (I). The heading still says "Most reported right now" |
| Polymarket | The list stays full with smaller moves. The Culture tab leads with 23, 19 and 16 where All leads with 88 (S). Nothing says the day is quiet |
| Google Trends | "Hmm, no trends currently match these filters. Adjust the filters or check back later" and a drawing (M) |
| Grafana | Counts go to 0, then "No matching instances found" and a drawing (M, forced with a filter that matches nothing) |

Two schools. A top-N list never looks quiet, so it can pass noise off as news. A threshold list can be empty, so it needs something to show. GitHub and Downdetector solve it: state the calm in one line and keep the charts.

## How followed items are marked

| Product | Method |
|---|---|
| Crypto Bubbles | A followed coin gets a yellow ring on the map itself. Followed with no account; the list sits in browser storage (S for the ring, M for the storage). Checked on ETH only |
| CoinMarketCap | A star in each row turns amber, and a Watchlist tab opens the same table by watchlist (M for the star and the link, I for the tab). It works signed out, then asks for a sign-up (M) |
| Stocktwits | A Watchlist block beside the main column with a sparkline per row, and a "Following" tab (S) |
| DEX Screener | A Watchlist block pinned at the bottom left. Empty, it says "Nothing in this list yet..." (S) |
| Downdetector | A star on each card, but it opens a sign-in box (M) |

No product was seen moving a followed item up when it changed, or grouping "yours that changed". That part of the map's plan has no model to copy.

## Patterns that fit `DESIGN.md`

1. **A short list of large rows**, 4 to 6 in the first screen, each with a chart. Row heights of 89 to 133 px on phones and 93 to 96 px on desktop leave room for one.
2. **One line that states the window and the rule**, as Polymarket and Barchart do. It serves the newcomer and meets the published-order rule.
3. **A reason of two or three words** beside the figure that proves it. Text only labels the chart.
4. **One row per subnet**, with its other reasons counted or listed on that row.
5. **A move judged against the subnet's own past.** It is a published figure, not a score.
6. **A start time per signal**, then a rule for when news becomes standing. The rolling 24 hours is already our window.
7. **A bar over 24 hours** showing when a condition was on. It is a chart, and it is square.
8. **A strip of breadth bars**, as on Finviz: how many are up and down. It gives a newcomer the day in one look and is honest on a quiet day.
9. **A calm line plus the usual charts** when no rule fires.
10. **A mark on the followed item where it already sits**, in grey or white.

## Patterns that break `DESIGN.md`

| Pattern | Who | Rule broken |
|---|---|---|
| A table as the first look | Finviz, Barchart, DEX Screener, CoinGecko | No table on the front page |
| Rows with no chart | Finviz, Barchart, and the phone pages of Polymarket and Google Trends | Every list item carries a mini chart |
| A paragraph on why it moved | Google Finance, Stocktwits | Text only labels. Also no LLM text |
| Amber for a middle state or a star | Downdetector, CoinMarketCap, Crypto Bubbles (yellow) | Amber is a **Red signal** only |
| Pills, rounded cards, shadows | Polymarket, Google Trends, Downdetector | Radius 0, no shadow |
| Glow and gradient | Crypto Bubbles, the Downdetector header line, the Google Trends area fill | No glow, no gradient |
| A coloured banner or status bar | Polymarket blue, GitHub green | Chrome is grey; colour is for data |
| A drawing for the empty state | Google Trends, Grafana | Not a stated rule, but it is the stock SaaS look |
| A desktop page shrunk to a phone | Finviz | Phone text is 11 px or more |

## Couldn't check

- **Sentry's live screen.** It needs an account. The states are from docs; sizes, badges and its trend chart are not recorded.
- **How Downdetector sets its order and colours.** Its help pages refuse automated reads. Copies on other sites disagree, so none is cited.
- **How Google Trends ranks by relevance.** The help page gives no rule.
- **Barchart's cut-offs** for price or volume. The page gives only the 20-day rule.
- **A real quiet day** on Polymarket, Google Trends or Grafana. Those states were reached with a filter or a smaller category.
- **The Google Finance phone page.** It redirected to a check page.
- **Apps behind a login**, such as the Robinhood and Coinbase home screens.
- **Followed items inside a movers list** for signed-in users.
