#!/usr/bin/env bash
set -euo pipefail

# Build a signed Android App Bundle (.aab) locally using Expo Continuous Native Generation
# (`npx expo prebuild`) and `./gradlew app:bundleRelease` (no EAS, no fastlane).
#
# Required environment variables:
#   ANSWEL_UPLOAD_STORE_FILE                Path to the local upload keystore (.keystore / .jks), outside the repo
#   ANSWEL_GOOGLE_SERVICES_JSON             Path to the local Firebase google-services.json, outside the repo
#                                           (set ANSWEL_ALLOW_MISSING_GOOGLE_SERVICES=1 only for a dry build without push)
#
# Signing credentials (env vars or macOS Keychain):
#   ANSWEL_UPLOAD_KEY_ALIAS                 Key alias in the keystore (default: answel-upload)
#   ANSWEL_UPLOAD_STORE_PASSWORD            Keystore password; if unset on macOS, read from Keychain service
#                                           ANSWEL_KEYCHAIN_STORE_PASSWORD_SERVICE (default: answel-android-upload-store-password)
#   ANSWEL_UPLOAD_KEY_PASSWORD              Key password; if unset on macOS, read from Keychain service
#                                           ANSWEL_KEYCHAIN_KEY_PASSWORD_SERVICE (default: answel-android-upload-key-password)
#                                           and falls back to ANSWEL_UPLOAD_STORE_PASSWORD (PKCS12 keystores)
#
# Optional environment variables:
#   EXPO_PUBLIC_ANSWEL_DEFAULT_BACKEND_URL  Convex backend URL (default: production backend)
#   ANSWEL_ANDROID_VERSION_CODE             Override android.versionCode from app.json (positive integer)
#   ANSWEL_BUILD_OUTPUT_DIR                 Output directory (default: apps/mobile/build/android)

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MOBILE_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
REPO_ROOT="$(cd "${MOBILE_DIR}/../.." && pwd)"

resolve_abs_path() {
  node -e 'console.log(require("node:path").resolve(process.argv[1]))' "$1"
}

assert_outside_repo() {
  local label="$1"
  local file_path="$2"
  case "$file_path" in
    "${REPO_ROOT}"/*)
      echo "Error: ${label} must live outside the git repository (${file_path})." >&2
      exit 1
      ;;
  esac
}

for cmd in java node pnpm; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Error: required command not found: $cmd" >&2
    exit 1
  fi
done

if [[ -z "${ANDROID_HOME:-}" && -z "${ANDROID_SDK_ROOT:-}" ]]; then
  if [[ -d "${HOME}/Library/Android/sdk" ]]; then
    export ANDROID_HOME="${HOME}/Library/Android/sdk"
  else
    echo "Error: ANDROID_HOME (or ANDROID_SDK_ROOT) is not set and ~/Library/Android/sdk does not exist." >&2
    exit 1
  fi
fi

if [[ -z "${ANSWEL_UPLOAD_STORE_FILE:-}" ]]; then
  echo "Error: ANSWEL_UPLOAD_STORE_FILE is required (path to your upload keystore outside the repo)." >&2
  exit 1
fi

UPLOAD_STORE_ABS="$(resolve_abs_path "$ANSWEL_UPLOAD_STORE_FILE")"
if [[ ! -f "$UPLOAD_STORE_ABS" ]]; then
  echo "Error: upload keystore not found: ${UPLOAD_STORE_ABS}" >&2
  exit 1
fi
assert_outside_repo "ANSWEL_UPLOAD_STORE_FILE" "$UPLOAD_STORE_ABS"

if [[ -n "${ANSWEL_GOOGLE_SERVICES_JSON:-}" ]]; then
  GOOGLE_SERVICES_ABS="$(resolve_abs_path "$ANSWEL_GOOGLE_SERVICES_JSON")"
  if [[ ! -f "$GOOGLE_SERVICES_ABS" ]]; then
    echo "Error: google-services.json not found: ${GOOGLE_SERVICES_ABS}" >&2
    exit 1
  fi
  assert_outside_repo "ANSWEL_GOOGLE_SERVICES_JSON" "$GOOGLE_SERVICES_ABS"
  export ANSWEL_GOOGLE_SERVICES_JSON="$GOOGLE_SERVICES_ABS"
elif [[ "${ANSWEL_ALLOW_MISSING_GOOGLE_SERVICES:-0}" != "1" ]]; then
  echo "Error: ANSWEL_GOOGLE_SERVICES_JSON is required for release builds (Android FCM push)." >&2
  echo "Set ANSWEL_ALLOW_MISSING_GOOGLE_SERVICES=1 only if you explicitly want a test build without push." >&2
  exit 1
fi

STORE_PW_SERVICE="${ANSWEL_KEYCHAIN_STORE_PASSWORD_SERVICE:-answel-android-upload-store-password}"
KEY_PW_SERVICE="${ANSWEL_KEYCHAIN_KEY_PASSWORD_SERVICE:-answel-android-upload-key-password}"

if [[ -z "${ANSWEL_UPLOAD_STORE_PASSWORD:-}" ]]; then
  if [[ "$(uname -s)" == "Darwin" ]] && command -v security >/dev/null 2>&1; then
    ANSWEL_UPLOAD_STORE_PASSWORD="$(security find-generic-password -s "$STORE_PW_SERVICE" -w 2>/dev/null || true)"
  fi
fi

if [[ -z "${ANSWEL_UPLOAD_STORE_PASSWORD:-}" ]]; then
  echo "Error: ANSWEL_UPLOAD_STORE_PASSWORD is not set and Keychain service '${STORE_PW_SERVICE}' was not found." >&2
  exit 1
fi

if [[ -z "${ANSWEL_UPLOAD_KEY_PASSWORD:-}" ]]; then
  if [[ "$(uname -s)" == "Darwin" ]] && command -v security >/dev/null 2>&1; then
    ANSWEL_UPLOAD_KEY_PASSWORD="$(security find-generic-password -s "$KEY_PW_SERVICE" -w 2>/dev/null || true)"
  fi
  ANSWEL_UPLOAD_KEY_PASSWORD="${ANSWEL_UPLOAD_KEY_PASSWORD:-$ANSWEL_UPLOAD_STORE_PASSWORD}"
fi

export ANSWEL_UPLOAD_STORE_FILE="$UPLOAD_STORE_ABS"
export ANSWEL_UPLOAD_KEY_ALIAS="${ANSWEL_UPLOAD_KEY_ALIAS:-answel-upload}"
export ANSWEL_UPLOAD_STORE_PASSWORD
export ANSWEL_UPLOAD_KEY_PASSWORD
export EXPO_PUBLIC_ANSWEL_DEFAULT_BACKEND_URL="${EXPO_PUBLIC_ANSWEL_DEFAULT_BACKEND_URL:-https://colorless-pigeon-374.convex.cloud}"

OUTPUT_DIR="${ANSWEL_BUILD_OUTPUT_DIR:-${MOBILE_DIR}/build/android}"
mkdir -p "$OUTPUT_DIR"

cd "$MOBILE_DIR"

echo "==> Running Expo prebuild for Android (backend: ${EXPO_PUBLIC_ANSWEL_DEFAULT_BACKEND_URL})"
CI=1 pnpm exec expo prebuild --platform android --clean

echo "==> Building signed Android App Bundle (.aab) with Gradle"
(
  cd "${MOBILE_DIR}/android"
  ./gradlew app:bundleRelease
)

BUILT_AAB="${MOBILE_DIR}/android/app/build/outputs/bundle/release/app-release.aab"
if [[ ! -f "$BUILT_AAB" ]]; then
  echo "Error: expected AAB not found at ${BUILT_AAB}" >&2
  exit 1
fi

TIMESTAMP="$(date +%Y%m%d-%H%M%S)"
FINAL_AAB="${OUTPUT_DIR}/answel-release-${TIMESTAMP}.aab"
cp "$BUILT_AAB" "$FINAL_AAB"

echo ""
echo "Android release build completed:"
echo "  AAB: ${FINAL_AAB}"
echo ""
echo "Next step: upload ${FINAL_AAB} in Google Play Console (Internal testing track first)."
