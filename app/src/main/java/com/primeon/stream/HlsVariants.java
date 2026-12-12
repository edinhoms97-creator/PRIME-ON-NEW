package com.primeon.stream;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** O MediaPlayer adapta HLS automaticamente, mas não enumera variantes de vídeo.
 * Só o processo nativo conhece os endereços: o HUD recebe índices e dimensões. */
final class HlsVariants {
    static final class Level {
        final String url;
        final int height, bitrate;
        Level(String url, int height, int bitrate) {
            this.url = url;
            this.height = height;
            this.bitrate = bitrate;
        }
    }

    private static final Pattern SIZE = Pattern.compile("(?:^|,)RESOLUTION=\\d+x(\\d+)");
    private static final Pattern RATE = Pattern.compile("(?:^|,)BANDWIDTH=(\\d+)");
    private volatile boolean cancelled;

    void cancel() { cancelled = true; }

    // Leitura opcional do manifesto, fora da UI. Não abrir nenhum segmento,
    // seguir redirecionamentos ou atrasar o início da reprodução automática.
    List<Level> read(URI source) {
        HttpURLConnection request = null;
        try {
            request = (HttpURLConnection) source.toURL().openConnection();
            request.setConnectTimeout(4500);
            request.setReadTimeout(4500);
            request.setInstanceFollowRedirects(false);
            request.setUseCaches(false);
            request.setRequestProperty("User-Agent", AppClient.USER_AGENT);
            if (cancelled || request.getResponseCode() != 200) return Collections.emptyList();
            try (InputStream input = request.getInputStream()) {
                byte[] block = new byte[4096];
                ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                while (!cancelled && bytes.size() < 256 * 1024) {
                    int count = input.read(block);
                    if (count < 0) return parse(source, bytes.toString("UTF-8"));
                    bytes.write(block, 0, count);
                    if (bytes.size() == count && count >= 8 && !bytes.toString("UTF-8").startsWith("#EXTM3U")) break;
                }
            }
        } catch (IOException | RuntimeException ignored) { /* continuar no automático */ }
        finally { if (request != null) request.disconnect(); }
        return Collections.emptyList();
    }

    static List<Level> parse(URI source, String playlist) {
        List<Level> levels = new ArrayList<>();
        if (!playlist.startsWith("#EXTM3U")) return levels;
        String info = null;
        for (String line : playlist.split("\n")) {
            line = line.trim();
            if (line.startsWith("#EXT-X-STREAM-INF:")) info = line.substring(line.indexOf(':') + 1);
            if (info == null || line.startsWith("#") || line.isEmpty()) continue;
            String attributes = info;
            info = null;
            // Não abrir uma variante isolada se ela perder o áudio ou as legendas
            // que estão em playlists externas dependentes do manifesto principal.
            if (attributes.contains("AUDIO=") || attributes.contains("SUBTITLES=") || attributes.contains("VIDEO=")) continue;
            Matcher size = SIZE.matcher(attributes), rate = RATE.matcher(attributes);
            try {
                int height = size.find() ? Integer.parseInt(size.group(1)) : 0;
                int bitrate = rate.find() ? Integer.parseInt(rate.group(1)) : 0;
                URI target = AppClient.http(source.resolve(line).toString());
                if (target == null || (height == 0 && bitrate == 0) || target.equals(source)) continue;
                if ("https".equals(source.getScheme()) && !"https".equals(target.getScheme())) continue;
                String url = target.toString();
                boolean duplicate = false;
                for (Level level : levels) if (level.url.equals(url)) { duplicate = true; break; }
                if (!duplicate) levels.add(new Level(url, height, bitrate));
                if (levels.size() == 64) break;
            } catch (IllegalArgumentException ignored) { /* variante inválida */ }
        }
        return levels;
    }
}
