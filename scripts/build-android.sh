#!/bin/bash
# Builds the signed release APK into release/. The signing key and its passwords live outside the repo.
set -euo pipefail
cd "$(dirname "$0")/../mobile"

SIGNING="${SIGNING_PROPERTIES:-$HOME/.android/freelancer-tracker/signing.properties}"
[ -f "$SIGNING" ] || { echo "Signing details not found: $SIGNING" >&2; exit 1; }
value() { grep "^$1=" "$SIGNING" | cut -d= -f2-; }

export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
VERSION=$(node -p "require('./app.json').expo.version")

npx expo prebuild --platform android --clean --no-install

# Passed as environment variables, so the passwords never show in the process list.
cd android
env "ORG_GRADLE_PROJECT_android.injected.signing.store.file=$(value storeFile)" \
  "ORG_GRADLE_PROJECT_android.injected.signing.store.password=$(value storePassword)" \
  "ORG_GRADLE_PROJECT_android.injected.signing.key.alias=$(value keyAlias)" \
  "ORG_GRADLE_PROJECT_android.injected.signing.key.password=$(value keyPassword)" \
  ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a --no-daemon --max-workers=4

mkdir -p ../../release
cp app/build/outputs/apk/release/app-release.apk "../../release/Freelancer_Tracker_v$VERSION.apk"
echo "Built release/Freelancer_Tracker_v$VERSION.apk"
