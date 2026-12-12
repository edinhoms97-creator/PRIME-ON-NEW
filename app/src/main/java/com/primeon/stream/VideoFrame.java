package com.primeon.stream;

/** Geometria em pixels da superfície Android atrás da interface. */
final class VideoFrame {
    // Retorna x, y, largura, altura. Para canais, Preencher estende o sinal
    // inteiro a 16:9 dentro da área disponível, nunca amplia além das bordas.
    static int[] bounds(int sw, int sh, int vw, int vh, boolean live, boolean fill,
                        double left, double top, double right, double bottom) {
        int x = edge(left, sw), y = edge(top, sh);
        int w = Math.max(1, edge(right, sw) - x), h = Math.max(1, edge(bottom, sh) - y);
        int[] size = live && fill ? size(w, h, 16, 9, false) : size(w, h, vw, vh, fill);
        return new int[] { x + (w - size[0]) / 2, y + (h - size[1]) / 2, size[0], size[1] };
    }

    private static int edge(double fraction, int length) {
        return (int) Math.round(Math.min(1, Math.max(0, fraction)) * length);
    }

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
