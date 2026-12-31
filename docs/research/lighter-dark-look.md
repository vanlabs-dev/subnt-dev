# What makes a dark interface feel light and alive

Research for [issue #128](https://github.com/vanlabs-dev/subnt-dev/issues/128). Feeds [issue #129](https://github.com/vanlabs-dev/subnt-dev/issues/129). Measured 2026-12-31. The direction is not chosen here.

## Answer

Our page is dark because its surfaces are dark, not because the mode is. Four things separate the livelier dark products from ours:

1. **The base is lifted.** 63% of the pixels on subnt.dev are exactly `#111111`. Monkeytype sits at `#323437`, about six times the light. PostHog and DropsTab give about five and four times.
2. **Panels stand off the page by fill, not by a line.** PostHog, DropsTab and CoinMarketCap keep a step of about 1.2:1 between page and panel. Ours is 1.07:1, so only borders separate our panels.
3. **Colour covers an area.** Token Terminal, Umami and Grafana have near-black pages, but filled charts and filled tiles carry them. We draw 1.5 px lines.
4. **One light thing breaks the dark.** Linear puts white and pale blue cards on a `#08090a` page. They are about 10% of the page and the first thing seen.

The four directions below take one of these each. All stay dark overall.

One finding applies to all of them: **`#dd7577` is too dark for small text on lifted panels.** It drops to between 3.7:1 and 4.4:1 on the panels and tiles of directions 1 to 3. A lighter red and green of the same hue fix it.

## How this was measured

- Playwright 1.66 Chromium, 1440 x 900, dark colour scheme, no login. Computed styles, plus a count of every pixel in the first screen. Full-page captures for Linear, Uniswap and Dune.
- **M** measured. **S** seen in a screenshot. **D** from published source or docs. **I** inferred.
- Contrast is the WCAG 2 ratio. Text needs 4.5:1, or 3:1 when large. Chart lines and controls need 3:1.
- "Light" is WCAG relative luminance, 0 for black and 1 for white. The median says how dark the ground is. The mean also counts photos and charts.
- On Monkeytype the cookie box was closed with "reject non-essential".
- PostHog and CoinMarketCap were put in dark mode by adding their own dark class to the page.
- Linear, Mercury, Uniswap and PostHog are their public sites, not the signed-in apps.

## The reference picture

It is an idea, not a target (owner, 2026-12-31). Pixels read from the picture (M):

| Part | Value |
|---|---|
| Page, card | `#fafafa`, `#ffffff`: a step of only 1.04:1 |
| Sidebar, active item, promo box | `#2a2a2a`, `#454545` (1.50:1), `#3c3c3c` (1.30:1) |
| Series | Bars about `#578ff9` blue and `#f99e47` orange: one hue per site, not up and down |
| Small chart | Older part grey. Recent part green or red, over a fill that fades from about a third to nothing |
| Row bars | `#eaf0fc` blue, `#fff3ed` orange, `#f7efff` purple, `#f2f2f2` grey, on a `#fafafa` row. Width is the value |

Its charcoal is far lighter than our `#111111`. That part transfers to a dark page. The row bars and grey-then-colour charts transfer too.

### Where it conflicts with earlier corrections

These are for the owner to settle.

| Reference | `DESIGN.md` today |
|---|---|
| Rounded cards, rows, buttons and bars, about 8 to 12 px (S) | Radius 0. Rounded corners feel "very old design" |
| White cards in a grid with one figure each: the usual SaaS dashboard | No generic SaaS dark cards. Must not look "like the general SaaS app" |
| Fading chart fills, and gradients on the bars | No gradient |
| Blue, orange, purple and green as series and row colours | Chrome is neutral grey. Colour only on data. The palette was once "too neon" |
| Orange as an ordinary series | Amber means a **Red signal** only |
| Bold figures (S) | Figures use weight 400, with 500 for emphasis |

## Surfaces

Median is the median luminance of the first screen. All values M.

| Product | Page | Panel | Raised | Panel to page | Raised to panel | Median |
|---|---|---|---|---|---|---|
| [subnt.dev](https://subnt.dev/) now | `#111111` | `#191919` | `#222222` | 1.07 | 1.11 | 0.006 |
| [Monkeytype](https://monkeytype.com/leaderboards) | `#323437` | `#2c2e31`, darker | none | 1.09 | | 0.034 |
| [PostHog](https://posthog.com/) | `#1d1f27` | `#2d2e37` | `#1e1f23`, sunk | 1.22 | 1.22 | 0.027 |
| [DropsTab](https://dropstab.com/) | `#18181b` | `#27272a` | `#3f3f46` | 1.19 | 1.43 | 0.021 |
| [Mercury](https://mercury.com/) | `#171721` | `#1e1e2a` | `#272735` | 1.08 | 1.12 | 0.011 |
| [Taostats](https://taostats.io/subnets) | `#0e0f11` | `#18191b` | `#212223` | 1.09 | 1.10 | 0.010 |
| [Plausible](https://plausible.io/plausible.io?theme=dark) | `#09090b` | `#18181b` | `#27272a` | 1.12 | 1.19 | 0.009 |
| [Umami](https://eu.umami.is/share/LGazGOecbDtaIwDr/umami.is) | `#0f0f0f` | `#171717` | `#222222` | 1.07 | 1.13 | 0.009 |
| [Hyperliquid](https://app.hyperliquid.xyz/trade) | `#0d171c` | `#192327` | `#262f33` | 1.13 | 1.17 | 0.008 |
| [CoinMarketCap](https://coinmarketcap.com/) | `#0d1421` | `#222531` | `#323546` | 1.21 | 1.26 | 0.007 |
| [Grafana](https://play.grafana.org/d/cd426304-be2c-4211-b1e5-fdf30c56af39/system-overview) | `#090b0f` | `#111419` | `#202429` | 1.07 | 1.18 | 0.007 |
| [Token Terminal](https://tokenterminal.com/explorer) | `#060606` | `#0d0d0d` | `#141414` | 1.04 | 1.05 | 0.004 |

GitHub's Dark dimmed theme is another lifted set: `#212830`, `#262c36`, `#2a313c`, text `#d1d7e0`, borders `#3d444d` (D, npm [@primer/primitives](https://www.npmjs.com/package/@primer/primitives) 11.10.1).

- **Near-black is the default in crypto.** Hyperliquid, Token Terminal, Taostats, CoinMarketCap, Kraken Pro, OKX and Uniswap Explore all use it. A lifted page alone would set us apart from most of them (I).
- **Taostats, our closest neighbour, has almost our exact surfaces.**
- **Most dark products tint the grey blue.** Navy: CoinMarketCap. Teal: Hyperliquid. Indigo: PostHog, Mercury. A blue tint is common, so it is not distinctive on its own (I).

## Light elements on a dark page

| Product | What is light | How much |
|---|---|---|
| [Linear](https://linear.app/) | Two rows of quote cards on `#08090a`: `#ffffff` beside `#e6eeff`, then `#f7f8f8` beside lime `#e4f222`. 432 and 880 x 480 px, 8 px corners (M) | 9.7% of the full page (M). Nearly half of one screen when scrolled to |
| [Dune](https://dune.com/) | One white illustration panel on `#0f0f0e` (S) | 4.3% of the full page, with white buttons and text (M) |
| Grafana | Eight solid green tiles, `#73bf69`, with dark text (M). Green looks like "goal met" (I) | 7% of the first screen (M) |
| Monkeytype | Solid yellow blocks, `#e2b714`, with dark text. Yellow means selected (S) | 1% of the first screen (M) |

No live data product measured puts a pale chart panel on a dark page. Linear and Dune do it for words and pictures, on marketing pages. For charts it is untested.

## Hues and their meaning

| Product | Hues beyond up and down |
|---|---|
| Token Terminal | One per asset class, 16 in one chart: green, blue, purple, pink, cream, yellow, orange (S). Hue is category |
| [Uniswap](https://uniswap.org/) | One per product. The whole tile takes the hue at 12% over a dark page, and text takes it in full: blue `rgb(0 99 255)`, pink `rgb(255 115 255)`, orange `rgb(255 74 0)`. Violet and green at 6% (M) |
| Umami | One blue in two strengths: `#2665c7` for visitors, `#1e4073` for views (M, meaning S) |
| Plausible | Indigo for the chart only (M) |
| DropsTab | Blue `#3b82f6` for the market line, price and selection. Green for each 7d line (S) |
| Taostats | Teal, red, blue and yellow at full strength in 12 px text (M). Close to the "neon" the owner rejected (I) |

Calm results come from one hue per meaning at low strength over a large area. Loud ones come from full strength on small text (I).

## Charts

| Product | Fill | Line | Grid |
|---|---|---|---|
| Plausible | Indigo, 15% fading to 0 (M) | 2 px | Solid 1 px, `#27272a` at 75% (M) |
| DropsTab | Blue, about 15% fading to 0 (M, pixels) | About 1 px (S) | None |
| Token Terminal | Solid stacked areas (M) | 1.75 px (M) | 1 px white at 6% (M) |
| Umami | Solid bars (M) | None | 1 px white at 5% (M) |

- **Fading fills on dark are weak.** Under Plausible's flat stretches the fill is `#19191e` on `#18181b`, which nobody can see (M). A flat fill of 16 to 20% shows more and keeps the "no gradient" rule.
- **Tinted row bars work on dark.** Plausible draws them 32 px tall in grey at 15%, `#252528` on `#18181b`, 1.17:1 (M). Token Terminal uses 10% white (M).

## Type, corners, borders and depth

| Product | Main figures | Corners | Borders | Shadow |
|---|---|---|---|---|
| Umami | 36 px, 700 | 10 px | White at 10 to 15% | None |
| Token Terminal | 20 px, 500 | 12 px | Grey at 18% | None |
| Plausible | 19.2 px, 600 | 6 px | `#323236`, inside panels | None |
| DropsTab | Not measured | 12 px | `#3f3f46` | Faint, `rgb(17 24 39 / 0.1)` |
| CoinMarketCap | 14 px, 500 to 600 | 8 px | `#323546` | Faint, `rgb(13 20 33 / 0.12)` |
| Monkeytype | 16 px, 400 | 0 and 12 px | None | None |
| PostHog | Not a data page | 4 to 8 px | `#3e424f` | Black at 25% |

All M. Square corners are rare: every product here rounds something. Depth comes from fill steps. Shadows are absent or barely visible, so the "no shadow" rule costs us nothing.

## Directions

Values are proposals, built from the measurements. Shared by all four:

- IBM Plex Sans, tabular figures. Amber `#e4ac59` means a **Red signal** only. Flat fills. No glow, blur or shadow.
- Small charts copy the reference: the older part grey, the last 24h in colour with a flat fill.
- Up and down keep their sign or arrow. For red-green colour blindness the pair is close to one colour, today and in all four sets (computed).

The board of six tiles is roughly 28% of a 1440 x 900 screen and the **Market map** most of the rest (I). Lifting only the tiles would leave the page dark, so each direction includes the map.

Every direction changes `web/src/tokens.ts`. `check:design` fails any radius but 0, 2 px and 50%, so a 6 px corner needs a change there too.

### 1. Charcoal: lift the whole page

One neutral grey, much lighter, in flat slabs with no lines between them. From Monkeytype's ground and DropsTab's steps.

| Part | Value |
|---|---|
| Page, map, panel, raised | `#2c2c2c`, `#313131`, `#393939`, `#474747` |
| Text | `#f4f4f4`, `#d0d0d0`, `#b0b0b0` (not on raised) |
| Up, down, amber | `#7ad3a7`, `#f4a3a4`, `#e4ac59` |
| Other hues | None. Focus `#70b8ff` |
| Chart | 2 px line. Fill `#45554d` up, `#5b4c4c` down. Older part `#8c8c8c` |
| Value bar | `#4c4c4c` |
| Type | Tile figure 28 px, 500. Name 16 px, 600 |
| Radius, borders, depth | 0. No borders: 8 px gaps show the page. Depth by fill only |

Estimated ground light: 6 times today. Risk: it fixes gloomy but stays monochrome.

**Rules changed:** Color, all surface, text, up and down values; rules and edges go from panels. Typography only if 28 px figures need a rule. Map marks, disc `#2a2a2a` to `#474747` and ring `#6e6e6e` to `#8c8c8c`. "Neutral grey chrome" stays.

### 2. Dusk: tint the dark

Every grey becomes blue-violet, with one calm periwinkle for selection and value bars. From PostHog and Mercury.

| Part | Value |
|---|---|
| Page, map, panel, raised | `#1e2130`, `#232738`, `#2a2e40`, `#363b50` |
| Text | `#eef0f7`, `#bcc2d6`, `#a3aac0` |
| Up, down, amber | `#6cc99b`, `#ee9496`, `#e4ac59` |
| Accent | Periwinkle `#9db4e8`: selected, links, neutral series, value bars. Never up or down |
| Chart | 1.75 px line. Fill `#364a50` up, `#4d404f` down. Older part `#7d86a3` |
| Value bar | `#3b4259` |
| Type | Tile figure 24 px, 500. Name 16 px, 600 |
| Radius, borders, depth | 6 px on tiles and inputs. 1 px `#363b50` inside panels only. Depth by fill |

Estimated ground light: 4 times today. Risk: the tint and the corners are what most SaaS dark modes use. The 6 px corner is a separate switch: prototype it at 0 as well.

**Rules changed:** Color, "neutral gray with no hue" and "colour appears only on data", plus all values. Surfaces, radius 0, if 6 px is kept. Map marks, disc `#363b50` and ring `#7d86a3`.

### 3. Colour fields: the tile shows why

The page stays dark and neutral. Each tile is filled with a quiet tint that names its first reason, as Uniswap does by product. On the map, listed subnets take the same hue on their ring.

| Part | Value |
|---|---|
| Page, map, panel, raised | `#171717`, `#1b1b1b`, `#232323`, `#2e2e2e` |
| Text | `#f0f0f0`, `#c6c6c6`, `#adadad` |
| Up, down, amber | `#6cc99b`, `#ee9496`, `#e4ac59` |
| **Turning point** | Blue `#7fb2f0`, tile `#323a44`, chart fill `#3e4c5e` |
| Lending | Violet `#b095f2`, tile `#3a3544`, chart fill `#4c435e` |
| Owner | Orchid `#e79bcb`, tile `#42363e`, chart fill `#5b4553` |
| **Red signal** | Amber `#e4ac59`, tile `#42392c`, chart fill `#5a4a33` |
| Price, new subnet | No hue: tile `#232323`, chart fill `#3c3c3c` |
| Chart | 2 px line in up or down. Fill in the reason's hue. Older part `#adadad` |
| Value bar | The reason's chart fill |
| Type | Tile figure 24 px, 500. Reason 13 px, 600, in its hue |
| Radius, borders, depth | 0. No borders: 4 px gaps. Focus `#f0f0f0` |

Estimated ground light: 3 times today, nearly all in the tiles. The map stays dark, so this breaks the monochrome more than the gloom. Risks: orchid is close to the down red, and turning blue and lending violet merge for red-green colour blindness. The written reason must stay.

**Rules changed:** Color, "chrome is neutral" (tiles take a hue, but the hue is data) and most values. Color, amber: same meaning, but it may now fill a tile. Map marks, "never a coloured dot": the ring gets a hue, the logo stays. Focus value.

### 4. Paper window: a few pale panels

The page is dark and neutral. One lead tile, two columns wide, is warm paper with dark ink. The map tooltip and the selected tab are paper too. Nothing else is. From Linear and Dune.

| Part | Value |
|---|---|
| Page, map, panel, raised | `#1c1c1c`, `#202020`, `#262626`, `#323232` |
| Paper, rule on paper | `#e4e2dc`, `#c9c6be` |
| Text on dark | `#f0f0f0`, `#bdbdbd`, `#a0a0a0` |
| Text on paper | `#1c1c1c`, `#4d4b46`, `#5c5954` |
| Up, down on dark | `#50b584`, `#e78789` |
| Up, down on paper | `#17633f`, `#a12f33` |
| Amber | `#e4ac59` on dark. On paper, a solid amber tag with `#1c1c1c` text and a 1 px `#1c1c1c` border |
| Chart on dark | 1.5 px line. Fill `#2e4037` up, `#473435` down. Older part `#7a7a7a` |
| Chart on paper | 2 px line. Fill `#c3cec3` up, `#d9c5c1` down. Older part `#5c5954` |
| Value bar | `#323232` on dark, `#c9c6be` on paper |
| Type | Lead figure 40 px, 500. Other tiles 22 px, 500 |
| Radius, borders, depth | 0. 1 px `#323232` on dark. Contrast of the paper is the depth |

Paper covers about 8% of the first screen, near Linear's share. Mean light is about 13 times today, but the ground is only 2 to 3 times lighter. Risks: glare at night, one tile outranks the rest every day, and every data colour needs a second value.

**Rules changed:** Color, all surface values, a paper surface, and a second set of up, down, text and focus values (`#1c1c1c` ring on paper). Color, amber: `#e4ac59` cannot be text on paper. Typography only if 40 px figures need a rule. Map marks, disc `#323232` and ring `#7a7a7a`.

## Contrast on every proposed surface

The first three figures use the direction's text. **Bold** fails 4.5:1 for small text. The next three are its own up, down and amber. The last two are today's `#50b584` and `#dd7577`.

| Surface | Ink | Mute | Faint | Up | Down | Amber | Up today | Down today |
|---|---|---|---|---|---|---|---|---|
| 1 page `#2c2c2c` | 12.7 | 9.1 | 6.4 | 7.8 | 7.1 | 6.9 | 5.5 | 4.6 |
| 1 map `#313131` | 11.8 | 8.4 | 6.0 | 7.3 | 6.6 | 6.4 | 5.1 | **4.3** |
| 1 panel `#393939` | 10.5 | 7.5 | 5.3 | 6.4 | 5.8 | 5.7 | 4.6 | **3.8** |
| 1 raised `#474747` | 8.5 | 6.0 | **4.3** | 5.2 | 4.7 | 4.6 | **3.7** | **3.1** |
| 1 bar `#4c4c4c` | 7.8 | 5.6 | **4.0** | 4.8 | **4.3** | **4.2** | **3.4** | **2.8** |
| 2 page `#1e2130` | 14.0 | 9.0 | 6.9 | 8.0 | 7.1 | 7.9 | 6.3 | 5.2 |
| 2 map `#232738` | 13.0 | 8.3 | 6.4 | 7.4 | 6.6 | 7.3 | 5.8 | 4.9 |
| 2 panel `#2a2e40` | 11.8 | 7.6 | 5.8 | 6.7 | 6.0 | 6.6 | 5.3 | **4.4** |
| 2 raised `#363b50` | 9.7 | 6.2 | 4.8 | 5.5 | 4.9 | 5.5 | **4.4** | **3.6** |
| 2 bar `#3b4259` | 8.7 | 5.6 | **4.3** | 5.0 | **4.4** | 4.9 | **3.9** | **3.3** |
| 3 page `#171717` | 15.7 | 10.5 | 8.0 | 8.9 | 8.0 | 8.8 | 7.1 | 5.9 |
| 3 map `#1b1b1b` | 15.1 | 10.1 | 7.7 | 8.6 | 7.6 | 8.5 | 6.8 | 5.7 |
| 3 panel `#232323` | 13.8 | 9.2 | 7.0 | 7.8 | 7.0 | 7.7 | 6.2 | 5.2 |
| 3 raised `#2e2e2e` | 11.9 | 8.0 | 6.1 | 6.8 | 6.0 | 6.7 | 5.4 | **4.5** |
| 3 turning `#323a44` | 10.1 | 6.7 | 5.1 | 5.7 | 5.1 | 5.7 | 4.5 | **3.8** |
| 3 lending `#3a3544` | 10.4 | 6.9 | 5.3 | 5.9 | 5.3 | 5.8 | 4.7 | **3.9** |
| 3 owner `#42363e` | 10.1 | 6.7 | 5.1 | 5.7 | 5.1 | 5.7 | 4.5 | **3.8** |
| 3 red signal `#42392c` | 9.9 | 6.6 | 5.1 | 5.7 | 5.0 | 5.6 | **4.5** | **3.7** |
| 4 page `#1c1c1c` | 15.0 | 9.1 | 6.5 | 6.7 | 6.7 | 8.4 | 6.7 | 5.6 |
| 4 map `#202020` | 14.3 | 8.7 | 6.2 | 6.4 | 6.4 | 8.0 | 6.4 | 5.3 |
| 4 panel `#262626` | 13.3 | 8.1 | 5.8 | 6.0 | 5.9 | 7.5 | 6.0 | 5.0 |
| 4 raised `#323232` | 11.3 | 6.8 | 4.9 | 5.1 | 5.0 | 6.3 | 5.1 | **4.2** |
| 4 paper `#e4e2dc` | 13.2 | 6.7 | 5.4 | 5.6 | 5.5 | **1.6** | **2.0** | **2.4** |
| 4 paper bar `#c9c6be` | 10.0 | 5.1 | **4.1** | **4.3** | **4.1** | **1.2** | **1.5** | **1.8** |

- Bold is set before rounding, so a bold 4.5 is just under.
- Text on a value bar uses ink or mute, never a data colour.
- Every chart line clears 3:1 on its own fill. The lowest are 3.8:1 in direction 3 and 4.1:1 in direction 1.
- In direction 3, reason text on its own tile is 5.2:1 blue, 4.8:1 violet, 5.4:1 orchid and 5.6:1 amber.
- Dark text on a solid amber tag is 8.4:1.
- Today's faint `#808080` already misses on our own surfaces: 4.45:1 on `#191919` and 4.03:1 on `#222222`.

## Couldn't check

- **Blocked by a bot check or a refusal, not worked round:** CoinGecko, DefiLlama, DEX Screener, Finviz, Coinbase, Nansen, CryptoQuant, Stock Analysis, Cloudflare Radar, Perplexity Finance, Flightradar24, Letterboxd, lichess, Chess.com, SteamDB, Electricity Maps.
- **Challenge pages** also stopped Last.fm, Sofascore, Revolut and Wealthsimple.
- **TradingView** stayed light on its public market page. Only its dark widget rendered.
- **Signed-in apps** of Linear, Mercury and PostHog. Their product surfaces may differ from their sites.
- **GitHub Dark dimmed** on a live page. It needs a setting, so its values come from the published package.
- **Phones.** Everything was measured at desktop size.
- **The feel.** The directions were computed, not drawn. Ground light is an estimate from tile and map area, without logos or text. Only the prototype can show whether 1 is still bland, whether 3 is calm, and whether 4 glares.
- **Real eyes.** The colour-blind results are a simulation.
