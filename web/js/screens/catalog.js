import { listFor } from '../api/provider.js';
import { h } from '../core/dom.js';
import { router } from '../core/router.js';
import { store } from '../core/store.js';
import { posterCard } from '../ui/cards.js';
import { buildScreen, attachScrollHeader } from '../ui/shell.js';
import { renderSidebar, keepCountsFresh } from '../ui/sidebar.js';
import { emptyState } from '../ui/states.js';

/**
 * Filmes e Séries: mesma tela, muda o tipo de catálogo.
 * Sidebar com contadores (entre parênteses) + grade de pôsteres.
 */
export function renderCatalog(route, kind) {
  const isSeries = kind === 'series';
  let activeCat = route.arg || 'all';

  const main = h('div', { class: 'catalog-main' });
  const sidebar = h('div', { class: 'sidebar-wrap' });

  const pageLabel = () => {
    const c = store.catalog?.[kind]?.categories?.find((x) => x.id === activeCat);
    return c?.name || (isSeries ? 'TODAS AS SÉRIES' : 'TODOS OS FILMES');
  };

  const paintGrid = () => {
    main.innerHTML = '';
    const items = listFor(kind, activeCat);
    if (isSeries) {
      main.appendChild(h('div', { class: 'catalog-head' },
        h('div', { class: 'catalog-title' }, pageLabel()),
        h('div', { class: 'catalog-tools' },
          h('span', {}, `${items.length.toLocaleString('pt-BR')} séries`))));
    }

    if (!items.length) {
      main.appendChild(emptyState(
        activeCat === 'watchlist' ? 'Sua Watch List está vazia' : 'Nada nesta categoria',
        activeCat === 'watchlist'
          ? 'Use o ícone + nos pôsteres para montar sua lista.'
          : 'Escolha outra categoria ou tente novamente mais tarde.'));
      return;
    }

    main.appendChild(h('div', { class: `grid grid-posters poster-${isSeries ? 'series' : 'movies'}` },
      items.map((it) => posterCard(it, { kind, showLabel: isSeries, onOpen: (x) => router.go(`detalhe/${kind}/${x.id}`) }))));
  };

  const paintSidebar = () => {
    sidebar.innerHTML = '';
    sidebar.appendChild(renderSidebar({
      kind, activeId: activeCat, parentheses: true,
      onSelect: (id) => { activeCat = id; paintSidebar(); paintGrid(); },
    }));
  };

  paintSidebar();
  paintGrid();

  const body = h('div', { class: 'shell-body shell-body--split' }, sidebar, main);
  const el = buildScreen({ active: isSeries ? 'series' : 'filmes', body });
  attachScrollHeader(el);

  const off = keepCountsFresh({
    el: sidebar, kind, getActive: () => activeCat, repaint: () => paintGrid(), parentheses: true,
  });
  el.__destroy = () => off();
  requestAnimationFrame(() => el.querySelector('.poster-card')?.focus({ preventScroll: true }));
  return el;
}
