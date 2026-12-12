package com.primeon.stream;

import android.content.res.Configuration;

import java.net.URI;
import java.util.Arrays;
import java.util.List;

/** Testes JVM sem emulador, rede nem dependências externas. */
public final class NativeChecks {
    public static void main(String[] args) {
        if (!MainActivity.compatibleWebView("Mozilla/5.0 Chrome/76.0.3809.0 Mobile")
                || MainActivity.compatibleWebView("Mozilla/5.0 Chrome/44.0.0.0")
                || MainActivity.compatibleWebView("Unknown")) throw new AssertionError("Versão do WebView");
        checkSize(1920, 1080, 640, 480, false, 1440, 1080);
        checkSize(1920, 1080, 640, 480, true, 1920, 1440);
        checkSize(1280, 720, 1920, 1080, false, 1280, 720);
        checkSize(1280, 720, 1080, 1920, false, 405, 720);
        checkSize(800, 600, 1920, 1080, false, 800, 450);
        // A TV expandida preenche o viewport físico sem ampliar o quadro
        // para fora dele. O aspecto manual Ajustar continua igual ao filme.
        for (int[] signal : new int[][] {{640, 480}, {1920, 1080}, {1024, 1024}, {1080, 1920}, {2560, 1080}, {0, 0}}) {
            for (int[] screen : new int[][] {{800, 600}, {1280, 720}, {1920, 1080}, {2304, 1080}, {2400, 1080}, {385, 859}}) {
                int w = screen[0], h = screen[1];
                int[] movie = VideoFrame.bounds(w, h, signal[0], signal[1], false, "contain", 0, 0, 1, 1);
                checkBounds(VideoFrame.bounds(w, h, signal[0], signal[1], true, "contain", 0, 0, 1, 1), movie);
                checkBounds(VideoFrame.bounds(w, h, signal[0], signal[1], true, "fill", 0, 0, 1, 1), 0, 0, w, h);
            }
        }
        checkBounds(VideoFrame.bounds(2400, 1080, 1920, 1080, true, "contain", 0, 0, 1, 1),
                240, 0, 1920, 1080);
        // Prévia no canto direito, inclusive antes dos metadados do canal.
        checkBounds(VideoFrame.bounds(1920, 1080, 0, 0, true, "contain", .4, .1, .75, .45),
                768, 108, 672, 378);
        checkBounds(VideoFrame.bounds(1920, 1080, 0, 0, true, "fill", .4, .1, .75, .45),
                768, 108, 672, 378);
        checkBounds(VideoFrame.bounds(1920, 1080, 640, 480, true, "contain", .4, .1, .75, .45),
                852, 108, 504, 378);
        checkBounds(VideoFrame.bounds(1920, 1080, 640, 480, true, "fill", .4, .1, .75, .45),
                852, 108, 504, 378);
        checkBounds(VideoFrame.bounds(1920, 1080, 640, 480, false, "contain", 0, 0, 1, 1),
                240, 0, 1440, 1080);
        checkBounds(VideoFrame.bounds(1920, 1080, 640, 480, false, "cover", 0, 0, 1, 1),
                0, -180, 1920, 1440);
        checkBounds(VideoFrame.bounds(2400, 1080, 1280, 720, true, "4:3", 0, 0, 1, 1), 480, 0, 1440, 1080);
        checkBounds(VideoFrame.bounds(800, 600, 640, 480, false, "16:9", 0, 0, 1, 1), 0, 75, 800, 450);
        checkBounds(VideoFrame.bounds(1920, 1080, 640, 480, true, "cover", 0, 0, 1, 1), 240, 0, 1440, 1080);
        checkBounds(VideoFrame.bounds(1920, 1080, 640, 480, false, "fill", 0, 0, 1, 1), 0, 0, 1920, 1080);
        checkBounds(VideoFrame.bounds(1920, 1080, 640, 480, true, "16:9", .4, .1, .75, .45), 852, 108, 504, 378);
        if (AppClient.http("https://panel.test:8443/api/player_api.php") == null) throw new AssertionError();
        for (String invalid : new String[]{"file:///test", "http://user@panel.test", "intent://test",
                "https://appassets.androidplatform.net/index.html", "http://?nohost", "http://bad host"}) {
            if (AppClient.http(invalid) != null) throw new AssertionError(invalid);
        }
        String query = "https://query.wikidata.org/sparql?format=json&query=SELECT%20DISTINCT%20%3Fimdb%20WHERE%20%7B%20%3Ffilm%20wdt%3AP4947%20%22123%22%3B%20wdt%3AP345%20%3Fimdb%20%7D%20LIMIT%202";
        String catalog = "https://v3-cinemeta.strem.io/catalog/movie/top/search=Cora%C3%A7%C3%A3o%20de%20A%C3%A7o.json";
        if (AppClient.wallpaperLookup(query) == null || AppClient.wallpaperLookup(catalog) == null) {
            throw new AssertionError("Consultas públicas de wallpaper");
        }
        for (String invalid : new String[] {query.replace("P4947", "P345"), query + "&other=1", catalog + "?username=test",
                catalog.replace("https:", "http:"), catalog.replace(".io/", ".io.test/"), catalog.replace("/top/", "/other/"),
                catalog.replace("Cora", "%2F"), "https://panel.test/player_api.php", "https://query.wikidata.org/sparql"}) {
            if (AppClient.wallpaperLookup(invalid) != null) throw new AssertionError("Consulta não permitida: " + invalid);
        }
        int phone = Configuration.UI_MODE_TYPE_NORMAL | Configuration.UI_MODE_NIGHT_YES;
        int tv = Configuration.UI_MODE_TYPE_TELEVISION | Configuration.UI_MODE_NIGHT_NO;
        if (!MainActivity.supportsQuickAccess(phone, true, false)
                || MainActivity.supportsQuickAccess(tv, true, false)
                || MainActivity.supportsQuickAccess(phone, true, true)
                || MainActivity.supportsQuickAccess(phone, false, false)) {
            throw new AssertionError("QR Code: toque apenas em dispositivos móveis");
        }
        if (!MainActivity.isPhone(phone, false, true, 390) || MainActivity.isPhone(phone, false, true, 600)
                || MainActivity.isPhone(tv, false, true, 360) || MainActivity.isPhone(phone, true, true, 360)
                || MainActivity.isPhone(phone, false, false, 360)
                || !MainActivity.isTelevision(tv, true, false, Configuration.NAVIGATION_NONAV, "Android")
                || !MainActivity.isTelevision(phone, true, false, Configuration.NAVIGATION_NONAV, "AFTMM")
                || !MainActivity.isTelevision(phone, true, false, Configuration.NAVIGATION_DPAD, "Box")
                || !MainActivity.isTelevision(phone, false, false, Configuration.NAVIGATION_NONAV, "Box")
                || !MainActivity.isTelevision(phone, true, true, Configuration.NAVIGATION_NONAV, "TV")
                || MainActivity.isTelevision(phone, true, false, Configuration.NAVIGATION_NONAV, "Celular")) {
            throw new AssertionError("Splash de TV e ajustes exclusivos do celular");
        }
        URI source = URI.create("https://panel.test/playlist/master.m3u8");
        List<HlsVariants.Level> levels = HlsVariants.parse(source, "#EXTM3U\r\n"
                + "#EXT-X-STREAM-INF:BANDWIDTH=200000,RESOLUTION=640x360\r\nlow.m3u8\r\n"
                + "#EXT-X-STREAM-INF:RESOLUTION=1280x720,BANDWIDTH=3450000\n/high.m3u8\n"
                + "#EXT-X-STREAM-INF:BANDWIDTH=10000\n/high.m3u8\n"
                + "#EXT-X-STREAM-INF:BANDWIDTH=12000,AUDIO=\"external\"\nvideo-only.m3u8\n"
                + "#EXT-X-STREAM-INF:BANDWIDTH=1\nfile:///not-media.m3u8\n"
                + "#EXT-X-STREAM-INF:BANDWIDTH=2\nhttp://panel.test/insecure.m3u8\n");
        if (levels.size() != 2 || levels.get(0).height != 360 || levels.get(1).bitrate != 3450000
                || !levels.get(0).url.equals("https://panel.test/playlist/low.m3u8")
                || !levels.get(1).url.equals("https://panel.test/high.m3u8")
                || !HlsVariants.parse(source, "#EXTM3U\n#EXTINF:5,\nsegment.ts").isEmpty()) {
            throw new AssertionError("Variantes HLS reproduzíveis");
        }
        System.out.println("OK: TV sem recorte até as bordas, prévia e VOD proporcionais, aspectos manuais, aparelhos, HLS, destino Android e QR Code");
    }

    private static void checkBounds(int[] actual, int... expected) {
        if (!Arrays.equals(actual, expected)) throw new AssertionError(Arrays.toString(actual));
    }

    private static void checkSize(int w, int h, int videoW, int videoH, boolean cover, int expectedW, int expectedH) {
        int[] actual = VideoFrame.size(w, h, videoW, videoH, cover);
        if (!Arrays.equals(actual, new int[]{expectedW, expectedH})) throw new AssertionError(Arrays.toString(actual));
    }
}
