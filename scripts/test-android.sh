#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}/platforms/android-35/android.jar"
if [[ ! -f "$sdk" ]]; then
  echo 'Configure ANDROID_HOME e instale platforms;android-35.' >&2
  exit 1
fi
classes=build/android-checks
mkdir -p "$classes"
javac -encoding UTF-8 -cp "$sdk" -d "$classes" app/src/main/java/com/primeon/stream/*.java tests/android/NativeChecks.java
java -cp "$classes:$sdk" com.primeon.stream.NativeChecks
