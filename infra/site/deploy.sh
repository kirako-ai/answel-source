#!/usr/bin/env bash
# Build the static site and publish it on answel.com and www.answel.com.
# This replaces the pre-launch worker. Do not run it before launch day.
set -euo pipefail

if [[ "${ANSWEL_SITE_LAUNCH:-}" != "1" ]]; then
  echo "Refusing to deploy. This command switches answel.com. On launch day, run: ANSWEL_SITE_LAUNCH=1 bash infra/site/deploy.sh" >&2
  exit 1
fi

root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$root"

if grep -q "SITE_PREVIEW" infra/site/wrangler.launch.jsonc; then
  echo "Refusing to deploy: infra/site/wrangler.launch.jsonc must not set SITE_PREVIEW." >&2
  exit 1
fi

# package.json scripts call `pnpm`. Put a shim on PATH when only corepack is available.
if ! command -v pnpm >/dev/null 2>&1; then
  shim="$(mktemp -d)"
  cat >"$shim/pnpm" <<'EOF'
#!/bin/sh
exec corepack pnpm "$@"
EOF
  chmod +x "$shim/pnpm"
  export PATH="$shim:$PATH"
fi

corepack pnpm build:site
node --test infra/site/worker.test.mjs

out="apps/site/out"
require_one() {
  for candidate in "$@"; do
    if [[ -f "$candidate" ]]; then
      return 0
    fi
  done
  echo "Missing static export (tried: $*)" >&2
  exit 1
}
require_one "$out/index.html"
require_one "$out/404.html"
require_one "$out/robots.txt"
require_one "$out/sitemap.xml"
require_one "$out/pricing.html" "$out/pricing/index.html"
require_one "$out/docs.html" "$out/docs/index.html"
require_one "$out/privacy.html" "$out/privacy/index.html"
require_one "$out/terms.html" "$out/terms/index.html"
require_one "$out/subprocessors/feed.xml"

corepack pnpm exec wrangler deploy --config infra/site/wrangler.launch.jsonc
