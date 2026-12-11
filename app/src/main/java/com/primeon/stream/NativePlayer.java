package com.primeon.stream;

import android.content.Context;
import android.graphics.SurfaceTexture;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.Surface;
import android.view.TextureView;
import android.webkit.WebView;
import android.widget.FrameLayout;

import java.net.URI;
import java.util.Collections;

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
    private boolean prepared, requested, live, cover, seeking;
    private float volume;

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
        cover = fill;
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
        stage.addView(texture, new FrameLayout.LayoutParams(-1, -1, Gravity.CENTER));
    }

    private void prepare(String url) {
        try {
            MediaPlayer player = new MediaPlayer();
            media = player;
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
            });
            player.setOnBufferingUpdateListener((p, percent) -> {
                if (p == media) buffered = (int) (duration * (percent / 100.0));
            });
            player.setOnInfoListener((p, what, extra) -> {
                if (p != media || !requested) return false;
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
                if (position > 0 && position < duration - 2000) seek(token, position / 1000.0);
                else position = 0;
                play(token, requested);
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
            player.prepareAsync();
        } catch (Exception error) { fail("network"); }
    }

    private void resize() {
        int w = stage.getWidth(), h = stage.getHeight();
        if (texture == null || width <= 0 || height <= 0 || w <= 0 || h <= 0) return;
        int[] size = VideoFrame.size(w, h, width, height, cover);
        FrameLayout.LayoutParams layout = (FrameLayout.LayoutParams) texture.getLayoutParams();
        if (layout.width == size[0] && layout.height == size[1]) return;
        layout.width = size[0];
        layout.height = size[1];
        texture.setLayoutParams(layout);
    }

    void cover(int id, boolean value) {
        if (token != id) return;
        cover = value;
        resize();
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
            media.seekTo(position);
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
                if (!live) handler.postDelayed(tick, 500);
            } else if (media.isPlaying()) {
                media.pause();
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

    // Somente constantes internas e números. Nenhum dado do painel vira código JS.
    private void emit(String event, String code) {
        if (token == 0) return;
        hud.evaluateJavascript("window.primeMediaEvent && window.primeMediaEvent(" + token + ",'" + event + "',"
                + position / 1000.0 + "," + duration / 1000.0 + "," + buffered / 1000.0 + ",'" + code + "')", null);
    }

    private void fail(String code) {
        emit("error", code);
        release();
    }

    void stop(int id) { if (id == token) release(); }

    @SuppressWarnings("deprecation")
    void release() {
        token = 0;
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
