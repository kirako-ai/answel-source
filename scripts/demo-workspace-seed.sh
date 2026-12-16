#!/usr/bin/env bash
# Fill the product demo workspace "Apple Support" with realistic fictional data (#417).
# Re-runnable: it removes the QA leftovers and its own previous data, then seeds again.
# It writes only into the workspace given below, and only if the owner e-mail matches.
# It never touches members, billing, Stripe or sending domains, and triggers no e-mail,
# push, webhook or AI call.
#
# Usage (from the repository root, signed in to Convex or with CONVEX_DEPLOY_KEY set):
#   scripts/demo-workspace-seed.sh            # preview what will be removed, nothing changes
#   scripts/demo-workspace-seed.sh --apply    # clean and seed on production
# Optional: WORKSPACE_ID and OWNER_EMAIL to target another workspace, and --test to use the
# development deployment instead of production.
set -euo pipefail

WORKSPACE_ID="${WORKSPACE_ID:-wh78fv8ww6dd4r4sae9gtt11y58kp084}"
OWNER_EMAIL="${OWNER_EMAIL:-gauthier+test@kirako.ai}"

APPLY=0
TARGET=(--deployment colorless-pigeon-374)
for arg in "$@"; do
  case "$arg" in
    --apply) APPLY=1 ;;
    --test) TARGET=() ;;
    *) echo "Unknown option: $arg" >&2; exit 1 ;;
  esac
done

ARGS="{\"workspaceId\":\"$WORKSPACE_ID\",\"confirmOwnerEmail\":\"$OWNER_EMAIL\"}"
cd "$(dirname "$0")/../packages/convex"

echo "Workspace $WORKSPACE_ID (owner $OWNER_EMAIL)"
npx convex run "${TARGET[@]}" testData/appleDemo:preview "$ARGS"

if [ "$APPLY" -ne 1 ]; then
  echo "Preview only. Run again with --apply to clean and seed."
  exit 0
fi

npx convex run "${TARGET[@]}" testData/appleDemo:run "$ARGS"
echo "Demo workspace ready."
