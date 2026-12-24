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
# Radius 0 everywhere, 2px on key caps, 50% only for data-mark circles. Same in JSX (borderRadius).
r=$(grep -rnoE "border(-[a-z]+)*-radius:[[:space:]]*[^;}]+|borderRadius:[[:space:]]*[^,}]+" "$dir" --include='*.css' --include='*.ts' --include='*.tsx' \
  | grep -vE "(border(-[a-z]+)*-radius|borderRadius):[[:space:]]*('?(0|2px|50%)'?)[[:space:]]*$" || true)
if [ -n "$r" ]; then echo "Rounded corners (DESIGN.md › Surfaces: radius 0, 2px keys, 50% marks):"; echo "$r" | sed 's/^/  /'; fail=1; fi
# No glow, blur, shadow or gradient.
report "Glow, blur, shadow or gradient (DESIGN.md › Color):" \
  -e 'box-shadow:[[:space:]]*[^n;]' -e 'backdrop-filter' -e 'blur\(' -e 'drop-shadow\(' -e 'gradient\(' -e '<(radial|linear)Gradient' -e 'text-shadow' -e 'boxShadow' -e 'textShadow' -e 'backdropFilter'
# Colour values only in tokens.ts.
report "Raw colour outside tokens.ts (DESIGN.md › Color):" \
  --exclude=tokens.ts -e '#[0-9a-fA-F]{3}([0-9a-fA-F]{3}([0-9a-fA-F]{2})?)?\b' -e 'rgba?\(' -e 'hsla?\(' -e 'oklch\(' \
  -e '(color|background|border[a-zA-Z-]*|outline|fill|stroke)["'"'"']?[:=][^;,>]*[^a-zA-Z-](white|black|gr[ae]y|silver|red|green|blue|yellow|orange|amber|purple|pink|cyan|gold)\b'
if [ "$fail" = 0 ]; then echo "design check: ok ($dir)"; fi
exit "$fail"
