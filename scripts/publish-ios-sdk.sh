#!/bin/bash
# Copy the iOS SDK (packages/ios-sdk) of the current commit into a checkout of the public
# repository kirako-ai/answel-ios, commit it and tag it with the SDK version (#38).
#
# Usage: scripts/publish-ios-sdk.sh <answel-ios checkout> <version>
#
# The public repository has Package.swift at its root, which Swift Package Manager needs, and the
# SDK's LICENSE (AGPL-3.0). Pushing is left to the caller.

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET_DIR="${1:?Usage: $0 <answel-ios checkout> <version>}"
VERSION="${2:?Usage: $0 <answel-ios checkout> <version>}"

if ! [[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "ERROR: version must be X.Y.Z, got $VERSION" >&2
  exit 1
fi

if git -C "$TARGET_DIR" rev-parse -q --verify "refs/tags/$VERSION" >/dev/null; then
  echo "ERROR: $VERSION is already published. Change Answel.sdkVersion and the podspec version." >&2
  exit 1
fi

SOURCE_SHA="$(git -C "$ROOT_DIR" rev-parse HEAD)"
SNAPSHOT="$(mktemp -d)"
trap 'rm -rf "$SNAPSHOT"' EXIT

# Tracked files only, exactly as committed
git -C "$ROOT_DIR" archive --format=tar "HEAD:packages/ios-sdk" | tar -x -C "$SNAPSHOT"

for required in Package.swift LICENSE README.md AnswelSDK.podspec; do
  if [ ! -f "$SNAPSHOT/$required" ]; then
    echo "ERROR: $required is missing from packages/ios-sdk" >&2
    exit 1
  fi
done

find "$TARGET_DIR" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -a "$SNAPSHOT/." "$TARGET_DIR/"

cd "$TARGET_DIR"
git checkout -q -B main 2>/dev/null || git checkout -q --orphan main
git add -A
git commit -q --allow-empty -m "answel iOS SDK $VERSION" -m "Source: kirako-ai/answel-source, commit ${SOURCE_SHA:0:12}."
git tag "$VERSION"
echo "Committed and tagged $VERSION in $TARGET_DIR"
