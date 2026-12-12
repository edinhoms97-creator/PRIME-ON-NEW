import { getProvider, keyOf } from '../api/provider.js';
import { XtreamError } from '../api/xtream.js';
import { h, icon, clear } from '../core/dom.js';
import { router } from '../core/router.js';
import { store, KEYS } from '../core/store.js';
import { showBackdrop } from '../ui/backdrop.js';
import { artwork } from '../ui/cards.js';
import { playTitle } from '../ui/playback.js';
import { emptyState } from '../ui/states.js';
import { toast } from '../ui/toast.js';

export function renderDetail({ arg: kind, arg2: id }) {
  const provider = getProvider();
  const item = store.catalog[kind]?.items?.find(row => row.id === id);
  const scroll = h('div', { class: 'detail-scroll' });
  // Somente os filmes do Hero compartilham o fundo. As outras fichas não
  // passam a consultar o catálogo de imagens ao serem abertas.
  const feature = kind === 'vod' && store.catalog.featured.find(row => row.kind === kind && row.id === id);
  const shared = feature && (provider.kind === 'xtream' || feature.backdrop);
  const backdrop = shared ? h('div', { class: 'detail-bg' }) : null;
  let art;
  const back = () => {
    if (router.previous && history.length > 1) history.back();
    else router.go('home', { replace: true });
  };
  const el = h('div', { class: 'screen screen--detail' },
    h('div', { class: 'atmosphere' }),
    h('div', { class: 'detail', onKeydown: navigate }, scroll,
      h('button', { class: 'btn btn-ghost btn-sm detail-close', focusable: true, onClick: back },
        h('span', { html: icon('back') }), 'Voltar')));

  if (!item) scroll.appendChild(emptyState('Este item não está mais na playlist.'));
  else {
    paint(item);
    if (provider.kind !== 'demo') enrich();
    else showArt();
  }
  requestAnimationFrame(() => {
    if (el.isConnected) focus(el.querySelector('.detail-actions .btn') || el.querySelector('.detail-close'));
  });
  return el;

  function focus(button) {
    if (!button) return;
    button.focus({ preventScroll: true });
    // A ficha pode crescer depois de receber uma sinopse longa do painel.
    if (scroll.contains(button)) button.scrollIntoView({ block: 'nearest' });
  }

  // A largura dos episódios não deve fazer o controle pular as temporadas.
  // As setas percorrem as abas; só OK ou toque muda a temporada.
  function navigate(event) {
    const { key, target } = event;
    if (!key.startsWith('Arrow')) return;
    const active = scroll.querySelector('.season-tabs .is-active');
    let next;
    if (target.matches('.detail-close') && key === 'ArrowDown') next = scroll.querySelector('.detail-actions .btn');
    else if (target.closest('.detail-actions')) {
      if (key === 'ArrowUp') {
        scroll.scrollTop = 0;
        next = el.querySelector('.detail-close');
      }
      if (key === 'ArrowDown') next = active;
    } else if (target.matches('.chip')) {
      if (key === 'ArrowLeft') next = target.previousElementSibling || target;
      if (key === 'ArrowRight') next = target.nextElementSibling || target;
      if (key === 'ArrowUp') next = scroll.querySelector('.detail-actions .btn');
      if (key === 'ArrowDown') next = scroll.querySelector('.ep') || target;
    } else if (target.matches('.ep')) {
      if (key === 'ArrowUp') next = target.previousElementSibling || active;
      if (key === 'ArrowDown') next = target.nextElementSibling || target;
    }
    if (!next) return;
    event.preventDefault();
    focus(next);
  }

  function showArt(details) {
    if (!backdrop) return;
    art?.abort();
    art = new AbortController();
    el.__destroy = () => art.abort();
    showBackdrop(backdrop, provider, feature, details, art.signal);
  }

  async function enrich() {
    const note = h('div', { class: 'detail-body detail-note' }, kind === 'series' ? 'Carregando episódios…' : 'Carregando ficha técnica…');
    scroll.appendChild(note);
    try {
      const details = provider.detail(kind, id);
      showArt(details);
      const full = await details;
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
    // Se a ficha trouxer uma capa quebrada, ainda temos a da listagem.
    const posters = [data.poster, ...(data.otherImages || []), item.poster, ...(item.otherImages || [])];
    const scenes = [data.backdrop, ...(data.altBackdrops || []), item.backdrop, ...(item.altBackdrops || [])];
    scroll.appendChild(titleHero(kind, data, el, backdrop, posters, scenes));
    if (kind === 'series') {
      if (data.episodes?.length) scroll.appendChild(episodesBlock(data, el, [...scenes, ...posters]));
    } else {
      scroll.appendChild(techBlock(data));
    }
    if (focused >= 0) focus(scroll.querySelectorAll('.detail-actions button')[focused]);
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

function titleHero(kind, item, screen, backdrop, posters, scenes) {
  const seasons = item.seasons?.length;
  return h('div', { class: 'detail-hero' },
    backdrop || h('div', { class: 'detail-bg' }, artwork([...scenes, ...posters, './assets/img/hero.jpg'], '', true)),
    h('div', { class: 'detail-poster' }, artwork([...posters, ...scenes], item.title, true),
      h('span', { class: 'missing-art', html: icon('film') })),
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

function episodesBlock(item, screen, alternatives) {
  const last = store.history.find(entry => entry.key === keyOf('series', item));
  const current = item.episodes.find(ep => KEYS.episode(ep) === last?.progressKey)?.season ?? item.seasons[0];
  const list = h('div', { class: 'ep-list' });
  const tabs = h('div', { class: 'season-tabs' }, item.seasons.map(season => h('button', {
    class: 'chip', focusable: true, onClick: () => paintSeason(season),
  }, `Temporada ${season}`)));

  function paintSeason(season) {
    [...tabs.children].forEach((tab, i) => {
      const active = item.seasons[i] === season;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-pressed', String(active));
    });
    clear(list);
    const eps = item.episodes.filter(e => e.season === season);
    if (!eps.length) list.appendChild(h('p', { class: 'detail-note' }, 'Sem episódios nesta temporada.'));
    for (const ep of eps) {
      const key = KEYS.episode(ep);
      list.appendChild(h('button', {
        class: 'ep', focusable: true, onClick: () => playTitle('series', item, screen, ep),
      },
        h('div', { class: 'ep-thumb' }, artwork([ep.still, ...alternatives]),
          h('span', { class: 'ep-num' }, `T${ep.season} • E${ep.ep}`)),
        h('div', { class: 'ep-main' },
          h('div', { class: 'ep-title' }, h('span', {}, ep.title), h('span', { class: 'badge', 'data-progress': key })),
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
