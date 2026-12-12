import { scopeFor } from './cache.js';

// No APK, o segredo fica cifrado pelo Android Keystore. Na web, a sessão
// só dura enquanto a aba estiver aberta. Não guardar senhas no catálogo.
const SESSION = 'primeon.v2.session';
function readSession() {
  try { localStorage.removeItem('primeon.v1.session'); } catch { /* modo privado */ }
  try {
    const raw = globalThis.PrimeNative?.readSession ? globalThis.PrimeNative.readSession() : sessionStorage.getItem(SESSION);
    const value = raw && JSON.parse(raw);
    if (value?.demo === true || (value?.url && value.username && value.password)) return value;
  } catch { /* sessão inválida: pedir novo login */ }
  return null;
}

function saveSession(session) {
  try {
    const raw = session ? JSON.stringify(session) : '';
    if (globalThis.PrimeNative?.writeSession) return globalThis.PrimeNative.writeSession(raw);
    if (session) sessionStorage.setItem(SESSION, raw);
    else sessionStorage.removeItem(SESSION);
    return true;
  } catch { return false; }
}

function key(name) {
  return `primeon.v2.${scopeFor(store.session)}.${name}`;
}

function read(name, fallback) {
  try { return JSON.parse(localStorage.getItem(key(name))) ?? fallback; }
  catch { return fallback; }
}
function save(name, value) {
  try { localStorage.setItem(key(name), JSON.stringify(value)); } catch { /* sem espaço */ }
}

export const store = {
  session: readSession(),
  catalog: null,
  refreshing: false,
  cacheSaved: true,
  sessionSaved: true,
  usersSaved: true,
  _subs: new Set(),

  subscribe(fn) { this._subs.add(fn); return () => this._subs.delete(fn); },
  emit(reason) {
    for (const fn of this._subs) fn(reason);
  },

  restorePreferences() {
    const favorites = read('watchlist', []);
    const history = read('history', []);
    const progress = read('progress', {});
    this.watchlist = new Set(Array.isArray(favorites) ? favorites : []);
    this.history = Array.isArray(history) ? history.filter(entry => entry?.key && entry.title) : [];
    this.progress = progress && typeof progress === 'object' ? progress : {};
  },
  setSession(session) {
    this.session = session;
    this.sessionSaved = saveSession(session);
    this.catalog = null;
    this.refreshing = false;
    this.restorePreferences();
    this.emit('session');
  },

  inWatchlist(key) { return this.watchlist.has(key); },
  toggleWatchlist(key) {
    const on = !this.watchlist.has(key);
    on ? this.watchlist.add(key) : this.watchlist.delete(key);
    save('watchlist', [...this.watchlist]);
    this.emit('watchlist');
    return on;
  },

  get channelHistory() { return this.history.filter(entry => entry.kind === 'live'); },
  addHistory(entry) {
    const rest = this.history.filter(h => h.key !== entry.key);
    this.history = [{ ...entry, ts: Date.now() }, ...rest].slice(0, 24);
    save('history', this.history);
    this.emit('history');
  },
  setProgress(key, pos, dur) {
    if (!dur || !Number.isFinite(dur) || !Number.isFinite(pos)) return;
    this.progress[key] = { pos, dur, ts: Date.now() };
    save('progress', this.progress);
    const entry = this.history.find(h => (h.progressKey || h.key) === key);
    if (entry) {
      Object.assign(entry, { progress: pos / dur, pos, dur });
      save('history', this.history);
    }
    this.emit('progress');
  },
  getProgress(key) { return this.progress[key] || null; },
};
store.restorePreferences();

export const KEYS = {
  episode: e => `ep:${e.id}`,
};
