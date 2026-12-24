# Design rules

Rules from the owner's corrections while prototyping the screener (issue #15). Each rule gives its reason; a reason marked *inferred* was confirmed by the owner, not said by them. The colour values are implemented in `web/src/tokens.ts`; `npm run check:design` in `web/` enforces Surfaces and Color. The full prototype palette is on branch `prototype/screener`.

## How design is decided

- **Never apply a stock theme: no editorial serif look, no generic SaaS dark cards.** A new visual direction starts with `emil:ui-research` measuring real products, then `/emil:prototype` variants the owner picks from.
  Why: stock themes "are all telltale signs of AI slop these days".
  <!-- 2026-12-22: "dont just give me the standard claude themed websites like editorial, those are all telltale signs of AI slop these days, the proper design skills I provided should be used." -->

## Layout

- **Every page leads with a visual of movement: the market map, a price chart.** Every list item carries a mini chart, and text only labels it. A full table is one quiet link away, never the front page. Never make paragraphs of statements the main content.
  Why: tables are "TOO data heavy" and text-only pages are "lackluster without much information". The middle ground is "showing chart moving data".
  <!-- 2026-12-22: "This system is not aimed at being another data list like taostats, taoswap, taoflow" / "the first bunch was TOO data heavy and these now feel lackluster without much information ... we need to find the middleground of showing chart moving data." -->

## Color

- **Chrome is neutral gray with no hue. Colour appears only on data.**
  - Map `#111111`, lower half `#141414`.
  - Panels `#191919`; raised (tooltip, sheet) `#222222`.
  - Rules `#2a2a2a` inside panels, `#3a3a3a` on edges and axes.
  - Text `#eeeeee`, `#b4b4b4`, `#808080`.
  - Up `#50b584`, down `#dd7577`, warning `#e4ac59`.
  - Focus `#70b8ff`.
  - Never use a glow, halo, gradient, blur, or drop or text shadow.
  - Write colour values only in the tokens file.
  Why: the earlier palette was "too neon". The page must "look modern and professional without looking like the general SaaS app".
  <!-- 2026-12-22: "I do find the colors overall to be too neon though, I want this to still look modern and professional without looking like the general SaaS app." -->
- **Amber (`#e4ac59`) means a red signal only, never information.** A frequent condition (owner free alpha high on 75 subnets, owner share high on 19) is not a red signal.
  Why (*inferred*): amber stops standing out when it is common.
  <!-- 2026-12-22: "drop owner share from red signals" -->

## Surfaces

- **Corner radius is 0 on panels, tabs, inputs, chips and buttons.** Key caps get 2px. Circles (50%) are only for data marks: logo discs and risk badges.
  Why: rounded corners feel "very old design".
  <!-- 2026-12-22: "I am also not the biggest fan of the rounded corners look, it feels very old design." -->

## Typography

- **Text uses IBM Plex Sans, self-hosted from `@fontsource/ibm-plex-sans`, weights 400, 500 and 600. Never load it from a web font CDN.** Figures use weight 400, with 500 for emphasis, and `font-variant-numeric: tabular-nums lining-nums`.
  Why (*inferred*): the owner approved the research pick for dense figures, and tabular numerals keep columns of figures aligned.
  <!-- 2026-12-22: "yes, add IBM Plex Sans" -->

## Map marks

- **A subnet is marked by its chain logo, clipped to a disc.**
  - The logo sits on a `#2a2a2a` disc with a 1px `#6e6e6e` ring.
  - A subnet with no logo gets a `#222222` disc showing its netuid.
  - Never mark a subnet with a coloured or glowing dot.
  - On the map, logos show only for subnets the rail lists (turning, red signal, 24h change, watchlist) and the 12 largest pools. Every other subnet is a plain 8px disc.
  Why: the owner wants the subnet's logo, not "neon glow dots". The owner picked the notable-logos version. *Inferred*: a logo means "worth a look", and it keeps the crowded Weak quadrant readable.
  <!-- 2026-12-22: "the dots on the map should be the subnet's logos instead of just neon glow dots which I dont like" / "keep notable logos" -->

## Interaction

- **Hovering a rail item flies the map to that subnet at about 1.5x zoom.** The fly can be interrupted, and the map returns when the pointer leaves. Keep this whenever the map or the rail is rebuilt.
  Why: the owner called it "perfect".
  <!-- 2026-12-22: "THe little zoom on I is also perfect I like it." -->

## Responsive layout

- **Up to 1024 px wide, the screener uses the sheet layout: the map fills the width and the rail is a bottom sheet.** Above 1024 the rail sits on the right. A phone gets the phone layout instead (see Phone layout).
  Why (*inferred*): beside a 384 px rail, a tablet's map got about 410 px and its text collided.
  <!-- 2026-12-23: owner picked "Sheet up to 1024" over a narrower rail. -->
- **The network band never runs off the right edge on desktop.** Below 1600 px it drops Last change, which the Changes tab carries. Below 1440 px it also drops Lending term and Long rate, and below 1280 px Gates and Subnets. On the sheet layout it scrolls sideways.
  Why (*inferred*): a cut-off cell reads as broken.
  <!-- 2026-12-23: signed off with the polish pass (issue #27). -->
- **The up-axis picker has its own strip above the map on every width.**
  Why (*inferred*): centred over the map it covered the quadrant names, and phones had no picker at all.
  <!-- 2026-12-23: signed off with the polish pass (issue #27). -->

## Map text

- **Fixed text claims its space first: quadrant names, ticks, the axis title and the map controls. A map label goes beside its mark, then above or below, and is dropped rather than drawn over another subnet's logo.** Quadrant names stay inside the visible map.
  Why (*inferred*): labels over logos and axis titles were the first thing a new viewer saw.
  <!-- 2026-12-23: signed off with the polish pass (issue #27). -->
- **Ticks sit on the map's left and bottom edges, behind the marks. "30d price change →" takes the bottom centre, or "30d longs out →" on that axis.**
  Why (*inferred*): ticks on the axes sat under the dense centre of the cloud.
  <!-- 2026-12-23: signed off with the polish pass (issue #27). -->

## Interaction (focus)

- **Focus moves only when the viewer acts.** A page opened on `/sn/<netuid>` leaves focus alone; opening a subnet by click or key moves focus to Back.
  Why (*inferred*): a focus ring on load looks like a fault.
  <!-- 2026-12-23: signed off with the polish pass (issue #27). -->

## Phone layout

Rules from the phone prototype (issue #30). Eight variants are kept on branch `prototype/phone-variants`; the owner picked G on a real phone.

- **A phone is a coarse pointer at 600 px wide or less, read with `matchMedia`, never the user agent.** A phone in landscape is wider and keeps the sheet layout.
  Why (*inferred*): width plus pointer was the assumption the owner did not overrule; no landscape layout was asked for.
  <!-- 2026-12-23: owner approved closing with variant G; landscape kept on the sheet layout as the default. -->
- **No market map on a phone home screen.** The map stays on wider screens and in the post view.
  Why: on a phone the owner was "unable to see whats going on simply because of the small screen and it being crammed in there".
  <!-- 2026-12-23: rejected map first, tab bar and list first, all led by the map. -->
- **The phone home is one quadrant at a time: a sticky switch of the four quadrants with their counts, over one full-width list. Swiping the list sideways moves to the next quadrant.** The list follows the finger, rubber-bands past the first and last quadrant, and a mostly vertical drag only scrolls.
  Why: a 2x2 grid of all four was "the closest" but "not a great UX": cramped, and it read as a table. "G feels closest, but add swipe between quadrants."
  <!-- 2026-12-23: owner picked G (quadrant tabs, big rows) over swipe cards (F) and a zoomed map (H), then "yes G works". -->
- **A phone row is large: a 17 px name, the move in a square badge, and a 30-day chart across the full screen width with the last 7 days in colour.**
  Why (*inferred*): the row chart is the phone's visual of movement now that the map is gone.
  <!-- 2026-12-23: signed off with variant G. -->
- **A subnet on a phone puts its name, price and chart inside the first 300 px. Each period button carries its own change, and a compact name and price bar slides in once the price scrolls away.**
  Why (*inferred*): a reader arriving from a link on X sees the subnet first (research #29).
  <!-- 2026-12-23: signed off with variant G; the subnet page was shared by every variant. -->
- **Share opens a post view: a clean frame with the title, the pass time and a `subnt.dev` watermark in `#808080`, no controls. The owner screenshots it.** On the home screen it frames the current quadrant on a zoomed map.
  Why (*inferred*): people post screenshots, and a watermark keeps the source when cropped (research #29).
  <!-- 2026-12-23: signed off with variant G. -->
- **Phone inputs are 16 px and phone text 11 px or more.**
  Why (*inferred*): iOS zooms the page into a smaller input, and smaller text is unreadable at arm's length.
  <!-- 2026-12-23: signed off with variant G. -->


## All subnets

Rules from the All subnets prototype (issue #28). The three layouts are kept on branch `prototype/all-subnets-variants`; the owner picked Lens.

- **All subnets shows one column group at a time behind a group switch. The name, the 30-day chart, price and 7d stay in every group.** From 820 px wide the table never scrolls sideways; below 1200 px it uses short headers and a narrower name and chart.
  Why: the owner picked Lens over every column at once (Sheet) and chart rows that open to every figure. *Inferred*: a sideways scroll hides the figures being compared.
  <!-- 2026-12-23: "go with Lens, but pin the headers like Sheet" -->
- **The table header is pinned in two rows, the group name over the column names, and the name column is pinned on the left.**
  Why: the owner asked to "pin the headers like Sheet".
  <!-- 2026-12-23: "go with Lens, but pin the headers like Sheet" -->
- **On a phone, All subnets shows one figure at a time: pick a group, then a figure. The list sorts by that figure and shows it in each row's badge. The group switch and the figure picker stay pinned while the list scrolls.**
  Why (*inferred*): a phone has room for one figure beside a full-width row chart; pinned pickers follow from the pinned-header rule.
  <!-- 2026-12-23: signed off with Lens. -->
- **Owner flags show as one grey tag beside the subnet's name, at every width: the flag's short name, or "Owner ×2" when both apply.** The tag sits before the red-signal words, which are cut first.
  Why (*inferred*): the owner flags are negative but not red signals (issue #26), and a tag cut to "O…" or hidden on a tablet tells the viewer nothing.
  <!-- 2026-12-23: signed off with Lens. -->
- **Every star in the app writes the one watchlist.**
  Why (*inferred*): round 1's table kept its own list, so a star there never showed in the screener's Watchlist.
  <!-- 2026-12-23: signed off with Lens. -->
