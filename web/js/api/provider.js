import { store } from '../core/store.js';
import { demoCatalog } from './demo.js';
import { XtreamError, XtreamClient } from './xtream.js';

/**
 * provider.js — provedor de catálogo.
 *
 * Duas implementações com a MESMA interface:
 *   • DemoProvider  — catálogo local (sem credenciais);
 *   • XtreamProvider — painel Xtream Codes real (player_api.php).
 *
 * A UI só fala com `catalog` (modelos normalizados) e com `provider.streamUrl`.
 */

const WATCHLIST_ID = 'watchlist';
const ALL_ID = 'all';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* --------------------------------------------------------------- provider -- */
class DemoProvider {
  constructor(session) { this.session = session; this.kind = 'demo'; }

  async load() {
    await sleep(420);
    // simula falhas para testar os estados de erro da UI
    const url = (this.session?.url || '').toLowerCase();
    if (url.includes('cors')) throw new XtreamError('network', 'Não foi possível falar com o servidor. Verifique a URL, a conexão e se o provedor libera acesso externo (CORS).');
    if (url.includes('offline')) throw new XtreamError('timeout', 'O servidor demorou demais para responder. Tente novamente em instantes.');

    const allMovies = [...demoCatalog.movies, ...demoCatalog.trendingItems.map((t) => ({
      ...t, plot: 'Uma história de tensão e sobrevivência em um mundo que muda mais rápido do que os personagens.', duration: '1h 50min', launch: false, ext: 'mp4', streamId: t.id,
    }))];

    return {
      live: { categories: demoCatalog.liveCategories, items: demoCatalog.channels },
      vod: { categories: demoCatalog.vodCategories, items: allMovies },
      series: { categories: demoCatalog.seriesCategories, items: demoCatalog.series },
      featured: demoCatalog.featured,
      trending: demoCatalog.trendingItems,
      user: { username: this.session?.username || 'demonstração', status: 'Demo', exp: null },
      server: { url: 'demo.local', protocol: 'demo' },
    };
  }

  async detail(kind, id) {
    await sleep(120);
    const list = kind === 'series' ? demoCatalog.series : [...demoCatalog.movies, ...demoCatalog.trendingItems];
    return list.find((x) => String(x.id) === String(id)) || null;
  }

  async epg() { return []; }
  streamUrl() { return null; }
}

class XtreamProvider {
  constructor(session) {
    this.session = session;
    this.kind = 'xtream';
    this.client = new XtreamClient(session);
  }

  async load() {
    const auth = await this.client.authenticate();
    const [liveCats, liveItems, vodCats, vodItems, seriesCats, seriesItems] = await Promise.all([
      this.client.categories('live'),
      this.client.liveStreams(),
      this.client.categories('vod'),
      this.client.vodStreams(),
      this.client.categories('series'),
      this.client.series(),
    ]);

    // EPG dos primeiros canais (o resto carrega sob demanda no zapping)
    const primeiros = liveItems.slice(0, 24);
    const epgs = await Promise.all(primeiros.map((c) => this.client.shortEpg(c.id, 1)));
    primeiros.forEach((c, i) => { c.epg = epgToNow(epgs[i][0]); });

    const user = auth.userInfo || {};
    return {
      live: { categories: withPseudo(liveCats), items: liveItems },
      vod: { categories: withPseudo(vodCats), items: vodItems.map((m) => ({ ...m, launch: isRecent(m.added) })) },
      series: { categories: withPseudo(seriesCats), items: seriesItems.map((s) => ({ ...s, launch: isRecent(s.lastModified) })) },
      featured: [],
      trending: buildTrending([...vodItems, ...seriesItems]),
      user: { username: user.username, status: user.status, exp: user.exp_date, maxConn: user.max_connections, active: user.active },
      server: auth.serverInfo || {},
    };
  }

  async detail(kind, id) {
    if (kind === 'series') {
      const [base, info] = await Promise.all([Promise.resolve(null), this.client.seriesInfo(id)]);
      const list = store.catalog?.series?.items || [];
      const found = list.find((s) => String(s.id) === String(id)) || {};
      return { ...found, ...info.info, seasons: info.seasons, episodes: info.episodes };
    }
    const info = await this.client.vodInfo(id);
    const list = store.catalog?.vod?.items || [];
    const found = list.find((m) => String(m.id) === String(id)) || {};
    return { ...found, ...info, poster: info.poster || found.poster };
  }

  async epg(streamId, limit = 1) { return this.client.shortEpg(streamId, limit); }

  streamUrl(kind, item) {
    if (kind === 'live') return this.client.liveUrl(item.streamId || item.id, 'm3u8');
    if (kind === 'vod') return this.client.vodUrl(item.streamId || item.id, item.ext || 'mp4');
    if (kind === 'episode') return this.client.seriesUrl(item.id, item.ext || 'mp4');
    return null;
  }
}

/* --------------------------------------------------------------- helpers --- */
function withPseudo(cats) {
  const seen = new Set(cats.map((c) => c.id));
  const out = [{ id: ALL_ID, name: 'TODOS' }, { id: WATCHLIST_ID, name: 'WATCH LIST' }];
  return out.concat(cats.filter((c) => !seen.has('all') || c.id !== 'all'));
}

function isRecent(ts) {
  const t = Number(ts);
  if (!t) return false;
  return Date.now() / 1000 - t < 60 * 60 * 24 * 120;
}

function epgToNow(entry) {
  if (!entry) return null;
  const now = Date.now();
  const start = entry.start?.getTime?.() || now;
  const end = entry.end?.getTime?.() || now + 1;
  return {
    title: entry.title || '',
    start: entry.start, end: entry.end,
    progress: Math.max(0.02, Math.min(0.98, (now - start) / Math.max(1, end - start))),
  };
}

function buildTrending(all) {
  return [...all]
    .filter((x) => Number(x.rating) > 0)
    .sort((a, b) => Number(b.rating) - Number(a.rating))
    .slice(0, 10)
    .map((x) => ({
      key: x.episodes ? `series:${x.id}` : `vod:${x.id}`,
      kind: x.episodes ? 'series' : 'vod',
      id: String(x.id),
      title: x.title,
      poster: x.poster,
      year: x.year,
      rating: x.rating,
      catId: x.catId,
    }));
}

/* ------------------------------------------------------------------ fachada */
function createProvider(session) {
  if (!session) return null;
  return session.demo ? new DemoProvider(session) : new XtreamProvider(session);
}

let provider = null;

export async function loadCatalog(session = store.session) {
  provider = createProvider(session);
  if (!provider) throw new XtreamError('auth', 'Sessão não iniciada.');
  store.status = 'loading';
  store.error = null;
  store.emit('catalog:loading');
  try {
    const catalog = await provider.load();
    store.catalog = catalog;
    store.status = 'ready';
    store.emit('catalog:ready');
    return catalog;
  } catch (err) {
    store.status = 'error';
    store.error = err;
    store.emit('catalog:error');
    throw err;
  }
}

export const getProvider = () => provider;

/** Contagem por categoria, considerando watch list local. */
export function countFor(kind, catId) {
  const cat = store.catalog?.[kind];
  if (!cat) return 0;
  if (catId === ALL_ID) return cat.items.length;
  if (catId === WATCHLIST_ID || (kind === 'live' && catId === 'fav')) {
    return cat.items.filter((it) => store.inWatchlist(keyOf(kind, it))).length;
  }
  if (catId === 'launches') return cat.items.filter((it) => it.launch).length;
  return cat.items.filter((it) => it.catId === catId).length;
}

export function keyOf(kind, item) {
  if (kind === 'live') return `live:${item.id}`;
  if (kind === 'series') return `series:${item.id}`;
  return `vod:${item.id}`;
}

export function listFor(kind, catId, query = '') {
  const cat = store.catalog?.[kind];
  if (!cat) return [];
  let items = cat.items;
  if (catId === WATCHLIST_ID || (kind === 'live' && catId === 'fav')) items = items.filter((it) => store.inWatchlist(keyOf(kind, it)));
  else if (catId === 'launches') items = items.filter((it) => it.launch);
  else if (catId && catId !== ALL_ID) items = items.filter((it) => it.catId === catId);
  if (query) {
    const q = normalize(query);
    items = items.filter((it) => normalize(it.name || it.title).includes(q));
  }
  return items;
}

function categoryName(kind, catId) {
  const cat = store.catalog?.[kind];
  const found = cat?.categories?.find((c) => c.id === catId);
  return found?.name || '';
}

function normalize(s = '') {
  return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

/** Busca unificada (canais, filmes e séries). */
export function searchAll(query) {
  const q = normalize(query);
  if (!q) return { live: [], vod: [], series: [] };
  const pick = (kind, label) => listFor(kind, ALL_ID).filter((it) => normalize(it.name || it.title).includes(q)).slice(0, 24);
  return { live: pick('live'), vod: pick('vod'), series: pick('series') };
}
