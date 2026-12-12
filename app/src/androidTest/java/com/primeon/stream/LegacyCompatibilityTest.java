package com.primeon.stream;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;

import androidx.test.core.app.ActivityScenario;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.junit.Test;
import org.junit.runner.RunWith;

import static org.junit.Assert.*;

/** Testa o Keystore real e as diferenças nativas do Android antigo. */
@RunWith(AndroidJUnit4.class)
public final class LegacyCompatibilityTest {
    @Test public void oldKeystoreEncryptsAuthenticatesAndReloads() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        SharedPreferences prefs = context.getSharedPreferences("primeon-legacy-test", Context.MODE_PRIVATE);
        prefs.edit().clear().commit();
        LegacyVault vault = new LegacyVault(context, prefs);
        String secret = "teste-privado-á-123";
        String cipher = vault.encrypt("session", secret);
        assertTrue(cipher.startsWith("legacy1:"));
        assertFalse(cipher.contains(secret));
        assertEquals(secret, new LegacyVault(context, prefs).decrypt("session", cipher));
        assertNotEquals(cipher, vault.encrypt("session", secret));
        try { vault.decrypt("users", cipher); fail("não pode trocar registro"); } catch (SecurityException expected) { }
        String[] parts = cipher.split(":");
        parts[3] = (parts[3].charAt(0) == 'A' ? "B" : "A") + parts[3].substring(1);
        try { vault.decrypt("session", android.text.TextUtils.join(":", parts)); fail("MAC deve detectar adulteração"); }
        catch (SecurityException expected) { }
        prefs.edit().clear().commit();
    }

    @Test public void activityStartsOnOldAndroid() {
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            app.onActivity(activity -> {
                WebView web = findWeb(activity.getWindow().getDecorView());
                assertNotNull("WebView inicializado", web);
                assertFalse(activity.isFinishing());
                if (!MainActivity.compatibleWebView(web.getSettings().getUserAgentString()))
                    assertNull("WebView antigo não deve carregar código incompatível", web.getUrl());
            });
        }
    }
    private static WebView findWeb(View view) {
        if (view instanceof WebView) return (WebView) view;
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) {
                WebView found = findWeb(group.getChildAt(i));
                if (found != null) return found;
            }
        }
        return null;
    }

    @Test public void oldSessionRoundTrip() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        SharedPreferences prefs = context.getSharedPreferences("primeon", Context.MODE_PRIVATE);
        prefs.edit().clear().commit();
        SessionVault vault = new SessionVault(context);
        String old = new LegacyVault(context, prefs).encrypt("primeon.session.v2", "sessão anterior");
        assertTrue(prefs.edit().putString("primeon.session.v2", old).commit());
        assertEquals("sessão anterior", vault.read());
        assertEquals("Leitura não sobrescreve a sessão", old, prefs.getString("primeon.session.v2", ""));
        assertTrue(vault.write("session-value"));
        assertTrue(vault.writeUsers("users-value"));
        assertEquals("session-value", new SessionVault(context).read());
        assertEquals("users-value", new SessionVault(context).readUsers());
        if (Build.VERSION.SDK_INT < 23) assertTrue(prefs.getString("primeon.session.v2", "").startsWith("legacy1:"));
        assertTrue(vault.write(""));
        assertTrue(vault.writeUsers(""));
        assertEquals("", vault.read());
        assertEquals("", vault.readUsers());
        prefs.edit().clear().commit();
    }
}
