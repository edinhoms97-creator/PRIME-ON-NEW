package com.primeon.stream;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Armazena somente IV + sessão autenticada e cifrada. A chave não sai do Keystore. */
final class SessionVault {
    private static final String ALIAS = "primeon.session.v2";
    private static final String STORE = "AndroidKeyStore";
    private final SharedPreferences prefs;

    SessionVault(Context context) {
        prefs = context.getSharedPreferences("primeon", Context.MODE_PRIVATE);
    }

    private SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance(STORE);
        store.load(null);
        SecretKey existing = (SecretKey) store.getKey(ALIAS, null);
        if (existing != null) return existing;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE);
        generator.init(new KeyGenParameterSpec.Builder(ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256).build());
        return generator.generateKey();
    }

    String read() {
        String value = prefs.getString(ALIAS, "");
        if (value.isEmpty()) return "";
        try {
            String[] parts = value.split(":", 2);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(),
                    new GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)));
            return new String(cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), StandardCharsets.UTF_8);
        } catch (Exception invalid) {
            prefs.edit().remove(ALIAS).apply();
            return "";
        }
    }

    boolean write(String value) {
        if (value == null || value.isEmpty()) return prefs.edit().remove(ALIAS).commit();
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key());
            String iv = Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP);
            byte[] encrypted = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
            return prefs.edit().putString(ALIAS, iv + ":" + Base64.encodeToString(encrypted, Base64.NO_WRAP)).commit();
        } catch (Exception unavailable) {
            prefs.edit().remove(ALIAS).apply();
            return false; // nunca recorrer a texto puro
        }
    }
}
