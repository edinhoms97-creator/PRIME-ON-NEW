import { getProvider, keyOf } from '../api/provider.js';
import { guideWindow, XtreamError, nowPlaying } from '../api/xtream.js';
import { EPG_WINDOW } from '../core/cache.js';
import { h, icon, clear } from '../core/dom.js';
import { router } from '../core/router.js';
import { store, KEYS } from '../core/store.js';
import { artwork } from '../ui/cards.js';
import { playChannel, playTitle } from '../ui/playback.js';
import { emptyState } from '../ui/states.js';
import { toast } from '../ui/toast.js';

export function renderDetail({ arg: kind, arg2: id }) {
  const provider = getProvider();
  const item = store.catalog[kind]?.items?.find(row => row.id === id);
  const scroll = h('div', { class: 'detail-scroll' });
  const back = () => {
    if (router.previous && history.length > 1) history.back();
    else router.go('home', { replace: true });
  };
  const el = h('div', { class: 'screen screen--detail' },
    h('div', { class: 'atmosphere' }),
    h('div', { class: 'detail' }, scroll,
      h('button', { class: 'btn btn-ghost btn-sm detail-close', focusable: true, onClick: back },
        h('span', { html: icon('back') }), 'Voltar')));

  if (!item) scroll.appendChild(emptyState('Este item não está mais na playlist.'));
  else if (kind === 'live') el.__destroy = renderChannel(item, scroll, provider);
  else {
    paint(item);
    if (provider.kind !== 'demo') enrich();
  }
  requestAnimationFrame(() => el.querySelector('.detail-actions .btn')?.focus({ preventScroll: true }));
  return el;

  async function enrich() {
    const note = h('div', { class: 'detail-body detail-note' }, kind === 'series' ? 'Carregando episódios…' : 'Carregando ficha técnica…');
    scroll.appendChild(note);
    try {
      const full = await provider.detail(kind, id);
      if (el.isConnected) paint(full);
    } catch (error) {
      if (!el.isConnected) return;
      clear(note);
      note.append(h('p', {}, error instanceof XtreamError ? error.message : 'Detalhes indisponíveis.'),
        h('button', {
          class: 'btn btn-ghost btn-sm', focusable: true,
          onClick: () => { note.remove(); enrich(); },
        }, 'Tentar novamente'));
    }
  }

  function paint(data) {
    const focused = [...scroll.querySelectorAll('.detail-actions button')].indexOf(document.activeElement);
    clear(scroll);
    scroll.appendChild(titleHero(kind, data, el));
    if (kind === 'series') {
      if (data.episodes?.length) scroll.appendChild(episodesBlock(data, el));
    } else {
      scroll.appendChild(techBlock(data));
    }
    if (focused >= 0) scroll.querySelectorAll('.detail-actions button')[focused]?.focus({ preventScroll: true });
  }
}

function watchButton(key) {
  const button = h('button', {
    class: 'btn btn-ghost', focusable: true,
    onClick: () => {
      const on = store.toggleWatchlist(key);
      toast(on ? 'Adicionado à Watch List' : 'Removido da Watch List', { iconName: on ? 'check' : 'close' });
      paint(on);
    },
  });
  function paint(on) {
    button.setAttribute('aria-pressed', String(on));
    button.innerHTML = `${icon(on ? 'check' : 'plus')}<span>${on ? 'Na Watch List' : 'Watch List'}</span>`;
  }
  paint(store.inWatchlist(key));
  return button;
}

function titleHero(kind, item, screen) {
  const seasons = item.seasons?.length;
  return h('div', { class: 'detail-hero' },
    h('div', { class: 'detail-bg' }, artwork([item.backdrop, item.poster, './assets/img/hero.jpg'], '', true)),
    h('div', { class: 'detail-poster' }, artwork([item.poster, item.backdrop], item.title, true)),
    h('div', { class: 'detail-info' },
      h('div', { class: 'badge badge-outline', style: { marginBottom: '.4rem' } }, kind === 'series' ? 'SÉRIE' : 'FILME'),
      h('h1', { class: 'detail-title' }, item.title),
      h('div', { class: 'detail-meta' },
        item.year ? h('span', {}, item.year) : null,
        item.cert ? h('span', { class: 'cert' }, item.cert) : null,
        item.duration ? h('span', {}, item.duration) : null,
        seasons ? h('span', {}, `${seasons} temporada${seasons > 1 ? 's' : ''}`) : null,
        item.rating ? h('span', {}, `★ ${Number(item.rating).toFixed(1)}`) : null,
        item.genre ? h('span', {}, item.genre) : null),
      h('p', { class: 'detail-plot' }, item.plot || 'Sinopse não disponível para este título.'),
      h('div', { class: 'detail-actions' },
        h('button', { class: 'btn btn-primary', focusable: true, onClick: () => playTitle(kind, item, screen) },
          h('span', { html: icon('play') }), 'Assistir'),
        watchButton(keyOf(kind, item)))));
}

function techBlock(item) {
  const rows = [
    ['Duração', item.duration], ['Gênero', item.genre], ['Ano', item.year],
    ['Direção', item.director], ['Elenco', item.cast],
  ].filter(([, value]) => value);
  if (!rows.length) return h('div');
  return h('div', { class: 'detail-body' },
    h('h3', { class: 'detail-label' }, 'Ficha técnica'),
    h('div', { class: 'tech-grid' }, rows.map(([name, value]) => h('div', { class: 'tech-item' },
      h('span', {}, name), h('span', {}, value)))));
}

function episodesBlock(item, screen) {
  const last = store.history.find(entry => entry.key === keyOf('series', item));
  const current = item.episodes.find(ep => KEYS.episode(ep) === last?.progressKey)?.season ?? item.seasons[0];
  const list = h('div', { class: 'ep-list' });
  const tabs = h('div', { class: 'season-tabs' }, item.seasons.map(season => h('button', {
    class: 'chip', focusable: true, onClick: () => paintSeason(season),
  }, `Temporada ${season}`)));

  function paintSeason(season) {
    [...tabs.children].forEach((tab, i) => tab.classList.toggle('is-active', item.seasons[i] === season));
    clear(list);
    const eps = item.episodes.filter(e => e.season === season);
    if (!eps.length) list.appendChild(h('p', { class: 'detail-note' }, 'Sem episódios nesta temporada.'));
    for (const ep of eps) {
      const key = KEYS.episode(ep);
      list.appendChild(h('button', {
        class: 'ep', focusable: true, onClick: () => playTitle('series', item, screen, ep),
      },
        h('div', { class: 'ep-thumb' }, artwork([ep.still, item.backdrop, item.poster]),
          h('span', { class: 'ep-num' }, `T${ep.season} • E${ep.ep}`)),
        h('div', { class: 'ep-main' },
          h('div', { class: 'ep-title' }, ep.title, h('span', { class: 'badge', 'data-progress': key })),
          h('div', { class: 'ep-desc' }, ep.plot)),
        h('div', { class: 'ep-dur' }, ep.duration)));
    }
    updateProgress();
  }
  function updateProgress() {
    list.querySelectorAll('[data-progress]').forEach(label => {
      const progress = store.getProgress(label.dataset.progress);
      label.textContent = progress?.dur ? `${Math.round(100 * progress.pos / progress.dur)}%` : '';
    });
  }
  screen.__destroy = store.subscribe(reason => { if (reason === 'player:closed') updateProgress(); });
  paintSeason(current);
  return h('div', { class: 'detail-body' },
    h('div', { class: 'section-head', style: { marginTop: '1.4rem' } }, h('h2', { class: 'section-title' }, 'Episódios')),
    tabs, list);
}

function renderChannel(ch, container, provider) {
  const current = h('span');
  const guide = h('div', { class: 'ep-list' });
  container.append(h('div', { class: 'detail-hero', style: { minHeight: '18rem' } },
    h('div', { class: 'detail-bg' }),
    h('div', { class: 'detail-info' },
      h('div', { class: 'badge badge-live' }, h('i', { class: 'pulse' }), 'AO VIVO'),
      h('h1', { class: 'detail-title' }, ch.name),
      h('div', { class: 'detail-meta' }, h('span', {}, `Canal ${String(ch.num).padStart(3, '0')}`), current),
      h('div', { class: 'detail-actions' },
        h('button', { class: 'btn btn-primary', focusable: true, onClick: () => playChannel(ch) },
          h('span', { html: icon('play') }), 'Assistir')))),
  h('div', { class: 'detail-body' },
    h('div', { class: 'detail-logo' }, artwork([ch.logo], ch.name)),
    h('h3', { class: 'detail-label' }, 'Programação'), guide));

  const clock = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const date = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' });
  let previous = '';
  let busy = false;
  function paintGuide(entries, loading = false) {
    const now = Date.now();
    const rows = guideWindow(entries, now);
    const active = nowPlaying(rows, now);
    const upcoming = rows.filter(e => e.start > now);
    const signature = JSON.stringify([rows, upcoming.length, loading]);
    if (signature === previous) return;
    previous = signature;
    const focused = guide.contains(document.activeElement) ? document.activeElement.dataset.slot : null;
    current.textContent = active ? `Agora: ${active.title}` : '';
    clear(guide);
    function add(entry, label) {
      const times = [entry.start, entry.end].filter(ms => ms && ms <= now + EPG_WINDOW).map(ms => clock.format(ms)).join(' – ');
      guide.appendChild(h('div', { class: 'ep', focusable: true, tabindex: '0', 'data-slot': String(entry.start || 0) },
        h('span', { class: 'ep-dur' }, [label, times].filter(Boolean).join(' · ')),
        h('div', { class: 'ep-main' }, h('div', { class: 'ep-title' }, entry.title), h('p', { class: 'ep-desc' }, entry.desc))));
    }
    if (active) add(active, 'Agora');
    let day = '';
    for (const entry of upcoming) {
      const next = date.format(entry.start);
      if (day !== next) {
        guide.appendChild(h('h4', { class: 'detail-label' }, (day ? '' : 'A seguir · ') + next));
        day = next;
      }
      add(entry);
    }
    if (!upcoming.length) {
      const note = active ? 'O canal não informou os próximos programas.' : 'Programação indisponível no momento.';
      guide.appendChild(h('p', { class: 'detail-note' }, loading ? 'Consultando programação…' : note));
    } else if (!active || rows.some(e => !e.start || !e.end) || rows[rows.length - 1].end < now + EPG_WINDOW) {
      guide.appendChild(h('p', { class: 'detail-note' }, 'Programação parcial fornecida pelo canal.'));
    }
    if (focused) (guide.querySelector(`[data-slot="${focused}"]`) || guide.querySelector('.ep'))?.focus({ preventScroll: true });
  }
  if (provider.kind === 'demo') { paintGuide([ch.epg]); return; }
  paintGuide(ch.epg ? [ch.epg] : [], true);
  async function update() {
    if (busy || document.hidden) return;
    busy = true;
    try {
      const rows = await provider.epg(ch.id, true);
      if (container.isConnected) paintGuide(rows);
    } finally { busy = false; }
  }
  update();
  const timer = setInterval(update, 60000);
  return () => clearInterval(timer);
}
