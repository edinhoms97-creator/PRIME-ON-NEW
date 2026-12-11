/**
 * store.js — estado global + persistência local.
 *
 * Guarda sessão (credenciais Xtream), catálogo carregado, watch list,
 * histórico de reprodução e progresso por item. Tudo em localStorage para
 * o app reabrir direto no catálogo.
 */
const NS = 'primeon.v1.';

const safe = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(NS + key);
      return raw ? JSON.parse(raw) : fallback;
    } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(NS + key, JSON.stringify(value)); } catch { /* modo privado */ }
  },
  del(key) { try { localStorage.removeItem(NS + key); } catch {} },
};

export const store = {
  session: safe.get('session', null),      // {url, username, password, demo}
  catalog: null,                            // preenchido em runtime
  status: 'idle',                           // idle | loading | ready | error
  error: null,
  watchlist: new Set(safe.get('watchlist', [])),
  history: safe.get('history', []),         // [{key, title, poster, kind, ts, progress, duration}]
  progress: safe.get('progress', {}),       // {key: {pos, dur, ts}}
  ui: { screen: 'home', category: 'all', query: '', selected: null },
  _subs: new Set(),

  subscribe(fn) { this._subs.add(fn); return () => this._subs.delete(fn); },
  emit(reason = 'change') {
    for (const fn of this._subs) { try { fn(reason); } catch (e) { console.error(e); } }
  },

  /* ---------------------------------------------------------- sessão --- */
  setSession(session) {
    this.session = session;
    session ? safe.set('session', session) : safe.del('session');
    this.emit('session');
  },
  isLogged() { return !!this.session; },

  /* ------------------------------------------------------- watch list --- */
  inWatchlist(key) { return this.watchlist.has(key); },
  toggleWatchlist(key) {
    const on = !this.watchlist.has(key);
    on ? this.watchlist.add(key) : this.watchlist.delete(key);
    safe.set('watchlist', [...this.watchlist]);
    this.emit('watchlist');
    return on;
  },

  /* --------------------------------------------------------- histórico -- */
  addHistory(entry) {
    const rest = this.history.filter((h) => h.key !== entry.key);
    this.history = [{ ...entry, ts: Date.now() }, ...rest].slice(0, 24);
    safe.set('history', this.history);
    this.emit('history');
  },
  clearHistory() {
    this.history = [];
    safe.set('history', []);
    this.emit('history');
  },

  /* ---------------------------------------------------------- progresso - */
  setProgress(key, pos, dur) {
    this.progress[key] = { pos, dur, ts: Date.now() };
    safe.set('progress', this.progress);
    const h = this.history.find((x) => x.key === key);
    if (h) { h.progress = dur ? pos / dur : 0; h.pos = pos; h.dur = dur; }
    this.emit('progress');
  },
  getProgress(key) { return this.progress[key] || null; },
};

export const KEYS = {
  channel: (c) => `live:${c.id}`,
  movie: (m) => `vod:${m.id}`,
  series: (s) => `series:${s.id}`,
  episode: (e) => `ep:${e.id}`,
};
