#!/bin/bash
# Publish the code of the current commit to the public source mirror (#45, AGPL-3.0 section 13).
#
# Usage: scripts/publish-source-mirror.sh <mirror checkout>
#   <mirror checkout>: a git clone of kirako-ai/answel-source (possibly empty).
#
# The mirror gets one commit per published source commit, with no working history, and a tag
# `src-<first 12 characters of the source commit>` that the app and widget "Source code" links
# point to. Internal documents listed in scripts/source-mirror-exclude.txt are left out.
# Pushing is left to the caller.

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MIRROR_DIR="${1:?Usage: $0 <mirror checkout>}"
EXCLUDE_FILE="$ROOT_DIR/scripts/source-mirror-exclude.txt"

SOURCE_SHA="$(git -C "$ROOT_DIR" rev-parse HEAD)"
TAG="src-${SOURCE_SHA:0:12}"

if git -C "$MIRROR_DIR" rev-parse -q --verify "refs/tags/$TAG" >/dev/null; then
  echo "Mirror already has $TAG: nothing to publish."
  exit 0
fi

SNAPSHOT="$(mktemp -d)"
trap 'rm -rf "$SNAPSHOT"' EXIT

# Tracked files only, exactly as committed: nothing ignored or generated locally
git -C "$ROOT_DIR" archive --format=tar HEAD | tar -x -C "$SNAPSHOT"

while IFS= read -r line; do
  path="${line%%#*}"
  path="$(echo "$path" | xargs)"
  [ -z "$path" ] && continue
  case "$path" in
    /* | *..*) echo "ERROR: invalid exclude path: $path" >&2; exit 1 ;;
  esac
  rm -rf "${SNAPSHOT:?}/${path%/}"
done < "$EXCLUDE_FILE"

# The copyright and licence files must reach the mirror
for required in LICENSE README.md; do
  if [ ! -f "$SNAPSHOT/$required" ]; then
    echo "ERROR: $required is missing from the snapshot" >&2
    exit 1
  fi
done

# Replace the mirror's tree by the snapshot, keeping its .git
find "$MIRROR_DIR" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -a "$SNAPSHOT/." "$MIRROR_DIR/"

cd "$MIRROR_DIR"
git checkout -q -B main 2>/dev/null || git checkout -q --orphan main
git add -A
if git diff --cached --quiet && git rev-parse -q --verify HEAD >/dev/null; then
  echo "No change since the last published commit; tagging it as $TAG."
else
  git commit -q -m "Source code at ${SOURCE_SHA:0:12}" \
    -m "Code of answel as deployed by Kirako, published under the GNU AGPL-3.0 (see LICENSE)."
fi
git tag "$TAG"
echo "Published $TAG"
