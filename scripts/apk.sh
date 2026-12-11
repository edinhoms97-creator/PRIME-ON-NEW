#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
tools="$sdk/build-tools/35.0.0"
if [[ ! -x "$tools/apksigner" || ! -x "$tools/zipalign" ]]; then
  echo 'Defina ANDROID_HOME e instale build-tools;35.0.0.' >&2
  exit 1
fi
./gradlew --no-daemon :app:assembleDebug
apk=app/build/outputs/apk/debug/app-debug.apk
"$tools/zipalign" -c 4 "$apk"
"$tools/apksigner" verify --verbose "$apk"
version=$(node -p 'require("./package.json").version')
name="PRIME-ON-$version-debug.apk"
mkdir -p build/download
cp "$apk" "build/download/$name"
cd build/download
if command -v sha256sum >/dev/null; then
  sha256sum "$name" > "$name.sha256"
else
  shasum -a 256 "$name" > "$name.sha256"
fi
cat "$name.sha256"
