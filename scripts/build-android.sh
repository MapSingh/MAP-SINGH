#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BUILD_DIR="$ROOT_DIR/twa-build"
KEYSTORE_PATH="$ROOT_DIR/android.keystore"

echo "MapSingh Android Builder (Bubblewrap TWA)"
echo "-----------------------------------------"

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js 18+ is required."
  exit 1
fi

if ! command -v keytool >/dev/null 2>&1; then
  echo "Error: Java JDK (keytool) is required. Install JDK 17 first."
  exit 1
fi

if ! command -v bubblewrap >/dev/null 2>&1; then
  echo "Bubblewrap CLI not found. Installing globally..."
  npm install -g @bubblewrap/cli
fi

if [ ! -f "$KEYSTORE_PATH" ]; then
  echo ""
  echo "No signing keystore found at: $KEYSTORE_PATH"
  echo "Creating one now with alias 'mapsingh'..."
  echo "(Keep this file and password safe — you need the same key for every Play Store update!)"
  keytool -genkey -v \
    -keystore "$KEYSTORE_PATH" \
    -alias mapsingh \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000
fi

echo ""
echo "Preparing TWA build workspace at: $BUILD_DIR"
mkdir -p "$BUILD_DIR"
cp "$ROOT_DIR/twa-manifest.json" "$BUILD_DIR/twa-manifest.json"
cp "$KEYSTORE_PATH" "$BUILD_DIR/android.keystore"

echo ""
echo "Refreshing Android wrapper project from twa-manifest.json..."
(
  cd "$BUILD_DIR"
  bubblewrap update --skipVersionUpgrade
  bubblewrap build
)

echo ""
echo "Build finished!"
echo "  Play Store Bundle (AAB): $BUILD_DIR/app-release-bundle.aab"
echo "  Direct Install (APK):    $BUILD_DIR/app-release-signed.apk"
echo ""
echo "SHA-256 fingerprint (copy into public/.well-known/assetlinks.json if using upload/direct key):"
keytool -list -v -keystore "$KEYSTORE_PATH" -alias mapsingh | grep -E "SHA256:" || true
echo ""
echo "Tip: After uploading to Google Play, use Play App Signing's SHA-256 from"
echo "Play Console > Setup > App signing in public/.well-known/assetlinks.json."
