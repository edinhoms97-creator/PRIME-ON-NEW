import { listFor, getProvider, keyOf } from '../api/provider.js';
import { h } from '../core/dom.js';
import { store } from '../core/store.js';
import { channelCard } from '../ui/cards.js';
import { openPlayer } from '../ui/player.js';
import { buildScreen, attachScrollHeader } from '../ui/shell.js';
import { renderSidebar, keepCountsFresh } from '../ui/sidebar.js';
import { emptyState } from '../ui/states.js';

/**
 * TV / Canais: sidebar de categorias + grade numerada com EPG.
 */
export function renderTV(route) {
  let activeCat = route.arg || 'all';

  const main = h('div', { class: 'catalog-main' });
  const sidebar = h('div', { class: 'sidebar-wrap' });

  const paintSidebar = () => {
    sidebar.innerHTML = '';
    sidebar.appendChild(renderSidebar({ kind: 'live', activeId: activeCat, onSelect: (id) => { activeCat = id; paintSidebar(); paintGrid(); } }));
  };

  const paintGrid = () => {
    main.innerHTML = '';
    const items = listFor('live', activeCat);

    if (!items.length) {
      main.appendChild(emptyState('Nenhum canal nesta categoria', 'Escolha outra categoria ou atualize o painel.'));
      return;
    }
    main.appendChild(h('div', { class: 'catalog-tools', style: { padding: '.2rem 0 .9rem' } },
      h('span', {}, `${catLabel(activeCat)} · ${items.length} canais`)));
    const grid = h('div', { class: 'grid grid-channels' },
      items.map((ch) => channelCard(ch, { onOpen: (c) => playChannel(c, items) })));
    main.appendChild(grid);
  };

  const catLabel = (id) => {
    if (id === 'all') return 'TODOS OS CANAIS';
    const c = store.catalog?.live?.categories?.find((x) => x.id === id);
    return c?.name || 'CANAIS';
  };

  paintSidebar();
  paintGrid();

  const body = h('div', { class: 'shell-body shell-body--split' }, sidebar, main);
  const el = buildScreen({ active: 'tv', body });
  attachScrollHeader(el);

  const off = keepCountsFresh({
    el: sidebar, kind: 'live', getActive: () => activeCat, repaint: () => paintGrid(),
  });
  el.__destroy = () => off();
  requestAnimationFrame(() => el.querySelector('.ch-card')?.focus({ preventScroll: true }));
  return el;
}

export function playChannel(ch, list = []) {
  const provider = getProvider();
  const url = provider?.streamUrl?.('live', ch) || null;
  store.addHistory({
    key: keyOf('live', ch), kind: 'live', id: ch.id, title: ch.name,
    poster: ch.logo || '', epg: ch.epg?.title || '', progress: ch.epg?.progress || 0, dur: 0,
  });
  openPlayer({
    kind: 'live',
    key: keyOf('live', ch),
    item: ch,
    title: ch.name,
    subtitle: ch.epg?.title ? `Agora: ${ch.epg.title}` : 'Programação ao vivo',
    logo: ch.logo,
    url,
    list: (list.length ? list : [ch]).map((c) => ({ num: c.num, name: c.name })),
    onZap: (next) => { /* troca de canal dentro da lista */ },
  });
}
