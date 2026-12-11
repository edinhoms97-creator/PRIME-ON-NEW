package com.primeon.stream;

/** Mesma regra de object-fit do navegador, inclusive para vídeo vertical ou 4:3. */
final class VideoFrame {
    static int[] size(int width, int height, int videoWidth, int videoHeight, boolean cover) {
        double sx = (double) width / videoWidth;
        double sy = (double) height / videoHeight;
        double scale = cover ? Math.max(sx, sy) : Math.min(sx, sy);
        return new int[] {
            Math.max(1, (int) Math.round(videoWidth * scale)),
            Math.max(1, (int) Math.round(videoHeight * scale))
        };
    }
}
