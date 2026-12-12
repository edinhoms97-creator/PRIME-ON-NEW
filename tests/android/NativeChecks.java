package com.primeon.stream;

import android.content.res.Configuration;

import java.util.Arrays;

/** Testes JVM sem emulador, rede nem dependências externas. */
public final class NativeChecks {
    public static void main(String[] args) {
        checkSize(1920, 1080, 640, 480, false, 1440, 1080);
        checkSize(1920, 1080, 640, 480, true, 1920, 1440);
        checkSize(1280, 720, 1920, 1080, false, 1280, 720);
        checkSize(1280, 720, 1080, 1920, false, 405, 720);
        checkSize(800, 600, 1920, 1080, false, 800, 450);
        // TV: estender o sinal 4:3, quadrado ou vertical ao mesmo quadro 16:9.
        for (int[] signal : new int[][] {{640, 480}, {1024, 1024}, {1080, 1920}, {2560, 1080}}) {
            checkBounds(VideoFrame.bounds(1920, 1080, signal[0], signal[1], true, true, 0, 0, 1, 1),
                    0, 0, 1920, 1080);
            checkBounds(VideoFrame.bounds(2400, 1080, signal[0], signal[1], true, true, 0, 0, 1, 1),
                    240, 0, 1920, 1080);
            checkBounds(VideoFrame.bounds(800, 600, signal[0], signal[1], true, true, 0, 0, 1, 1),
                    0, 75, 800, 450);
        }
        // Prévia no canto direito, inclusive antes dos metadados do canal.
        checkBounds(VideoFrame.bounds(1920, 1080, 0, 0, true, true, .4, .1, .75, .45),
                768, 108, 672, 378);
        checkBounds(VideoFrame.bounds(1920, 1080, 640, 480, true, false, .4, .1, .75, .45),
                852, 108, 504, 378);
        checkBounds(VideoFrame.bounds(1920, 1080, 640, 480, false, false, 0, 0, 1, 1),
                240, 0, 1440, 1080);
        checkBounds(VideoFrame.bounds(1920, 1080, 640, 480, false, true, 0, 0, 1, 1),
                0, -180, 1920, 1440);
        if (AppClient.http("https://panel.test:8443/api/player_api.php") == null) throw new AssertionError();
        for (String invalid : new String[]{"file:///test", "http://user@panel.test", "intent://test",
                "https://appassets.androidplatform.net/index.html", "http://?nohost", "http://bad host"}) {
            if (AppClient.http(invalid) != null) throw new AssertionError(invalid);
        }
        int phone = Configuration.UI_MODE_TYPE_NORMAL | Configuration.UI_MODE_NIGHT_YES;
        int tv = Configuration.UI_MODE_TYPE_TELEVISION | Configuration.UI_MODE_NIGHT_NO;
        if (!MainActivity.supportsQuickAccess(phone, true, false)
                || MainActivity.supportsQuickAccess(tv, true, false)
                || MainActivity.supportsQuickAccess(phone, true, true)
                || MainActivity.supportsQuickAccess(phone, false, false)) {
            throw new AssertionError("QR Code: toque apenas em dispositivos móveis");
        }
        System.out.println("OK: mini player, TV em 16:9 sem corte, VOD, destino Android e QR Code");
    }

    private static void checkBounds(int[] actual, int... expected) {
        if (!Arrays.equals(actual, expected)) throw new AssertionError(Arrays.toString(actual));
    }

    private static void checkSize(int w, int h, int videoW, int videoH, boolean cover, int expectedW, int expectedH) {
        int[] actual = VideoFrame.size(w, h, videoW, videoH, cover);
        if (!Arrays.equals(actual, new int[]{expectedW, expectedH})) throw new AssertionError(Arrays.toString(actual));
    }
}
