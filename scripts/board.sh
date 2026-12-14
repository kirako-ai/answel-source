#!/bin/sh
# Put an issue on the "answel" project board with a given status.
# Usage: scripts/board.sh <issue number> "Idée" | "A faire" | "En cours" | "En attente" | "Pour Gauthier" | "Fait"
set -e

PROJECT_NUMBER=6
PROJECT_ID=PVT_kwDOEtM1F84BuxPF
STATUS_FIELD_ID=PVTSSF_lADOEtM1F84BuxPFzhs0HBE

case "$2" in
  "Idée") OPTION=42387fac ;;
  "A faire") OPTION=f75ad846 ;;
  "En cours") OPTION=47fc9ee4 ;;
  "En attente") OPTION=1655c4d2 ;;
  "Pour Gauthier") OPTION=a53d8fd5 ;;
  "Fait") OPTION=98236657 ;;
  *) echo "Usage: $0 <issue> \"Idée\"|\"A faire\"|\"En cours\"|\"En attente\"|\"Pour Gauthier\"|\"Fait\"" >&2; exit 1 ;;
esac

# If an auto-add workflow adds a new issue at the same moment, read its item instead.
ITEM_ID=$(gh project item-add "$PROJECT_NUMBER" --owner kirako-ai \
  --url "https://github.com/kirako-ai/answel/issues/$1" --format json --jq .id 2>/dev/null) ||
ITEM_ID=$(gh api graphql -f query="{repository(owner:\"kirako-ai\",name:\"answel\"){issue(number:$1){projectItems(first:10){nodes{id project{id}}}}}}" \
  --jq ".data.repository.issue.projectItems.nodes[] | select(.project.id==\"$PROJECT_ID\") | .id")
gh project item-edit --project-id "$PROJECT_ID" --id "$ITEM_ID" \
  --field-id "$STATUS_FIELD_ID" --single-select-option-id "$OPTION" > /dev/null
echo "#$1 -> $2"
