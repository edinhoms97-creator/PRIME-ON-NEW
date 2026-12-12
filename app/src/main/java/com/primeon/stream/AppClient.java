package com.primeon.stream;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.AssetManager;
import android.net.Uri;
import android.os.Build;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.PushbackInputStream;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.util.HashMap;
import java.util.Map;

/** Origem virtual local. Não há file://, servidor TCP ou proxy web público. */
final class AppClient extends WebViewClient {
    private static final String DOMAIN = "appassets.androidplatform.net";
    static final String START = "https://" + DOMAIN + "/index.html";
    static final String USER_AGENT = "PRIME-ON/1.1 (Android)";
    private static final String QUICK_ACCESS = "https://wa.link/dlcvup";
    private final AssetManager assets;
    private final boolean quickAccess;
    private final Runnable rendererLost;

    AppClient(AssetManager assets, boolean quickAccess, Runnable rendererLost) {
        this.assets = assets;
        this.quickAccess = quickAccess;
        this.rendererLost = rendererLost;
    }

    private static boolean local(Uri uri) {
        return "https".equals(uri.getScheme()) && DOMAIN.equals(uri.getEncodedAuthority());
    }

    // Android 5 e 6 usam a assinatura antiga, que não informa se houve
    // gesto ou redirecionamento. Bloquear navegação externa nessa versão.
    @SuppressWarnings("deprecation")
    @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
        Uri uri = Uri.parse(url);
        return !local(uri) || !"/index.html".equals(uri.getPath());
    }

    @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        // Somente um gesto no link exato do QR pode abrir um app externo.
        // A página remota nunca recebe o WebView com a ponte de sessão.
        if (quickAccess && QUICK_ACCESS.equals(uri.toString()) && request.isForMainFrame()
                && Build.VERSION.SDK_INT >= 24 && request.hasGesture() && !request.isRedirect()) {
            try {
                view.getContext().startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (ActivityNotFoundException | SecurityException unavailable) {
                Toast.makeText(view.getContext(), "Não foi possível abrir o link. Escaneie o QR Code.", Toast.LENGTH_LONG).show();
            }
            return true;
        }
        return !local(uri) || !"/index.html".equals(uri.getPath());
    }

    @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
        rendererLost.run();
        return true;
    }

    private static String header(WebResourceRequest request, String name) {
        for (Map.Entry<String, String> h : request.getRequestHeaders().entrySet()) {
            if (name.equalsIgnoreCase(h.getKey())) return h.getValue();
        }
        return "";
    }

    @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        if (!"GET".equals(request.getMethod())) return failure(405);
        if (!local(uri)) {
            // Apenas capas/logos podem vir de outro domínio; nunca páginas ou scripts.
            boolean image = "image".equals(header(request, "Sec-Fetch-Dest")) || header(request, "Accept").contains("image/");
            boolean http = "https".equals(uri.getScheme()) || "http".equals(uri.getScheme());
            return !request.isForMainFrame() && http && image ? null : failure(403);
        }
        String path = uri.getPath();
        if (path == null || path.contains("..") || path.contains("\\")) return failure(400);
        if (request.isForMainFrame() && !"/index.html".equals(path)) return failure(403);
        if ("/channel-logo".equals(path)) return channelLogo(uri.getQueryParameter("src"));
        if ("/xtream-api".equals(path)) return panel(header(request, "X-Prime-Endpoint"));
        if ("/wallpaper-api".equals(path)) {
            URI target = wallpaperLookup(header(request, "X-Prime-Catalog"));
            return target == null ? failure(400) : download(target, false, true);
        }
        String mime = mime(path);
        if (mime == null) return failure(404);
        try {
            return new WebResourceResponse(mime, mime.startsWith("text/") ? "UTF-8" : null, assets.open("www" + path));
        } catch (IOException missing) {
            return failure(404);
        }
    }

    private static String mime(String path) {
        if (path.equals("/index.html")) return "text/html";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".js")) return "text/javascript";
        if (path.endsWith(".woff2")) return "font/woff2";
        if (path.endsWith(".jpg")) return "image/jpeg";
        if (path.endsWith(".png")) return "image/png";
        return null;
    }

    private static WebResourceResponse failure(int status) {
        return new WebResourceResponse("application/json", "UTF-8", status, "Request failed",
                headers(), new ByteArrayInputStream(new byte[0]));
    }

    private static Map<String, String> headers() {
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-store");
        headers.put("X-Content-Type-Options", "nosniff");
        return headers;
    }

    static URI http(String value) {
        if (value == null || value.length() > 16384) return null;
        try {
            URI uri = URI.create(value);
            if (!("http".equals(uri.getScheme()) || "https".equals(uri.getScheme()))
                    || uri.getHost() == null || uri.getRawUserInfo() != null || uri.getFragment() != null
                    || uri.getHost().equalsIgnoreCase(DOMAIN)) return null;
            return uri;
        } catch (IllegalArgumentException invalid) { return null; }
    }

    // Rota independente do Xtream. Somente busca de filmes e mapeamento de
    // um ID numérico fixo; nem consultas livres nem destinos do painel.
    static URI wallpaperLookup(String value) {
        URI uri = http(value);
        if (uri == null || !"https".equals(uri.getScheme()) || value.length() > 1500) return null;
        if ("v3-cinemeta.strem.io".equals(uri.getRawAuthority()) && uri.getRawQuery() == null
                && uri.getPath().matches("/catalog/movie/top/search=[^/\\\\@=<>%\\p{Cntrl}]{1,140}\\.json")) return uri;
        if ("query.wikidata.org".equals(uri.getRawAuthority()) && "/sparql".equals(uri.getRawPath())
                && uri.getQuery() != null && uri.getQuery().matches(
                "format=json&query=SELECT DISTINCT \\?imdb WHERE \\{ \\?film wdt:P4947 \"[1-9][0-9]{0,9}\"; wdt:P345 \\?imdb \\} LIMIT 2")) return uri;
        return null;
    }

    // Logos podem ser HTTP, sem extensão ou vir com cabeçalhos genéricos em
    // WebViews antigos. Buscar fora do WebView evita bloqueio de mixed content
    // sem permitir scripts ou navegação remota na origem que tem a ponte.
    private static WebResourceResponse channelLogo(String address) {
        URI target = http(address);
        for (int redirects = 0; target != null && redirects <= 3; redirects++) {
            HttpURLConnection connection = null;
            boolean streaming = false;
            try {
                connection = (HttpURLConnection) target.toURL().openConnection();
                connection.setConnectTimeout(7000);
                connection.setReadTimeout(10000);
                connection.setUseCaches(false);
                connection.setInstanceFollowRedirects(false);
                connection.setRequestProperty("User-Agent", USER_AGENT);
                connection.setRequestProperty("Accept", "image/avif,image/webp,image/apng,image/*,*/*;q=0.8");
                int status = connection.getResponseCode();
                if (status >= 300 && status < 400 && redirects < 3) {
                    String location = connection.getHeaderField("Location");
                    target = location == null ? null : http(target.resolve(location).toString());
                    continue;
                }
                if (status != 200) return failure(404);
                long length = connection.getContentLength();
                if (length > 12L * 1024 * 1024) return failure(413);
                String type = connection.getContentType();
                type = type == null ? "" : type.split(";", 2)[0].trim().toLowerCase(java.util.Locale.ROOT);
                PushbackInputStream image = new PushbackInputStream(connection.getInputStream(), 16);
                byte[] prefix = new byte[16];
                int used = 0, n;
                while (used < prefix.length && (n = image.read(prefix, used, prefix.length - used)) > 0) used += n;
                if (used > 0) image.unread(prefix, 0, used);
                // Alguns painéis retornam application/octet-stream para a logo.
                if (!type.startsWith("image/")) {
                    if (used >= 8 && (prefix[0] & 255) == 0x89 && prefix[1] == 'P' && prefix[2] == 'N' && prefix[3] == 'G') type = "image/png";
                    else if (used >= 3 && (prefix[0] & 255) == 0xff && (prefix[1] & 255) == 0xd8 && (prefix[2] & 255) == 0xff) type = "image/jpeg";
                    else if (used >= 6 && prefix[0] == 'G' && prefix[1] == 'I' && prefix[2] == 'F') type = "image/gif";
                    else if (used >= 12 && prefix[0] == 'R' && prefix[1] == 'I' && prefix[2] == 'F' && prefix[3] == 'F'
                            && prefix[8] == 'W' && prefix[9] == 'E' && prefix[10] == 'B' && prefix[11] == 'P') type = "image/webp";
                    else { image.close(); return failure(404); }
                }
                final HttpURLConnection source = connection;
                InputStream body = new FilterInputStream(image) {
                    private long remaining = 12L * 1024 * 1024;
                    @Override public int read() throws IOException {
                        if (remaining <= 0) return -1;
                        int value = super.read();
                        if (value >= 0) remaining--;
                        return value;
                    }
                    @Override public int read(byte[] data, int off, int len) throws IOException {
                        if (remaining <= 0) return -1;
                        int count = in.read(data, off, (int) Math.min(len, remaining));
                        if (count > 0) remaining -= count;
                        return count;
                    }
                    @Override public void close() throws IOException {
                        try { super.close(); } finally { source.disconnect(); }
                    }
                };
                streaming = true;
                return new WebResourceResponse(type, null, 200, "OK", headers(), body);
            } catch (IOException | RuntimeException error) {
                return failure(502);
            } finally {
                if (!streaming && connection != null) connection.disconnect();
            }
        }
        return failure(404);
    }

    private static WebResourceResponse panel(String endpoint) {
        URI target = http(endpoint);
        if (target == null || target.getRawQuery() == null) return failure(400);
        boolean xml = target.getRawPath().endsWith("/xmltv.php");
        if (!xml && !target.getRawPath().endsWith("/player_api.php")) return failure(400);
        return download(target, xml, false);
    }

    // WebView chama shouldInterceptRequest fora da UI. Entregar o corpo como
    // stream evita uma cópia extra (e um evaluateJavascript gigante) por playlist.
    private static WebResourceResponse download(URI target, boolean xml, boolean wallpaper) {
        HttpURLConnection connection = null;
        boolean streaming = false;
        try {
            connection = (HttpURLConnection) target.toURL().openConnection();
            connection.setConnectTimeout(wallpaper ? 2000 : 9000);
            connection.setReadTimeout(wallpaper ? 2000 : 18000);
            connection.setUseCaches(false);
            connection.setInstanceFollowRedirects(false);
            connection.setRequestProperty("User-Agent", USER_AGENT);
            connection.setRequestProperty("Accept", xml ? "application/xml,text/xml,*/*" : "application/json,text/plain,*/*");
            int status = connection.getResponseCode();
            // Não encaminhar as credenciais para outro host via redirecionamento.
            if (status < 200 || status >= 300) return failure(status >= 400 && status <= 599 ? status : 400);
            final HttpURLConnection source = connection;
            InputStream body = new FilterInputStream(source.getInputStream()) {
                @Override public void close() throws IOException {
                    try { super.close(); } finally { source.disconnect(); }
                }
            };
            streaming = true;
            return new WebResourceResponse(xml ? "application/xml" : "application/json", "UTF-8", 200, "OK", headers(), body);
        } catch (SocketTimeoutException timeout) {
            return failure(504);
        } catch (IOException | RuntimeException error) {
            return failure(502);
        } finally {
            if (!streaming && connection != null) connection.disconnect();
        }
    }
}
