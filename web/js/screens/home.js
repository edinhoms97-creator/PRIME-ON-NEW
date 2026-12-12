import { getProvider } from '../api/provider.js';
import { nowPlaying } from '../api/xtream.js';
import { h, icon, clear } from '../core/dom.js';
import { store } from '../core/store.js';
import { artwork, tileCard, histCard } from '../ui/cards.js';
import { openInfo, playTitle } from '../ui/playback.js';
import { isPlayerOpen } from '../ui/player.js';
import { isSearchOpen } from '../ui/search.js';
import { buildScreen, attachScrollHeader } from '../ui/shell.js';

function heroBanner(featured) {
  const provider = getProvider();
  const media = h('div', { class: 'hero-media' });
  const badge = h('div', { class: 'badge hero-badge' });
  const title = h('h1', { class: 'hero-title' });
  const meta = h('div', { class: 'hero-meta' });
  const plot = h('p', { class: 'hero-plot' });
  const dots = h('div', { class: 'hero-dots', role: 'group', 'aria-label': 'Escolher destaque' });
  let index = 0;
  let generation = 0;
  let timer;
  let item;
  const hero = h('section', { class: 'hero', 'aria-label': 'Destaques' },
    media, h('div', { class: 'hero-shade' }),
    h('div', { class: 'hero-content' }, badge, title, meta, plot,
      h('div', { class: 'hero-actions' },
        h('button', { class: 'btn btn-primary', focusable: true, onClick: () => playTitle(item.kind, item, hero) },
          h('span', { html: icon('play') }), 'Assistir'),
        h('button', { class: 'btn btn-ghost', focusable: true, onClick: () => openInfo(item) },
          h('span', { html: icon('info') }), 'Mais informações'))), dots);

  let artRequest = 0;
  let posterWidth = 0;
  async function paintArt(next) {
    const request = ++artRequest;
    const summary = featured[index];
    const live = next.kind === 'live';
    const fallback = './assets/img/hero.jpg';
    const sources = [
      next.backdrop, ...(next.altBackdrops || []), summary.backdrop, ...(summary.altBackdrops || []),
      next.poster, summary.poster,
    ];
    media.classList.toggle('hero-live', live && !!next.logo);
    if (live || item?.key !== next.key) {
      clear(media);
      posterWidth = 0;
    }
    if (live) {
      media.appendChild(artwork([...sources, fallback], '', true));
      return;
    }

    // Alguns painéis repetem a capa vertical no campo de fundo. Conferir a
    // proporção real antes de exibir a imagem, não o nome do campo ou da URL.
    for (const src of new Set(sources.filter(Boolean))) {
      const image = h('img', { src, alt: '', decoding: 'async' });
      const loaded = await image.decode().then(() => true, () => false);
      if (request !== artRequest || !hero.isConnected) return;
      if (!loaded || image.naturalWidth <= 1 || image.naturalHeight <= 1) continue;
      if (image.naturalWidth / image.naturalHeight >= 1.5) {
        clear(media).appendChild(image);
        posterWidth = Infinity; // não substituir um fundo da lista por uma capa da ficha
        return;
      }
      // Mostrar a melhor capa disponível enquanto buscamos uma arte horizontal.
      if (image.naturalWidth <= posterWidth) continue;
      posterWidth = image.naturalWidth;
      image.className = 'hero-poster';
      const wash = h('div', { class: 'hero-wash' });
      wash.style.backgroundImage = `url(${JSON.stringify(image.src)})`;
      clear(media).append(wash, image);
    }
    if (!media.firstChild) media.appendChild(artwork([fallback], '', true));
  }

  function paint(next) {
    const live = next.kind === 'live';
    const seasons = next.seasons?.length;
    const duration = next.duration || (seasons ? `${seasons} temporada${seasons > 1 ? 's' : ''}` : '');
    const parts = live ? [`Canal ${String(next.num).padStart(3, '0')}`, next.epg?.title]
      : [next.year, next.cert, duration, next.genre, !next.cert && next.rating ? `★ ${Number(next.rating).toFixed(1)}` : ''];
    badge.textContent = next.badge || (live ? 'AO VIVO' : next.kind === 'series' ? 'SÉRIE' : 'FILME');
    badge.classList.toggle('badge-outline', next.badge === 'FILME ORIGINAL');
    title.textContent = next.title;
    title.title = next.title;
    clear(meta);
    parts.filter(Boolean).forEach((part, i) => {
      if (i) meta.appendChild(h('span', { class: 'sep' }, '•'));
      meta.appendChild(h('span', { class: part === next.cert ? 'cert' : 'truncate' }, part));
    });
    plot.textContent = live ? next.epg?.desc || 'Programação ao vivo' : next.plot || 'Sinopse não disponível para este título.';
    if (!item || next.key !== item.key || next.backdrop !== item.backdrop || next.altBackdrops !== item.altBackdrops || next.poster !== item.poster) {
      paintArt(next);
    }
    item = next;
  }

  async function select(position) {
    if (hero.hasAttribute('aria-busy')) return;
    clearTimeout(timer);
    const turn = ++generation;
    index = position;
    const selected = featured[index];
    paint(selected);
    [...dots.children].forEach((button, i) => {
      button.classList.toggle('is-active', i === index);
      button.setAttribute('aria-pressed', String(i === index));
    });
    if (featured.length > 1) schedule();
    if (provider.kind === 'demo') return;
    try {
      const extra = selected.kind === 'live'
        ? { epg: nowPlaying(await provider.epg(selected.id)) }
        : await provider.detail(selected.kind, selected.id);
      // Uma resposta de outro slide (ou de uma tela fechada) não pode
      // trocar o id usado pelo botão Assistir.
      if (turn === generation && hero.isConnected) paint({ ...selected, ...extra });
    } catch { /* o resumo do catálogo continua navegável */ }
  }

  function schedule() {
    timer = setTimeout(() => {
      if (document.hidden || isPlayerOpen() || isSearchOpen() || document.querySelector('.menu') ||
          hero.hasAttribute('aria-busy') || hero.getBoundingClientRect().bottom < 0) schedule();
      else select((index + 1) % featured.length);
    }, 9000);
  }

  featured.forEach((entry, i) => dots.appendChild(h('button', {
    focusable: true, 'aria-label': `Destaque ${i + 1}: ${entry.title}`,
    onClick: () => select(i),
    onKeydown: e => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const next = (i + (e.key === 'ArrowRight' ? 1 : -1) + featured.length) % featured.length;
      dots.children[next].focus();
      select(next);
    },
  })));
  select(0);
  hero.__destroy = () => { generation++; clearTimeout(timer); };
  return hero;
}

function railHeader(title, target) {
  return h('div', { class: 'section-head' },
    h('h2', { class: 'section-title' }, title),
    target ? h('a', { class: 'section-link', href: `#/${target}`, focusable: true }, 'Ver tudo', h('span', { html: icon('chevronRight') })) : null);
}

export function renderHome() {
  const { featured, trending } = store.catalog;
  const hero = featured.length ? heroBanner(featured) : null;
  function rail(title, kind) {
    const items = trending[kind];
    if (!items.length) return null;
    return h('section', { class: 'rail-section' }, railHeader(title, `alta/${kind}`),
      h('div', { class: 'rail' }, items.map(it => tileCard(it, { onOpen: openInfo }))));
  }
  const history = h('section', { class: 'rail-section' });
  function paintHistory() {
    const channels = store.channelHistory;
    clear(history);
    history.append(railHeader('Canais', channels.length ? 'historico/canais' : null),
      channels.length
        ? h('div', { class: 'rail' }, channels.slice(0, 10).map(entry => histCard(entry, { onOpen: openInfo })))
        : h('p', { class: 'rail-more', style: { padding: '.4rem 0 1rem' } }, 'Os canais que você assistir aparecem aqui.'));
  }
  paintHistory();
  const body = h('div', { class: 'shell-body shell-body--flush' }, hero,
    h('div', { class: 'body-rails' }, rail('Filmes em alta', 'vod'), rail('Séries em alta', 'series'), history));
  const el = buildScreen({ active: 'home', body, flush: true });
  el.querySelector('.shell').classList.add('shell--home');
  attachScrollHeader(el);
  const off = store.subscribe(reason => {
    if (reason !== 'player:closed') return;
    const selected = history.contains(document.activeElement) && document.activeElement.dataset.key;
    paintHistory();
    if (selected) (history.querySelector(`[data-key="${selected}"]`) || history.querySelector('button'))?.focus({ preventScroll: true });
  });
  el.__destroy = () => { hero?.__destroy(); off(); };
  requestAnimationFrame(() => el.querySelector('.hero-actions .btn')?.focus({ preventScroll: true }));
  return el;
}
