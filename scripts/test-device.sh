#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p build/test-media
ffmpeg -v error -y -f lavfi -i color=c=gray:s=160x120:r=15 -f lavfi -i sine=frequency=300 \
  -t 25 -c:v libx264 -preset ultrafast -profile:v baseline -pix_fmt yuv420p -g 15 \
  -c:a aac -b:a 32k -movflags +faststart build/test-media/fixture.mp4
./gradlew --no-daemon :app:connectedDebugAndroidTest 2>&1 | tee build/device.log
