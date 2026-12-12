import { refreshCatalog } from '../api/provider.js';
import { toast } from './toast.js';
import { h, icon } from '../core/dom.js';
import { store } from '../core/store.js';

const NAV = [
  { id: 'home', label: 'Home', href: '#/home' },
  { id: 'tv', label: 'TV', href: '#/tv' },
  { id: 'filmes', label: 'Filmes', href: '#/filmes' },
  { id: 'series', label: 'Séries', href: '#/series' },
  { id: 'novos', label: 'Novos & Recentes', href: '#/novos' },
  { id: 'watchlist', label: 'Watch List', href: '#/watchlist' },
];

let dismiss;

export function closeMenus() {
  dismiss?.();
  dismiss = null;
}

function menu(content, anchor) {
  closeMenus();
  const el = h('div', { class: 'menu' }, content);
  const rect = anchor.getBoundingClientRect();
  el.style.right = `${window.innerWidth - rect.right}px`;
  el.style.top = `${rect.bottom + 10}px`;
  el.style.maxHeight = `min(32rem, ${window.innerHeight - rect.bottom - 16}px)`;
  document.getElementById('screen').appendChild(el);
  const outside = e => {
    if (!el.contains(e.target) && !anchor.contains(e.target)) closeMenus();
  };
  document.addEventListener('pointerdown', outside);
  dismiss = () => {
    document.removeEventListener('pointerdown', outside);
    if (el.contains(document.activeElement)) anchor.focus({ preventScroll: true });
    el.remove();
  };
  el.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
}

export function renderHeader({ active = 'home', onSearch, onLogout, user } = {}) {
  const nav = h('nav', { class: 'nav', role: 'navigation' },
    NAV.map((n) => h('a', {
      href: n.href,
      class: n.id === active ? 'is-active' : '',
      focusable: true,
      'data-nav': n.id,
    }, n.label)));

  const search = h('button', { class: 'search-field', focusable: true, onClick: () => onSearch?.(), title: 'Buscar (tecla /)' },
    h('span', { html: icon('search') }),
    h('input', { type: 'text', placeholder: 'Buscar', readonly: true, tabindex: '-1' }));

  const bell = h('button', { class: 'icon-btn', focusable: true, title: 'Notificações', onClick: () => notifications(bell) },
    h('span', { html: icon('bell') }), h('i', { class: 'dot' }));

  const avatar = h('button', { class: 'avatar', focusable: true, title: 'Perfil', onClick: () => profile(avatar, user, onLogout) },
    (user?.username || 'PN').slice(0, 2).toUpperCase());

  return h('header', { class: 'header' },
    // A marca é decorativa na TV: fora do mapa de foco para o D-pad não parar nela.
    h('a', { class: 'brand', href: '#/home' },
      'PRIME ON'),
    nav,
    h('div', { class: 'header-tools' }, search, bell, avatar));
}

function notifications(anchor) {
  const items = store.session.demo ? [
    ['Novo episódio de Cidade Escura', 'T2 • E5 já disponível', false],
    ['Horizonte entrou no catálogo', 'Adicionado aos lançamentos', false],
    ['Sua lista foi sincronizada', 'Watch List atualizada', true],
  ] : [['Playlist', lastUpdate(), true]];
  menu([
    h('div', { class: 'menu-head' }, 'Notificações', h('span', { style: { color: 'var(--txt-4)' } }, String(items.length))),
    ...items.map(([t, s, read]) => h('div', { class: 'notif' },
      h('i', { class: `notif-dot ${read ? 'read' : ''}` }),
      h('div', {}, h('p', {}, t), h('span', {}, s)))),
  ], anchor);
}

function lastUpdate() {
  const date = new Date(store.catalog.updatedAt);
  const formatted = date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  return `Última atualização: ${formatted}${store.catalog.partial ? ' (parcial)' : ''}`;
}

function profile(anchor, user, onLogout) {
  const name = user?.username || 'demonstração';
  const servidor = store.session?.demo ? 'Modo demonstração' : (store.session?.url || '—');
  menu([
    h('div', { style: { padding: '.6rem .6rem .2rem' } },
      h('div', { style: { display: 'flex', gap: '.75rem', alignItems: 'center' } },
        h('div', { class: 'avatar', style: { width: '2.6rem', height: '2.6rem' } }, name.slice(0, 2).toUpperCase()),
        h('div', {},
          h('div', { style: { fontWeight: '600', color: '#fff', fontSize: '.875rem' } }, name),
          h('div', { style: { fontSize: '.6875rem', color: 'var(--txt-3)' } }, servidor)))),
    h('div', { class: 'menu-sep' }),
    h('div', { class: 'menu-note' }, user?.status ? `Status da conta: ${user.status}` : 'Conta local — credenciais salvas neste aparelho.'),
    h('div', { class: 'menu-sep' }),
    !store.session.demo ? [
      h('div', { class: 'menu-note' }, lastUpdate()),
      h('button', {
        class: 'menu-item', focusable: true, disabled: store.refreshing,
        onClick: () => {
          closeMenus();
          toast('Atualizando playlist…', { iconName: 'retry', ms: 1400 });
          refreshCatalog();
        },
      }, h('span', { html: icon('retry') }), store.refreshing ? 'Atualizando…' : 'Atualizar playlist'),
    ] : null,
    h('button', { class: 'menu-item', focusable: true, onClick: () => { closeMenus(); location.hash = '#/watchlist'; } },
      h('span', { html: icon('list') }), 'Minha Watch List'),
    h('button', { class: 'menu-item', focusable: true, onClick: () => { closeMenus(); location.hash = '#/novos'; } },
      h('span', { html: icon('clock') }), 'Novos & Recentes'),
    h('div', { class: 'menu-sep' }),
    h('button', { class: 'menu-item is-danger', focusable: true, onClick: () => { closeMenus(); onLogout?.(); } },
      h('span', { html: icon('logout') }), 'Sair da conta'),
  ], anchor);
}
