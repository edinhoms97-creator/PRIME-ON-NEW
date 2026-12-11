import { h } from '../core/dom.js';
import { router } from '../core/router.js';
import { store } from '../core/store.js';
import { posterCard } from '../ui/cards.js';
import { buildScreen, attachScrollHeader } from '../ui/shell.js';
import { emptyState } from '../ui/states.js';

/** Novos & Recentes + Watch List (grades sem sidebar). */

export function renderNew() {
  const vod = (store.catalog?.vod?.items || []).filter((m) => m.launch);
  const series = (store.catalog?.series?.items || []).filter((s) => s.launch);

  const main = h('div', { class: 'catalog-main', style: { paddingLeft: 'var(--shell-x)' } });
  main.append(
    h('div', { class: 'catalog-head' },
      h('div', { class: 'catalog-title' }, 'NOVOS & RECENTES'),
      h('div', { class: 'catalog-tools' }, `${vod.length + series.length} títulos`)),
    vod.length ? h('div', { class: 'search-group' },
      h('div', { class: 'search-hint' }, 'Filmes adicionados recentemente'),
      h('div', { class: 'grid grid-posters poster-movies' },
        vod.map((m) => posterCard(m, { kind: 'vod', showLabel: false, onOpen: (x) => router.go(`detalhe/vod/${x.id}`) })))) : null,
    series.length ? h('div', { class: 'search-group', style: { marginTop: '1.4rem' } },
      h('div', { class: 'search-hint' }, 'Séries adicionadas recentemente'),
      h('div', { class: 'grid grid-posters poster-series' },
        series.map((s) => posterCard(s, { kind: 'series', onOpen: (x) => router.go(`detalhe/series/${x.id}`) })))) : null);

  if (!vod.length && !series.length) {
    main.appendChild(emptyState('Nada novo por aqui', 'Quando seu provedor adicionar títulos, eles aparecem nesta tela.'));
  }

  const el = buildScreen({ active: 'novos', body: h('div', { class: 'shell-body' }, main) });
  attachScrollHeader(el);
  return el;
}

export function renderWatchlist() {
  const movies = (store.catalog?.vod?.items || []).filter((m) => store.inWatchlist(`vod:${m.id}`));
  const series = (store.catalog?.series?.items || []).filter((s) => store.inWatchlist(`series:${s.id}`));

  const main = h('div', { class: 'catalog-main', style: { paddingLeft: 'var(--shell-x)' } });
  main.append(h('div', { class: 'catalog-head' },
    h('div', { class: 'catalog-title' }, 'MINHA WATCH LIST'),
    h('div', { class: 'catalog-tools' }, `${movies.length + series.length} títulos`)));

  if (!movies.length && !series.length) {
    main.appendChild(emptyState('Sua lista está vazia',
      'Use o ícone + nos pôsteres e nas capas para guardar o que você quer assistir depois.'));
  } else {
    if (movies.length) {
      main.appendChild(h('div', { class: 'grid grid-posters poster-movies' },
        movies.map((m) => posterCard(m, { kind: 'vod', showLabel: false, onOpen: (x) => router.go(`detalhe/vod/${x.id}`) }))));
    }
    if (series.length) {
      main.appendChild(h('div', { class: 'grid grid-posters poster-series', style: { marginTop: '1.4rem' } },
        series.map((s) => posterCard(s, { kind: 'series', onOpen: (x) => router.go(`detalhe/series/${x.id}`) }))));
    }
  }

  const el = buildScreen({ active: 'watchlist', body: h('div', { class: 'shell-body' }, main) });
  attachScrollHeader(el);
  return el;
}
