package com.primeon.stream;

/** Geometria em pixels da superfície Android atrás da interface. */
final class VideoFrame {
    // Compatibilidade com a escolha binária das versões anteriores.
    static String aspect(boolean live, boolean fill) {
        return !fill ? "contain" : live ? "fill" : "cover";
    }

    // Retorna x, y, largura e altura do TextureView em pixels físicos.
    static int[] bounds(int sw, int sh, int vw, int vh, boolean live, String mode,
                        double left, double top, double right, double bottom) {
        int x = edge(left, sw), y = edge(top, sh);
        int w = Math.max(1, edge(right, sw) - x), h = Math.max(1, edge(bottom, sh) - y);
        // A textura recebe o sinal inteiro. Em 4:3 e 16:9 encaixar esse
        // retângulo dentro da tela, nunca o inverso. A prévia é sempre original.
        if (w != sw || h != sh) mode = "contain";
        if ("fill".equals(mode)) return new int[] { 0, 0, w, h };
        if ("4:3".equals(mode)) { vw = 4; vh = 3; }
        if ("16:9".equals(mode)) { vw = 16; vh = 9; }
        int[] size = size(w, h, vw, vh, !live && "cover".equals(mode));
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
