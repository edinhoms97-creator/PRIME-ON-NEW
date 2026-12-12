import { getProvider } from '../api/provider.js';
import { nowPlaying } from '../api/xtream.js';
import { h, icon, clear } from '../core/dom.js';
import { store } from '../core/store.js';
import { findBackdrop, landscape, mountBackdrop, showBackdrop } from '../ui/backdrop.js';
import { artwork, tileCard, histCard } from '../ui/cards.js';
import { openInfo, playTitle } from '../ui/playback.js';
import { isPlayerOpen } from '../ui/player.js';
import { isSearchOpen } from '../ui/search.js';
import { buildScreen, attachScrollHeader } from '../ui/shell.js';

// Verificar apenas os candidatos a destaque, nunca a playlist inteira. Duas
// filas permitem pular uma ficha lenta sem disparar doze consultas de uma vez.
async function movieSlides(provider, featured, signal, ready, update) {
  let cursor = 0;
  const demo = provider.kind === 'demo';
  async function scan() {
    while (!signal.aborted && cursor < featured.length) {
      const order = cursor++;
      const item = featured[order];
      const slide = { order, item };
      const details = demo ? null : provider.detail('vod', item.id).then(extra => {
        slide.item = { ...item, ...extra };
        if (!signal.aborted) update(slide);
        return extra;
      });
      await findBackdrop(provider, item, details, signal, (image, rank) => {
        // Guardar o endereço, não doze bitmaps decodificados no WebView.
        slide.src = image.src;
        slide.rank = rank;
        ready(slide, image);
      });
    }
  }
  await Promise.all([scan(), demo ? null : scan()]);
}

function heroBanner(featured) {
  const provider = getProvider();
  const media = h('div', { class: 'hero-media' });
  const badge = h('div', { class: 'badge hero-badge' });
  const title = h('h1', { class: 'hero-title' });
  const meta = h('div', { class: 'hero-meta' });
  const plot = h('p', { class: 'hero-plot' });
  const dots = h('div', { class: 'hero-dots', role: 'group', 'aria-label': 'Escolher destaque' });
  const slides = [];
  const checks = new AbortController();
  let current;
  let transition;
  let timer;
  let item;
  const hero = h('section', { class: 'hero hidden', 'aria-label': 'Destaques' },
    media, h('div', { class: 'hero-shade' }),
    h('div', { class: 'hero-content' }, badge, title, meta, plot,
      h('div', { class: 'hero-actions' },
        h('button', { class: 'btn btn-primary', focusable: true, onClick: () => playTitle(item.kind, item, hero) },
          h('span', { html: icon('play') }), 'Assistir'),
        h('button', { class: 'btn btn-ghost', focusable: true, onClick: () => openInfo(item) },
          h('span', { html: icon('info') }), 'Mais informações'))), dots);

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
    item = next;
  }

  function syncDots() {
    slides.forEach((slide, index) => {
      const button = dots.children[index];
      button.classList.toggle('is-active', slide === current);
      button.setAttribute('aria-pressed', String(slide === current));
      button.setAttribute('aria-label', `Destaque ${index + 1}: ${slide.item.title}`);
    });
  }

  function add(slide) {
    const button = h('button', {
      focusable: true, onClick: () => select(slide),
      onKeydown: e => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        const next = (slides.indexOf(slide) + (e.key === 'ArrowRight' ? 1 : -1) + slides.length) % slides.length;
        dots.children[next].focus();
        select(slides[next]);
      },
    });
    // Uma resposta atrasada entra na ordem do catálogo, sem roubar o foco.
    const index = slides.findIndex(entry => entry.order > slide.order);
    if (index < 0) { slides.push(slide); dots.appendChild(button); }
    else { slides.splice(index, 0, slide); dots.insertBefore(button, dots.children[index]); }
    syncDots();
    if (current && slides.length === 2) schedule();
  }

  function activate(slide, image) {
    if (image) mountBackdrop(media, provider, slide.item, image, slide.rank);
    const first = !current;
    current = slide;
    paint(slide.item);
    syncDots();
    if (first) {
      // O usuário já pode estar navegando nas seções enquanto a arte chega.
      const body = hero.parentElement;
      const anchor = body && (body.scrollTop || hero.nextElementSibling.contains(document.activeElement))
        ? hero.nextElementSibling.firstElementChild : null;
      const top = anchor?.getBoundingClientRect().top;
      hero.classList.remove('hidden');
      if (anchor) body.scrollTop += anchor.getBoundingClientRect().top - top;
      else requestAnimationFrame(() => {
        if (hero.isConnected && document.activeElement === document.body) hero.querySelector('.btn-primary').focus({ preventScroll: true });
      });
    }
    schedule();
  }

  async function select(slide) {
    if (hero.hasAttribute('aria-busy')) return;
    clearTimeout(timer);
    transition?.abort();
    transition = new AbortController();
    const { signal } = transition;
    const selected = slide.item;
    if (selected.kind === 'vod') {
      if (slide === current) return schedule();
      // A URL pode ter expirado desde a validação. Só trocar imagem, textos
      // e ações juntos, mantendo o filme anterior até o novo estar pronto.
      const src = slide.src;
      const image = await landscape(src, signal);
      if (signal.aborted) return;
      if (src !== slide.src) return select(slide);
      if (image) return activate(slide, image);
      const index = slides.indexOf(slide);
      const button = dots.children[index];
      if (document.activeElement === button) dots.children[slides.indexOf(current)].focus();
      button.remove();
      slides.splice(index, 1);
      syncDots();
      return schedule();
    }

    // Contas sem filmes conservam o atalho original de série ou TV.
    const live = selected.kind === 'live';
    clear(media).classList.toggle('hero-live', live && !!selected.logo);
    if (live) media.appendChild(artwork([selected.logo, './assets/img/hero.jpg'], '', true, true));
    activate(slide);
    const details = live ? null : provider.detail(selected.kind, selected.id);
    if (!live) showBackdrop(media, provider, selected, details, signal);
    try {
      const extra = live ? { epg: nowPlaying(await provider.epg(selected.id)) } : await details;
      if (!signal.aborted && hero.isConnected) paint({ ...selected, ...extra });
    } catch { /* o resumo do catálogo continua navegável */ }
  }

  function schedule() {
    clearTimeout(timer);
    if (slides.length < 2) return;
    timer = setTimeout(() => {
      if (document.hidden || isPlayerOpen() || isSearchOpen() || document.querySelector('.menu') ||
          hero.hasAttribute('aria-busy') || hero.getBoundingClientRect().bottom < 0) schedule();
      else select(slides[(slides.indexOf(current) + 1) % slides.length]);
    }, 9000);
  }

  if (featured[0].kind === 'vod') {
    movieSlides(provider, featured, checks.signal, (slide, image) => {
      if (!slides.includes(slide)) add(slide);
      if (!current) activate(slide, image);
      else if (current === slide) mountBackdrop(media, provider, slide.item, image, slide.rank);
    }, slide => {
      if (slide === current) paint(slide.item);
      if (slides.includes(slide)) syncDots();
    }).then(() => {
      if (checks.signal.aborted || current) return;
      const card = hero.nextElementSibling?.querySelector('.tile-card');
      hero.remove();
      if (document.activeElement === document.body) card?.focus({ preventScroll: true });
    });
  } else {
    featured.forEach((entry, order) => add({ item: entry, order }));
    select(slides[0]);
  }
  hero.__destroy = () => { checks.abort(); transition?.abort(); clearTimeout(timer); };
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
  return el;
}
