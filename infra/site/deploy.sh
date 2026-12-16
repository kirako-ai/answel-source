#!/usr/bin/env bash
# Build the static site and publish it on answel.com and www.answel.com.
# answel.com is public since the embargo was lifted (docs/decisions/2026-12-14-levee-embargo.md).
set -euo pipefail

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

# Public identifiers inlined into the browser bundle at build time (apps/site/components/site/support-widget.tsx,
# founder counter). Not secrets. Override from the environment to build against another backend.
export NEXT_PUBLIC_ANSWEL_CONVEX_URL="${NEXT_PUBLIC_ANSWEL_CONVEX_URL:-https://colorless-pigeon-374.convex.cloud}"
export NEXT_PUBLIC_ANSWEL_SUPPORT_WORKSPACE_ID="${NEXT_PUBLIC_ANSWEL_SUPPORT_WORKSPACE_ID:-wh764gfrj7hvf4aysebfqwkh118m0ftq}"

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
