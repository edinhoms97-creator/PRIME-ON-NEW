import { getProvider } from '../api/provider.js';
import { nowPlaying } from '../api/xtream.js';
import { h } from '../core/dom.js';
import { channelCard, posterCard } from './cards.js';

// A fila pertence à grade, não ao catálogo. Só os canais em tela consultam
// programação. Descartar a tela também descarta observadores e trabalho pendente.
function visibleGuide(provider) {
  const channels = new WeakMap();
  const visible = new Set();
  const queue = new Set();
  let active = 0;
  let stopped = false;

  async function load(card) {
    const ch = channels.get(card);
    const entries = await provider.epg(ch.id);
    if (stopped || !card.isConnected) return;
    ch.epg = nowPlaying(entries);
    const upcoming = entries.find(e => e.start > Date.now());
    card.querySelector('.ch-epg').textContent = ch.epg?.title || (upcoming ? `A seguir: ${upcoming.title}` : 'Sem programação');
    card.querySelector('.ch-bar i').style.width = `${(ch.epg?.progress || 0) * 100}%`;
  }

  function drain() {
    while (!stopped && !document.hidden && active < 3 && queue.size) {
      const card = queue.values().next().value;
      queue.delete(card);
      if (!visible.has(card)) continue;
      active++;
      load(card).finally(() => { active--; drain(); });
    }
  }
  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) { visible.add(target); queue.add(target); }
      else { visible.delete(target); queue.delete(target); }
    }
    drain();
  });
  const timer = setInterval(() => { visible.forEach(card => queue.add(card)); drain(); }, 60000);
  return {
    observe(card, ch) { channels.set(card, ch); observer.observe(card); },
    disconnect() { stopped = true; clearInterval(timer); observer.disconnect(); queue.clear(); visible.clear(); },
  };
}

/** Monta lotes, em vez de criar dezenas de milhares de botões durante a abertura. */
export function mediaGrid(kind, items, onOpen) {
  const live = kind === 'live';
  const grid = h('div', { class: `grid ${live ? 'grid-channels' : 'grid-posters'}` });
  const provider = getProvider();
  const guide = live && provider.kind !== 'demo' ? visibleGuide(provider) : null;
  let index = 0;
  const observer = new IntersectionObserver(entries => {
    if (grid.isConnected && entries.some(e => e.isIntersecting)) appendPage();
  });
  function appendPage() {
    observer.disconnect();
    const end = Math.min(index + 60, items.length);
    for (; index < end; index++) {
      const item = items[index];
      const card = live ? channelCard(item, { onOpen }) : posterCard(item, { kind, onOpen });
      grid.appendChild(card);
      guide?.observe(card, item);
    }
    if (index < items.length) {
      observer.observe(grid.children[index - 10]);
      observer.observe(grid.lastElementChild);
    }
  }
  appendPage();
  grid.__destroy = () => { observer.disconnect(); guide?.disconnect(); };
  return grid;
}

export function disposeGrids(root) {
  root.querySelectorAll('.grid').forEach(grid => grid.__destroy?.());
}
