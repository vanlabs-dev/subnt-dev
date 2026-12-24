#!/usr/bin/env bash
# Enforce DESIGN.md › Surfaces and Color: square corners, no glow, colours only in tokens.ts.
# Usage: scripts/check-design.sh [dir]   (default src). Exit 1 on any hit.
set -euo pipefail
cd "$(dirname "$0")/.."
dir="${1:-src}"
fail=0
report() { # $1 = rule, rest = grep args
  local rule="$1"; shift
  local hits
  hits=$(grep -rnE --include='*.css' --include='*.ts' --include='*.tsx' "$@" "$dir" || true)
  if [ -n "$hits" ]; then echo "$rule"; echo "$hits" | sed 's/^/  /'; fail=1; fi
}
# Radius 0 everywhere, 2px on key caps, 50% only for data-mark circles. Same in JSX and SVG.
r=$(grep -rnoE "border(-[a-z]+)*-radius:[[:space:]]*[^;}]+|border[A-Za-z]*Radius:[[:space:]]*[^,}]+|<rect[^>]* r[xy]=[^ />]+" "$dir" --include='*.css' --include='*.ts' --include='*.tsx' \
  | grep -vE "(-radius|Radius):[[:space:]]*('?(0|2px|50%)'?)[[:space:]]*$" || true)
if [ -n "$r" ]; then echo "Rounded corners (DESIGN.md › Surfaces: radius 0, 2px keys, 50% marks):"; echo "$r" | sed 's/^/  /'; fail=1; fi
# No glow, blur, shadow or gradient.
report "Glow, blur, shadow or gradient (DESIGN.md › Color):" \
  -e 'box-shadow:[[:space:]]*[^n;]' -e 'backdrop-filter' -e 'blur\(' -e 'drop-shadow\(' -e 'gradient\(' -e '<(radial|linear)Gradient' -e 'text-shadow' \
  -e 'boxShadow' -e 'textShadow' -e 'backdropFilter' -e 'feGaussianBlur' -e 'feDropShadow'
# Colour values only in tokens.ts: hex, colour functions, and the CSS colour names after a colour property.
names='aliceblue|antiquewhite|aqua|aquamarine|azure|beige|bisque|black|blanchedalmond|blue|blueviolet|brown|burlywood|cadetblue|chartreuse|chocolate|coral|cornflowerblue|cornsilk|crimson|cyan|(dark|light|medium|pale|deep|hot|dim|slate|royal|steel|sky|midnight|powder|dodger|forest|lawn|lime|sea|spring|olive|yellow|indian|rosy|saddle|sandy|navajo|floral|ghost)[a-z]*(blue|cyan|goldenrod|gr[ae]y|green|khaki|magenta|olivegreen|orange|orchid|red|salmon|seagreen|turquoise|violet|violetred|pink|coral|yellow|brown|white|aquamarine|purple)|firebrick|fuchsia|gainsboro|gold|goldenrod|gr[ae]y|green|greenyellow|honeydew|indigo|ivory|khaki|lavender|lavenderblush|lemonchiffon|lime|linen|magenta|maroon|mintcream|mistyrose|moccasin|navy|oldlace|olive|olivedrab|orange|orangered|orchid|papayawhip|peachpuff|peru|pink|plum|purple|rebeccapurple|red|salmon|seashell|sienna|silver|skyblue|snow|tan|teal|thistle|tomato|turquoise|violet|wheat|white|whitesmoke|yellow'
report "Raw colour outside tokens.ts (DESIGN.md › Color):" \
  --exclude=tokens.ts -e '#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b' \
  -e '\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(' \
  -e "([cC]olor|background|border[a-zA-Z-]*|outline|fill|stroke)[\"']?[:=]([^;,>]*[^a-zA-Z;,>-])?($names)([^a-zA-Z(-]|\$)"
if [ "$fail" = 0 ]; then echo "design check: ok ($dir)"; fi
exit "$fail"
