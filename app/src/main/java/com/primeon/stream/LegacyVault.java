package com.primeon.stream;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.KeyPairGeneratorSpec;
import android.util.Base64;

import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Calendar;

import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.IvParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import javax.security.auth.x500.X500Principal;

/** Android 5: RSA no Keystore protege chaves aleatórias de cifra e autenticação. */
final class LegacyVault {
    private static final String ALIAS = "primeon.legacy.rsa.v1";
    private static final String WRAPPED = "primeon.legacy.wrapped.v1";
    private final Context context;
    private final SharedPreferences prefs;
    LegacyVault(Context context, SharedPreferences prefs) { this.context = context; this.prefs = prefs; }

    private byte[] keys(boolean create) throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        String wrapped = prefs.getString(WRAPPED, "");
        if (wrapped.isEmpty()) {
            if (!create) throw new IllegalStateException("Chave indisponível");
            if (!store.containsAlias(ALIAS)) {
                Calendar start = Calendar.getInstance(), end = Calendar.getInstance();
                end.add(Calendar.YEAR, 30);
                KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA", "AndroidKeyStore");
                generator.initialize(new KeyPairGeneratorSpec.Builder(context).setAlias(ALIAS)
                        .setSubject(new X500Principal("CN=PRIME ON"))
                        .setSerialNumber(BigInteger.ONE).setStartDate(start.getTime()).setEndDate(end.getTime())
                        .setKeySize(2048).build());
                generator.generateKeyPair();
            }
            byte[] key = new byte[64];
            new SecureRandom().nextBytes(key);
            Cipher rsa = Cipher.getInstance("RSA/ECB/PKCS1Padding");
            rsa.init(Cipher.ENCRYPT_MODE, store.getCertificate(ALIAS).getPublicKey());
            if (!prefs.edit().putString(WRAPPED, Base64.encodeToString(rsa.doFinal(key), Base64.NO_WRAP)).commit())
                throw new IllegalStateException("Não foi possível salvar a chave");
            return key;
        }
        Cipher rsa = Cipher.getInstance("RSA/ECB/PKCS1Padding");
        rsa.init(Cipher.DECRYPT_MODE, store.getKey(ALIAS, null));
        byte[] key = rsa.doFinal(Base64.decode(wrapped, Base64.NO_WRAP));
        if (key.length != 64) throw new IllegalStateException("Chave inválida");
        return key;
    }
    private byte[] mac(byte[] key, String slot, byte[] iv, byte[] ciphertext) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(key, 32, 32, "HmacSHA256"));
        mac.update(slot.getBytes(StandardCharsets.UTF_8));
        mac.update(iv);
        return mac.doFinal(ciphertext);
    }
    synchronized String encrypt(String slot, String value) throws Exception {
        byte[] key = keys(true), iv = new byte[16];
        new SecureRandom().nextBytes(iv);
        Cipher cipher = Cipher.getInstance("AES/CBC/PKCS5Padding");
        cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(key, 0, 32, "AES"), new IvParameterSpec(iv));
        byte[] data = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
        return "legacy1:" + b64(iv) + ":" + b64(data) + ":" + b64(mac(key, slot, iv, data));
    }
    synchronized String decrypt(String slot, String value) throws Exception {
        String[] parts = value.split(":", -1);
        if (parts.length != 4 || !"legacy1".equals(parts[0])) throw new IllegalArgumentException();
        byte[] key = keys(false), iv = Base64.decode(parts[1], Base64.NO_WRAP);
        byte[] data = Base64.decode(parts[2], Base64.NO_WRAP), signature = Base64.decode(parts[3], Base64.NO_WRAP);
        if (iv.length != 16 || !MessageDigest.isEqual(signature, mac(key, slot, iv, data)))
            throw new SecurityException("Registro inválido");
        Cipher cipher = Cipher.getInstance("AES/CBC/PKCS5Padding");
        cipher.init(Cipher.DECRYPT_MODE, new SecretKeySpec(key, 0, 32, "AES"), new IvParameterSpec(iv));
        return new String(cipher.doFinal(data), StandardCharsets.UTF_8);
    }
    private static String b64(byte[] data) { return Base64.encodeToString(data, Base64.NO_WRAP); }
}
