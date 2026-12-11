import { store } from '../core/store.js';
import { searchAll } from '../api/provider.js';
import { h, icon, debounce } from '../core/dom.js';
import { mediaGrid, disposeGrids } from './grid.js';
import { router } from '../core/router.js';
import { emptyState } from './states.js';

let overlay = null;

export function openSearch({ initial = '' } = {}) {
  closeSearch();

  const input = h('input', { type: 'text', focusable: true, placeholder: 'Busque por canal, filme ou série', value: initial, autofocus: true });
  const body = h('div', { class: 'search-body' });

  const run = debounce(() => {
    if (!body.isConnected) return;
    disposeGrids(body);
    const q = input.value.trim();
    body.innerHTML = '';
    if (!q) {
      body.appendChild(h('div', { class: 'search-hint' }, 'Digite para buscar em todo o catálogo'));
      return;
    }
    const res = searchAll(q);
    const total = res.live.length + res.vod.length + res.series.length;
    if (!total) {
      body.appendChild(emptyState('Nenhum resultado', `Nada encontrado para “${q}”. Tente outro termo.`));
      return;
    }
    for (const [kind, label] of [['live', 'Canais'], ['vod', 'Filmes'], ['series', 'Séries']]) {
      if (!res[kind].length) continue;
      body.appendChild(h('div', { class: 'search-group' },
        h('div', { class: 'search-hint' }, label, h('span', { class: 'search-count' }, String(res[kind].length))),
        mediaGrid(kind, res[kind], item => { closeSearch(); router.go(`detalhe/${kind}/${item.id}`); })));
    }
  }, 160);

  input.addEventListener('input', run);

  const el = h('div', { class: 'search-overlay', role: 'dialog', 'aria-label': 'Busca' },
    h('div', { class: 'search-top' },
      h('div', { class: 'search-input-wrap' }, h('span', { html: icon('search') }), input),
      h('button', { class: 'btn btn-ghost', focusable: true, onClick: () => closeSearch() }, 'Fechar')),
    body);

  el.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSearch(); }
    if (e.key === 'ArrowDown' && e.target === input) { e.preventDefault(); el.querySelector('.grid > [data-focus="1"]')?.focus(); }
  });

  document.getElementById('overlays').appendChild(el);
  overlay = el;
  requestAnimationFrame(() => input.focus());
  run();
  return el;
}

export function closeSearch() {
  if (overlay) { disposeGrids(overlay); overlay.remove(); overlay = null; store.emit('search:closed'); }
}

export const isSearchOpen = () => !!overlay;
