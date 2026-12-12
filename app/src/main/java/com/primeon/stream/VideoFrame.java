package com.primeon.stream;

/** Geometria em pixels da superfície Android atrás da interface. */
final class VideoFrame {
    // Retorna x, y, largura e altura do TextureView em pixels físicos.
    static int[] bounds(int sw, int sh, int vw, int vh, boolean live, boolean fill,
                        double left, double top, double right, double bottom) {
        int x = edge(left, sw), y = edge(top, sh);
        int w = Math.max(1, edge(right, sw) - x), h = Math.max(1, edge(bottom, sh) - y);
        // O decoder entrega o sinal inteiro à textura (SCALE_TO_FIT). Na TV
        // expandida, estendê-la até as quatro bordas, sem zoom nem limite 16:9.
        // Mesmo durante a transição nunca ultrapassar ou deformar a prévia.
        if (live && fill && w == sw && h == sh) return new int[] { 0, 0, sw, sh };
        int[] size = size(w, h, vw, vh, !live && fill);
        return new int[] { x + (w - size[0]) / 2, y + (h - size[1]) / 2, size[0], size[1] };
    }

    private static int edge(double fraction, int length) {
        return (int) Math.round(Math.min(1, Math.max(0, fraction)) * length);
    }

    static int[] size(int width, int height, int videoWidth, int videoHeight, boolean cover) {
        // Enquanto o decoder não informou a proporção, já limitar a superfície
        // à janela da prévia. O primeiro evento de tamanho recalcula o encaixe.
        if (videoWidth <= 0 || videoHeight <= 0) return new int[] { width, height };
        double sx = (double) width / videoWidth;
        double sy = (double) height / videoHeight;
        double scale = cover ? Math.max(sx, sy) : Math.min(sx, sy);
        return new int[] {
            Math.max(1, (int) Math.round(videoWidth * scale)),
            Math.max(1, (int) Math.round(videoHeight * scale))
        };
    }
}
