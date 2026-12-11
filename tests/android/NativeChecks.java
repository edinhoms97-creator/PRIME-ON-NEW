package com.primeon.stream;

import java.util.Arrays;

/** Testes JVM sem emulador, rede nem dependências externas. */
public final class NativeChecks {
    public static void main(String[] args) {
        checkSize(1920, 1080, 640, 480, false, 1440, 1080);
        checkSize(1920, 1080, 640, 480, true, 1920, 1440);
        checkSize(1280, 720, 1920, 1080, false, 1280, 720);
        checkSize(1280, 720, 1080, 1920, false, 405, 720);
        checkSize(800, 600, 1920, 1080, false, 800, 450);
        if (AppClient.http("https://panel.test:8443/api/player_api.php") == null) throw new AssertionError();
        for (String invalid : new String[]{"file:///test", "http://user@panel.test", "intent://test",
                "https://appassets.androidplatform.net/index.html", "http://?nohost", "http://bad host"}) {
            if (AppClient.http(invalid) != null) throw new AssertionError(invalid);
        }
        System.out.println("OK: enquadramento proporcional, preenchimento e validação do destino Android");
    }

    private static void checkSize(int w, int h, int videoW, int videoH, boolean cover, int expectedW, int expectedH) {
        int[] actual = VideoFrame.size(w, h, videoW, videoH, cover);
        if (!Arrays.equals(actual, new int[]{expectedW, expectedH})) throw new AssertionError(Arrays.toString(actual));
    }
}
