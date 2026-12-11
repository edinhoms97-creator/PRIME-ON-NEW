import { store } from '../core/store.js';
import { searchAll } from '../api/provider.js';
import { h, icon, debounce } from '../core/dom.js';
import { channelCard, posterCard } from './cards.js';
import { emptyState } from './states.js';

let overlay = null;

export function openSearch({ initial = '', onPickChannel, onPickTitle } = {}) {
  closeSearch();

  const input = h('input', { type: 'text', placeholder: 'Busque por canal, filme ou série', value: initial, autofocus: true });
  const body = h('div', { class: 'search-body' });

  const run = debounce(() => {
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
    if (res.live.length) {
      body.appendChild(h('div', { class: 'search-group' },
        h('div', { class: 'search-hint' }, 'Canais', h('span', { class: 'search-count' }, `${res.live.length}`)),
        h('div', { class: 'search-row' }, res.live.map((c) => channelCard(c, { onOpen: (ch) => { closeSearch(); onPickChannel?.(ch); } })))));
    }
    if (res.vod.length) {
      body.appendChild(h('div', { class: 'search-group' },
        h('div', { class: 'search-hint' }, 'Filmes', h('span', { class: 'search-count' }, `${res.vod.length}`)),
        h('div', { class: 'search-row' }, res.vod.map((m) => posterCard(m, { kind: 'vod', onOpen: (it) => { closeSearch(); onPickTitle?.('vod', it); } })))));
    }
    if (res.series.length) {
      body.appendChild(h('div', { class: 'search-group' },
        h('div', { class: 'search-hint' }, 'Séries', h('span', { class: 'search-count' }, `${res.series.length}`)),
        h('div', { class: 'search-row' }, res.series.map((s) => posterCard(s, { kind: 'series', onOpen: (it) => { closeSearch(); onPickTitle?.('series', it); } })))));
    }
  }, 160);

  input.addEventListener('input', run);

  const el = h('div', { class: 'search-overlay', role: 'dialog', 'aria-label': 'Busca' },
    h('div', { class: 'search-top' },
      h('div', { class: 'search-input-wrap' }, h('span', { html: icon('search') }), input),
      h('button', { class: 'btn btn-ghost', onClick: () => closeSearch() }, 'Fechar')),
    body);

  el.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSearch(); }
    if (e.key === 'ArrowDown' && e.target === input) { e.preventDefault(); el.querySelector('[data-focus="1"]')?.focus(); }
  });

  document.getElementById('overlays').appendChild(el);
  overlay = el;
  requestAnimationFrame(() => input.focus());
  run();
  return el;
}

export function closeSearch() {
  if (overlay) { overlay.remove(); overlay = null; store.emit('search:closed'); }
}

export const isSearchOpen = () => !!overlay;
