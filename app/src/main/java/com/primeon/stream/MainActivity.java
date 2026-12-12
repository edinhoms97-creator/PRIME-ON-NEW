package com.primeon.stream;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.Display;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;

/** Interface local do PRIME ON e superfícies de reprodução para TV e celular. */
public final class MainActivity extends Activity {
    private WebView web;
    private NativePlayer player;
    private SessionVault vault;
    private boolean fullscreen = true;
    private boolean liveFill;
    private int originalCutout;
    private boolean foreground;
    private boolean rendererLost;
    private boolean quickAccess;

    // TVs e boxes continuam apenas com a imagem, mesmo com mouse ou touch conectado.
    static boolean supportsQuickAccess(int uiMode, boolean touchscreen, boolean tvFeature) {
        return touchscreen && !tvFeature && (uiMode & Configuration.UI_MODE_TYPE_MASK) != Configuration.UI_MODE_TYPE_TELEVISION;
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        vault = new SessionVault(this);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        FrameLayout stage = new FrameLayout(this);
        root.addView(stage, new FrameLayout.LayoutParams(-1, -1));
        web = new WebView(this);
        player = new NativePlayer(stage, web);
        WebView.setWebContentsDebuggingEnabled(false);
        web.setBackgroundColor(Color.TRANSPARENT);
        // O foco pertence ao item dentro do WebView, não à moldura do sistema.
        if (Build.VERSION.SDK_INT >= 26) web.setDefaultFocusHighlightEnabled(false);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccess(false);
        // Um único viewport. A capacidade de abrir o QR não controla a escala.
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(false);
        settings.setTextZoom(100);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        // Apenas imagens remotas são aceitas pelo cliente. A API e os vídeos
        // usam respectivamente o interceptador local e o MediaPlayer nativo.
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        CookieManager.getInstance().setAcceptCookie(false);
        PackageManager pm = getPackageManager();
        @SuppressWarnings("deprecation") // Boxes que ainda anunciam apenas FEATURE_TELEVISION.
        boolean tv = pm.hasSystemFeature(PackageManager.FEATURE_LEANBACK) || pm.hasSystemFeature(PackageManager.FEATURE_TELEVISION);
        Configuration config = getResources().getConfiguration();
        // Algumas boxes anunciam Android de tablet, mas só têm o controle remoto.
        boolean touch = pm.hasSystemFeature(PackageManager.FEATURE_TOUCHSCREEN)
                && config.touchscreen != Configuration.TOUCHSCREEN_NOTOUCH;
        quickAccess = supportsQuickAccess(config.uiMode, touch, tv || config.navigation == Configuration.NAVIGATION_DPAD);
        web.setWebViewClient(new AppClient(getAssets(), quickAccess, () -> {
            rendererLost = true;
            player.release();
            finish();
        }));
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(ConsoleMessage message) {
                return true; // URLs de mídia e credenciais não vão para o Logcat
            }
        });
        web.addJavascriptInterface(new Bridge(), "PrimeNative");
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 28) originalCutout = getWindow().getAttributes().layoutInDisplayCutoutMode;
        applySystemBars(true);
        web.loadUrl(AppClient.START);
        web.requestFocus();
    }

    @SuppressWarnings("deprecation")
    private void applySystemBars(boolean value) {
        fullscreen = value;
        getWindow().getDecorView().setSystemUiVisibility(value ?
                View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                : View.SYSTEM_UI_FLAG_VISIBLE);
        updateCutout();
    }

    // Em celulares deitados o recorte da câmera pode reservar uma faixa preta
    // mesmo com as barras ocultas. Só o canal expandido usa essa área extra.
    private void updateCutout() {
        if (Build.VERSION.SDK_INT < 28) return;
        WindowManager.LayoutParams params = getWindow().getAttributes();
        int mode = originalCutout;
        if (liveFill && fullscreen) {
            // Não renegociar a janela no meio da expansão em telas sem recorte
            // (TV Box, stick, monitor). No Android 9 ainda não há Display.getCutout.
            if (Build.VERSION.SDK_INT >= 29) {
                Display display = getWindow().getDecorView().getDisplay();
                if (display == null || display.getCutout() == null) return;
            }
            mode = Build.VERSION.SDK_INT >= 30
                    ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                    : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }
        if (params.layoutInDisplayCutoutMode == mode) return;
        params.layoutInDisplayCutoutMode = mode;
        getWindow().setAttributes(params);
    }

    @Override public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) applySystemBars(fullscreen);
    }

    @Override public void onBackPressed() {
        if (rendererLost || web == null) { finish(); return; }
        web.evaluateJavascript("!!(window.primeBack && window.primeBack())", handled -> {
            if (!"true".equals(handled)) finish();
        });
    }

    @Override public boolean onKeyDown(int code, KeyEvent event) {
        String key;
        switch (code) {
            case KeyEvent.KEYCODE_CHANNEL_UP: key = "ChannelUp"; break;
            case KeyEvent.KEYCODE_CHANNEL_DOWN: key = "ChannelDown"; break;
            case KeyEvent.KEYCODE_MEDIA_NEXT: key = "MediaTrackNext"; break;
            case KeyEvent.KEYCODE_MEDIA_PREVIOUS: key = "MediaTrackPrevious"; break;
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD: key = "MediaFastForward"; break;
            case KeyEvent.KEYCODE_MEDIA_REWIND: key = "MediaRewind"; break;
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE: key = "MediaPlayPause"; break;
            case KeyEvent.KEYCODE_MEDIA_PLAY: key = "MediaPlay"; break;
            case KeyEvent.KEYCODE_MEDIA_PAUSE: key = "MediaPause"; break;
            case KeyEvent.KEYCODE_MEDIA_STOP: key = "MediaStop"; break;
            case KeyEvent.KEYCODE_INFO: key = "Info"; break;
            case KeyEvent.KEYCODE_MENU: key = "ContextMenu"; break;
            default: return super.onKeyDown(code, event);
        }
        if (foreground && !rendererLost) {
            web.evaluateJavascript("document.dispatchEvent(new KeyboardEvent('keydown',{key:'" + key
                    + "',bubbles:true,cancelable:true}))", null);
        }
        return true;
    }

    @Override protected void onResume() {
        super.onResume();
        foreground = true;
        applySystemBars(true);
        if (!rendererLost) web.onResume();
    }

    @Override protected void onPause() {
        foreground = false;
        liveFill = false;
        updateCutout();
        // Mesmo se o JS estiver ocupado/encerrado, o áudio para de imediato.
        player.release();
        if (!rendererLost) {
            web.evaluateJavascript("window.primeSuspend && window.primeSuspend()", null);
            web.onPause();
        }
        super.onPause();
    }

    @Override protected void onDestroy() {
        player.release();
        if (!rendererLost) {
            web.stopLoading();
            web.removeJavascriptInterface("PrimeNative");
        }
        ((FrameLayout) web.getParent()).removeView(web);
        web.destroy();
        web = null;
        super.onDestroy();
    }

    /** A ponte não navega, não abre arquivos e não fornece HTTP arbitrário ao JS. */
    public final class Bridge {
        @JavascriptInterface public int apiVersion() { return 2; }
        @JavascriptInterface public boolean canOpenQuickAccess() { return quickAccess; }
        @JavascriptInterface public String readSession() { return vault.read(); }
        @JavascriptInterface public boolean writeSession(String value) { return vault.write(value); }
        @JavascriptInterface public String readUsers() { return vault.readUsers(); }
        @JavascriptInterface public boolean writeUsers(String value) { return vault.writeUsers(value); }

        private void post(Runnable action) {
            runOnUiThread(() -> { if (foreground && !rendererLost && !isFinishing()) action.run(); });
        }
        // Só o login fica fixo sob o teclado. A busca conserva adjustResize.
        @SuppressWarnings("deprecation")
        @JavascriptInterface public void setLoginMode(boolean fixed) {
            post(() -> getWindow().setSoftInputMode(fixed
                    ? WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING
                    : WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE));
        }
        @JavascriptInterface public void mediaStart(int id, String url, double pos, boolean live, double volume, boolean cover) {
            post(() -> player.start(id, url, pos, live, volume, cover));
        }
        @JavascriptInterface public void mediaBounds(int id, double left, double top, double right, double bottom) {
            post(() -> player.bounds(id, left, top, right, bottom));
        }
        @JavascriptInterface public void mediaPlay(int id, boolean on) { post(() -> player.play(id, on)); }
        @JavascriptInterface public void mediaSeek(int id, double seconds) { post(() -> player.seek(id, seconds)); }
        @JavascriptInterface public void mediaVolume(int id, double level) { post(() -> player.volume(id, level)); }
        @JavascriptInterface public void mediaCover(int id, boolean cover) { post(() -> player.cover(id, cover)); }
        @JavascriptInterface public void mediaStop(int id) { post(() -> player.stop(id)); }
        @JavascriptInterface public void setLiveFill(boolean value) {
            post(() -> { liveFill = value; updateCutout(); });
        }
        @JavascriptInterface public void setFullscreen(boolean value) { post(() -> applySystemBars(value)); }
    }
}
