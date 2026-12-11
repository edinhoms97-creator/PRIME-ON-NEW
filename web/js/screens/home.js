import { h, icon } from '../core/dom.js';
import { router } from '../core/router.js';
import { store } from '../core/store.js';
import { tileCard, histCard } from '../ui/cards.js';
import { openPlayer } from '../ui/player.js';
import { buildScreen, attachScrollHeader } from '../ui/shell.js';

/**
 * Home: hero rotativo + carrosséis "Em alta" e "Histórico".
 */
export function renderHome() {
  const cat = store.catalog || {};
  const featured = (cat.featured || []).length ? cat.featured : [];
  const trending = cat.trending || [];

  const hero = h('section', { class: 'hero' });
  const dots = h('div', { class: 'hero-dots' });
  let index = 0;
  let timer = null;

  const paint = () => {
    const item = featured[index];
    hero.innerHTML = '';
    hero.append(
      h('div', { class: 'hero-media' }, h('img', { src: item.backdrop || item.poster, alt: '' })),
      h('div', { class: 'hero-shade' }),
      h('div', { class: 'hero-content' },
        h('div', { class: `badge ${item.badge === 'FILME ORIGINAL' ? 'badge-outline' : ''} hero-badge` }, item.badge || 'DESTAQUE'),
        h('h1', { class: 'hero-title' }, item.title),
        h('div', { class: 'hero-meta' },
          item.year ? h('span', {}, item.year) : null,
          item.year ? h('span', { class: 'sep' }, '•') : null,
          h('span', { class: 'cert' }, item.cert || '14+'),
          h('span', { class: 'sep' }, '•'),
          h('span', {}, item.duration || '1h 45min'),
          h('span', { class: 'sep' }, '•'),
          h('span', {}, item.genre || 'Drama')),
        h('p', { class: 'hero-plot' }, item.plot),
        h('div', { class: 'hero-actions' },
          h('button', { class: 'btn btn-primary', focusable: true, onClick: () => playFeatured(item) },
            h('span', { html: icon('play') }), 'Assistir'),
          h('button', { class: 'btn btn-ghost', focusable: true, onClick: () => router.go(`detalhe/${item.kind}/${item.id}`) },
            h('span', { html: icon('info') }), 'Mais informações'))));

    dots.innerHTML = '';
    featured.forEach((_, i) => dots.appendChild(h('button', {
      class: i === index ? 'is-active' : '', 'aria-label': `Destaque ${i + 1}`,
      onClick: () => { index = i; paint(); restart(); },
    })));
    hero.appendChild(dots);
  };

  const restart = () => {
    clearInterval(timer);
    timer = setInterval(() => { index = (index + 1) % Math.max(1, featured.length); paint(); }, 9000);
  };

  if (featured.length) { paint(); restart(); }

  const railEmAlta = h('section', { class: 'rail-section' },
    h('div', { class: 'section-head' },
      h('h2', { class: 'section-title' }, 'Em alta'),
      h('a', { class: 'section-link', href: '#/filmes' }, 'Ver tudo', h('span', { html: icon('chevronRight') }))),
    h('div', { class: 'rail' },
      trending.map((it) => tileCard(it, { onOpen: (x) => router.go(`detalhe/${x.kind}/${x.id}`) }))));

  const history = store.history || [];
  const railHist = h('section', { class: 'rail-section' },
    h('div', { class: 'section-head' },
      h('h2', { class: 'section-title' }, 'Histórico'),
      history.length ? h('a', { class: 'section-link', href: '#/watchlist' }, 'Ver tudo', h('span', { html: icon('chevronRight') })) : null),
    history.length
      ? h('div', { class: 'rail' }, history.slice(0, 10).map((entry) => histCard(entry, { onOpen: (e2) => openHistory(e2) })))
      : h('p', { class: 'rail-more', style: { padding: '.4rem 0 1rem' } }, 'O que você assistir aparece aqui.'));

  const body = h('div', { class: 'shell-body shell-body--flush' }, hero,
    h('div', { class: 'body-rails' }, railEmAlta, railHist));

  const el = buildScreen({ active: 'home', body, flush: true });
  el.querySelector('.shell')?.classList.add('shell--home');
  attachScrollHeader(el);
  el.__destroy = () => clearInterval(timer);

  requestAnimationFrame(() => el.querySelector('.hero-actions .btn')?.focus({ preventScroll: true }));
  return el;
}

function playFeatured(item) {
  openPlayer({
    kind: item.kind === 'series' ? 'episode' : 'vod',
    key: item.key,
    item,
    title: item.title,
    subtitle: `${item.year || ''} • ${item.genre || ''}`.replace(/^ • /, ''),
    logo: null, backdrop: item.backdrop || item.poster,
    url: null,
    duration: item.duration,
  });
}

function openHistory(entry) {
  if (entry.kind === 'live') router.go(`detalhe/live/${entry.id}`);
  else router.go(`detalhe/${entry.kind}/${entry.id}`);
}
