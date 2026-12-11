import { loadCatalog } from './api/provider.js';
import { h, qs, clear } from './core/dom.js';
import { initKeyboard } from './core/keys.js';
import { router } from './core/router.js';
import { store } from './core/store.js';
import { renderCatalog } from './screens/catalog.js';
import { renderDetail } from './screens/detail.js';
import { renderHome } from './screens/home.js';
import { renderNew, renderWatchlist } from './screens/list.js';
import { renderLogin } from './screens/login.js';
import { renderTV } from './screens/tv.js';
import { closeMenus } from './ui/header.js';
import { isPlayerOpen } from './ui/player.js';
import { isSearchOpen, closeSearch, openSearch } from './ui/search.js';
import { toast } from './ui/toast.js';

/**
 * main.js — bootstrap do PRIME ON.
 * Router → telas, sessão, catálogo, teclado e atalhos globais.
 */

const screenEl = qs('#screen');
let mounted = null;

/* ------------------------------------------------------------- bootstrap -- */
function mount(node) {
  if (mounted?.__destroy) { try { mounted.__destroy(); } catch {} }
  clear(screenEl);
  screenEl.appendChild(node);
  mounted = node;
}

function loadingScreen(text = 'Conectando ao painel…') {
  return h('div', { class: 'screen' },
    h('div', { class: 'login' },
      h('div', { class: 'login-card', style: { textAlign: 'center' } },
        h('div', { class: 'login-title' }, 'PRIME ON'),
        h('div', { style: { display: 'grid', placeItems: 'center', gap: '1rem', padding: '1.5rem 0 .5rem' } },
          h('div', { class: 'spinner', style: { width: '1.6rem', height: '1.6rem', borderColor: 'rgba(255,255,255,.2)', borderTopColor: '#fff' } }),
          h('p', { style: { fontSize: '.8125rem', color: 'var(--txt-3)' } }, text)))));
}

const ROUTES = {
  home: () => renderHome(),
  tv: (r) => renderTV(r),
  filmes: (r) => renderCatalog(r, 'vod'),
  series: (r) => renderCatalog(r, 'series'),
  novos: () => renderNew(),
  watchlist: () => renderWatchlist(),
  detalhe: (r) => renderDetail(r),
};

async function routeTo(route) {
  // sem sessão → login (exceto se já estamos nele)
  if (!store.session) {
    if (route.name !== 'login') { router.go('login', { replace: true }); return; }
    mount(renderLogin());
    return;
  }

  if (route.name === 'login') { router.go('home', { replace: true }); return; }

  // sessão lembrada mas catálogo ainda não carregado (reabriu o app)
  if (!store.catalog) {
    if (store.status === 'error') {
      mount(renderLoginError());
      return;
    }
    mount(loadingScreen());
    try {
      await loadCatalog(store.session);
    } catch { /* a tela de erro aparece no próximo render */ }
  }
  if (store.status === 'error') { mount(renderLoginError()); return; }

  seedDemoHistory();
  const view = ROUTES[route.name];
  if (!view) { router.go('home', { replace: true }); return; }
  mount(view(route));
}

/** Primeira execução no modo demo: histórico com progresso para a home ficar viva. */
function seedDemoHistory() {
  if (!store.session?.demo || store.history.length) return;
  if (localStorage.getItem('primeon.v1.seeded')) return;
  const items = (store.catalog?.trending || []).slice(0, 6);
  items.forEach((it, i) => {
    store.history.push({
      key: it.key, kind: it.kind, id: it.id, title: it.title, poster: it.poster,
      progress: [0.62, 0.28, 0.81, 0.45, 0.13, 0.7][i] || 0.4,
      dur: 6000, pos: 3200, ts: Date.now() - i * 900000,
    });
  });
  try { localStorage.setItem('primeon.v1.seeded', '1'); } catch {}
}

function renderLoginError() {
  const el = renderLogin();
  const card = el.querySelector('.login-card');
  const msg = card?.querySelector('.login-msg');
  if (msg) {
    msg.className = 'login-msg is-error';
    msg.innerHTML = `<span>${store.error?.message || 'Falha ao carregar o catálogo.'}</span>`;
  }
  return el;
}

/* ------------------------------------------------------------- teclado ---- */
function handleEscape() {
  if (isPlayerOpen()) return false;          // o player trata o Esc internamente
  if (isSearchOpen()) { closeSearch(); return true; }
  if (qs('.menu')) { closeMenus(); return true; }
  if (router.current?.name === 'detalhe') { history.back(); return true; }
  if (router.current?.name !== 'home') { router.go('home'); return true; }
  return false;
}

initKeyboard({ onEscape: handleEscape });

// atalho de busca: "/" ou letra fora de campos de texto
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const t = document.activeElement;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
  if (isPlayerOpen()) return;
  if (e.key === '/' || (e.key.length === 1 && /[a-zA-Z0-9]/.test(e.key))) {
    e.preventDefault();
    openSearch({ initial: e.key === '/' ? '' : e.key });
  }
});

/* --------------------------------------------------------------- start ---- */
router
  .add('login', (r) => routeTo(r))
  .add('home', (r) => routeTo(r))
  .add('tv', (r) => routeTo(r))
  .add('filmes', (r) => routeTo(r))
  .add('series', (r) => routeTo(r))
  .add('novos', (r) => routeTo(r))
  .add('watchlist', (r) => routeTo(r))
  .add('detalhe', (r) => routeTo(r));

// ?demo=1 abre direto o catálogo de demonstração (útil para preview/teste)
if (!store.session && new URLSearchParams(location.search).get('demo') === '1') {
  store.setSession({ url: 'demo.local', username: 'demonstração', password: '', demo: true });
}

router.start((route) => { routeTo(route); });

// status bar de debug opcional (?debug=1)
if (new URLSearchParams(location.search).has('debug')) {
  addEventListener('error', (e) => toast(`Erro: ${e.message}`, { iconName: 'info' }));
}
