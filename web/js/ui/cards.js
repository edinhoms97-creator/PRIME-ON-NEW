import { h, icon } from '../core/dom.js';
import { store } from '../core/store.js';
import { toast } from './toast.js';

/** Não deixar o ícone de imagem quebrada ou duplicar texto sobre a arte. */
export function artwork(sources, alt = '', eager = false, channel = false) {
  const choices = [...new Set(sources.filter(Boolean))];
  if (!choices.length) return null;
  const node = h('img', { alt, loading: eager ? 'eager' : 'lazy', decoding: 'async' });
  const next = () => {
    if (choices.length) {
      const src = choices.shift();
      // A origem virtual entrega somente logos remotas pelo cliente nativo.
      // Na web e na demonstração os endereços continuam inalterados.
      node.src = channel && globalThis.PrimeNative?.apiVersion?.() === 2 && /^https?:\/\//i.test(src)
        && !src.startsWith(location.origin + '/')
        ? `/channel-logo?src=${encodeURIComponent(src.split('#')[0])}` : src;
    }
    else { node.parentElement?.classList.add('no-art'); node.remove(); }
  };
  node.addEventListener('error', next);
  next();
  return node;
}

// A mesma arte no carrossel e na grade. A próxima URL só é solicitada se
// a anterior falhar; todas vêm do próprio item já normalizado na playlist.
function cardArt(item, label, saved, channel = false) {
  return artwork([item.logo, item.poster, ...(item.otherImages || []),
    item.backdrop, ...(item.altBackdrops || []), saved], label, false, channel);
}

function updateWatchButton(btn, key, on) {
  const live = key.startsWith('live:');
  btn.classList.toggle('is-on', on);
  btn.innerHTML = icon(on ? (live ? 'star' : 'check') : 'plus');
  btn.title = live ? (on ? 'Remover dos favoritos' : 'Adicionar aos favoritos')
    : (on ? 'Remover da Watch List' : 'Adicionar à Watch List');
  btn.setAttribute('aria-label', btn.title);
  btn.setAttribute('aria-pressed', String(on));
}

function toggleWatch(key) {
  const on = store.toggleWatchlist(key);
  const message = key.startsWith('live:') ? (on ? 'Canal adicionado aos favoritos' : 'Canal removido dos favoritos')
    : (on ? 'Adicionado à Watch List' : 'Removido da Watch List');
  toast(message, { iconName: on ? 'check' : 'close' });
  document.querySelectorAll(`[data-key="${key}"] .wl-btn`).forEach(b => updateWatchButton(b, key, on));
}

function cardKey(key) {
  return { 'data-key': key, 'data-hold': true, onHold: () => toggleWatch(key) };
}

function watchButton(key) {
  const btn = h('span', {
    class: 'wl-btn', role: 'button', tabindex: '0', focusable: true,
    onClick: e => { e.stopPropagation(); toggleWatch(key); },
  });
  updateWatchButton(btn, key, store.inWatchlist(key));
  return btn;
}

export function channelCard(ch, { onOpen }) {
  const key = `live:${ch.id}`;
  const logo = cardArt(ch, ch.name, null, true);
  const initials = ch.name.replace(/[^A-Za-zÀ-Ú0-9 ]/g, '').trim().slice(0, 3).toUpperCase();
  return h('button', {
    class: 'ch-card', focusable: true, ...cardKey(key), 'aria-label': `Assistir ${ch.name}`,
    onClick: () => onOpen(ch),
  },
    h('span', { class: 'badge badge-live' }, h('i', { class: 'pulse' }), 'AO VIVO'),
    h('div', { class: `ch-logo ${logo ? '' : 'no-art'}` }, logo, h('span', {}, initials)),
    h('div', { class: 'ch-meta' },
      h('span', { class: 'ch-name' }, `${String(ch.num).padStart(3, '0')} | ${ch.name}`),
      h('span', { class: 'ch-epg', title: 'Ver programação' }, ch.epg?.title || 'Sem programação')),
    h('div', { class: 'ch-bar' }, h('i', { style: { width: `${(ch.epg?.progress || 0) * 100}%` } })),
    watchButton(key));
}

export function posterCard(item, { kind, onOpen }) {
  const key = `${kind}:${item.id}`;
  const series = kind === 'series';
  const tag = series ? [item.seasons?.length && `T${item.seasons.length}`, item.cert].filter(Boolean).join(' • ')
    : item.rating && `★ ${Number(item.rating).toFixed(1)}`;
  const image = cardArt(item, item.title);
  return h('button', {
    class: `poster-card ${series ? 'poster-series' : 'poster-movies'} ${item.baked ? 'baked' : ''}`,
    focusable: true, ...cardKey(key), title: item.title, 'aria-label': item.title,
    onClick: () => onOpen(item),
  },
    h('div', { class: 'poster' },
      image,
      h('span', { class: 'missing-art', html: icon('film') }),
      !item.baked && tag ? h('span', { class: `badge ${series ? 'badge-tag' : 'badge-rating'}` }, tag) : null),
    h('span', { class: 'poster-label truncate' }, item.title),
    watchButton(key));
}

export function tileCard(item, { onOpen }) {
  return h('button', {
    class: `tile-card ${item.kind === 'live' ? 'is-logo' : ''}`,
    focusable: true, ...cardKey(item.key), title: item.title, onClick: () => onOpen(item),
  },
    h('div', { class: 'tile' }, cardArt(item, item.title, null, item.kind === 'live'),
      h('span', { class: 'missing-art', html: icon(item.kind === 'live' ? 'tv' : 'film') })),
    h('span', { class: 'tile-label truncate' }, item.title),
    watchButton(item.key));
}

export function histCard(entry, { onOpen }) {
  // A URL do histórico pode ter expirado desde a última atualização.
  const channel = entry.kind === 'live' && store.catalog.live.items.find(ch => ch.id === entry.id);
  const pct = Math.round((entry.progress || 0) * 100);
  const rest = entry.dur ? Math.max(0, Math.round((entry.dur - entry.pos) / 60)) : 0;
  const label = entry.kind === 'live' ? 'Ao vivo' : rest ? `${rest} min restantes` : `${pct}%`;
  return h('button', {
    class: `hist-card ${entry.kind === 'live' ? 'is-logo' : ''}`,
    focusable: true, ...cardKey(entry.key), title: entry.title, onClick: () => onOpen(entry),
  },
    h('div', { class: 'hist' },
      cardArt(channel || entry, entry.title, entry.poster, entry.kind === 'live'),
      h('div', { class: 'hist-bar' }, h('i', { style: { width: `${pct}%` } }))),
    h('div', { class: 'hist-label' }, h('b', {}, entry.title), h('span', {}, label)));
}
