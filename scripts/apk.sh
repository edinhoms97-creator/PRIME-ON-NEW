#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
tools="$sdk/build-tools/35.0.0"
if [[ ! -x "$tools/apksigner" || ! -x "$tools/zipalign" ]]; then
  echo 'Defina ANDROID_HOME e instale build-tools;35.0.0.' >&2
  exit 1
fi

variant=${1:-debug}
version=$(node -p 'require("./package.json").version')
case "$variant" in
  debug)
    ./gradlew --no-daemon :app:assembleDebug
    apk=app/build/outputs/apk/debug/app-debug.apk
    ;;
  release)
    # Usar sempre a chave de distribuição existente, nunca uma chave de teste gerada no build.
    : "${PRIME_ON_KEYSTORE:?Defina o caminho do keystore de distribuição.}"
    : "${PRIME_ON_KEY_ALIAS:?Defina o alias da chave de distribuição.}"
    ./gradlew --no-daemon :app:assembleRelease
    unsigned=app/build/outputs/apk/release/app-release-unsigned.apk
    mkdir -p build/release
    "$tools/zipalign" -f 4 "$unsigned" build/release/aligned.apk
    apk=build/release/signed.apk
    # A senha é solicitada pelo apksigner e não faz parte da linha de comando.
    "$tools/apksigner" sign --ks "$PRIME_ON_KEYSTORE" --ks-key-alias "$PRIME_ON_KEY_ALIAS" \
      --debuggable-apk-permitted false --v4-signing-enabled false --out "$apk" build/release/aligned.apk
    ;;
  *) echo 'Uso: ./scripts/apk.sh [debug|release]' >&2; exit 1 ;;
esac

"$tools/zipalign" -c 4 "$apk"
"$tools/apksigner" verify --verbose --print-certs "$apk"
name="PRIME-ON-$version-$variant.apk"
mkdir -p build/download
cp "$apk" "build/download/$name"
cd build/download
if command -v sha256sum >/dev/null; then
  sha256sum "$name" > "$name.sha256"
else
  shasum -a 256 "$name" > "$name.sha256"
fi
cat "$name.sha256"
