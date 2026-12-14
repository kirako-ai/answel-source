#!/usr/bin/env bash
# Create or refresh the App Store / Google Play review demo account on production (#36).
# Plan and console texts: docs/mobile-store-listings.md. Run by Gauthier from the repository
# root, signed in to Convex (or with the production deploy key in CONVEX_DEPLOY_KEY).
# The access code stays in the macOS keychain and is never printed.
set -euo pipefail

EMAIL="${1:-review@answel.com}"
SERVICE="answel-review-demo-code"

if ! CODE="$(security find-generic-password -s "$SERVICE" -w 2>/dev/null)"; then
  CODE="$(openssl rand -hex 12)"
  security add-generic-password -s "$SERVICE" -a "$EMAIL" -w "$CODE"
  echo "New access code stored in the macOS keychain (service $SERVICE)."
fi

cd "$(dirname "$0")/../packages/convex"
printf %s "$EMAIL" | npx convex env set --prod REVIEW_DEMO_EMAIL
printf %s "$CODE" | npx convex env set --prod REVIEW_DEMO_CODE
npx convex run --prod reviewDemo:setup

echo "Demo account ready: $EMAIL"
echo "Access code: security find-generic-password -s $SERVICE -w"
