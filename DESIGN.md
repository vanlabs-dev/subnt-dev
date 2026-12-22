# Design rules

Rules from the owner's corrections while prototyping the screener (issue #15). Each rule gives its reason; a reason marked *inferred* was confirmed by the owner, not said by them. The colour values are implemented in `web/src/prototype/screener/tokens.ts`; `npm run check:design` in `web/` enforces Surfaces and Color. Both sit on branch `prototype/screener` until the app lands on main.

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
- **Amber (`#e4ac59`) means a red signal only, never information.** A frequent condition (owner share high, on 32 subnets) is not a red signal.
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
