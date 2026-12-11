import { demoSession, loadCatalog, needsRefresh, refreshCatalog } from './api/provider.js';
import { XtreamError } from './api/xtream.js';
import { h, qs, clear } from './core/dom.js';
import { initKeyboard } from './core/keys.js';
import { router } from './core/router.js';
import { store } from './core/store.js';
import { renderCatalog } from './screens/catalog.js';
import { renderDetail } from './screens/detail.js';
import { renderHome } from './screens/home.js';
import { renderList, renderRail } from './screens/list.js';
import { renderLogin } from './screens/login.js';
import { disposeGrids } from './ui/grid.js';
import { closeMenus } from './ui/header.js';
import { isPlayerOpen, closePlayer } from './ui/player.js';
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
  disposeGrids(screenEl);
  mounted?.__destroy?.();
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
  tv: (r) => renderCatalog(r, 'live'),
  filmes: (r) => renderCatalog(r, 'vod'),
  series: (r) => renderCatalog(r, 'series'),
  novos: renderList,
  watchlist: renderList,
  alta: renderRail,
  historico: renderRail,
  detalhe: (r) => renderDetail(r),
};

let loginError = '';
let refreshPending = false;
function routeTo(route) {
  refreshPending = false;
  closeMenus();
  closeSearch();
  closePlayer();
  if (!store.catalog) {
    if (route.name !== 'login') return router.go('login', { replace: true });
    mount(renderLogin(loginError));
    loginError = '';
    return;
  }
  if (route.name === 'login') return router.go('home', { replace: true });
  seedDemoHistory();
  mount(ROUTES[route.name](route));
}

function reportCache() {
  if (!store.sessionSaved || !store.cacheSaved) {
    toast('Sem espaço ou acesso ao armazenamento. Os dados podem não estar disponíveis ao reabrir.', { iconName: 'info' });
  } else if (store.catalog?.partial) {
    toast('Playlist parcial. Algumas seções não responderam.', { iconName: 'info' });
  }
}

// A atualização em segundo plano não deve interromper a reprodução ou a busca.
store.subscribe(reason => {
  if (reason === 'catalog:denied') {
    loginError = 'A conta expirou ou o acesso foi negado. Entre novamente.';
    router.go('login', { replace: true });
  } else if (reason === 'catalog:stale') {
    toast('Falha ao atualizar. Mantivemos a última playlist salva.', { iconName: 'wifiOff' });
  } else if (reason === 'catalog:refreshed') {
    refreshPending = true;
    if (store.cacheSaved && !store.catalog.partial) toast('Playlist atualizada.');
    else reportCache();
  } else if (reason === 'catalog:loaded') {
    reportCache();
  }
  if (refreshPending && !isPlayerOpen() && !isSearchOpen()) routeTo(router.current);
});

function refreshIfNeeded() {
  if (!document.hidden && navigator.onLine !== false && needsRefresh()) refreshCatalog();
}
addEventListener('online', refreshIfNeeded);
addEventListener('offline', () => {
  if (store.catalog && !store.session.demo) toast('Sem conexão. Você pode consultar a playlist salva.', { iconName: 'wifiOff' });
});
document.addEventListener('visibilitychange', refreshIfNeeded);

/** Primeira execução no modo demo: histórico com progresso para a home ficar viva. */
function seedDemoHistory() {
  if (!store.session?.demo || store.history.length) return;
  const items = (store.catalog?.trending || []).slice(0, 6);
  items.forEach((it, i) => {
    store.history.push({
      key: it.key, kind: it.kind, id: it.id, title: it.title, poster: it.poster,
      progress: [0.62, 0.28, 0.81, 0.45, 0.13, 0.7][i] || 0.4,
      dur: 6000, pos: 3200, ts: Date.now() - i * 900000,
    });
  });
}

/* ------------------------------------------------------------- teclado ---- */
function handleEscape() {
  if (isPlayerOpen()) { closePlayer(); return true; }
  if (isSearchOpen()) { closeSearch(); return true; }
  if (qs('.menu')) { closeMenus(); return true; }
  if (!store.catalog) return false;
  if (router.current?.name === 'detalhe') { qs('.detail-close')?.click(); return true; }
  if (router.current?.name !== 'home') { router.go('home'); return true; }
  return false;
}

initKeyboard({ onEscape: handleEscape });

// atalho de busca: "/" ou letra fora de campos de texto
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const t = document.activeElement;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
  if (!store.catalog || isPlayerOpen() || isSearchOpen()) return;
  if (e.key === 'ContextMenu' && t?.matches('button[data-key]')) {
    e.preventDefault();
    t.querySelector('.wl-btn')?.click();
    return;
  }
  if ((e.key.toLowerCase() === 'i' || e.key === 'Info') && t?.matches('.ch-card')) {
    e.preventDefault();
    router.go(`detalhe/live/${t.dataset.key.slice(5)}`);
    return;
  }
  if (e.key === '/' || (e.key.length === 1 && /[a-zA-Z0-9]/.test(e.key))) {
    e.preventDefault();
    openSearch({ initial: e.key === '/' ? '' : e.key });
  }
});

/* --------------------------------------------------------------- start ---- */
window.primeBack = handleEscape;

async function start() {
  const demo = new URLSearchParams(location.search).get('demo') === '1';
  const saved = store.session || (demo && demoSession);
  if (saved) {
    mount(loadingScreen('Abrindo playlist…'));
    try {
      await loadCatalog(saved, { restore: true });
      if (!saved.demo && navigator.onLine === false) {
        toast('Sem conexão. Exibindo a playlist salva.', { iconName: 'wifiOff' });
      }
    } catch (error) {
      store.setSession(null);
      loginError = error instanceof XtreamError ? error.message : 'Não foi possível abrir a playlist. Entre novamente.';
    }
  }
  for (const route of ['login', ...Object.keys(ROUTES)]) router.add(route);
  router.start(routeTo);
  refreshIfNeeded();
}

start();
