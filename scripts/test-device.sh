#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

# Compilar antes de ligar o emulador reduz a disputa por memória e CPU no CI.
if [[ "${1:-}" != --run-only ]]; then
  mkdir -p build/test-media
  printf '1\n00:00:00,000 --> 00:00:09,000\nLegenda local.\n\n2\n00:00:11,000 --> 00:00:24,000\nSegunda legenda.\n' >build/fixture.srt
  ffmpeg -v error -y -f lavfi -i color=c=gray:s=160x120:r=15 -f lavfi -i sine=frequency=300 \
    -f lavfi -i sine=frequency=600 -i build/fixture.srt -map 0:v -map 1:a -map 2:a -map 3:s \
    -metadata:s:a:0 language=por -metadata:s:a:1 language=eng -metadata:s:s:0 language=por \
    -t 25 -c:v libx264 -preset ultrafast -profile:v baseline -pix_fmt yuv420p -g 15 \
    -c:a aac -b:a 32k -c:s mov_text -movflags +faststart build/test-media/fixture.mp4
  # Quatro marcadores: além das dimensões, a captura da prévia verifica
  # se o WebView não cobriu a textura e se nenhum canto foi recortado.
  ffmpeg -v error -y -i build/test-media/fixture.mp4 -map 0:v -map 0:a:0 \
    -vf 'drawbox=0:0:16:12:white:t=fill,drawbox=144:0:16:12:white:t=fill,drawbox=0:108:16:12:white:t=fill,drawbox=144:108:16:12:white:t=fill' \
    -c:v libx264 -preset ultrafast -profile:v baseline -pix_fmt yuv420p -g 15 \
    -c:a copy -f mpegts build/test-media/fixture.ts
  ffmpeg -v error -y -i build/test-media/fixture.ts -vf scale=320:240 \
    -c:v libx264 -preset ultrafast -profile:v baseline -pix_fmt yuv420p -g 15 \
    -c:a copy -f mpegts build/test-media/high.ts
  ./gradlew --no-daemon :app:assembleDebug :app:assembleDebugAndroidTest 2>&1 | tee build/device-build.log
fi
if [[ "${1:-}" == --build-only ]]; then exit 0; fi

# O runner pode iniciar com a tela de bloqueio cobrindo a Activity. O teste
# verifica quadros visíveis e, portanto, precisa da janela realmente em foco.
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard
# A caixa de explicação do modo imersivo é de outro processo e bloqueia
# indefinidamente a janela do app em emuladores novos sem interação humana.
adb shell settings put secure immersive_mode_confirmations confirmed
adb install -t -r app/build/outputs/apk/debug/app-debug.apk
adb install -t -r app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb shell am instrument -w com.primeon.stream.debug.test/androidx.test.runner.AndroidJUnitRunner \
  2>&1 | tee build/device.log || {
    status=$?
    # Distinguir uma perda do emulador durante a captura de uma asserção JUnit.
    printf '\nADB: saída %s, estado: %s\n' "$status" "$(adb get-state 2>&1)" | tee -a build/device.log
    exit "$status"
  }
# O ADB pode devolver zero mesmo se um teste falhar ou o processo encerrar.
if ! grep -Eq '^OK \([1-9][0-9]* tests?\)' build/device.log; then
  echo 'Diagnóstico da janela em foco:'
  adb shell dumpsys window | grep -E 'mCurrentFocus|mFocusedApp|mDreamingLockscreen|mShowingLockscreen' | sed 's/^/::error::/' || true
  adb shell dumpsys activity activities | grep -E 'mResumedActivity|topResumedActivity' | sed 's/^/::error::/' || true
  exit 1
fi
