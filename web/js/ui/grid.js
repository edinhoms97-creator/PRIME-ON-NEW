import { getProvider } from '../api/provider.js';
import { nowPlaying } from '../api/xtream.js';
import { h } from '../core/dom.js';
import { store } from '../core/store.js';
import { channelCard, posterCard } from './cards.js';

// O limite é compartilhado entre telas: sair de uma pasta não multiplica
// consultas ainda em andamento. O cancelamento remove apenas trabalho pendente.
const schedulers = new WeakMap();
function schedulerFor(provider) {
  if (schedulers.has(provider)) return schedulers.get(provider);
  const queue = new Set();
  let active = 0;
  function drain() {
    while (active < 3 && queue.size) {
      const job = queue.values().next().value;
      queue.delete(job);
      if (!job.valid()) { job.discard(); continue; }
      active++;
      Promise.resolve().then(job.run).catch(() => {}).finally(() => { active--; drain(); });
    }
  }
  const scheduler = { add(job) { queue.add(job); drain(); }, remove(job) { queue.delete(job); } };
  schedulers.set(provider, scheduler);
  return scheduler;
}

// Esperar a lista estabilizar evita EPG de pastas atravessadas rapidamente.
// Os cards aparecem de imediato; somente a programação é adiada.
export function visibleGuide(provider, render) {
  const channels = new WeakMap();
  const visible = new Set();
  const jobs = new Map();
  const scheduler = schedulerFor(provider);
  let stopped = false;
  let timer;

  function paint(card, ch, entries) {
    if (render) return render(card, ch, entries);
    ch.epg = nowPlaying(entries);
    const upcoming = entries.find(e => e.start > Date.now());
    card.querySelector('.ch-epg').textContent = ch.epg?.title || (upcoming ? `A seguir: ${upcoming.title}` : 'Sem programação');
    card.querySelector('.ch-bar i').style.width = `${(ch.epg?.progress || 0) * 100}%`;
  }
  function allowed(card) {
    return !stopped && !document.hidden && visible.has(card) && card.isConnected
      && (!document.documentElement.classList.contains('player-open') || card.closest('.is-preview'));
  }
  function enqueue(card) {
    if (!allowed(card) || jobs.has(card)) return;
    const ch = channels.get(card);
    const cached = provider.peekEpg?.(ch.id);
    if (cached) { paint(card, ch, cached); return; }
    const job = {
      valid: () => allowed(card),
      discard: () => { if (jobs.get(card) === job) jobs.delete(card); },
      run: async () => {
        try {
          const entries = await provider.epg(ch.id);
          if (allowed(card) && channels.get(card) === ch) paint(card, ch, entries);
        } finally { if (jobs.get(card) === job) jobs.delete(card); }
      },
    };
    jobs.set(card, job);
    scheduler.add(job);
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => visible.forEach(enqueue), 400);
  }
  function cancel(card) {
    const job = jobs.get(card);
    if (job) { scheduler.remove(job); jobs.delete(card); }
  }
  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) {
        visible.add(target);
        const ch = channels.get(target);
        const cached = provider.peekEpg?.(ch.id);
        if (cached) paint(target, ch, cached);
      } else { visible.delete(target); cancel(target); }
    }
    schedule();
  });
  const refresh = () => schedule();
  const interval = setInterval(refresh, 60000);
  const off = store.subscribe(reason => { if (reason === 'player:closed') refresh(); });
  const visibility = () => { if (!document.hidden) schedule(); };
  document.addEventListener('visibilitychange', visibility);
  return {
    observe(card, ch) { channels.set(card, ch); observer.observe(card); },
    unobserve(card) { observer.unobserve(card); cancel(card); visible.delete(card); },
    disconnect() {
      stopped = true; off(); clearTimeout(timer); clearInterval(interval);
      document.removeEventListener('visibilitychange', visibility);
      observer.disconnect(); for (const card of jobs.keys()) cancel(card); visible.clear();
    },
  };
}

/** Monta lotes, em vez de criar dezenas de milhares de botões durante a abertura. */
export function mediaGrid(kind, items, onOpen, initialCount = 0) {
  const live = kind === 'live';
  const grid = h('div', { class: `grid ${live ? 'grid-channels' : 'grid-posters'}` });
  const provider = getProvider();
  const guide = live && provider.kind !== 'demo' ? visibleGuide(provider) : null;
  let index = 0;
  const observer = new IntersectionObserver(entries => {
    if (grid.isConnected && entries.some(e => e.isIntersecting)) appendPage();
  });
  function appendPage(count = 60) {
    observer.disconnect();
    const end = Math.min(index + count, items.length);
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
  // Ao voltar de uma ficha, o card pode estar além do primeiro lote.
  appendPage(Math.max(60, initialCount));
  grid.__destroy = () => { observer.disconnect(); guide?.disconnect(); };
  return grid;
}

export function disposeGrids(root) {
  root.querySelectorAll('.grid').forEach(grid => grid.__destroy?.());
}
