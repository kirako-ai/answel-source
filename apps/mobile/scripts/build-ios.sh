#!/usr/bin/env bash
set -euo pipefail

# Build a signed iOS release archive (.xcarchive) and App Store Connect package (.ipa) locally
# using Expo Continuous Native Generation (`npx expo prebuild`) and `xcodebuild` (no EAS, no fastlane).
#
# Required environment variables:
#   APPLE_TEAM_ID                           Apple Developer Team ID (10 characters)
#
# Optional environment variables:
#   EXPO_PUBLIC_ANSWEL_DEFAULT_BACKEND_URL  Convex backend URL (default: production backend)
#   ANSWEL_IOS_BUILD_NUMBER                 Override ios.buildNumber from app.json
#   ANSWEL_IOS_EXPORT_METHOD                ExportOptions method (default: app-store-connect)
#   ANSWEL_BUILD_OUTPUT_DIR                 Output directory (default: apps/mobile/build/ios)

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MOBILE_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "Error: iOS builds require macOS with Xcode." >&2
  exit 1
fi

for cmd in xcodebuild node pnpm; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Error: required command not found: $cmd" >&2
    exit 1
  fi
done

if [[ -z "${APPLE_TEAM_ID:-}" ]]; then
  echo "Error: APPLE_TEAM_ID is required (your 10-character Apple Developer Team ID)." >&2
  exit 1
fi

if [[ ! "$APPLE_TEAM_ID" =~ ^[A-Z0-9]{10}$ ]]; then
  echo "Error: APPLE_TEAM_ID must be 10 uppercase alphanumeric characters." >&2
  exit 1
fi

export EXPO_PUBLIC_ANSWEL_DEFAULT_BACKEND_URL="${EXPO_PUBLIC_ANSWEL_DEFAULT_BACKEND_URL:-https://colorless-pigeon-374.convex.cloud}"
EXPORT_METHOD="${ANSWEL_IOS_EXPORT_METHOD:-app-store-connect}"
OUTPUT_DIR="${ANSWEL_BUILD_OUTPUT_DIR:-${MOBILE_DIR}/build/ios}"

mkdir -p "$OUTPUT_DIR"

EXPORT_OPTIONS_PLIST="$(mktemp "${TMPDIR:-/tmp}/answel-export-options.XXXXXX.plist")"
trap 'rm -f "$EXPORT_OPTIONS_PLIST"' EXIT

cat > "$EXPORT_OPTIONS_PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key>
  <string>${EXPORT_METHOD}</string>
  <key>signingStyle</key>
  <string>automatic</string>
  <key>teamID</key>
  <string>${APPLE_TEAM_ID}</string>
  <key>uploadSymbols</key>
  <true/>
  <key>destination</key>
  <string>export</string>
</dict>
</plist>
EOF

cd "$MOBILE_DIR"

echo "==> Running Expo prebuild for iOS (backend: ${EXPO_PUBLIC_ANSWEL_DEFAULT_BACKEND_URL})"
CI=1 pnpm exec expo prebuild --platform ios --clean

WORKSPACE_PATH="$(find "${MOBILE_DIR}/ios" -maxdepth 1 -name '*.xcworkspace' | head -n 1)"
if [[ -z "$WORKSPACE_PATH" ]]; then
  echo "Error: no .xcworkspace found in ${MOBILE_DIR}/ios after prebuild." >&2
  exit 1
fi

SCHEME="$(basename "$WORKSPACE_PATH" .xcworkspace)"
TIMESTAMP="$(date +%Y%m%d-%H%M%S)"
ARCHIVE_PATH="${OUTPUT_DIR}/${SCHEME}-${TIMESTAMP}.xcarchive"
EXPORT_DIR="${OUTPUT_DIR}/export-${TIMESTAMP}"

# The deployment target comes from Expo (iOS 16.4 since SDK 58): no override, a lower value
# would compile the app below what Expo SDK 58 supports.
XCODEBUILD_EXTRA_ARGS=()
# App Store Connect API key (optional): lets xcodebuild create certificates and profiles
# without an account signed in to Xcode. ASC_KEY_PATH is the .p8 file, outside the repository.
SIGNING_AUTH_ARGS=()
if [[ -n "${ASC_KEY_PATH:-}" ]]; then
  : "${ASC_KEY_ID:?ASC_KEY_ID is required with ASC_KEY_PATH}"
  : "${ASC_ISSUER_ID:?ASC_ISSUER_ID is required with ASC_KEY_PATH}"
  SIGNING_AUTH_ARGS=(-authenticationKeyPath "$ASC_KEY_PATH" -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID")
fi
if [[ -n "${ANSWEL_IOS_BUILD_NUMBER:-}" ]]; then
  XCODEBUILD_EXTRA_ARGS+=("CURRENT_PROJECT_VERSION=${ANSWEL_IOS_BUILD_NUMBER}")
fi

echo "==> Archiving scheme '${SCHEME}' with automatic signing (team ${APPLE_TEAM_ID})"
xcodebuild archive \
  -workspace "$WORKSPACE_PATH" \
  -scheme "$SCHEME" \
  -configuration Release \
  -destination "generic/platform=iOS" \
  -archivePath "$ARCHIVE_PATH" \
  DEVELOPMENT_TEAM="$APPLE_TEAM_ID" \
  CODE_SIGN_STYLE=Automatic \
  -allowProvisioningUpdates \
  ${SIGNING_AUTH_ARGS[@]+"${SIGNING_AUTH_ARGS[@]}"} \
  ${XCODEBUILD_EXTRA_ARGS[@]+"${XCODEBUILD_EXTRA_ARGS[@]}"}

echo "==> Exporting .ipa to ${EXPORT_DIR}"
xcodebuild -exportArchive \
  -archivePath "$ARCHIVE_PATH" \
  -exportPath "$EXPORT_DIR" \
  -exportOptionsPlist "$EXPORT_OPTIONS_PLIST" \
  -allowProvisioningUpdates \
  ${SIGNING_AUTH_ARGS[@]+"${SIGNING_AUTH_ARGS[@]}"}

IPA_PATH="$(find "$EXPORT_DIR" -maxdepth 1 -name '*.ipa' | head -n 1)"

echo ""
echo "iOS release build completed:"
echo "  Archive: ${ARCHIVE_PATH}"
if [[ -n "$IPA_PATH" ]]; then
  echo "  IPA:     ${IPA_PATH}"
fi
echo ""
echo "Next step: upload to App Store Connect using Transporter, Xcode Organizer (open the .xcarchive), or:"
echo "  xcrun altool --upload-app -f \"${IPA_PATH:-${EXPORT_DIR}/${SCHEME}.ipa}\" -t ios --apiKey <KEY_ID> --apiIssuer <ISSUER_ID>"
