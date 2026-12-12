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
  // O ponto de retorno pertence à entrada da grade, não à conta nem à aba.
  const saved = !live && router.previous?.name === 'detalhe' && router.previous.arg === kind
    && history.state?.catalog?.category === activeCat ? history.state.catalog : null;

  const sidebar = renderSidebar({
    kind, activeId: activeCat, parentheses: !live, initialFilter: saved?.filter,
    onSelect: id => {
      activeCat = id;
      route.arg = id;
      history.replaceState(null, '', `#/${route.name}/${id}`);
      paintGrid();
    },
  });
  const body = h('div', { class: 'shell-body shell-body--split' }, sidebar, main);
  const el = buildScreen({ active: route.name, body });

  function paintGrid(position) {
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
    // Se o item saiu da Watch List na ficha, ficar no vizinho mais próximo.
    let index = position ? items.findIndex(item => item.id === position.id) : 0;
    if (index < 0) index = Math.min(position.index, items.length - 1);
    const grid = mediaGrid(kind, items, item => {
      if (live) return playChannel(item, items, activeCat);
      history.replaceState({ catalog: {
        category: activeCat, id: item.id, index: items.indexOf(item), count: grid.childElementCount,
        top: main.scrollTop, side: sidebar.scrollTop, filter: sidebar.querySelector('input').value,
        nav: el.querySelector('.nav').scrollLeft,
      } }, '');
      router.go(`detalhe/${kind}/${item.id}`);
    }, Math.max(position?.count || 0, index + 1));
    main.appendChild(grid);
    return grid.children[index];
  }

  const target = paintGrid(saved);
  attachScrollHeader(el);
  el.__destroy = keepCountsFresh({
    el: sidebar, kind, getActive: () => activeCat, repaint: paintGrid, parentheses: !live,
  });
  requestAnimationFrame(() => {
    if (!el.isConnected) return;
    if (!saved) return main.querySelector('.grid button')?.focus({ preventScroll: true });
    sidebar.scrollTop = saved.side;
    main.scrollTop = saved.top;
    el.querySelector('.nav').scrollLeft = saved.nav;
    // A janela ou a ordem da playlist pode ter mudado enquanto a ficha estava aberta.
    const card = target?.getBoundingClientRect();
    const area = main.getBoundingClientRect();
    if (card && (card.bottom <= area.top || card.top >= area.bottom)) target.scrollIntoView({ block: 'nearest' });
    const focus = target || sidebar.querySelector('.is-active') || sidebar.querySelector('input');
    focus?.focus({ preventScroll: true });
  });
  return el;
}
