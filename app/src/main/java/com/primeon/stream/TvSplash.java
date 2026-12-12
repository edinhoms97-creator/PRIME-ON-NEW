package com.primeon.stream;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.view.ViewGroup;
import android.widget.ImageView;

import java.io.IOException;
import java.io.InputStream;

/** A TV compõe a arte local inteira, sem depender da rasterização por faixas do WebView. */
final class TvSplash extends ImageView {
    private boolean drawn, elapsed, pageReady;
    private final Runnable minimum = () -> { elapsed = true; dismissIfReady(); };
    private final Runnable fallback = this::dismiss;

    TvSplash(Context context) {
        super(context);
        setBackgroundColor(Color.BLACK);
        setScaleType(ScaleType.FIT_CENTER);
        setClickable(true);
        setContentDescription("PRIME ON");
    }

    @Override protected void onAttachedToWindow() {
        super.onAttachedToWindow();
        // A restauração da conta e a leitura do PNG podem avançar em paralelo.
        postDelayed(fallback, 8000);
        new Thread(() -> {
            try (InputStream art = getContext().getAssets().open("www/assets/img/prime-on-splash.png")) {
                Bitmap image = BitmapFactory.decodeStream(art);
                if (image != null) {
                    post(() -> { if (isAttachedToWindow()) setImageBitmap(image); });
                    return;
                }
            } catch (IOException | RuntimeException ignored) { /* manter a abertura HTML */ }
            post(fallback);
        }, "prime-splash").start();
    }

    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused && !drawn) invalidate();
    }

    @Override protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        // O tempo de exposição começa no primeiro quadro completo e visível,
        // não em onCreate, no início da decodificação ou durante a tela do sistema.
        if (!drawn && getDrawable() != null && getWidth() > 0 && getHeight() > 0 && hasWindowFocus()) {
            drawn = true;
            removeCallbacks(fallback);
            postDelayed(fallback, 6000);
            postDelayed(minimum, 1800);
        }
    }

    void pageReady() {
        pageReady = true;
        dismissIfReady();
    }

    private void dismissIfReady() {
        if (elapsed && pageReady) dismiss();
    }

    private void dismiss() {
        if (getParent() instanceof ViewGroup) ((ViewGroup) getParent()).removeView(this);
    }

    @Override protected void onDetachedFromWindow() {
        removeCallbacks(minimum);
        removeCallbacks(fallback);
        setImageDrawable(null);
        super.onDetachedFromWindow();
    }
}
