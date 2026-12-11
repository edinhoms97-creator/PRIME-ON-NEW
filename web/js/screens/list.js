import { listFor } from '../api/provider.js';
import { h } from '../core/dom.js';
import { router } from '../core/router.js';
import { store } from '../core/store.js';
import { histCard, tileCard } from '../ui/cards.js';
import { mediaGrid, disposeGrids } from '../ui/grid.js';
import { buildScreen, attachScrollHeader } from '../ui/shell.js';
import { emptyState } from '../ui/states.js';

/** Novos & Recentes + Watch List (grades sem sidebar). */
export function renderList(route) {
  const recent = route.name === 'novos';
  const main = h('div', { class: 'catalog-main', style: { paddingLeft: 'var(--shell-x)' } });
  const el = buildScreen({ active: route.name, body: h('div', { class: 'shell-body' }, main) });

  function paint() {
    disposeGrids(main);
    main.innerHTML = '';
    const count = h('div', { class: 'catalog-tools' });
    main.appendChild(h('div', { class: 'catalog-head' },
      h('div', { class: 'catalog-title' }, recent ? 'NOVOS & RECENTES' : 'MINHA WATCH LIST'), count));
    let total = 0;
    for (const kind of ['vod', 'series']) {
      const items = listFor(kind, recent ? 'launches' : 'watchlist');
      if (!items.length) continue;
      total += items.length;
      const label = kind === 'vod' ? 'Filmes adicionados recentemente' : 'Séries adicionadas recentemente';
      main.appendChild(h('div', { class: 'search-group' },
        recent ? h('div', { class: 'search-hint' }, label) : null,
        mediaGrid(kind, items, item => router.go(`detalhe/${kind}/${item.id}`))));
    }
    count.textContent = `${total} títulos`;
    if (!total) {
      main.appendChild(recent
        ? emptyState('Nada novo por aqui', 'Quando seu provedor adicionar títulos, eles aparecem nesta tela.')
        : emptyState('Sua lista está vazia', 'Use o ícone + nos pôsteres e nas capas para guardar o que você quer assistir depois.'));
    }
  }
  paint();
  if (!recent) el.__destroy = store.subscribe(reason => { if (reason === 'watchlist') paint(); });
  attachScrollHeader(el);
  return el;
}

/** “Ver tudo” preserva a ordem, o tipo e os dados dos cards da Home. */
export function renderRail(route) {
  const history = route.name === 'historico';
  const channels = history && route.arg === 'canais';
  const series = route.arg === 'series';
  const title = history ? (channels ? 'CANAIS' : 'HISTÓRICO') : (series ? 'SÉRIES EM ALTA' : 'FILMES EM ALTA');
  const items = history ? (channels ? store.channelHistory : store.history) : store.catalog.trending[series ? 'series' : 'vod'];
  const card = history ? histCard : tileCard;
  const onOpen = item => router.go(`detalhe/${item.kind}/${item.id}`);
  const grid = h('div', { class: 'grid' }, items.map(item => card(item, { onOpen })));
  const main = h('div', { class: 'catalog-main', style: { paddingLeft: 'var(--shell-x)' } },
    h('div', { class: 'catalog-head' }, h('div', { class: 'catalog-title' }, title)),
    items.length ? grid : emptyState('Ainda não há itens nesta seção.'));
  const el = buildScreen({ active: 'home', body: h('div', { class: 'shell-body' }, main) });
  attachScrollHeader(el);
  requestAnimationFrame(() => grid.querySelector('button')?.focus({ preventScroll: true }));
  return el;
}
