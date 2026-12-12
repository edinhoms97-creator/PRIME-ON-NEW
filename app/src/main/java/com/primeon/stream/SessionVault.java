package com.primeon.stream;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Sessão ativa e acessos salvos em registros distintos. A chave não sai do Keystore. */
final class SessionVault {
    private static final String ALIAS = "primeon.session.v2";
    private static final String USERS = "primeon.users.v1";
    private static final String STORE = "AndroidKeyStore";
    private final SharedPreferences prefs;
    private final LegacyVault legacy;

    SessionVault(Context context) {
        prefs = context.getSharedPreferences("primeon", Context.MODE_PRIVATE);
        legacy = new LegacyVault(context, prefs);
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

    String read() { return read(ALIAS); }
    boolean write(String value) { return write(ALIAS, value); }
    String readUsers() { return read(USERS); }
    boolean writeUsers(String value) { return write(USERS, value); }

    // O registro antigo da sessão continua legível na atualização do 1.1.2.
    private String read(String slot) {
        String value = prefs.getString(slot, "");
        if (value.isEmpty()) return "";
        try {
            if (value.startsWith("legacy1:")) {
                String decoded = legacy.decrypt(slot, value);
                // Ao atualizar o Android, migrar sem apagar o registro anterior se falhar.
                if (Build.VERSION.SDK_INT >= 23) write(slot, decoded);
                return decoded;
            }
            if (Build.VERSION.SDK_INT < 23) return null;
            String[] parts = value.split(":", 2);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(),
                    new GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)));
            if (USERS.equals(slot)) cipher.updateAAD(USERS.getBytes(StandardCharsets.UTF_8));
            return new String(cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), StandardCharsets.UTF_8);
        } catch (Exception invalid) {
            if (USERS.equals(slot)) return null; // não perder a lista se o Keystore estiver indisponível
            prefs.edit().remove(slot).apply();
            return "";
        }
    }

    private boolean write(String slot, String value) {
        if (value == null || value.isEmpty()) return prefs.edit().remove(slot).commit();
        try {
            if (Build.VERSION.SDK_INT < 23)
                return prefs.edit().putString(slot, legacy.encrypt(slot, value)).commit();
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key());
            if (USERS.equals(slot)) cipher.updateAAD(USERS.getBytes(StandardCharsets.UTF_8));
            String iv = Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP);
            byte[] encrypted = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
            return prefs.edit().putString(slot, iv + ":" + Base64.encodeToString(encrypted, Base64.NO_WRAP)).commit();
        } catch (Exception unavailable) {
            if (ALIAS.equals(slot)) prefs.edit().remove(slot).apply();
            return false; // nunca recorrer a texto puro
        }
    }
}
