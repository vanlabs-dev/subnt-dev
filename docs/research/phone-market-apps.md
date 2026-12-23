# How phone market apps show a market at a glance

Research for [issue #29](https://github.com/vanlabs-dev/subnt-dev/issues/29). Feeds [Design the mobile-first screener](https://github.com/vanlabs-dev/subnt-dev/issues/30). Measured 2026-12-23 from New Zealand, so some pages served NZD.

## Answer

Test one direction in #30. On a phone, make the map the first screen at about two thirds of its height or more. Put the time or axis switch in a bar at the bottom, in thumb reach. Open a subnet as a layer over the map, with its chart inside the first 300 px. Make the Watchlist one tab and one star.

- **Quick check.** Every market-map product gives the map most of the first screen: Crypto Bubbles 81%, COIN360 79%, the TradingView heatmap 66%. Today's half sheet leaves our map about 39%. Crypto Bubbles puts its period switch (1H 1D 1W 1M 1Y, plus MC for market cap) in a fixed 60 px bar at the bottom.
- **One asset from a link.** The pages that read best on a phone put the name, a 25 to 32 px price and the chart in the first 300 px (Robinhood, OKX, CoinMarketCap). Binance, TradingView, Coinbase and CoinGecko push the chart down to y 354 to 634 with app banners, buttons and tabs. Crypto Bubbles labels each period button with that period's change, so five numbers read at once. CoinMarketCap slides in a 56 px name-and-price bar once the price scrolls away.
- **A view to post.** No reference puts live data in its X card. Every `og:image` is a fixed brand picture, or at best a per-asset logo card (CoinGecko). People post screenshots instead. CoinMarketCap and Crypto Bubbles watermark their charts, so a cropped screenshot still names its source. TradingView's snapshot copies an image or sends it to X in one step.
- **Watchlist.** It is a top-level place everywhere: the home screen in Apple Stocks, a bottom tab in CoinMarketCap and TradingView. A star sits in the asset header (Coinbase, Crypto Bubbles, CoinMarketCap rows). Apple Stocks rows are 71 pt: name and subtitle, a 66 x 20 pt sparkline, then the price over a 64 x 23 pt change badge.

Most references break `DESIGN.md`: pill radii, brand colour in the chrome, gradient area fills, glowing bubbles, labels under 11 px. The patterns transfer without those. See [Where the references break DESIGN.md](#where-the-references-break-designmd).

## How this was measured

- **Measured**: opened in headless Chrome 159 at 390 x 844 CSS px, device scale 3, touch on, iPhone Safari user agent. A script read sizes, positions, radii, transitions and animations with `getComputedStyle`, `getBoundingClientRect` and `document.getAnimations()`. Cookie banners were removed before reading. Headless Chrome is not Safari: system-font pages fall back to other fonts, and some sites serve bots a check page.
- **Pixels**: measured from App Store screenshot pixels. Only Apple Stocks ships unframed screenshots (1287 x 2796, a 430 pt wide phone at 3x), so only Apple Stocks has pixel values. Points are pixels divided by 3.
- **Screenshot**: seen in an App Store screenshot. Store images are marketing composites, so they show layout and structure only, never sizes.
- **Documented**: the maker's own docs or platform guidelines.
- **Raw HTML**: fetched with the `Twitterbot/1.0` user agent and no JavaScript, as X's card crawler sees the page.

Native apps need an account for most screens, and `emil:ui-research` forbids signing in. Native app behaviour comes from docs and store screenshots only.

## References

| Product | Kind | How opened |
|---|---|---|
| [Crypto Bubbles](https://cryptobubbles.net/) | Market map, bubbles | Measured, including a tap on a bubble |
| [TradingView heatmap](https://www.tradingview.com/heatmap/crypto/), [symbol page](https://www.tradingview.com/symbols/BTCUSD/), app | Market map, asset page, app | Measured; app by screenshot and docs |
| [COIN360](https://coin360.com/) | Market map, treemap | Measured |
| [Finviz map](https://finviz.com/map.ashx) | Market map, treemap | Measured. Not built for phones: the map canvas is 784 px wide and starts at x 224 |
| Apple Stocks | Native phone app | Pixels, documented |
| Robinhood ([BTC](https://robinhood.com/us/en/crypto/BTC/), [AAPL](https://robinhood.com/us/en/stocks/AAPL/)), app | Asset page, app | Measured; app by screenshot and docs |
| Coinbase ([price page](https://www.coinbase.com/price/bitcoin), [Explore](https://www.coinbase.com/explore)), app | Asset page, list, app | Measured; app by screenshot |
| [CoinMarketCap](https://coinmarketcap.com/currencies/bittensor/) | Asset page, list | Measured |
| [CoinGecko](https://www.coingecko.com/en/coins/bittensor) | Asset page | Measured |
| [OKX](https://www.okx.com/price/bitcoin-btc), [Binance](https://www.binance.com/en/price/bitcoin) | Asset page | Measured; OKX app by screenshot |
| [DEX Screener](https://dexscreener.com/) | Token list | Measured. The token pages return 403 to scripts |
| [taostats](https://taostats.io/subnets) | The baseline our readers know | Partly measured: a bot check covered the page |
| Apple Maps with its sheet, via the [HIG Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets) page and [Material 3 bottom sheets](https://m3.material.io/components/bottom-sheets/guidelines) | Outside markets: a map under a sheet, our current phone layout | Documented |
| [vaul](https://github.com/emilkowalski/vaul) drawer | Open-source sheet | Read in source |

## Job 1: quick market check

| Finding | Who does it | How I know | Breaks DESIGN.md? | For us |
|---|---|---|---|---|
| The map fills most of the first screen. Map height visible in the 844 px screen: Crypto Bubbles 683 (y 92 to 775), COIN360 666 (y 178 to the bottom), TradingView 561 (crypto) and 535 (stocks) | Crypto Bubbles, COIN360, TradingView | Measured | No | Do it. Our half detent leaves the map about 326 px (y 92 to 418). Rest the sheet low, not at half |
| The period switch is a fixed bottom bar: 60 px tall at y 784, six buttons of 45 to 50 x 36 px: 1H 1D 1W 1M 1Y MC | Crypto Bubbles | Measured | Buttons under 44 px | Do it for our axis picker. It is the one control used on every visit, and the bottom is in thumb reach |
| A colour scale strip under the map: -13% to +13% in seven steps | TradingView heatmap | Measured, seen | No | Consider it if colour carries a value. Our marks are logos, so position carries the value and the axes are the legend |
| Mark size is the move size, with logo, symbol and % inside each bubble | Crypto Bubbles | Seen | Glow ring around each bubble | Take the reason, not the look: the biggest movers get the most room. Our logo-for-notables rule does the same job |
| Labels go down to 8 and 9.5 px in DOM text, smaller inside the canvas; COIN360 tiles go down to 1 px | Crypto Bubbles, COIN360 | Measured | Below the HIG 11 pt minimum | Do not copy. Hide a label rather than shrink it below 11 px |
| A treemap built for desktop is unusable at 390 px: no phone layout, map clipped to the right | Finviz | Measured | Uses IBM Plex Sans, the only reference that does | The map has to be redrawn for the phone, not scaled |
| HIG: "Avoid using a sheet to help people navigate your app's content." Material: a standard sheet, with no scrim, coexists with the main view, "such as location information over a map" | Apple, Google | Documented | No | Our rail sheet is a standard sheet over a map, which Material allows. It also navigates (tap a row, the map flies), which the HIG warns against. The prototype has to show it still reads as one screen |
| HIG: when marks are too small to target, "consider expanding the hit target to include the entire plot area" | Apple | Documented | No | Apply it to the map. Our plain marks are 8 px discs against a 44 pt target, so a tap picks the nearest mark |
| Apple Stocks has no map. It leads with the watchlist, about 10 rows on a 932 pt screen | Apple Stocks | Pixels | No | A list of mini charts is the fallback quick check. Our rail lists already carry mini charts |

## Job 2: one subnet in depth, often from a link on X

A link from X opens in the phone browser, so the web asset pages are the closest evidence.

| Page | Price size | Chart top (y) | Chart size | What sits above the chart |
|---|---|---|---|---|
| Robinhood BTC | 32 px, 500 | 235 | 342 x 260 | App banner, name, price, change |
| OKX BTC | 32 px, 700 | 236 | 326 x 180 | 48 px bar, 53 px sticky tabs, price |
| Crypto Bubbles LINK (after a tap) | 30 px, 500 | 214 | 377 x 218 | Header with share and star, price, change |
| CoinMarketCap TAO | 25 px, 700 | 289 | 374 x 323 | Tabs, price, "why is it moving" link, period chips |
| Binance BTC | 21.45 px, 600 | 354 | 312 x 360 | 64 px sticky app bar, breadcrumb, tabs, chips |
| TradingView BTCUSD | 24 px, 600 | 434 | 292 x 372 | App banner, 64 px sticky "Get started", tabs, chips |
| Coinbase BTC | 40 px, 400 | 570 | 358 x 300 | Sign-up bar, tabs, a full-width Buy button |
| CoinGecko TAO | 30 px, 700 | 634 | 360 x 284 | Feature banner, ad, tabs, portfolio button, AI note |

All Measured.

| Finding | Who does it | How I know | Breaks DESIGN.md? | For us |
|---|---|---|---|---|
| The chart sits in the first 300 px, right under the name and price | Robinhood, OKX, Crypto Bubbles, CoinMarketCap | Measured | Robinhood's bright brand green line is the brand, not a data colour | Do it. "Every page leads with a visual of movement" already asks for it |
| Each period button shows its own change: 1H -1.3%, 1D 1%, 1W 11.9%, 1M -11.8%, 1Y -38.1% | Crypto Bubbles | Measured, seen | No | Do it. It shows the 7d and 30d moves (our map axes) as numbers on the period switch |
| A compact bar with name, price and change slides in once the header scrolls away: 56 px, `transform` 0.3 s ease-in-out | CoinMarketCap | Measured (before and after a scroll) | No | Do it. The subnet stays named while the reader scrolls |
| The asset opens as a layer over the map, which stays loaded underneath. Slide in by `transform` 400 ms `ease` | Crypto Bubbles | Measured | No | Do it. Back returns to the same map. This is what our `?sn=` full sheet does today |
| The detail opens as a sheet with a grabber. The index strip stays visible above it (sheet top at about 115 pt of 932) | Apple Stocks | Pixels | No | Same idea as above, native |
| Drag on the chart to read a value; two fingers read the change between two points | Apple Stocks | Documented | No | Do it on the subnet chart. HIG: make the whole plot the hit target |
| App banners and sign-up bars take the first 48 to 136 px on a link from X | TradingView, Robinhood, Binance, Coinbase, OKX | Measured | Brand colour in chrome | Skip. A reader from X sees the subnet first |
| Price digits are one span each with `transition: color 0.3s`, next to hidden 9 to 0 digit columns | Robinhood | Measured | No | Points to a rolling or flashing digit on update. Not seen moving, see Couldn't check |

## Job 3: a view to make a post

| Finding | Who does it | How I know | Breaks DESIGN.md? | For us |
|---|---|---|---|---|
| X cards carry no live data. `og:image` is a fixed brand image at 1200 x 630 (TradingView, Crypto Bubbles, taostats), 600 x 315 (COIN360) or 1300 x 740 (Robinhood); CoinMarketCap uses a 200 x 200 logo; Coinbase has `summary_large_image` and no image at all | Coinbase, Robinhood, TradingView, COIN360, Crypto Bubbles, CoinMarketCap, CoinGecko, OKX, taostats | Raw HTML | No | A per-subnet card with the live chart would be unusual. It belongs to [#32](https://github.com/vanlabs-dev/subnt-dev/issues/32), not #30 |
| CoinGecko makes one card per asset: logo, "Track TAO on CoinGecko", 1200 x 630. Still no price | CoinGecko | Raw HTML, seen | Mascot art | Same: a lead for #32 |
| The chart carries a watermark, so a cropped screenshot keeps its source | CoinMarketCap, Crypto Bubbles | Seen in measured screenshots | No | Do it in the map and the subnet chart, in `#808080` |
| Snapshot: a camera button makes an image, then download, copy image, copy link or send to X | TradingView | Documented (web; the article does not cover the app) | No | Do it as one Share action that makes a framed image |
| A share button on the map and on the asset header | COIN360, Crypto Bubbles | Measured, seen | No | Do it in both places |
| Share a symbol: swipe left on a watchlist row, then Share | Apple Stocks | Documented | No | Lower priority. The owner posts from the map or a subnet, not from a list |
| The map itself is the post: the Crypto Bubbles X card is a picture of the bubbles | Crypto Bubbles | Raw HTML, seen | Glow | Make the map frame clean enough to post as is: no ads, no banners, a title and a date |

## Job 4: watchlist

| Finding | Who does it | How I know | Breaks DESIGN.md? | For us |
|---|---|---|---|---|
| The watchlist is a top-level place: the home screen (Apple Stocks), a bottom tab (CoinMarketCap: Markets, Watchlist, Community, Log In, CMC AI, Open App; TradingView: Watchlist first) | Apple Stocks, CoinMarketCap, TradingView | Measured, documented, seen | No | Keep Watchlist as a rail tab and make it reachable in one tap from the map |
| Row: name and subtitle on the left, 66 x 20 pt sparkline, price over a 64 x 23 pt change badge on the right; 71 pt row on a 430 pt screen | Apple Stocks | Pixels | The badge has rounded corners | Do it, square. Matches "every list item carries a mini chart" |
| Row pitch elsewhere: Coinbase Explore 68 px with a sparkline, CoinMarketCap 42 px with no sparkline, DEX Screener 41 px | Coinbase, CoinMarketCap, DEX Screener | Seen in measured screenshots | No | 64 to 72 px when the row has a sparkline |
| Add with a star in the asset header (Coinbase, Crypto Bubbles) or in each row (CoinMarketCap); Robinhood uses + on the detail page | Coinbase, Crypto Bubbles, CoinMarketCap, Robinhood | Measured, documented | No | A star in the subnet header. A star on every row costs a 44 px target per row |
| Remove: swipe left, Remove. Reorder: Edit, then touch and hold and drag. Touch and hold a row for a quick view | Apple Stocks | Documented | No | Swipe to remove is enough for v1; reorder can wait |
| Reorder by touch and hold, drag. Remove from the asset page, not the list | Robinhood | Documented | No | Agrees with the above |

## Type, density, touch and motion

| What | Values | How I know |
|---|---|---|
| Body text | 12 to 16 px on every web page; HIG default 17 pt, minimum 11 pt | Measured, documented |
| Asset price | 21.45 to 40 px; most 25 to 32 px | Measured |
| Apple Stocks row name | About 17 pt from glyph height (cap run 12 pt); subtitle about 13 pt | Pixels, estimated |
| Touch targets in the first screen under 44 px | Coinbase 24 of 29 (cookie banner buttons included), TradingView 24 of 25, Crypto Bubbles 16 of 16, CoinMarketCap 18 of 74; median heights 28 to 48 px | Measured |
| Platform minimum | iOS 44 x 44 pt (28 x 28 minimum); Material 48 x 48 dp | Documented |
| Bottom tab bars | CoinMarketCap 65 px, taostats 67 px, CoinGecko 60 px (Home, Portfolio, Search, Ask, Menu) | Measured |
| State changes | Mostly colour and background at 0.15 to 0.2 s; Crypto Bubbles 0.4 s `ease` | Measured |
| Panels | Crypto Bubbles coin page `transform` 400 ms `ease`; CoinMarketCap compact bar 300 ms ease-in-out; vaul sheet 500 ms `cubic-bezier(0.32, 0.72, 0, 1)`, velocity threshold 0.4, close at 25% | Measured, read in source |
| Sheets | HIG: medium detent is about half, large is full; swipe down to dismiss; "Avoid using a sheet to help people navigate your app's content". Material: a standard sheet coexists with a map; a modal sheet starts at 50% at most; full width up to 640 dp | Documented |
| Looping decoration | Crypto Bubbles: sheen 5.5 s, gift wiggle 3.6 s; CoinGecko and taostats pulse 2 s | Measured |

## Where the references break DESIGN.md

- **Radius.** Coinbase pills at 40 px and 100000 px, CoinGecko 9999 px, taostats 9999 px, OKX 999 px. Robinhood uses 4 px on most elements and 44 px on two pills. Apple Stocks rounds its change badge. Ours stay at 0.
- **Colour in the chrome.** Coinbase blue buttons, Binance yellow, Robinhood's green brand line and Get button, CoinMarketCap's purple AI buttons. Ours stay grey.
- **Gradients.** TradingView and Binance fill the area under the price line with a gradient. CoinMarketCap fills green above the open and red below it, faded. Draw the line only, or a flat fill.
- **Glow.** Crypto Bubbles rings each bubble with a glow. Not ours.
- **Type.** No reference uses IBM Plex Sans on a phone page except Finviz, which has no phone layout. Several go below 11 px (Crypto Bubbles 8 px, CoinMarketCap 9 to 10 px, COIN360 canvas labels). Ours stays at or above 11 px.
- **Decorative motion.** Sheen, wiggle and pulse loops serve ads, not data. Not ours.

## Skip

- Treemaps (TradingView, COIN360, Finviz). They answer "who is biggest". Our map answers "who is turning" with two time windows, and position does that better than area.
- Bubble size by move (Crypto Bubbles). It only shows one window, and our map already spends both axes on time.
- App-download banners and sign-up bars on the page a link opens. They are why four of eight asset pages push the chart below y 300.
- "Ask AI" and "why is it moving" panels (CoinMarketCap, CoinGecko). Text, not movement; `DESIGN.md` says text only labels.
- vaul as a dependency. Its README says the repo is unmaintained. Its values are still a good start for our own sheet.

## Couldn't check

- Native app sizes, motion and gestures for Robinhood, Coinbase, Binance, OKX and TradingView. They need a login, and their store screenshots are framed composites.
- Robinhood chart scrubbing on the web. A drag across the chart was inconclusive: the header price moved by about $3, which may have been a live tick. The hidden digit columns were not seen moving.
- X cards for Binance and Finviz (no card tags in the raw HTML) and DEX Screener (403).
- Whether TradingView's snapshot exists in its phone app. The [support article](https://www.tradingview.com/support/solutions/43000482537-how-to-share-a-snapshot/) covers the web only.
- Whether the Apple Stocks change badge cycles between change, percent and market cap on tap. The iPad guide documents a "Watchlist Shows" menu; the iPhone guide does not.
- taostats subnet pages. A bot check covered the page, so only its bottom tab bar (67 px: Home, Subnets, Validators, Pro, More) and text sizes were read.
- DEX Screener token pages, the usual link target for tokens on X. They return 403 to scripts.
- Crypto Bubbles physics (canvas), and whether it supports pinch zoom.

## Patterns worth prototyping

1. **Map-first home with a low sheet** (quick check). The map takes at least two thirds of 844 px. The prototype already has the detent: at `PEEK = 150` the map runs from y 92 to 690, 598 px or 71%. Default to peek, not half.
2. **Axis or period bar at the bottom** (quick check). A fixed bar, at least 44 px tall, in thumb reach. Each button shows its own value when a subnet is selected.
3. **Subnet as a layer over the map** (one subnet). `?sn=` opens it straight away. Name, price and chart sit in the first 300 px. A compact name-and-price bar slides in on scroll. Drag on the chart to read values.
4. **A frame made to post** (make a post). One Share action makes a framed image of the map or the subnet chart: title, date, `subnt.dev` watermark in `#808080`, no chrome. The live X card goes to #32.
5. **Watchlist one tap away** (watchlist). A star in the subnet header. A Watchlist tab with 64 to 72 px rows: logo, name, sparkline, then the price over a square change badge. Swipe left to remove.

## Sources

- Apple: [HIG Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets), [HIG Charts](https://developer.apple.com/design/human-interface-guidelines/charts), [HIG Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility), [HIG Typography](https://developer.apple.com/design/human-interface-guidelines/typography), [Check stocks on iPhone](https://support.apple.com/guide/iphone/check-stocks-iph1ac0b1bc/ios), [Stocks on the App Store](https://apps.apple.com/us/app/stocks/id1069512882).
- Google: [Material 3 bottom sheets, guidelines](https://m3.material.io/components/bottom-sheets/guidelines) and [specs](https://m3.material.io/components/bottom-sheets/specs), [Material 3 target sizes](https://m3.material.io/foundations/designing/structure).
- Makers: [Robinhood watchlists](https://robinhood.com/us/en/support/articles/lists/), [TradingView snapshots](https://www.tradingview.com/support/solutions/43000482537-how-to-share-a-snapshot/), [vaul constants](https://github.com/emilkowalski/vaul/blob/main/src/constants.ts).
- App Store listings: [Robinhood](https://apps.apple.com/us/app/robinhood/id938003185), [Coinbase](https://apps.apple.com/us/app/coinbase/id886427730), [TradingView](https://apps.apple.com/us/app/tradingview/id1205990992), [OKX](https://apps.apple.com/us/app/okx/id1327268470). The Binance listing did not load.
- Measured pages: the links in [References](#references).
