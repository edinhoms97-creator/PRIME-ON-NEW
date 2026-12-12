package com.primeon.stream;

import android.os.SystemClock;
import android.view.KeyEvent;
import android.view.TextureView;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;

import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;

import java.io.InputStream;
import java.net.InetAddress;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import okhttp3.HttpUrl;
import okhttp3.mockwebserver.Dispatcher;
import okhttp3.mockwebserver.MockResponse;
import okhttp3.mockwebserver.MockWebServer;
import okhttp3.mockwebserver.RecordedRequest;
import okio.Buffer;

import static org.junit.Assert.*;

/** WebView, ponte, Keystore e MediaPlayer reais; apenas o provedor é simulado. */
@RunWith(AndroidJUnit4.class)
public final class PlaybackTest {
    private static final String TITLE = "Teste nativo";
    private final String password = UUID.randomUUID().toString();
    private ActivityScenario<MainActivity> scenario;

    @Test public void loginPlaybackBackAndCachedRelaunch() throws Exception {
        try (MockWebServer panel = new MockWebServer();
             InputStream source = InstrumentationRegistry.getInstrumentation().getContext()
                     .getAssets().open("fixture.mp4")) {
            Buffer movie = new Buffer();
            movie.readFrom(source);
            panel.setDispatcher(new Dispatcher() {
                @Override public MockResponse dispatch(RecordedRequest request) {
                    HttpUrl url = request.getRequestUrl();
                    String path = url.encodedPath();
                    if (path.equals("/movie/teste/" + password + "/7.mp4")) {
                        String range = request.getHeader("Range");
                        long start = range == null ? 0 : Long.parseLong(range.substring(6, range.indexOf('-')));
                        if (start >= movie.size()) return new MockResponse().setResponseCode(416);
                        MockResponse response = new MockResponse().setHeader("Content-Type", "video/mp4")
                                .setHeader("Accept-Ranges", "bytes");
                        if (range != null) response.setResponseCode(206).setHeader("Content-Range",
                                "bytes " + start + "-" + (movie.size() - 1) + "/" + movie.size());
                        Buffer segment = new Buffer();
                        movie.copyTo(segment, start, movie.size() - start);
                        return response.setBody(segment);
                    }
                    if (!path.equals("/player_api.php") || !password.equals(url.queryParameter("password"))
                            || !"teste".equals(url.queryParameter("username"))) {
                        return new MockResponse().setResponseCode(401);
                    }
                    String action = url.queryParameter("action");
                    String data = "[]";
                    if (action == null) data = "{\"user_info\":{\"auth\":1,\"status\":\"Active\"}}";
                    if ("get_vod_streams".equals(action)) data = "[{\"stream_id\":7,\"name\":\"" + TITLE
                            + "\",\"container_extension\":\"mp4\"}]";
                    if ("get_vod_info".equals(action)) data = "{\"info\":{\"plot\":\"Ficha local\"}}";
                    // Sem cabeçalhos CORS: a consulta precisa atravessar AppClient.
                    return new MockResponse().setHeader("Content-Type", "application/json").setBody(data);
                }
            });
            panel.start(InetAddress.getLoopbackAddress(), 0);
            try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
                scenario = app;
                String ready = "!document.getElementById('splash') && document.querySelector('.brand-logo')?.naturalWidth === 256";
                await("abertura, logo e login", ready + " && document.querySelector('.login-btn') && window.PrimeNative?.apiVersion() === 2");
                js("document.querySelectorAll('.field input').forEach((el,i) => el.value = ["
                        + JSONObject.quote(panel.url("/").toString()) + ",'teste','" + password + "'][i]);"
                        + "document.querySelector('.login-btn').click()");
                String loaded = "document.querySelector('.hero-plot')?.textContent === 'Ficha local'";
                await("playlist e ficha via Xtream", loaded);
                assertEquals(8, panel.getRequestCount()); // autenticação, seis listas, uma ficha
                // Entregar o OK do controle ao WebView real, sem simular o gesto em JS.
                js("document.querySelector('.tile-card').focus({preventScroll:true})");
                app.onActivity(activity -> activity.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_DPAD_CENTER)));
                String added = "document.querySelector('.tile-card .wl-btn')?.getAttribute('aria-pressed') === 'true'";
                try {
                    await("OK longo adiciona à Watch List", added);
                } finally {
                    app.onActivity(activity -> activity.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_DPAD_CENTER)));
                }
                assertEquals("true", js(added));
                js("document.querySelector('.hero-actions .btn-primary').click()");
                await("progresso do MP4", "document.documentElement.classList.contains('native-player')"
                        + " && Number(document.querySelector('.seek-input')?.value) > 0.3");
                app.onActivity(activity -> {
                    TextureView texture = find(activity.getWindow().getDecorView(), TextureView.class);
                    assertNotNull("Vídeo nativo ausente", texture);
                    assertEquals(4.0 / 3.0, (double) texture.getWidth() / texture.getHeight(), 0.01);
                    View frame = (View) texture.getParent();
                    assertTrue(texture.getWidth() <= frame.getWidth() && texture.getHeight() <= frame.getHeight());
                });
                js("document.querySelector('.pbtn.is-main').click()");
                await("pausa", "document.querySelector('.pbtn.is-main')?.getAttribute('aria-label') === 'Reproduzir'");
                app.onActivity(MainActivity::onBackPressed);
                await("Voltar", "!document.querySelector('.player') && !window.primeMediaEvent");
                app.onActivity(activity -> assertNull(find(activity.getWindow().getDecorView(), TextureView.class)));
                int requests = panel.getRequestCount();
                app.recreate();
                await("sessão, Watch List e IndexedDB após recriar a Activity", ready + " && " + loaded + " && " + added);
                assertEquals(requests, panel.getRequestCount());
                js("document.querySelector('.header .avatar').click(); document.querySelector('.menu-item.is-danger').click()");
                await("logout", "document.querySelector('.login-btn') && window.PrimeNative.readSession() === ''");
            }
        }
    }

    private static <T extends View> T find(View root, Class<T> type) {
        if (type.isInstance(root)) return type.cast(root);
        if (root instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) root;
            for (int i = 0; i < group.getChildCount(); i++) {
                T match = find(group.getChildAt(i), type);
                if (match != null) return match;
            }
        }
        return null;
    }

    private String js(String code) throws InterruptedException {
        CountDownLatch done = new CountDownLatch(1);
        AtomicReference<String> result = new AtomicReference<>();
        scenario.onActivity(activity -> {
            WebView view = find(activity.getWindow().getDecorView(), WebView.class);
            assertNotNull("WebView ausente", view);
            view.evaluateJavascript(code, value -> { result.set(value); done.countDown(); });
        });
        assertTrue("WebView não respondeu", done.await(10, TimeUnit.SECONDS));
        return result.get();
    }

    private void await(String step, String expression) throws InterruptedException {
        long until = SystemClock.elapsedRealtime() + 25000;
        while (SystemClock.elapsedRealtime() < until) {
            if ("true".equals(js(expression))) return;
            SystemClock.sleep(150);
        }
        fail("Tempo esgotado: " + step + ". " + js("document.querySelector('.login-msg, .err-text')?.textContent"));
    }
}
