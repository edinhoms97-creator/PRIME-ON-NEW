import { listFor } from '../api/provider.js';
import { h } from '../core/dom.js';
import { router } from '../core/router.js';
import { store } from '../core/store.js';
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
