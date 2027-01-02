# Design rules

Rules from the owner's corrections while prototyping the screener (issue #15). Each rule gives its reason; a reason marked *inferred* was confirmed by the owner, not said by them. The colour values are implemented in `web/src/tokens.ts`; `npm run check:design` in `web/` enforces Surfaces, Color and the favicon. The full prototype palette is on branch `prototype/screener`.

The rules marked #129 come from branch `prototype/lighter-look`, and the phone rules marked #125 from branch `prototype/phone-first-look` (`/?variant=C`).

## How design is decided

- **Never apply a stock theme: no editorial serif look, no generic SaaS dark cards.** A new visual direction starts with `emil:ui-research` measuring real products, then `/emil:prototype` variants the owner picks from.
  Why: stock themes "are all telltale signs of AI slop these days".
  <!-- 2026-12-22: "dont just give me the standard claude themed websites like editorial, those are all telltale signs of AI slop these days, the proper design skills I provided should be used." -->

## Layout

- **Every page leads with a visual of movement: the market map, a price chart.** Every list item carries a mini chart, and text only labels it. A full table is one quiet link away, never the front page. Never make paragraphs of statements the main content.
  Why: tables are "TOO data heavy" and text-only pages are "lackluster without much information". The middle ground is "showing chart moving data".
  <!-- 2026-12-22: "This system is not aimed at being another data list like taostats, taoswap, taoflow" / "the first bunch was TOO data heavy and these now feel lackluster without much information ... we need to find the middleground of showing chart moving data." -->

## Color

- **Chrome is a true grey with no tint. Colour appears only on data and on the four map quadrants.**
  - Page and floating panels `#262626`, controls `#2f2f2f`, raised (selected row, pressed) `#3a3a3a`.
  - Rules `#3f3f3f` inside panels, `#565656` on edges.
  - Text `#f7f7f7`, `#cfcfcf`, `#a8a8a8`.
  - Up `#86dcb0`, down `#ffa596`, warning `#e4ac59`.
  - Focus `#70b8ff`.
  - Quadrants: Strong `#2d433b`, Weak `#443436`, Turning up `#2d3a3f`, Turning down `#3b3936`.
  - Never fill a surface with the up or down colour.
  - Write colour values only in the tokens file.
  Why: the near-black look was gloomy, and a grey that leans green swallows green ink. The owner rejected "green background with green on it".
  <!-- 2026-12-31: "yes to all the rule changes", issue #129. -->
- **A shadow is only for what floats over the map: the panel, its menus, the breadth card and the map's logos. Never use a glow, halo, gradient, blur or text shadow.**
  Why: the owner likes "how everything there seems to be floating above the map".
  <!-- 2026-12-31: "yes to all the rule changes", issue #129. -->
- **Amber (`#e4ac59`) means a red signal only, never information.** A frequent condition (owner free alpha high on 75 subnets, owner share high on 19) is not a red signal.
  Why (*inferred*): amber stops standing out when it is common.
  <!-- 2026-12-22: "drop owner share from red signals" -->

## Surfaces

- **Corners are 6px on panels, controls, inputs and selected rows.** Circles (50%) are only for data marks: logo discs and risk badges. A post image has square corners.
  Why: "i actually like the subtle 6px rounded corners here". This replaces the square corners of 2026-12-22.
  <!-- 2026-12-31: "yes to all the rule changes", issue #129. -->

## Typography

- **Text uses IBM Plex Sans, self-hosted from `@fontsource/ibm-plex-sans`, weights 400, 500 and 600. Never load it from a web font CDN.** Figures use weight 400, with 500 for emphasis, and `font-variant-numeric: tabular-nums lining-nums`.
  Why (*inferred*): the owner approved the research pick for dense figures, and tabular numerals keep columns of figures aligned.
  <!-- 2026-12-22: "yes, add IBM Plex Sans" -->

## Map marks

- **A subnet is marked by its chain logo, clipped to a disc.**
  - A subnet with no logo gets a `#3f3f3f` disc showing its netuid.
  - Never mark a subnet with a coloured or glowing dot.
  - Logos show only for the changed subnets (also those behind "N more"), the starred subnets and the 12 largest pools. Every other subnet is a plain grey dot, also one with a standing red signal, which keeps its amber ring.
  Why: the owner wants the subnet's logo, not "neon glow dots". *Inferred*: a logo means "changed, yours or large", and it keeps the crowded Weak quadrant readable.
  <!-- 2026-12-22: "the dots on the map should be the subnet's logos instead of just neon glow dots which I dont like" / "keep notable logos" -->
  <!-- 2027-01-01: the owner accepted the new logo set, issue #126. -->
- **A Red signal is an amber ring with no count. A leverage line shows only on the subnet the viewer points at.**
  Why (*inferred*): standing conditions drew more ink than the changes.
  <!-- 2026-12-31: "yes to all the rule changes", issue #129. -->
- **Standing leverage is grey, never amber: the line and the words on the map, and one tag under the reasons of a subnet in Changed.** The tag says "Held up by longs" or "Held down by shorts" with the size of the move, from 5%.
  Why (*inferred*): it is a condition that can last for months, not a Red signal.
  <!-- issue #149. -->

## Interaction

- **Hovering a list item flies the map to that subnet at about 1.5x zoom.** The fly can be interrupted, and the map returns when the pointer leaves. Keep this whenever the map or the list is rebuilt.
  Why: the owner called it "perfect".
  <!-- 2026-12-22: "THe little zoom on I is also perfect I like it." -->

## Responsive layout

- **The map fills the window. One panel floats over its left side with the changed subnets, and the network's figures head that panel.** There is no strip across the top, no right rail and no board of tiles. A Network button opens every network figure in groups, at every width. Above a phone, All subnets and the Subnet view have the same head at their top.
  Why: the owner picked Map floor, then "go with no bar". *Inferred*: the old band dropped figures on narrow screens.
  <!-- 2026-12-31: "yes to all the rule changes", issue #129. -->
- **The picked subnet leads the panel, above the rows: its name, star, 24-hour move, every reason, and one chart of every changed subnet on one scale.** The picked line is in front in the up or down colour, and the others are grey. Hours with no reading leave a break. It stays in view while the list scrolls, except in a low window. The first row is picked on load, a click on a row picks it, and its name opens the subnet.
  Why: the owner likes that "all the lines are showing". *Inferred*: a pick far down the list must show its result.
  <!-- issue #147, from round 4 of issue #129. -->
- **Network news is one line under search, and the viewer's starred subnets come next, above the heading of Changed.** The news line shows the newest entry and opens all of them. Each starred subnet that changed has one short row, and after three of them the group scrolls. With none, one line says so.
  Why (*inferred*): both must be seen first, and neither may push the changed subnets out of view.
  <!-- issue #148. -->
- **Search sits at the top of the panel, always visible. Matches replace the panel's list as the viewer types, and clearing the text brings the changed subnets back.**
  Why (*inferred*): at the bottom it moved when "N more" opened, and could fall below the fold.
  <!-- 2027-01-01: the owner accepted it, issue #126. -->
- **The breadth card floats at the map's right edge: one bar for every four subnets, risers above fallers, largest moves at the outer ends.**
  - The height of a colour is its true share of the market. The length of a bar is how far its subnets moved.
  - It counts every subnet with the picked up figure, also those too new for the map. It ignores zoom.
  - Pointing at a bar dims every other subnet on the map and shows the bar's range, clear of the map's buttons. Pointing at a list row or a mark lights its bar.
  - A move that reads 0.0% is neither up nor down. It is grey, between the two colours, in a bar of its own kind.
  - A last bar of fewer than four subnets is as much shorter, and sits beside the split.
  - With no figure there is no card. Up to 600 px wide there is no room for it.
  Why: bars level with the map's own scale looked like "an even split at 50/50 while thats not the case".
  <!-- 2026-12-31: "this is good", issue #129. -->
- **Up to 1024 px wide, the panel sits below the map and the page scrolls.** A phone gets the phone layout instead (see Phone layout).
  Why (*inferred*): beside the panel, a tablet's map is too narrow and its text collides.
  <!-- 2026-12-31: "yes to all the rule changes", issue #129. -->
- **The page is drawn for about 1680 x 1000. A larger window shows the same page, scaled up as one, to at most 2.4 times. A smaller one is never scaled down.**
  Why: the pages looked "quite different on my 4k screen compared to my smaller laptop screen".
  <!-- 2026-12-31: "yes to all the rule changes", issue #129. -->
- **The up-axis picker floats at the top centre of the map.** Quadrant names keep clear of it. The map's key is behind a Key button, under the zoom buttons.
  Why (*inferred*): its own strip took height from a map that now fills the window.
  <!-- 2026-12-31: "yes to all the rule changes", issue #129. -->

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

- **A phone is a coarse pointer at 600 px wide or less, read with `matchMedia`, never the user agent.** A phone in landscape is wider and keeps the map, with the panel below it.
  Why (*inferred*): width plus pointer was the assumption the owner did not overrule; no landscape layout was asked for.
  <!-- 2026-12-23: owner approved closing with variant G; landscape kept on the wide layout as the default. -->
- **No market map on a phone home screen.** The map stays on wider screens and in the post view.
  Why: on a phone the owner was "unable to see whats going on simply because of the small screen and it being crammed in there".
  <!-- 2026-12-23: rejected map first, tab bar and list first, all led by the map. -->
- **The phone home is one page at a time: a sticky switch of five pages with their counts, over one full-width list. The pages are Changed, Turning up, Strong, Turning down and Weak. Swiping the list sideways moves to the next page.** The phone opens on Changed. The list follows the finger, rubber-bands past the first and last page, and a mostly vertical drag only scrolls.
  Why: a 2x2 grid of all four was "the closest" but "not a great UX": cramped, and it read as a table. "G feels closest, but add swipe between quadrants." Changed joined as the first page with the first look.
  <!-- 2026-12-23: owner picked G (quadrant tabs, big rows) over swipe cards (F) and a zoomed map (H), then "yes G works". -->
  <!-- 2027-01-02: "go with the fifth tab variant", issue #125, over one shared chart with a bottom bar (A) and big rows with the quadrants below (B). -->
- **The Changed page holds the network news line, the starred line, then the changed subnets: the first 6, and "N more" opens the rest.** A row has the logo, the name, each reason in short, the grey leverage tag under them, a 24-hour chart and the 24-hour move. A tap opens the subnet, and Back returns to the same place in the list. With no pass or no lending to compare with and nothing listed, the count is "–", never 0. All subnets and the Rules button come after the rows, also when nothing is listed. On a quadrant page, the up-axis picker, All subnets and Share are above the rows.
  Why (*inferred*): the owner sees all six without a scroll, and the detail is one tap away.
  <!-- 2027-01-02: signed off with the fifth tab, issue #125. -->
- **Search and the Watchlist are two icons in the phone's head, beside Network.** Search opens a full page with one field and covers every subnet. The star opens All subnets with the Watchlist filter, as the starred line does. Network opens every network figure, as on a wide screen, and the TAO price is only there. The head gives the pass's hour and age, and Late. A Spec that is not reviewed has a line under it.
  Why (*inferred*): there is no lists page to hold them, and the head has no room for the price as well.
  <!-- 2027-01-02: signed off with the fifth tab, issue #125. -->
- **A phone row in a quadrant is large: a 17 px name, the move in a square badge, and a 30-day chart across the full screen width with the last 7 days in colour.**
  Why (*inferred*): the row chart is the phone's visual of movement now that the map is gone.
  <!-- 2026-12-23: signed off with variant G. -->
- **A subnet on a phone puts its name, price and chart inside the first 300 px. Each period button carries its own change, and a compact name and price bar slides in once the price scrolls away.**
  Why (*inferred*): a reader arriving from a link on X sees the subnet first (research #29).
  <!-- 2026-12-23: signed off with variant G; the subnet page was shared by every variant. -->
- **Share opens a post view: a clean frame with the title, the pass time and a `subnt.dev` watermark, no controls. The owner screenshots it.** On a phone's quadrant page it frames that quadrant on a zoomed map. The other posts are under Post view.
  Why (*inferred*): people post screenshots, and a watermark keeps the source when cropped (research #29).
  <!-- 2026-12-23: signed off with variant G. -->
- **Phone inputs are 16 px and phone text 11 px or more.**
  Why (*inferred*): iOS zooms the page into a smaller input, and smaller text is unreadable at arm's length.
  <!-- 2026-12-23: signed off with variant G. -->

## Post view

- **A post is a 1200 x 675 frame on the page's grey, the same for up and down.** The move is in white with an arrow in the up or down colour. Beyond that, only lines and small figures take those colours.
  Why: "the post view just doesn't look good with the all green or all red look, it can have some accents".
  <!-- 2026-12-31: "yes to all the rule changes", issue #129. -->
- **One subnet, or all changed subnets on one scale with a name at each line's end.** On one subnet, numbered marks on the line match short notes under it.
  Why: the owner called the first "very good screenshot material" and likes that "all the lines are showing".
  <!-- 2026-12-31: "yes to all the rule changes", issue #129. -->
- **The picked subnet or all of them is chosen under the frame, never in it.** In the post of all, the picked line stays in front. A mark sits only where a signal is known to have started, and a reason with no known start has a note without a number. A mark is amber for a Red signal, else white. The frame is smaller only when the window is. Up to 30 subnets get a name, and past that the post says how many lines have none.
  Why (*inferred*): a guessed place on the line would be a wrong fact in a public image.
  <!-- issue #154. -->
- **Text in a post is about 16 px or more.** A day with many subnets may go smaller in the list of names.
  Why (*inferred*): a phone shows the image at about a third of its size.
  <!-- 2026-12-31: "yes to all the rule changes", issue #129. -->
- **On the phone's Changed page, the post is upright and fills the screen: the count, the shared 24h chart, and every changed subnet with its move.** The names are under the chart, in the order of the line ends, in two columns past 16. The first row of the list is in front, and its name is marked. Every subnet is named, in text of 11 px or more. Share is after the rows, beside the Rules button. It never shows the starred line or a star. With no changed subnet, or no pass to compare with, the page has no Share.
  Why (*inferred*): the 1200 x 675 frame shrinks its text to about 5 px on a phone, and a post must not show a viewer's Watchlist.
  <!-- 2027-01-02: "yes to all three recommendations", issue #134. -->
- **The Subnet view's post takes this look and keeps the picked period, 7d or 90d. The desktop has no post of the whole map.** On a phone it is upright, with the same text sizes.
  Why (*inferred*): most subnets have no change in 24 hours, and the map already fills the desktop window.
  <!-- 2027-01-02: "yes to all five recommendations", issue #134. -->

## Subnet view

- **A link from the first look opens the top of the page. The subnet's reasons sit between the price chart and the Pool chart, in the same words as on the first look.** The block is headed "Why it is in Changed". Below the Pool floor it is headed "Changed in the last 24 hours" and says why the subnet is not in Changed. Its standing signals are further down, under "Turning points and Red signals", each with when it started.
  Why (*inferred*): a jump to the reason would skip the price chart, and a row can have several reasons.
  <!-- 2027-01-02: "yes to all five recommendations", issue #134. -->

## Favicon and link card

- **The favicon is a black square with a red square inside: `#000000`, and `#e5342b` centred at half the width.** It is the one exception to the colour rule, and the red is used nowhere else. `npm run check:design` enforces both colours.
  Why: the owner wants it "simple". The shades and the size are not the owner's words.
  <!-- 2027-01-02: "the favicon should be a black square with a red square inside, simple", issue #134. -->
- **The link preview card is one fixed 1200 x 630 image for every link: the new map with its coloured quadrants and no real figures.** Its marks are at made-up places, and it names no subnet. Its line, "What changed on Bittensor subnets in the last 24 hours", is also the page description.
  Why (*inferred*): sites keep old copies of a card, so a live one could show old changes as current.
  <!-- 2027-01-02: "yes to all five recommendations", issue #134. -->

## All subnets

Rules from the All subnets prototype (issue #28). The three layouts are kept on branch `prototype/all-subnets-variants`; the owner picked Lens.

- **All subnets shows one column group at a time behind a group switch. The name, the 30-day chart, price and 7d stay in every group.** From 820 px wide the table never scrolls sideways; below 1200 px it uses short headers and a narrower name and chart.
  Why: the owner picked Lens over every column at once (Sheet) and chart rows that open to every figure. *Inferred*: a sideways scroll hides the figures being compared.
  <!-- 2026-12-23: "go with Lens, but pin the headers like Sheet" -->
- **All subnets has one filter switch: All, Red signals or Watchlist, each with its count. A filter only hides rows, and it is in the address.** With no data, the count is "–", never 0. On a phone the switch is under the title and scrolls away.
  Why (*inferred*): the standing lists need a home once they leave the front page, and a phone has no height for a third pinned row.
  <!-- issue #144. -->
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
