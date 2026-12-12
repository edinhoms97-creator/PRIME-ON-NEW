import { getProvider, keyOf } from '../api/provider.js';
import { XtreamError } from '../api/xtream.js';
import { router } from '../core/router.js';
import { store, KEYS } from '../core/store.js';
import { openPlayer } from './player.js';
import { toast } from './toast.js';

// Um único caminho de reprodução para Home, detalhe, episódio e grade.
export function openInfo({ kind, id }) {
  if (kind === 'live') {
    const channel = store.catalog.live.items.find(ch => ch.id === id);
    if (channel) return playChannel(channel);
  }
  router.go(`detalhe/${kind}/${id}`);
}

export function playChannel(channel, list = store.catalog.live.items, categoryId = 'all') {
  const provider = getProvider();
  const demo = provider.kind === 'demo';
  function channelOptions(item) {
    const key = keyOf('live', item);
    const url = provider.streamUrl('live', item);
    return {
      kind: 'live', key, item, demo, title: item.name, logo: item.logo,
      url, alternateUrl: demo ? null : provider.streamUrl('live', item, url.endsWith('.ts') ? 'm3u8' : 'ts'),
      history: { key, kind: 'live', id: item.id, title: item.name, poster: item.logo, progress: item.epg?.progress || 0 },
    };
  }
  openPlayer({ ...channelOptions(channel), list, categoryId, channelOptions });
}

function resumeEpisode(item) {
  const history = store.history.find(entry => entry.key === keyOf('series', item));
  const last = item.episodes.find(ep => KEYS.episode(ep) === history?.progressKey);
  return last || item.episodes.find(ep => ep.season > 0) || item.episodes[0];
}

// O seletor e Próximo episódio passam pelo mesmo cálculo de URL e retomada
// de Assistir. Só resolver a URL do episódio escolhido; não guardar URLs no histórico.
function titleOptions(provider, kind, item, episode) {
  const media = episode || item;
  const mediaKind = episode ? 'episode' : 'vod';
  const key = episode ? KEYS.episode(episode) : keyOf(kind, item);
  const progress = store.getProgress(key);
  const startAt = progress?.pos > 0 && progress.pos < progress.dur - 5 ? progress.pos : 0;
  const number = n => String(n).padStart(2, '0');
  return {
    kind: mediaKind, key, item: media, title: item.title, demo: provider.kind === 'demo',
    subtitle: episode ? `S${number(episode.season)}E${number(episode.ep)} • ${episode.title}` : '',
    metadata: [item.year, item.genre, media.duration].filter(Boolean).join(' • '),
    plot: media.plot || item.plot, backdrop: episode?.still || item.backdrop || item.poster,
    duration: media.duration, url: provider.streamUrl(mediaKind, media), startAt,
    history: {
      key: keyOf(kind, item), progressKey: key, kind, id: item.id, title: item.title,
      poster: item.poster || item.backdrop, pos: startAt, dur: progress?.dur || 0,
      progress: startAt ? startAt / progress.dur : 0,
    },
  };
}

export async function playTitle(kind, item, screen, selectedEpisode) {
  if (screen.hasAttribute('aria-busy')) return;
  if (kind === 'live') return playChannel(item);
  const provider = getProvider();
  const series = kind === 'series';
  const demo = provider.kind === 'demo';
  screen.setAttribute('aria-busy', 'true');
  try {
    if (series ? !item.episodes?.length : !demo && !item.ext && !item.streamId) {
      try { item = { ...item, ...await provider.detail(kind, item.id) }; }
      catch (err) {
        // Alguns painéis não implementam get_vod_info, mas oferecem o filme.
        if (series || err.code === 'auth') throw err;
      }
    }
    if (!screen.isConnected || provider !== getProvider() || document.hidden) return;
    if (series && !item.episodes?.length) throw new XtreamError('empty', 'Nenhum episódio disponível para esta série.');
    const options = episode => titleOptions(provider, kind, item, episode);
    const selected = series ? selectedEpisode || resumeEpisode(item) : null;
    openPlayer({ ...options(selected), episodes: series ? item.episodes : null, episodeOptions: options });
  } catch (error) {
    if (screen.isConnected) {
      toast(error instanceof XtreamError ? error.message : 'Não foi possível iniciar a reprodução.', { iconName: 'info' });
    }
  } finally {
    screen.removeAttribute('aria-busy');
  }
}
