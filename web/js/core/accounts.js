import { scopeFor } from './cache.js';

// Independente da sessão ativa e do cache (ambos removidos em Sair da conta).
// No APK só o Keystore pode persistir os acessos. Em uma página web insegura,
// a lista dura apenas até o recarregamento, nunca em texto puro no localStorage.
let temporary = [];
let database;
function webVault() {
  if (!database) database = new Promise((resolve, reject) => {
    const request = indexedDB.open('primeon.accounts', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('vault');
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); database = null; };
      resolve(db);
    };
    request.onerror = request.onblocked = () => reject(new Error());
  });
  return database;
}

async function record(data) {
  const db = await webVault();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('vault', data === undefined ? 'readonly' : 'readwrite');
    const table = tx.objectStore('vault');
    const request = data === undefined ? table.get('users') : data ? table.put(data, 'users') : table.delete('users');
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = tx.onabort = () => reject(new Error());
  });
}

const webCrypto = () => globalThis.crypto?.subtle && globalThis.indexedDB;

async function read() {
  if (globalThis.PrimeNative) {
    const raw = globalThis.PrimeNative.readUsers();
    if (raw == null) throw new Error();
    return JSON.parse(raw || '[]');
  }
  if (!webCrypto()) return temporary;
  const saved = await record();
  if (!saved) return [];
  const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: saved.iv }, saved.key, saved.ciphertext);
  return JSON.parse(new TextDecoder().decode(bytes));
}

export async function savedUsers() {
  const users = await read();
  return users.filter(u => !u?.demo && [u?.url, u?.username, u?.password].every(s => typeof s === 'string' && s));
}

async function write(users) {
  const raw = users.length ? JSON.stringify(users) : '';
  if (globalThis.PrimeNative) {
    if (!globalThis.PrimeNative.writeUsers(raw)) throw new Error();
  } else if (!webCrypto()) {
    temporary = users;
    return false;
  } else if (raw) {
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(raw));
    await record({ key, iv, ciphertext });
  } else await record(null);
  return true;
}

// Uma falha de leitura não deve sobrescrever a lista salva nem impedir o login.
export async function rememberUser(session) {
  if (session.demo) return true;
  try {
    const users = await savedUsers();
    const id = scopeFor(session);
    const { url, username, password } = session;
    if (scopeFor(users[0]) === id && users[0].password === password) return true;
    return await write([{ url, username, password }, ...users.filter(u => scopeFor(u) !== id)]);
  } catch { return false; }
}

export async function forgetUser(user) {
  const users = await savedUsers();
  const rest = users.filter(u => scopeFor(u) !== scopeFor(user));
  await write(rest);
  return rest;
}
