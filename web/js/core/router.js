/**
 * router.js — rotas por hash (#/home, #/tv, #/filmes, #/series, ...).
 * Mantém o histórico do navegador/Android para o botão voltar.
 */
const routes = new Set();
let onChange = null;
let current = null;
let previous = null;

export const router = {
  add(name) { routes.add(name); return this; },

  parse(hash = location.hash) {
    const raw = (hash || '#/home').replace(/^#\/?/, '');
    const [pathPart, queryPart] = raw.split('?');
    const seg = pathPart.split('/').filter(Boolean);
    const params = new URLSearchParams(queryPart || '');
    return {
      name: seg[0] || 'home',
      arg: seg[1] || null,
      arg2: seg[2] || null,
      query: params.get('q') || '',
      raw,
    };
  },

  start(cb) {
    onChange = cb;
    addEventListener('hashchange', () => this.resolve());
    this.resolve();
  },

  resolve() {
    const route = this.parse();
    previous = current;
    current = route;
    if (!routes.has(route.name)) { location.hash = '#/home'; return; }
    onChange?.(route);
  },

  go(path, { replace = false } = {}) {
    const target = path.startsWith('#') ? path : `#/${path.replace(/^\//, '')}`;
    if (replace) history.replaceState(null, '', target);
    else location.hash = target;
    if (replace) this.resolve();
  },

  get previous() { return previous; },
  get current() { return current; },
  is(name) { return current?.name === name; },
};
