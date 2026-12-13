#!/usr/bin/env bash
# Runs the browser tests in the official Playwright container image that matches the installed
# @playwright/test version. Use it where the host cannot start a browser: Playwright's WebKit
# needs Ubuntu or Debian system libraries, which CI's ubuntu-24.04 has and Oracle Linux, RHEL
# and similar hosts do not.
#
#   scripts/dev/e2e-container.sh --project=mobile-webkit
#   scripts/dev/e2e-container.sh tests/e2e/quarantine --project=mobile-webkit --workers=4
#
# Every argument goes to `playwright test`. Run `npm ci` and `npm run build` first, as for
# `npm run test:e2e`. The checkout is mounted at its own path and the container runs as the
# calling user, so reports and traces land where they usually do, with the usual owner. The mock
# server and the preview server start inside the container: no host port is published, and
# several runs can use the default ports at once. CI, SKIP_A11Y, MOCK_PORT, PREVIEW_PORT and
# PREVIEW_OUT_DIR are passed through when set. PLAYWRIGHT_IMAGE selects another image.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
version="$(node -p 'require(process.argv[1]).version' "$root/node_modules/@playwright/test/package.json")"
image="${PLAYWRIGHT_IMAGE:-mcr.microsoft.com/playwright:v${version}-noble}"

if [[ -z "${PREVIEW_OUT_DIR:-}" && ! -f "$root/dist/index.html" ]]; then
  echo "dist/ is missing. Run npm run build first." >&2
  exit 1
fi

exec docker run --rm --init \
  --user "$(id -u):$(id -g)" \
  -e HOME=/tmp/playwright-home \
  -e CI -e SKIP_A11Y -e MOCK_PORT -e PREVIEW_PORT -e PREVIEW_OUT_DIR \
  -v "$root:$root" -w "$root" \
  "$image" npx playwright test "$@"
