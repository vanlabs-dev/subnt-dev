#!/usr/bin/env bash
# Enforce DESIGN.md › Surfaces and Color: 6px corners, a shadow only over the map, no glow, colours only in tokens.ts
# and the favicon.
# Usage: scripts/check-design.sh [path...]   (default src, public and index.html). Exit 1 on any hit.
set -euo pipefail
cd "$(dirname "$0")/.."
[ $# -gt 0 ] || set -- src public index.html
paths=("$@")
fail=0
report() { # $1 = rule, rest = grep args
  local rule="$1"; shift
  local hits
  hits=$(grep -rnE --include='*.css' --include='*.ts' --include='*.tsx' --include='*.svg' --include='*.html' "$@" "${paths[@]}" || true)
  if [ -n "$hits" ]; then echo "$rule"; echo "$hits" | sed 's/^/  /'; fail=1; fi
}
# 6px, 0 for a square post image, 50% only for data-mark circles. Same in JSX and SVG.
r=$(grep -rnoE "border(-[a-z]+)*-radius:[[:space:]]*[^;}]+|border[A-Za-z]*Radius:[[:space:]]*[^,}]+|<rect[^>]* r[xy]=[^ />]+" "${paths[@]}" --include='*.css' --include='*.ts' --include='*.tsx' \
  | grep -vE "(-radius|Radius):[[:space:]]*'?((0|6px)([[:space:]]+(0|6px))*|50%)'?[[:space:]]*$" || true)
if [ -n "$r" ]; then echo "Wrong corner (DESIGN.md › Surfaces: 6px, 0 for a post image, 50% for marks):"; echo "$r" | sed 's/^/  /'; fail=1; fi
# No glow, blur or gradient, also not in a shadow token.
report "Glow, blur, gradient or text shadow (DESIGN.md › Color):" \
  -e 'backdrop-filter' -e 'blur\(' -e 'gradient\(' -e '<(radial|linear)Gradient' -e 'text-shadow' \
  -e 'textShadow' -e 'backdropFilter' -e 'feGaussianBlur' -e 'feDropShadow' -e "cast'?: '(.*, )?0 0 [1-9]"
# A shadow is one of the two tokens, on a selector that floats over the map. Add a new one to the list.
floats='.panel|.menu|.breadth|.map .face'
s=$(find "${paths[@]}" \( -name '*.css' -o -name '*.ts' -o -name '*.tsx' \) -print0 | sort -z | xargs -0 awk -v floats="$floats" '
  function floating(list,   parts, n, i, name) {
    n = split(list, parts, ",")
    for (i = 1; i <= n; i++) {
      name = parts[i]
      gsub(/^[ \t]+|[ \t]+$/, "", name)
      if (name != "" && index("|" floats "|", "|" name "|") == 0) return 0
    }
    return n > 0
  }
  FNR == 1 { selector = ""; open = 0 }
  # A selector may run over several lines, each but the last with a comma at its end.
  /,[ \t]*$/ && !/:/ { selector = open ? selector $0 : $0; open = 1 }
  /[{]/ { head = $0; sub(/[{].*/, "", head); selector = open ? selector head : head; open = 0 }
  /box-shadow|boxShadow|drop-shadow|--(logo-)?cast[ \t]*:/ {
    if (/(box-shadow:[ \t]*var\(--cast\)|filter:[ \t]*drop-shadow\(var\(--logo-cast\)\))[ \t]*;/ && floating(selector)) next
    if (/box-shadow:[ \t]*none[ \t]*;/) next
    print FILENAME ":" FNR ":" $0
  }')
if [ -n "$s" ]; then echo "Shadow on something that does not float over the map (DESIGN.md › Color):"; echo "$s" | sed 's/^/  /'; fail=1; fi
report "Surface filled with the up or down colour (DESIGN.md › Color):" \
  -e "background(-color|Color)?[\"']?:[^;,]*var\(--(up|down)\)"
# Colour values only in tokens.ts and the favicon: hex, colour functions, and the CSS colour names after a colour property.
names='aliceblue|antiquewhite|aqua|aquamarine|azure|beige|bisque|black|blanchedalmond|blue|blueviolet|brown|burlywood|cadetblue|chartreuse|chocolate|coral|cornflowerblue|cornsilk|crimson|cyan|(dark|light|medium|pale|deep|hot|dim|slate|royal|steel|sky|midnight|powder|dodger|forest|lawn|lime|sea|spring|olive|yellow|indian|rosy|saddle|sandy|navajo|floral|ghost)[a-z]*(blue|cyan|goldenrod|gr[ae]y|green|khaki|magenta|olivegreen|orange|orchid|red|salmon|seagreen|turquoise|violet|violetred|pink|coral|yellow|brown|white|aquamarine|purple)|firebrick|fuchsia|gainsboro|gold|goldenrod|gr[ae]y|green|greenyellow|honeydew|indigo|ivory|khaki|lavender|lavenderblush|lemonchiffon|lime|linen|magenta|maroon|mintcream|mistyrose|moccasin|navy|oldlace|olive|olivedrab|orange|orangered|orchid|papayawhip|peachpuff|peru|pink|plum|purple|rebeccapurple|red|salmon|seashell|sienna|silver|skyblue|snow|tan|teal|thistle|tomato|turquoise|violet|wheat|white|whitesmoke|yellow'
raw=(-e '#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b'
  -e '\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\('
  -e "([cC]olor|background|border[a-zA-Z-]*|outline|fill|stroke)[\"']?[:=]([^;,>]*[^a-zA-Z;,>-])?($names)([^a-zA-Z(-]|\$)")
report "Raw colour outside tokens.ts (DESIGN.md › Color):" --exclude=tokens.ts --exclude=favicon.svg "${raw[@]}"
# The favicon has its own black and red, and the red is nowhere else, also not in the tokens.
f=$(grep -rnoE --include=favicon.svg "${raw[@]}" "${paths[@]}" | grep -viE ':#(000000|e5342b)$' || true)
f+=$(grep -rniE --include=tokens.ts '#e5342b' "${paths[@]}" || true)
if [ -n "$f" ]; then echo "Wrong colour in the favicon, or its red elsewhere (DESIGN.md › Favicon and link card):"; echo "$f" | sed 's/^/  /'; fail=1; fi
if [ "$fail" = 0 ]; then echo "design check: ok (${paths[*]})"; fi
exit "$fail"
