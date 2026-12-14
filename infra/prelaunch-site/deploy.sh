#!/usr/bin/env bash
# Build the static site and deploy only /delete-account and /privacy to answel.com.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$root"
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
node infra/prelaunch-site/stage.mjs
node --test infra/prelaunch-site/allow.test.mjs
corepack pnpm exec wrangler deploy --config infra/prelaunch-site/wrangler.jsonc
