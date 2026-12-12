package com.primeon.stream;

import android.content.Context;
import android.graphics.SurfaceTexture;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.Surface;
import android.view.TextureView;
import android.webkit.WebView;
import android.widget.FrameLayout;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.net.URI;
import java.util.Collections;
import java.util.List;

/** Vídeo nativo atrás do HUD HTML. Toda mudança de estado ocorre na thread principal. */
final class NativePlayer {
    private final FrameLayout stage;
    private final WebView hud;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final AudioManager audio;
    private final AudioManager.OnAudioFocusChangeListener focus = change -> {
        if (change < 0) play(this.token, false);
    };
    private MediaPlayer media;
    private TextureView texture;
    private Surface surface;
    private int token, width, height, duration, buffered, position;
    private boolean prepared, requested, live, seeking;
    private String aspect, source;
    private float rate;
    private boolean rateChanged;
    private MediaTracks tracks;
    private HlsVariants manifest;
    private List<HlsVariants.Level> levels = Collections.emptyList();
    private int quality;
    private float volume;
    private double left, top, right, bottom;

    NativePlayer(FrameLayout stage, WebView hud) {
        this.stage = stage;
        this.hud = hud;
        audio = (AudioManager) stage.getContext().getSystemService(Context.AUDIO_SERVICE);
        stage.addOnLayoutChangeListener((v, l, t, r, b, oldL, oldT, oldR, oldB) -> resize());
    }

    void start(int id, String url, double resume, boolean isLive, double level, boolean fill) {
        release();
        token = id;
        URI target = AppClient.http(url);
        if (target == null || target.getRawQuery() != null ||
                !target.getRawPath().matches(".*/(live|movie|series)/[^/]+/[^/]+/[\\w-]+\\.[a-zA-Z0-9]+")) {
            fail("format");
            return;
        }
        live = isLive;
        source = url;
        quality = -1;
        rate = 1;
        rateChanged = false;
        aspect = VideoFrame.aspect(live, fill);
        left = top = 0;
        right = bottom = 1;
        volume = (float) Math.max(0, Math.min(1, level));
        position = live ? 0 : (int) Math.max(0, resume * 1000);
        width = height = duration = buffered = 0;
        requested = true;
        texture = new TextureView(stage.getContext());
        texture.setSurfaceTextureListener(new TextureView.SurfaceTextureListener() {
            @Override public void onSurfaceTextureAvailable(SurfaceTexture source, int w, int h) {
                if (token != id) return;
                surface = new Surface(source);
                prepare(url);
            }
            @Override public boolean onSurfaceTextureDestroyed(SurfaceTexture source) {
                handler.post(() -> { if (token == id) fail("stream"); });
                return true;
            }
            @Override public void onSurfaceTextureUpdated(SurfaceTexture source) {}
            @Override public void onSurfaceTextureSizeChanged(SurfaceTexture source, int w, int h) {}
        });
        stage.addView(texture, new FrameLayout.LayoutParams(-1, -1, Gravity.TOP | Gravity.LEFT));
        resize();
    }

    private void prepare(String url) {
        try {
            MediaPlayer player = new MediaPlayer();
            media = player;
            tracks = new MediaTracks(player, (text, start, end) -> {
                if (player == media) caption(text, start, end);
            });
            player.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MOVIE).build());
            player.setSurface(surface);
            player.setOnErrorListener((p, what, extra) -> {
                if (p == media) {
                    if (extra == MediaPlayer.MEDIA_ERROR_TIMED_OUT) fail("timeout");
                    else if (extra == MediaPlayer.MEDIA_ERROR_UNSUPPORTED) fail("format");
                    else if (extra == MediaPlayer.MEDIA_ERROR_MALFORMED) fail("decode");
                    else fail("network");
                }
                return true;
            });
            player.setOnVideoSizeChangedListener((p, w, h) -> {
                if (p != media) return;
                width = w;
                height = h;
                resize();
                features();
            });
            player.setOnBufferingUpdateListener((p, percent) -> {
                if (p == media) buffered = (int) (duration * (percent / 100.0));
            });
            player.setOnInfoListener((p, what, extra) -> {
                if (p != media) return false;
                if (what == MediaPlayer.MEDIA_INFO_METADATA_UPDATE) features();
                if (!requested) return false;
                if (what == MediaPlayer.MEDIA_INFO_BUFFERING_START) emit("waiting", "");
                if (prepared && what == MediaPlayer.MEDIA_INFO_BUFFERING_END) emit("playing", "");
                return false;
            });
            player.setOnPreparedListener(p -> {
                if (p != media) return;
                prepared = true;
                width = p.getVideoWidth();
                height = p.getVideoHeight();
                resize();
                duration = live ? 0 : Math.max(0, p.getDuration());
                volume(token, volume);
                if (p != media) return;
                if (position > 0 && position < duration - 2000) seek(token, position / 1000.0);
                else position = 0;
                if (p != media) return;
                play(token, requested);
                features();
                if (prepared && !live && source.endsWith(".m3u8") && manifest == null) readLevels();
            });
            player.setOnSeekCompleteListener(p -> {
                if (p != media) return;
                seeking = false;
                reportPosition();
            });
            player.setOnCompletionListener(p -> {
                if (p != media) return;
                requested = false;
                texture.setKeepScreenOn(false);
                handler.removeCallbacks(tick);
                position = duration;
                emit("ended", "");
            });
            player.setDataSource(stage.getContext(), Uri.parse(url), Collections.singletonMap("User-Agent", AppClient.USER_AGENT));
            // Sem o modo WITH_CROPPING: todos os cantos devem chegar à textura.
            player.setVideoScalingMode(MediaPlayer.VIDEO_SCALING_MODE_SCALE_TO_FIT);
            player.prepareAsync();
        } catch (Exception error) { fail("network"); }
    }

    // O WebView envia frações do viewport, não pixels CSS. O mesmo Surface
    // acompanha o mini player, a tela cheia e a rotação sem reabrir o stream.
    void bounds(int id, double l, double t, double r, double b) {
        if (token != id || !live || !(r > l && b > t)) return;
        left = l;
        top = t;
        right = r;
        bottom = b;
        resize();
    }

    private void resize() {
        int w = stage.getWidth(), h = stage.getHeight();
        if (texture == null || w <= 0 || h <= 0) return;
        int[] frame = VideoFrame.bounds(w, h, width, height, live, aspect, left, top, right, bottom);
        FrameLayout.LayoutParams layout = (FrameLayout.LayoutParams) texture.getLayoutParams();
        if (layout.leftMargin == frame[0] && layout.topMargin == frame[1]
                && layout.width == frame[2] && layout.height == frame[3]) return;
        layout.leftMargin = frame[0];
        layout.topMargin = frame[1];
        layout.width = frame[2];
        layout.height = frame[3];
        texture.setLayoutParams(layout);
    }

    void aspect(int id, String value) {
        if (token != id || value == null) return;
        aspect = value;
        resize();
    }

    private void readLevels() {
        HlsVariants task = new HlsVariants();
        manifest = task;
        URI target = URI.create(source);
        new Thread(() -> {
            List<HlsVariants.Level> found = task.read(target);
            handler.post(() -> {
                if (task != manifest || found.size() < 2) return;
                levels = found;
                features();
            });
        }, "prime-hls").start();
    }

    private void quality(int index) {
        if (live || index == quality || index < -1 || index >= levels.size()) return;
        // O decoder exige uma nova playlist. Conservar a mesma textura, o
        // estado pausado, a posição, o volume, a proporção e a velocidade.
        if (!seeking) position = Math.max(0, media.getCurrentPosition());
        prepared = seeking = false;
        handler.removeCallbacks(tick);
        emit("waiting", "quality");
        media.release();
        media = null;
        tracks = null;
        quality = index;
        buffered = 0;
        prepare(index < 0 ? source : levels.get(index).url);
    }

    void select(int id, String kind, int index) {
        if (id != token || !prepared) return;
        try {
            if ("quality".equals(kind)) {
                quality(index);
                return;
            }
            if (!tracks.select(kind, index)) emit("unavailable", "track");
        } catch (RuntimeException unavailable) { emit("unavailable", "track"); }
        features();
    }

    void speed(int id, double value) {
        if (Build.VERSION.SDK_INT < 23 || id != token || live || !(value >= .5 && value <= 2)) return;
        rate = (float) value;
        rateChanged = true;
        // setPlaybackParams com velocidade positiva retomaria um vídeo pausado.
        if (prepared && requested) applyRate();
        features();
    }

    private void applyRate() {
        rateChanged = false;
        if (Build.VERSION.SDK_INT < 23) { rate = 1; return; }
        try {
            media.setPlaybackParams(media.getPlaybackParams().setSpeed(rate));
            rate = media.getPlaybackParams().getSpeed();
        } catch (RuntimeException unsupported) {
            rate = 1;
            emit("unavailable", "rate");
        }
    }

    private void features() {
        if (!prepared) return;
        JSONObject data = new JSONObject();
        try {
            data.put("width", width).put("height", height).put("rate", rate).put("quality", quality);
            JSONArray choices = new JSONArray();
            for (int i = 0; i < levels.size(); i++) {
                HlsVariants.Level level = levels.get(i);
                choices.put(new JSONObject().put("id", i).put("height", level.height).put("bitrate", level.bitrate));
            }
            data.put("levels", choices);
            tracks.describe(data);
        } catch (RuntimeException | JSONException ignored) { /* decoder sem metadados adicionais */ }
        emit("features", "", data);
    }

    private void caption(String text, double start, double end) {
        try {
            emit("caption", "", new JSONObject().put("text", text == null ? "" : text.substring(0, Math.min(4096, text.length())))
                    .put("start", start).put("end", end));
        } catch (JSONException ignored) { /* legenda inválida */ }
    }

    void volume(int id, double value) {
        if (token != id) return;
        volume = (float) Math.max(0, Math.min(1, value));
        if (!prepared) return;
        try { media.setVolume(volume, volume); }
        catch (IllegalStateException invalid) { fail("stream"); }
    }

    void seek(int id, double seconds) {
        if (token != id || live || !prepared || duration == 0) return;
        try {
            position = (int) Math.max(0, Math.min(duration, seconds * 1000));
            seeking = true;
            if (Build.VERSION.SDK_INT >= 26) media.seekTo(position, MediaPlayer.SEEK_CLOSEST);
            else media.seekTo(position);
        } catch (IllegalStateException invalid) { fail("stream"); }
    }

    @SuppressWarnings("deprecation") // API de foco também suportada no Android 7
    void play(int id, boolean on) {
        if (id != token || id == 0) return;
        requested = on;
        if (!prepared) return;
        try {
            handler.removeCallbacks(tick);
            if (on && audio.requestAudioFocus(focus, AudioManager.STREAM_MUSIC,
                    AudioManager.AUDIOFOCUS_GAIN) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) {
                requested = false;
            }
            if (requested) {
                media.start();
                if (!live) {
                    if (rate != 1 || rateChanged) {
                        applyRate();
                        features();
                    }
                    handler.postDelayed(tick, 500);
                }
            } else if (media.isPlaying()) {
                media.pause();
                if (!seeking && !live) position = Math.max(0, media.getCurrentPosition());
            }
            texture.setKeepScreenOn(requested);
            emit(requested ? "playing" : "paused", "");
        } catch (RuntimeException invalid) { fail("stream"); }
    }

    private final Runnable tick = new Runnable() {
        @Override public void run() {
            reportPosition();
            if (prepared && requested && !live) handler.postDelayed(this, 500);
        }
    };

    private void reportPosition() {
        if (!prepared || seeking || live) return;
        try {
            position = Math.max(0, media.getCurrentPosition());
            emit("time", "");
        } catch (IllegalStateException invalid) { fail("stream"); }
    }

    private void emit(String event, String code) { emit(event, code, null); }

    // event e code são constantes internas. Nunca interpolar o texto das
    // legendas, nomes de faixas ou endereços no JavaScript.
    private void emit(String event, String code, JSONObject data) {
        if (token == 0) return;
        String json = data == null ? "null" : data.toString().replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
        hud.evaluateJavascript("window.primeMediaEvent && window.primeMediaEvent(" + token + ",'" + event + "',"
                + position / 1000.0 + "," + duration / 1000.0 + "," + buffered / 1000.0 + ",'" + code + "'," + json + ")", null);
    }

    private void fail(String code) {
        if (quality >= 0 && !levels.isEmpty() && surface != null && surface.isValid()) {
            // Uma variante pode ter sido retirada do ar. Reabrir o manifesto
            // automático uma única vez, sem perder a posição do usuário.
            if (media != null) media.release();
            media = null;
            prepared = seeking = false;
            handler.removeCallbacks(tick);
            quality = -1;
            emit("unavailable", "quality");
            prepare(source);
            return;
        }
        emit("error", code);
        release();
    }

    void stop(int id) { if (id == token) release(); }

    @SuppressWarnings("deprecation")
    void release() {
        token = 0;
        if (manifest != null) manifest.cancel();
        manifest = null;
        levels = Collections.emptyList();
        source = null;
        tracks = null;
        prepared = requested = seeking = false;
        handler.removeCallbacks(tick);
        if (media != null) {
            media.release();
            media = null;
            audio.abandonAudioFocus(focus);
        }
        if (surface != null) { surface.release(); surface = null; }
        if (texture != null) {
            texture.setSurfaceTextureListener(null);
            texture.setKeepScreenOn(false);
            stage.removeView(texture);
            texture = null;
        }
    }
}
