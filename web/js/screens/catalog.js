import { listFor } from '../api/provider.js';
import { h } from '../core/dom.js';
import { router } from '../core/router.js';
import { store } from '../core/store.js';
import { mediaGrid, disposeGrids } from '../ui/grid.js';
import { playChannel } from '../ui/playback.js';
import { buildScreen, attachScrollHeader } from '../ui/shell.js';
import { renderSidebar, keepCountsFresh } from '../ui/sidebar.js';
import { emptyState } from '../ui/states.js';

/** A mesma base de grade mantém TV, filmes e séries alinhados. */
export function renderCatalog(route, kind) {
  const live = kind === 'live';
  const categories = store.catalog[kind].categories;
  let activeCat = categories.some(c => c.id === route.arg) ? route.arg : 'all';
  const main = h('div', { class: 'catalog-main' });

  function paintGrid() {
    disposeGrids(main);
    main.innerHTML = '';
    main.scrollTop = 0;
    const items = listFor(kind, activeCat);
    const category = categories.find(c => c.id === activeCat)?.name;
    if (live) {
      main.appendChild(h('div', { class: 'catalog-tools', style: { padding: '.2rem 0 .9rem' } },
        h('span', { class: 'truncate' }, `${category} · ${items.length} canais`)));
    } else if (kind === 'series') {
      main.appendChild(h('div', { class: 'catalog-head' },
        h('div', { class: 'catalog-title truncate' }, category),
        h('div', { class: 'catalog-tools' }, `${items.length.toLocaleString('pt-BR')} séries`)));
    }
    if (!items.length) {
      main.appendChild(emptyState(live ? 'Nenhum canal nesta categoria' : 'Nada nesta categoria',
        activeCat === 'watchlist' || activeCat === 'fav' ? 'Use o ícone + nos cards para montar sua lista.' : 'Escolha outra categoria ou atualize a playlist no perfil.'));
      return;
    }
    main.appendChild(mediaGrid(kind, items, item => {
      if (live) playChannel(item, items, activeCat);
      else router.go(`detalhe/${kind}/${item.id}`);
    }));
  }

  const sidebar = renderSidebar({
    kind, activeId: activeCat, parentheses: !live,
    onSelect: id => {
      activeCat = id;
      route.arg = id;
      history.replaceState(null, '', `#/${route.name}/${id}`);
      paintGrid();
    },
  });
  paintGrid();
  const body = h('div', { class: 'shell-body shell-body--split' }, sidebar, main);
  const el = buildScreen({ active: route.name, body });
  attachScrollHeader(el);
  el.__destroy = keepCountsFresh({
    el: sidebar, kind, getActive: () => activeCat, repaint: paintGrid, parentheses: !live,
  });
  requestAnimationFrame(() => main.querySelector('.grid button')?.focus({ preventScroll: true }));
  return el;
}
