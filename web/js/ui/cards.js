import { h, icon } from '../core/dom.js';
import { store } from '../core/store.js';
import { toast } from './toast.js';

/** Cards reutilizados em todas as grades. */

function img(src, alt, cls = '') {
  if (!src) return null;
  const node = h('img', { src, alt: alt || '', class: cls, loading: 'lazy', decoding: 'async' });
  node.addEventListener('error', () => { node.style.display = 'none'; }, { once: true });
  return node;
}

function initials(text = '') {
  return text.replace(/[^A-Za-zÀ-Ú0-9 ]/g, '').trim().slice(0, 3).toUpperCase();
}

/* ---------------------------------------------------------------- canal -- */
export function channelCard(ch, { onOpen } = {}) {
  const pct = Math.round((ch.epg?.progress || 0) * 100);
  const fav = store.inWatchlist(`live:${ch.id}`);
  const card = h('button', {
    class: 'ch-card', focusable: true, 'data-key': `live:${ch.id}`,
    onClick: () => onOpen?.(ch),
    onDblclick: () => onOpen?.(ch, { play: true }),
  },
    h('span', { class: 'badge badge-live' }, h('i', { class: 'pulse' }), 'AO VIVO'),
    h('div', { class: 'ch-logo' },
      ch.logo ? img(ch.logo, ch.name) : h('span', {}, initials(ch.name))),
    h('div', { class: 'ch-meta' },
      h('span', { class: 'ch-name' }, `${String(ch.num).padStart(3, '0')} | ${ch.name}`),
      h('span', { class: 'ch-epg' }, ch.epg?.title || 'Sem programação')),
    h('div', { class: 'ch-bar' }, h('i', { style: { width: `${pct}%` } })),
    h('span', {
      class: `wl-btn ${fav ? 'is-on' : ''}`, style: { left: '.45rem', right: 'auto', top: '.45rem' },
      title: fav ? 'Remover dos favoritos' : 'Adicionar aos favoritos',
      onClick: (e) => { e.stopPropagation(); toggleFav(ch); },
    }));
  card.querySelector('.wl-btn').innerHTML = icon(fav ? 'star' : 'plus');
  card.querySelector('.wl-btn').style.opacity = fav ? '1' : '';
  return card;
}

function toggleFav(ch) {
  const key = `live:${ch.id}`;
  const on = store.toggleWatchlist(key);
  toast(on ? 'Canal adicionado aos favoritos' : 'Canal removido dos favoritos', { iconName: on ? 'check' : 'close' });
  document.querySelectorAll(`[data-key="${key}"] .wl-btn`).forEach((b) => {
    b.classList.toggle('is-on', on);
    b.innerHTML = icon(on ? 'star' : 'plus');
  });
}

/* --------------------------------------------------------------- pôster -- */
export function posterCard(item, { kind = 'vod', onOpen, showLabel = true } = {}) {
  const key = kind === 'series' ? `series:${item.id}` : `vod:${item.id}`;
  const on = store.inWatchlist(key);
  const isSeries = kind === 'series';
  const card = h('button', {
    class: `poster-card ${isSeries ? 'poster-series' : 'poster-movies'}`,
    focusable: true, 'data-key': key,
    onClick: () => onOpen?.(item),
  },
    h('div', { class: 'poster' },
      img(item.poster, item.title),
      isSeries
        ? (item.baked ? null : h('span', { class: 'badge badge-tag' }, `T${item.seasons?.length || 1} • ${certOf(item)}`))
        : (!item.baked && item.rating ? h('span', { class: 'badge badge-rating', style: { position: 'absolute', left: '.5rem', top: '.5rem' } },
          `IMDb ${Number(item.rating || 0).toFixed(1)}`) : null),
      h('span', {
        class: `wl-btn ${on ? 'is-on' : ''}`, title: on ? 'Remover da Watch List' : 'Adicionar à Watch List',
        onClick: (e) => { e.stopPropagation(); toggle(item, kind); },
      }, { html: icon(on ? 'check' : 'plus') })),
    showLabel ? h('span', { class: 'poster-label truncate' }, item.title) : null,
    null);

  // o ícone precisa virar SVG de verdade (h() com html só troca innerHTML)
  const wl = card.querySelector('.wl-btn');
  wl.innerHTML = icon(on ? 'check' : 'plus');
  return card;
}

function certOf(item) {
  const r = Number(item.rating || 0);
  if (r >= 8.5) return '16+';
  if (r >= 7.6) return '14+';
  return '12+';
}

/* ------------------------------------------------------------- carrossel -- */
export function tileCard(item, { onOpen } = {}) {
  const key = item.key || `vod:${item.id}`;
  const on = store.inWatchlist(key);
  const card = h('button', { class: 'tile-card', focusable: true, 'data-key': key, onClick: () => onOpen?.(item) },
    h('div', { class: 'tile' },
      img(item.poster, item.title),
      h('span', { class: `wl-btn ${on ? 'is-on' : ''}`, onClick: (e) => { e.stopPropagation(); toggleItem(item); } })),
    h('span', { class: 'tile-label truncate' }, item.title));
  card.querySelector('.wl-btn').innerHTML = icon(on ? 'check' : 'plus');
  return card;
}

export function histCard(entry, { onOpen } = {}) {
  const pct = Math.round((entry.progress || 0) * 100);
  const rest = entry.dur ? Math.max(1, Math.round((entry.dur * (1 - (entry.progress || 0))) / 60)) : null;
  const card = h('button', { class: 'hist-card', focusable: true, 'data-key': entry.key, onClick: () => onOpen?.(entry) },
    h('div', { class: 'hist' },
      img(entry.poster, entry.title),
      h('div', { class: 'hist-bar' }, h('i', { style: { width: `${Math.max(4, pct)}%` } }))),
    h('div', { class: 'hist-label' },
      h('b', {}, entry.title),
      h('span', {}, rest ? `${rest} min restantes` : `${pct}%`)));
  return card;
}

/* --------------------------------------------------------------- helpers -- */
function toggle(item, kind) {
  const key = kind === 'series' ? `series:${item.id}` : `vod:${item.id}`;
  const on = store.toggleWatchlist(key);
  toast(on ? 'Adicionado à Watch List' : 'Removido da Watch List', { iconName: on ? 'check' : 'close' });
  // atualiza todos os botões do mesmo item na tela
  document.querySelectorAll(`[data-key="${key}"] .wl-btn`).forEach((b) => {
    b.classList.toggle('is-on', on);
    b.innerHTML = icon(on ? 'check' : 'plus');
  });
}

function toggleItem(item) {
  const key = item.key || (item.seasons ? `series:${item.id}` : `vod:${item.id}`);
  const on = store.toggleWatchlist(key);
  toast(on ? 'Adicionado à Watch List' : 'Removido da Watch List', { iconName: on ? 'check' : 'close' });
  document.querySelectorAll(`[data-key="${key}"] .wl-btn`).forEach((b) => {
    b.classList.toggle('is-on', on);
    b.innerHTML = icon(on ? 'check' : 'plus');
  });
}
