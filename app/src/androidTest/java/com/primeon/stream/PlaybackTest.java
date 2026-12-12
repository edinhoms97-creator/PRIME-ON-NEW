package com.primeon.stream;

import android.app.Instrumentation;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Rect;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PatternMatcher;
import android.os.SystemClock;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.PixelCopy;
import android.view.TextureView;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.inputmethod.InputMethodManager;
import android.content.Context;
import android.webkit.WebView;

import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;

import java.io.InputStream;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.InetAddress;
import java.util.Arrays;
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
                     .getAssets().open("fixture.mp4");
             InputStream channel = InstrumentationRegistry.getInstrumentation().getContext()
                     .getAssets().open("fixture.ts");
             InputStream larger = InstrumentationRegistry.getInstrumentation().getContext()
                     .getAssets().open("high.ts")) {
            Buffer movie = new Buffer();
            movie.readFrom(source);
            Buffer live = new Buffer();
            live.readFrom(channel);
            Buffer high = new Buffer();
            high.readFrom(larger);
            panel.setDispatcher(new Dispatcher() {
                @Override public MockResponse dispatch(RecordedRequest request) {
                    HttpUrl url = request.getRequestUrl();
                    String path = url.encodedPath();
                    String stream = "/live/teste/" + password + "/8";
                    String series = "/series/teste/" + password + "/";
                    if (path.equals(series + "51.m3u8")) {
                        return new MockResponse().setHeader("Content-Type", "application/vnd.apple.mpegurl")
                                .setBody("#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=150000,RESOLUTION=160x120\nlow.m3u8\n"
                                        + "#EXT-X-STREAM-INF:BANDWIDTH=300000,RESOLUTION=320x240\nhigh.m3u8\n");
                    }
                    if (path.equals(series + "low.m3u8") || path.equals(series + "high.m3u8")) {
                        return new MockResponse().setHeader("Content-Type", "application/vnd.apple.mpegurl")
                                .setBody("#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:26\n#EXTINF:25,\n"
                                        + (path.endsWith("low.m3u8") ? "low.ts" : "high.ts") + "\n#EXT-X-ENDLIST\n");
                    }
                    if (path.equals(stream + ".m3u8")) {
                        return new MockResponse().setHeader("Content-Type", "application/vnd.apple.mpegurl")
                                .setBody("#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:26\n"
                                        + "#EXT-X-MEDIA-SEQUENCE:0\n#EXTINF:25,\n8.ts\n#EXT-X-ENDLIST\n");
                    }
                    boolean isTs = path.equals(stream + ".ts") || path.equals(series + "low.ts") || path.equals(series + "high.ts");
                    if (isTs || path.equals("/movie/teste/" + password + "/7.mp4") || path.equals(series + "50.mp4")) {
                        Buffer file = path.equals(series + "high.ts") ? high : isTs ? live : movie;
                        String range = request.getHeader("Range");
                        long start = range == null ? 0 : Long.parseLong(range.substring(6, range.indexOf('-')));
                        if (start >= file.size()) return new MockResponse().setResponseCode(416);
                        MockResponse response = new MockResponse().setHeader("Content-Type", isTs ? "video/mp2t" : "video/mp4")
                                .setHeader("Accept-Ranges", "bytes");
                        if (range != null) response.setResponseCode(206).setHeader("Content-Range",
                                "bytes " + start + "-" + (file.size() - 1) + "/" + file.size());
                        Buffer segment = new Buffer();
                        file.copyTo(segment, start, file.size() - start);
                        return response.setBody(segment);
                    }
                    if (!path.equals("/player_api.php") || !password.equals(url.queryParameter("password"))
                            || !"teste".equals(url.queryParameter("username"))) {
                        return new MockResponse().setResponseCode(401);
                    }
                    String action = url.queryParameter("action");
                    String art = AppClient.START.replace("index.html", "assets/img/");
                    String data = "[]";
                    if (action == null) data = "{\"user_info\":{\"auth\":1,\"status\":\"Active\"}}";
                    if ("get_live_categories".equals(action)) data = "[{\"category_id\":5,\"category_name\":\"Esportes\"}]";
                    if ("get_live_streams".equals(action)) data = "[{\"stream_id\":8,\"name\":\"TV local\","
                            + "\"stream_icon\":\"" + art + "logo-espn.png\"},"
                            + "{\"stream_id\":9,\"name\":\"TV esportiva\",\"category_id\":5}]";
                    if ("get_simple_data_table".equals(action)) {
                        long now = System.currentTimeMillis() / 1000;
                        data = "{\"epg_listings\":[{\"title\":\"Jornal local\",\"start_timestamp\":" + (now - 1500)
                                + ",\"stop_timestamp\":" + (now + 300) + "},{\"title\":\"Esporte local\",\"start_timestamp\":"
                                + (now + 300) + ",\"stop_timestamp\":" + (now + 4500) + "}]}";
                    }
                    if ("get_series".equals(action)) data = "[{\"series_id\":2,\"name\":\"Série local\","
                            + "\"cover\":\"" + art + "poster-eclipse.jpg\"}]";
                    if ("get_series_info".equals(action)) data = "{\"episodes\":{"
                            + "\"1\":[{\"id\":50,\"episode_num\":1,\"title\":\"Primeiro\"}],"
                            + "\"2\":[{\"id\":51,\"episode_num\":1,\"title\":\"Segundo\",\"container_extension\":\"m3u8\"}]}}";
                    if ("get_vod_streams".equals(action)) data = "[{\"stream_id\":7,\"name\":\"" + TITLE
                            + "\",\"container_extension\":\"mp4\",\"stream_icon\":\"" + art + "poster-o-confronto.jpg\"}]";
                    if ("get_vod_info".equals(action)) {
                        data = "{\"info\":{\"plot\":\"Ficha local\",\"backdrop_path\":[\"" + art + "poster-o-confronto.jpg\"],"
                                + "\"fanart\":\"" + art + "hist-1.jpg\"}}";
                    }
                    // Sem cabeçalhos CORS: a consulta precisa atravessar AppClient.
                    return new MockResponse().setHeader("Content-Type", "application/json").setBody(data);
                }
            });
            panel.start(InetAddress.getLoopbackAddress(), 0);
            try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
                scenario = app;
                phase("login");
                String ready = "!document.getElementById('splash') && !document.querySelector('.brand-logo')";
                await("abertura e login sem logo", ready + " && document.querySelector('.login-users') && window.PrimeNative?.apiVersion() === 2");
                checkTvSplash();
                app.onActivity(activity -> assertEquals(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING,
                        activity.getWindow().getAttributes().softInputMode & WindowManager.LayoutParams.SOFT_INPUT_MASK_ADJUST));
                js("document.querySelectorAll('.field input').forEach((el,i) => el.value = ["
                        + JSONObject.quote(panel.url("/").toString()) + ",'teste','" + password + "'][i]);"
                        + "document.querySelector('.login-btn').click()");
                String loaded = "document.querySelector('.hero-plot')?.textContent === 'Ficha local'"
                        + " && document.querySelector('.hero-media img')?.src.endsWith('/hist-1.jpg')"
                        + " && getComputedStyle(document.querySelector('.hero-media img')).objectFit === 'contain'";
                await("playlist, ficha e Hero horizontal via Xtream", loaded);
                assertEquals(8, panel.getRequestCount()); // autenticação, seis listas, uma ficha
                // A Home posiciona o foco no primeiro frame, que pode vir depois da ficha local.
                await("foco inicial da Home", "document.activeElement === document.querySelector('.hero-actions .btn-primary')");
                js("document.querySelector('.tile-card').focus({preventScroll:true})");
                await("foco no card", "document.activeElement === document.querySelector('.tile-card')");
                await("marca separada de Home e capa com área visível", "(() => {"
                        + "const img = document.querySelector('.tile-card img');"
                        + "return document.querySelector('.brand').getBoundingClientRect().right"
                        + " < document.querySelector('[data-nav=home]').getBoundingClientRect().left"
                        + " && img?.naturalWidth > 0 && img.width >= img.closest('button').clientWidth - 1"
                        + " && img.height > 0; })()");
                // Entregar o OK do controle ao WebView real, sem simular o gesto em JS.
                app.onActivity(activity -> activity.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_DPAD_CENTER)));
                String added = "document.querySelector('.tile-card .wl-btn')?.getAttribute('aria-pressed') === 'true'";
                try {
                    await("OK longo adiciona à Watch List", added);
                } finally {
                    app.onActivity(activity -> activity.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_DPAD_CENTER)));
                }
                assertEquals("true", js(added));
                phase("Hero e ficha");
                js("document.querySelector('.hero-actions .btn-ghost').click()");
                await("mesmo fundo nos detalhes", "document.querySelector('.detail-bg img')?.src.endsWith('/hist-1.jpg')");
                await("capa 2:3 e opções separadas na ficha", "(() => {"
                        + "const rect = s => document.querySelector(s).getBoundingClientRect();"
                        + "const cover = rect('.detail-poster'), play = rect('.detail-actions .btn-primary'), "
                        + "list = rect('.detail-actions .btn-ghost');"
                        + "return Math.abs(cover.height - 1.5*cover.width) < 1 && cover.right < play.left"
                        + " && play.right < list.left && play.y === list.y && play.height === list.height"
                        + " && list.right < innerWidth && list.bottom <= innerHeight; })()");
                js("document.querySelector('.detail-close').click()");
                await("fundo ao voltar à Home", loaded + " && " + added);
                assertEquals(8, panel.getRequestCount());
                phase("MP4");
                js("document.querySelector('.hero-actions .btn-primary').click()");
                await("progresso do MP4", "document.documentElement.classList.contains('native-player')"
                        + " && Number(document.querySelector('.seek-input')?.value) > 0.3");
                int[] movieFrame = new int[4];
                app.onActivity(activity -> {
                    TextureView texture = find(activity.getWindow().getDecorView(), TextureView.class);
                    assertNotNull("Vídeo nativo ausente", texture);
                    assertEquals(4.0 / 3.0, (double) texture.getWidth() / texture.getHeight(), 0.01);
                    movieFrame[0] = texture.getLeft();
                    movieFrame[1] = texture.getTop();
                    movieFrame[2] = texture.getWidth();
                    movieFrame[3] = texture.getHeight();
                    View frame = (View) texture.getParent();
                    assertTrue(texture.getWidth() <= frame.getWidth() && texture.getHeight() <= frame.getHeight());
                });
                checkVideoClick("Pausar");
                js("document.querySelector('.pbtn.is-main').click()");
                await("pausa", "document.querySelector('.pbtn.is-main')?.getAttribute('aria-label') === 'Reproduzir'");
                checkVideoClick("Reproduzir");
                checkMovieOptions();
                app.onActivity(MainActivity::onBackPressed);
                await("Voltar", "!document.querySelector('.player') && !window.primeMediaEvent");
                app.onActivity(activity -> assertNull(find(activity.getWindow().getDecorView(), TextureView.class)));
                app.onActivity(activity -> assertEquals(-1f, activity.getWindow().getAttributes().screenBrightness, .01));
                checkSeries();
                int requests = panel.getRequestCount();
                phase("reabrir");
                app.recreate();
                await("sessão, Watch List e IndexedDB após recriar a Activity", ready + " && " + loaded + " && " + added);
                assertEquals(requests, panel.getRequestCount());
                phase("guia");
                js("document.querySelector('[data-nav=tv]').click()");
                await("card e logo do canal sem redução", "(() => {"
                        + "const img = document.querySelector('.ch-logo img');"
                        + "return img?.naturalWidth > 0 && img.width >= Math.min(img.naturalWidth, img.closest('button').clientWidth * .6)"
                        + " && img.height > 0 && getComputedStyle(img).objectFit === 'contain'; })()");
                js("document.querySelector('.ch-card').click()");
                String guide = "document.querySelector('.is-preview .guide-now')?.textContent === 'Jornal local'"
                        + " && document.querySelector('.guide-epg')?.textContent.includes('Esporte local')"
                        + " && !document.querySelector('.player button')";
                await("prévia e EPG", guide + " && !!document.querySelector('.player-loading.hidden')");
                TextureView preview = checkChannel(true, false);
                // O segundo canal tem EPG, mas não tem sinal no painel de teste.
                // Percorrer a lista e as pastas não pode liberar a transmissão local.
                press(KeyEvent.KEYCODE_DPAD_DOWN);
                await("ler outro EPG sem sintonizar", guide
                        + " && document.querySelector('.guide-station')?.textContent.includes('TV esportiva')"
                        + " && document.querySelector('.guide-name')?.textContent === 'TV local'");
                press(KeyEvent.KEYCODE_DPAD_LEFT);
                await("foco na pasta", "document.activeElement === document.querySelector('.guide-category')");
                press(KeyEvent.KEYCODE_DPAD_RIGHT);
                await("pasta seguinte", "document.activeElement.textContent === 'Esportes' && " + guide);
                press(KeyEvent.KEYCODE_DPAD_LEFT);
                await("pasta anterior", "document.activeElement.textContent === 'TODOS OS CANAIS'");
                press(KeyEvent.KEYCODE_DPAD_DOWN);
                await("voltar à lista", "document.activeElement === document.querySelector('.guide-channels')"
                        + " && document.querySelector('.guide-channel.is-cursor b')?.textContent === 'TV local'");
                press(KeyEvent.KEYCODE_DPAD_CENTER);
                await("player em tela cheia", "!!document.querySelector('.player-hud')");
                assertSame(preview, checkChannel(false, true));
                // O aspecto original volta ao quadro 4:3 do filme, sem recriar o vídeo.
                press(KeyEvent.KEYCODE_DPAD_DOWN);
                press(KeyEvent.KEYCODE_DPAD_DOWN);
                await("EPG em tela cheia sem trocar canal", "document.activeElement.matches('.epg-program')"
                        + " && document.activeElement.textContent.includes('Esporte local')"
                        + " && document.querySelector('.player-title').textContent === 'TV local'");
                String aspect = "document.querySelector('.aspect-button').click();";
                js(aspect + "document.querySelector('.pmenu [data-value=contain]').click()");
                assertSame(preview, checkChannel(false, false));
                app.onActivity(activity -> assertArrayEquals(movieFrame, new int[]{
                        preview.getLeft(), preview.getTop(), preview.getWidth(), preview.getHeight() }));
                js(aspect + "document.querySelector('.pmenu [data-value=fill]').click()");
                assertSame(preview, checkChannel(false, true));
                checkVideoClick("Pausar");
                app.onActivity(MainActivity::onBackPressed);
                await("voltar ao mini player", guide);
                assertSame(preview, checkChannel(true, false));
                app.onActivity(MainActivity::onBackPressed);
                await("fechar guia", "!document.querySelector('.player') && !window.primeMediaEvent");
                app.onActivity(activity -> {
                    assertNull(find(activity.getWindow().getDecorView(), TextureView.class));
                    assertFalse(activity.getSharedPreferences("primeon", 0).getAll().toString().contains(password));
                });
                phase("reentrada");
                logout();
                app.recreate();
                await("usuários após reabrir", ready + " && !!document.querySelector('.login-users')");
                checkQuickAccess(); // O mesmo login deve continuar disponível para reconectar.
                js("document.querySelector('.login-users').click()");
                await("usuário salvo", "document.querySelector('.users-select')?.textContent.startsWith('teste')");
                js("document.querySelector('.users-select').click()");
                await("reconectar com acesso do Keystore", loaded + " && " + added);
                logout();
                js("document.querySelector('.login-users').click()");
                await("remover usuário", "!!document.querySelector('.users-remove')");
                js("document.querySelector('.users-remove').click();document.querySelector('.users-remove').click()");
                await("lista vazia", "!!document.querySelector('.users-empty') && window.PrimeNative.readUsers() === ''");
            }
        }
    }

    // Mesmo no emulador de telefone, exercitar a composição nativa da TV
    // sobre o WebView, com a própria arte de produção, antes de entrar na conta.
    private void checkTvSplash() throws InterruptedException {
        phase("splash de TV");
        AtomicReference<TvSplash> splash = new AtomicReference<>();
        CountDownLatch painted = new CountDownLatch(1), hidden = new CountDownLatch(1);
        int[] bounds = new int[4];
        long begin = SystemClock.elapsedRealtime();
        scenario.onActivity(activity -> {
            WebView web = find(activity.getWindow().getDecorView(), WebView.class);
            // O login foca o campo URL; o teclado do emulador pode manter
            // outra janela em foco. Fechá-lo antes de observar a camada de TV.
            ((InputMethodManager) activity.getSystemService(Context.INPUT_METHOD_SERVICE))
                    .hideSoftInputFromWindow(web.getWindowToken(), 0);
            web.clearFocus();
            ViewGroup root = (ViewGroup) web.getParent();
            TvSplash art = new TvSplash(activity);
            splash.set(art);
            root.addView(art, new ViewGroup.LayoutParams(-1, -1));
            art.addOnAttachStateChangeListener(new View.OnAttachStateChangeListener() {
                @Override public void onViewAttachedToWindow(View v) {}
                @Override public void onViewDetachedFromWindow(View v) { hidden.countDown(); }
            });
            art.getViewTreeObserver().addOnPreDrawListener(new android.view.ViewTreeObserver.OnPreDrawListener() {
                @Override public boolean onPreDraw() {
                    if (art.getDrawable() != null && art.hasWindowFocus() && art.getWidth() > 0 && art.getHeight() > 0) {
                        art.getViewTreeObserver().removeOnPreDrawListener(this);
                        int[] pos = new int[2];
                        if (Build.VERSION.SDK_INT >= 26) art.getLocationInWindow(pos);
                        else art.getLocationOnScreen(pos);
                        int w = Math.min(art.getWidth(), art.getHeight() * 16 / 9), h = w * 9 / 16;
                        bounds[0] = pos[0] + (art.getWidth() - w) / 2;
                        bounds[1] = pos[1] + (art.getHeight() - h) / 2;
                        bounds[2] = w;
                        bounds[3] = h;
                        art.postOnAnimation(painted::countDown);
                    }
                    return true;
                }
            });
        });
        boolean didPaint = painted.await(5, TimeUnit.SECONDS);
        if (!didPaint) {
            AtomicReference<String> state = new AtomicReference<>();
            scenario.onActivity(activity -> {
                TvSplash art = splash.get();
                state.set("anexada=" + art.isAttachedToWindow() + ", foco=" + art.hasWindowFocus()
                        + ", arte=" + (art.getDrawable() != null) + ", tamanho=" + art.getWidth() + "x" + art.getHeight()
                        + ", visibilidade=" + art.getVisibility() + ", janela=" + activity.hasWindowFocus());
            });
            String focus = "";
            try (BufferedReader lines = new BufferedReader(new InputStreamReader(
                    new android.os.ParcelFileDescriptor.AutoCloseInputStream(
                            InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand("dumpsys window"))))) {
                String line;
                while ((line = lines.readLine()) != null) {
                    if (line.contains("mCurrentFocus") || line.contains("mFocusedApp")) focus += line.trim() + "; ";
                }
            } catch (Exception ignored) { focus = "erro ao obter foco"; }
            fail("Arte não desenhada: " + state.get() + "; " + focus);
        }
        SystemClock.sleep(160);
        Bitmap image = channelFrame(bounds);
        // A faixa central e a inferior também precisam ter a arte, não o login.
        for (int zone = 0; zone < 3; zone++) {
            int bright = 0;
            int step = Math.max(1, image.getHeight() / 100);
            for (int y = zone * image.getHeight() / 3; y < (zone + 1) * image.getHeight() / 3; y += step) {
                for (int x = 0; x < image.getWidth(); x += step) {
                    int pixel = image.getPixel(x, y);
                    if (Color.red(pixel) > 160 && Color.red(pixel) > Color.green(pixel) + 50) bright++;
                }
            }
            assertTrue("Faltou a arte no terço " + zone, bright > 25);
        }
        image.recycle();
        scenario.onActivity(activity -> splash.get().pageReady());
        assertTrue("Abertura não saiu", hidden.await(5, TimeUnit.SECONDS));
        assertTrue("Abertura curta demais", SystemClock.elapsedRealtime() - begin >= 1750);
        scenario.onActivity(activity -> find(activity.getWindow().getDecorView(), WebView.class).requestFocus());
    }

    private void checkMovieOptions() throws InterruptedException {
        phase("velocidade e faixas");
        await("resolução real do vídeo e botão de faixas", "document.querySelector('.player-resolution')?.textContent === '120p'"
                + " && !document.querySelector('.tracks-button').hidden && document.querySelector('.quality-button').hidden");
        js("(() => {const send=window.primeMediaEvent;window.primeMediaEvent=(...args)=>{"
                + "if(args[1]==='features')window.lastTracks=args[6];send(...args)};})()");
        js("document.querySelector('.speed-button').click();document.querySelector('.pmenu [data-value=\\\"1.5\\\"]').click()");
        await("escolher velocidade sem tirar da pausa", "window.lastTracks?.rate === 1.5 && "
                + "document.querySelector('.is-main').getAttribute('aria-label') === 'Reproduzir'");
        assertEquals("2", js("window.lastTracks.audio.length"));
        js("document.querySelector('.tracks-button').click();"
                + "document.querySelector('.pmenu-option[data-value^=audio][aria-pressed=false]').click()");
        await("segunda faixa de áudio", "window.lastTracks.audio[1].selected");
        js("document.querySelector('.tracks-button').click();"
                + "document.querySelectorAll('.pmenu-option[data-value^=subtitles]')[1].click()");
        await("selecionar legenda do MP4", "window.lastTracks.subtitles[0]?.selected");
        js("document.querySelector('.pbtn[title^=Avançar]').click();document.querySelector('.pbtn.is-main').click()");
        await("vídeo e legenda após busca", "Number(document.querySelector('.seek-input')?.value) > 11"
                + " && document.querySelector('.player-caption')?.textContent.includes('Segunda legenda')");
        js("document.querySelector('.tracks-button').click();document.querySelector('.pmenu-option[data-value^=subtitles]').click()");
        await("desligar legenda", "!document.querySelector('.player-caption').textContent && !window.lastTracks.subtitles[0].selected");
        js("document.querySelector('.pbtn[title^=Voltar][class~=round]').click()");
        await("retroceder 10 segundos", "Number(document.querySelector('.seek-input')?.value) < 9");
        if ("true".equals(js("PrimeNative.isPhone()"))) {
            js("const light = document.querySelector('.brightness input');light.value=.42;light.dispatchEvent(new Event('input'))");
            scenario.onActivity(activity -> assertEquals(.42, activity.getWindow().getAttributes().screenBrightness, .01));
        } else assertEquals("0", js("document.querySelectorAll('.player-level').length"));
    }

    private void checkSeries() throws InterruptedException {
        phase("série e qualidade HLS");
        js("document.querySelector('.tile-card[data-key^=series]').click()");
        await("ficha de série", "!!document.querySelector('.ep')");
        js("document.querySelector('.ep').click()");
        await("primeiro episódio", "document.querySelector('.player-sub')?.textContent.includes('S01E01')"
                + " && Number(document.querySelector('.seek-input')?.value) > .2");
        js("document.querySelector('.next-episode').click();(() => {const send=window.primeMediaEvent;window.lastTracks=null;"
                + "window.primeMediaEvent=(...args)=>{if(args[1]==='features')window.lastTracks=args[6];send(...args)};})()");
        await("próxima temporada com duas variantes", "document.querySelector('.player-sub')?.textContent.includes('S02E01')"
                + " && window.lastTracks?.levels.length === 2 && window.lastTracks.height > 0 && document.querySelector('.next-episode').hidden");
        String level = "120".equals(js("window.lastTracks.height")) ? "1" : "0";
        js("document.querySelector('.player-meta .circle:last-child').click();"
                + "Array.from(document.querySelectorAll('.pmenu-option')).find(b=>b.textContent==='Qualidade').click();"
                + "document.querySelector('.pmenu-option[data-value=\\\"" + level + "\\\"]').click()");
        await("mudar a resolução do decoder", "window.lastTracks.quality === " + level
                + " && window.lastTracks.height === " + (level.equals("1") ? 240 : 120));
        scenario.onActivity(MainActivity::onBackPressed);
        await("fechar episódio", "!document.querySelector('.player') && !!document.querySelector('.detail-close')");
        js("document.querySelector('.detail-close').click()");
        await("Home após série", "!!document.querySelector('.tile-card')");
    }

    private void press(int code) {
        scenario.onActivity(activity -> {
            activity.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, code));
            activity.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, code));
        });
    }

    private void checkQuickAccess() throws Exception {
        await("QR Code local", "!document.getElementById('splash') && document.querySelector('.login-qr img')?.naturalWidth === 1024");
        if ("false".equals(js("window.PrimeNative.canOpenQuickAccess()"))) {
            assertEquals("true", js("document.querySelector('.login-qr').matches('div[role=img]:not([tabindex])')"));
            return;
        }
        assertEquals("true", js("document.querySelector('a.login-qr')?.href === 'https://wa.link/dlcvup'"));
        JSONArray center = new JSONArray(js("(() => { const r = document.querySelector('.login-qr-code').getBoundingClientRect();"
                + "const x = (r.left+r.right)/2, y = (r.top+r.bottom)/2;"
                + "return [x/innerWidth, y/innerHeight, !!document.elementFromPoint(x,y)?.closest('a.login-qr')] })()"));
        assertTrue("QR Code fora da área de toque", center.getBoolean(2));
        // Interceptar a Intent antes de abrir qualquer aplicativo ou acessar a rede.
        Instrumentation runner = InstrumentationRegistry.getInstrumentation();
        IntentFilter link = new IntentFilter(Intent.ACTION_VIEW);
        link.addDataScheme("https");
        link.addDataAuthority("wa.link", null);
        link.addDataPath("/dlcvup", PatternMatcher.PATTERN_LITERAL);
        Instrumentation.ActivityMonitor monitor = runner.addMonitor(link, null, true);
        try {
            // Coordenadas locais do WebView: não injetar eventos em janelas do sistema.
            long now = SystemClock.uptimeMillis();
            for (int action : new int[]{MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP}) {
                scenario.onActivity(activity -> {
                    WebView web = find(activity.getWindow().getDecorView(), WebView.class);
                    float x = (float) (center.optDouble(0) * web.getWidth());
                    float y = (float) (center.optDouble(1) * web.getHeight());
                    MotionEvent event = MotionEvent.obtain(now, SystemClock.uptimeMillis(), action, x, y, 0);
                    event.setSource(InputDevice.SOURCE_TOUCHSCREEN);
                    try { assertTrue("WebView recusou o toque", web.dispatchTouchEvent(event)); }
                    finally { event.recycle(); }
                });
                if (action == MotionEvent.ACTION_DOWN) SystemClock.sleep(60);
            }
            while (monitor.getHits() == 0 && SystemClock.uptimeMillis() - now < 5000) SystemClock.sleep(100);
            assertEquals("Toque no QR Code deve abrir o link externo", 1, monitor.getHits());
            assertEquals("true", js("location.hash === '#/login' && !!document.querySelector('.login-btn')"));
        } finally {
            runner.removeMonitor(monitor);
        }
    }

    private void checkVideoClick(String action) throws InterruptedException {
        String after = js("document.querySelector('.player-frame').click();"
                + "document.querySelector('.pbtn.is-main').getAttribute('aria-label')");
        assertEquals("O toque no vídeo alterou a reprodução", JSONObject.quote(action), after);
    }

    private void logout() throws InterruptedException {
        js("document.querySelector('.header .avatar').click(); document.querySelector('.menu-item.is-danger').click()");
        await("logout", "document.querySelector('.login-btn') && window.PrimeNative.readSession() === ''");
    }

    // Se o emulador interromper o ADB antes do relatório JUnit, identificar a
    // última transição sem mandar captura, URL ou conteúdo do WebView ao log.
    private static void phase(String name) {
        Bundle message = new Bundle();
        message.putString(Instrumentation.REPORT_KEY_STREAMRESULT, " [" + name + "]");
        InstrumentationRegistry.getInstrumentation().sendStatus(2, message);
    }

    // Copiar a região da JANELA já composta (TextureView + WebView), não o
    // bitmap do decoder. Dispensa a captura de toda a tela pelo UiAutomation.
    private Bitmap channelFrame(int[] bounds) throws InterruptedException {
        if (Build.VERSION.SDK_INT < 26) {
            Bitmap display = InstrumentationRegistry.getInstrumentation().getUiAutomation().takeScreenshot();
            assertNotNull(display);
            Bitmap crop = Bitmap.createBitmap(display, bounds[0], bounds[1], bounds[2], bounds[3]);
            if (display != crop) display.recycle();
            return crop;
        }
        Rect area = new Rect(bounds[0], bounds[1], bounds[0] + bounds[2], bounds[1] + bounds[3]);
        Bitmap frame = Bitmap.createBitmap(160, 120, Bitmap.Config.ARGB_8888);
        CountDownLatch copied = new CountDownLatch(1);
        int[] status = new int[1];
        scenario.onActivity(activity -> PixelCopy.request(activity.getWindow(), area, frame, code -> {
            status[0] = code;
            copied.countDown();
        }, new Handler(Looper.getMainLooper())));
        assertTrue("A janela não entregou a captura do canal", copied.await(4, TimeUnit.SECONDS));
        assertEquals("Captura da janela", PixelCopy.SUCCESS, status[0]);
        return frame;
    }

    private TextureView checkChannel(boolean preview, boolean fill) throws InterruptedException {
        phase(preview ? "prévia" : fill ? "preencher" : "proporção original");
        long until = SystemClock.elapsedRealtime() + 8000;
        AtomicReference<TextureView> found = new AtomicReference<>();
        int[] bounds = new int[4];
        int[] previous = null;
        boolean first = true;
        int white = 0;
        while (SystemClock.elapsedRealtime() < until) {
            found.set(null);
            scenario.onActivity(activity -> {
                TextureView view = find(activity.getWindow().getDecorView(), TextureView.class);
                if (view == null || !view.isAvailable() || view.getHeight() == 0) return;
                View stage = (View) view.getParent();
                if (fill) {
                    if (view.getWidth() != stage.getWidth() || view.getHeight() != stage.getHeight()) return;
                } else if (Math.abs((double) view.getWidth() / view.getHeight() - 4.0 / 3) > .02) return;
                boolean mini = view.getWidth() < stage.getWidth() * .6 && view.getHeight() < stage.getHeight() * .6;
                if (preview != mini) return;
                assertTrue(view.getLeft() >= 0 && view.getTop() >= 0);
                assertTrue(view.getRight() <= stage.getWidth() && view.getBottom() <= stage.getHeight());
                if (preview) assertTrue(view.getLeft() > stage.getWidth() * .25 && view.getTop() > 0);
                int[] pos = new int[2];
                if (Build.VERSION.SDK_INT >= 26) view.getLocationInWindow(pos);
                else view.getLocationOnScreen(pos);
                bounds[0] = pos[0];
                bounds[1] = pos[1];
                bounds[2] = view.getWidth();
                bounds[3] = view.getHeight();
                found.set(view);
            });
            // A janela e a textura são redimensionadas em frames diferentes.
            // Não capturar a superfície enquanto a geometria ainda muda.
            if (found.get() != null && Arrays.equals(previous, bounds)) {
                if (!preview && !fill) return found.get();
                if (first) phase(bounds[2] + "x" + bounds[3]);
                first = false;
                Bitmap shot = channelFrame(bounds);
                white = 0;
                for (int x : new int[]{5, 95}) for (int y : new int[]{5, 95}) {
                    int pixel = shot.getPixel(shot.getWidth() * x / 100, shot.getHeight() * y / 100);
                    if (Color.red(pixel) > 180 && Color.green(pixel) > 180 && Color.blue(pixel) > 180) white++;
                }
                shot.recycle();
                if (white == 4) return found.get();
            }
            previous = found.get() == null ? null : bounds.clone();
            SystemClock.sleep(200);
        }
        throw new AssertionError("TV: prévia=" + preview + ", preencher=" + fill + ", quadro=" + Arrays.toString(bounds)
                + ", cantos brancos=" + white);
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
        fail("Tempo esgotado: " + step + ". " + js("document.querySelector('.login-msg:not(.hidden), .guide-status:not(:empty), .err-text')?.textContent"));
    }
}
