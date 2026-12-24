#!/usr/bin/env bash
# Compare the page with the approved screenshots, in the Playwright image of the locked version.
# Usage: scripts/screens.sh [playwright test arguments]
set -euo pipefail
cd "$(dirname "$0")/.."
version=$(node -p "require('./package-lock.json').packages['node_modules/@playwright/test'].version")
exec docker run --rm --init --ipc=host --user "$(id -u):$(id -g)" --env HOME=/tmp \
  --volume "$(git rev-parse --show-toplevel):/repo" --workdir /repo/web \
  "mcr.microsoft.com/playwright:v$version-noble" npx playwright test "$@"
