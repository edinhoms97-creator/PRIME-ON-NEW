import { getProvider } from '../api/provider.js';
import { h, icon } from '../core/dom.js';
import { router } from '../core/router.js';
import { store, KEYS } from '../core/store.js';
import { openPlayer } from '../ui/player.js';
import { skeletonGrid } from '../ui/states.js';
import { toast } from '../ui/toast.js';
import { playChannel } from './tv.js';

/**
 * Detalhe de filme / série / canal.
 * Séries carregam temporadas e episódios sob demanda (get_series_info).
 */
export function renderDetail(route) {
  const kind = route.arg;
  const id = route.arg2;
  const provider = getProvider();

  const scroll = h('div', { class: 'detail-scroll' });
  const root = h('div', { class: 'detail' },
    scroll,
    h('button', { class: 'btn btn-ghost btn-sm detail-close', focusable: true, onClick: () => back() },
      h('span', { html: icon('back') }), 'Voltar'));

  // tela própria: o detalhe cobre o app inteiro (não usa o shell com header)
  const el = h('div', { class: 'screen screen--detail' },
    h('div', { class: 'atmosphere' }),
    root);
  el.__destroy = () => {};

  const back = () => {
    if (history.length > 1) history.back();
    else router.go(kind === 'live' ? 'tv' : kind === 'series' ? 'series' : 'filmes');
  };

  if (kind === 'live') {
    const ch = store.catalog?.live?.items?.find((c) => String(c.id) === String(id));
    if (ch) renderChannel(ch, scroll);
    else back();
    return el;
  }

  const local = (kind === 'series' ? store.catalog?.series?.items : store.catalog?.vod?.items)
    ?.find((x) => String(x.id) === String(id));

  if (local) paint(local);
  else scroll.appendChild(h('div', { class: 'detail-body' }, skeletonGrid('posters', 4)));

  // enriquece com a API (ficha técnica, episódios)
  if (provider?.detail) {
    provider.detail(kind, id).then((full) => { if (full) paint({ ...local, ...full }); }).catch(() => {});
  }

  return el;

  /* -------------------------------------------------------------- telas -- */
  function paint(item) {
    scroll.innerHTML = '';
    scroll.appendChild(heroBlock(item));
    if (kind === 'series') scroll.appendChild(episodesBlock(item));
    else scroll.appendChild(techBlock(item));
  }

  function heroBlock(item) {
    const key = kind === 'series' ? `series:${item.id}` : `vod:${item.id}`;
    const onWl = store.inWatchlist(key);
    const seasons = item.seasons?.length || 1;
    const genre = item.genre || '';
    return h('div', { class: 'detail-hero' },
      h('div', { class: 'detail-bg' }, h('img', { src: item.backdrop || item.poster, alt: '' })),
      h('div', { class: 'detail-poster' }, h('img', { src: item.poster, alt: item.title })),
      h('div', { class: 'detail-info' },
        h('div', { class: 'badge badge-outline', style: { marginBottom: '.4rem' } }, kind === 'series' ? 'SÉRIE' : 'FILME'),
        h('h1', { class: 'detail-title' }, item.title),
        h('div', { class: 'detail-meta' },
          item.year ? h('span', {}, item.year) : null,
          h('span', { class: 'cert' }, cert(item)),
          item.duration ? h('span', {}, item.duration) : null,
          kind === 'series' ? h('span', {}, `${seasons} temporada${seasons > 1 ? 's' : ''}`) : null,
          item.rating ? h('span', {}, `★ ${Number(item.rating).toFixed(1)}`) : null,
          genre ? h('span', {}, genre) : null),
        h('p', { class: 'detail-plot' }, item.plot || 'Sinopse não disponível para este título.'),
        h('div', { class: 'detail-actions' },
          h('button', { class: 'btn btn-primary', focusable: true, onClick: () => playFirst(item) },
            h('span', { html: icon('play') }), 'Assistir'),
          h('button', {
            class: `btn btn-ghost ${onWl ? 'is-on' : ''}`, focusable: true,
            onClick: (e) => {
              const on = store.toggleWatchlist(key);
              toast(on ? 'Adicionado à Watch List' : 'Removido da Watch List', { iconName: on ? 'check' : 'close' });
              e.currentTarget.innerHTML = `${icon(on ? 'check' : 'plus')}<span>${on ? 'Na Watch List' : 'Watch List'}</span>`;
            },
          }, { html: `${icon(onWl ? 'check' : 'plus')}<span>${onWl ? 'Na Watch List' : 'Watch List'}</span>` }),
          item.trailer ? h('button', { class: 'btn btn-quiet', focusable: true }, 'Trailer') : null)));
  }

  function techBlock(item) {
    const rows = [
      ['Duração', item.duration || '—'],
      ['Gênero', item.genre || '—'],
      ['Ano', item.year || '—'],
      ['Direção', item.director || '—'],
      ['Elenco', item.cast || '—'],
    ].filter(([, v]) => v && v !== '—');
    if (!rows.length) return h('div', {});
    return h('div', { class: 'detail-body' },
      h('h3', { style: { fontSize: '.75rem', letterSpacing: '.16em', textTransform: 'uppercase', color: 'var(--txt-3)', margin: '1.2rem 0 .8rem' } }, 'Ficha técnica'),
      h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(14rem,1fr))', gap: '.6rem 2rem', maxWidth: '48rem' } },
        rows.map(([k, v]) => h('div', { style: { display: 'flex', gap: '.6rem', fontSize: '.8125rem', borderBottom: '1px solid var(--line)', padding: '.45rem 0' } },
          h('span', { style: { color: 'var(--txt-3)', minWidth: '5.5rem' } }, k),
          h('span', { style: { color: '#eee' } }, v)))));
  }

  function episodesBlock(item) {
    const seasons = (item.seasons && item.seasons.length) ? item.seasons : [...new Set((item.episodes || []).map((e) => e.season))];
    const wrap = h('div', { class: 'detail-body' });
    if (!seasons.length) {
      wrap.appendChild(h('p', { style: { color: 'var(--txt-3)', fontSize: '.8125rem' } }, 'Episódios indisponíveis para esta série.'));
      return wrap;
    }
    let current = seasons[0];
    const tabs = h('div', { class: 'season-tabs' });
    const list = h('div', { class: 'ep-list' });

    const paintSeason = () => {
      tabs.innerHTML = '';
      seasons.forEach((s) => tabs.appendChild(h('button', {
        class: `chip ${s === current ? 'is-active' : ''}`, focusable: true,
        onClick: () => { current = s; paintSeason(); },
      }, `Temporada ${s}`)));
      list.innerHTML = '';
      const eps = (item.episodes || []).filter((e) => Number(e.season) === Number(current));
      if (!eps.length) {
        list.appendChild(h('p', { style: { color: 'var(--txt-3)', fontSize: '.8125rem' } }, 'Sem episódios nesta temporada.'));
        return;
      }
      eps.forEach((ep) => {
        const prog = store.getProgress(KEYS.episode(ep));
        list.appendChild(h('button', { class: 'ep', focusable: true, onClick: () => playEpisode(item, ep) },
          h('div', { class: 'ep-thumb' },
            ep.still ? h('img', { src: ep.still, alt: '', loading: 'lazy' }) : null,
            h('span', { class: 'ep-num' }, `T${ep.season} • E${ep.ep}`)),
          h('div', { class: 'ep-main' },
            h('div', { class: 'ep-title' }, ep.title, prog ? h('span', { class: 'badge', style: { fontSize: '.5875rem', height: '1.15rem' } }, `${Math.round((prog.pos / (prog.dur || 1)) * 100)}%`) : null),
            h('div', { class: 'ep-desc' }, ep.plot || '')),
          h('div', { class: 'ep-dur' }, ep.duration || '')));
      });
    };
    paintSeason();
    wrap.append(h('div', { class: 'section-head', style: { marginTop: '1.4rem' } },
      h('h2', { class: 'section-title' }, 'Episódios')), tabs, list);
    return wrap;
  }

  function renderChannel(ch, container) {
    container.innerHTML = '';
    container.appendChild(h('div', { class: 'detail-hero', style: { minHeight: '18rem' } },
      h('div', { class: 'detail-bg' }),
      h('div', { class: 'detail-info' },
        h('div', { class: 'badge badge-live', style: { marginBottom: '.6rem' } }, h('i', { class: 'pulse' }), 'AO VIVO'),
        h('h1', { class: 'detail-title' }, ch.name),
        h('div', { class: 'detail-meta' },
          h('span', {}, `Canal ${String(ch.num).padStart(3, '0')}`),
          ch.epg?.title ? h('span', {}, `Agora: ${ch.epg.title}`) : null),
        h('div', { class: 'detail-actions' },
          h('button', { class: 'btn btn-primary', focusable: true, onClick: () => playChannel(ch) },
            h('span', { html: icon('play') }), 'Assistir')))),
    h('div', { class: 'detail-body' },
      ch.logo ? h('img', { src: ch.logo, alt: ch.name, style: { maxHeight: '5rem', margin: '1.5rem 0', opacity: '.9' } }) : null,
      h('p', { style: { color: 'var(--txt-3)', fontSize: '.8125rem' } }, 'Programação ao vivo fornecida pelo provedor via EPG.')));
  }

  function playFirst(item) {
    if (kind === 'series') {
      const first = (item.episodes || [])[0];
      if (first) playEpisode(item, first);
      else toast('Episódios indisponíveis.', { iconName: 'info' });
      return;
    }
    const url = provider?.streamUrl?.('vod', { ...item, id, streamId: item.streamId || id }) || null;
    store.addHistory({
      key: `vod:${item.id}`, kind: 'vod', id: item.id, title: item.title,
      poster: item.poster, progress: 0, dur: 0,
    });
    openPlayer({
      kind: 'vod', key: `vod:${item.id}`, item, title: item.title,
      subtitle: `${item.year || ''} • ${item.genre || ''} • ${item.duration || ''}`.replace(/ • $/, ''),
      logo: null, backdrop: item.backdrop || item.poster, url, duration: item.duration,
    });
  }

  function playEpisode(series, ep) {
    const url = provider?.streamUrl?.('episode', ep) || null;
    store.addHistory({
      key: `series:${series.id}`, kind: 'series', id: series.id, title: series.title,
      poster: series.poster, progress: 0, dur: 0, episode: `T${ep.season} • E${ep.ep}`,
    });
    openPlayer({
      kind: 'episode', key: KEYS.episode(ep), item: ep, title: series.title,
      subtitle: `T${ep.season} • E${ep.ep} — ${ep.title}`,
      logo: null, backdrop: ep.still || series.poster, url, duration: ep.duration,
    });
  }
}

function cert(item) {
  const r = Number(item.rating || 0);
  return r >= 8.5 ? '16+' : r >= 7.6 ? '14+' : '12+';
}
