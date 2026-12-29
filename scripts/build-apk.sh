#!/usr/bin/env bash
# Builds installable Android files into release/.
# Usage:  bash scripts/build-apk.sh [customer] [restaurant] [rider]
# Needs:  JDK 17, Android SDK (ANDROID_HOME), internet.
# Options (environment):
#   EXPO_PUBLIC_API_URL   address of the server, for example https://api.example.com (empty: the app asks on first start)
#   ABIS                  phone types, default "armeabi-v7a,arm64-v8a"
#   KEYSTORE, KEYSTORE_PASSWORD, KEY_ALIAS, KEY_PASSWORD   your own signing key (empty: a test key, not for Google Play)
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
: "${ANDROID_HOME:?Set ANDROID_HOME to the folder of the Android SDK}"
mkdir -p "$root/release"
apps=("$@"); [ ${#apps[@]} -gt 0 ] || apps=(customer restaurant rider)
sign=()
if [ -n "${KEYSTORE:-}" ]; then
  sign=("-Pandroid.injected.signing.store.file=$(realpath "$KEYSTORE")" "-Pandroid.injected.signing.store.password=$KEYSTORE_PASSWORD" "-Pandroid.injected.signing.key.alias=$KEY_ALIAS" "-Pandroid.injected.signing.key.password=$KEY_PASSWORD")
fi
for app in "${apps[@]}"; do
  echo "== $app =="
  cd "$root/apps/$app"
  CI=1 npx expo prebuild --platform android --clean --no-install
  (cd android && ./gradlew assembleRelease "-Dorg.gradle.jvmargs=-Xmx3g -XX:MaxMetaspaceSize=1g" "-PreactNativeArchitectures=${ABIS:-armeabi-v7a,arm64-v8a}" ${sign[@]+"${sign[@]}"})
  cp android/app/build/outputs/apk/release/app-release.apk "$root/release/burpsly-$app.apk"
done
ls -la "$root/release"
