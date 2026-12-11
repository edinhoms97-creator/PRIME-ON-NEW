import { CATALOG_TTL, EPG_TTL, PlaylistCache, fresh } from '../core/cache.js';
import { store } from '../core/store.js';
import { demoCatalog } from './demo.js';
import { XtreamClient, XtreamError } from './xtream.js';

const KINDS = ['live', 'vod', 'series'];
const LABELS = { live: 'TODOS OS CANAIS', vod: 'TODOS OS FILMES', series: 'TODAS AS SÉRIES' };
export const keyOf = (kind, item) => `${kind}:${item.id}`;
export const demoSession = { demo: true, username: 'demonstração' };

class DemoProvider {
  session = demoSession;
  kind = 'demo';

  async load() {
    const movies = [...demoCatalog.movies, ...demoCatalog.trendingItems.map(t => ({
      ...t, plot: 'Uma história de tensão e sobrevivência em um mundo que muda mais rápido do que os personagens.', duration: '1h 50min',
    }))];
    this.catalog = {
      live: { categories: demoCatalog.liveCategories, items: demoCatalog.channels },
      vod: { categories: demoCatalog.vodCategories, items: movies },
      series: { categories: demoCatalog.seriesCategories, items: demoCatalog.series },
      featured: demoCatalog.featured,
      trending: demoCatalog.trendingItems,
      user: { username: demoSession.username, status: 'Demo' },
    };
    return this.catalog;
  }

  async detail(kind, id) { return this.catalog[kind].items.find(x => x.id === id); }
  async epg() { return []; }
  streamUrl() { return null; }
}

function categories(kind, source) {
  const live = kind === 'live';
  const pseudo = [
    { id: 'all', name: LABELS[kind] },
    { id: live ? 'fav' : 'watchlist', name: live ? 'FAVORITOS' : 'WATCH LIST' },
  ];
  return pseudo.concat(source.filter(c => !pseudo.some(p => p.id === c.id)));
}

function ranked(kind, items) {
  return [...items].sort((a, b) =>
    Number(!!(b.backdrop || b.poster)) - Number(!!(a.backdrop || a.poster)) ||
    (b.rating || 0) - (a.rating || 0) || b.added - a.added
  ).slice(0, 10).map(item => ({ ...item, kind, key: keyOf(kind, item) }));
}

// Os resumos de séries ainda não têm episódios. O tipo vem da coleção, não
// da presença de um campo que só chegará com get_series_info.
export function highlights(catalog) {
  const vod = ranked('vod', catalog.vod.items);
  const series = ranked('series', catalog.series.items);
  const trending = [];
  for (let i = 0; i < Math.max(vod.length, series.length) && trending.length < 10; i++) {
    if (vod[i]) trending.push(vod[i]);
    if (series[i] && trending.length < 10) trending.push(series[i]);
  }
  if (!trending.length) {
    for (const ch of catalog.live.items.slice(0, 10)) {
      trending.push({ ...ch, kind: 'live', key: keyOf('live', ch), title: ch.name, poster: ch.logo });
    }
  }
  return { trending, featured: trending.slice(0, 5) };
}

function valid(catalog) {
  return catalog?.user && Number.isFinite(catalog.updatedAt) &&
    KINDS.every(kind => Array.isArray(catalog[kind]?.items) && Array.isArray(catalog[kind]?.categories)) &&
    KINDS.some(kind => catalog[kind].items.length);
}

export class XtreamProvider {
  constructor(session) {
    this.kind = 'xtream';
    this.client = new XtreamClient(session);
    this.session = this.client.credentials;
    this.cache = new PlaylistCache(this.session);
    this.pending = new Map();
    this.cacheSaved = true;
  }

  async load({ restore = false } = {}) {
    // Reabrir usa o último snapshot imediatamente, mesmo se estiver vencido.
    // Quem digitou uma senha nova não recebe dados antes da autenticação.
    const user = restore ? null : await this.client.authenticate();
    const saved = (await this.cache.read('catalog'))?.data;
    if (valid(saved) && (restore || fresh(saved.updatedAt, CATALOG_TTL))) {
      if (user) saved.user = user;
      if (!saved.user.expires || saved.user.expires > Date.now()) {
        this.client.offset = saved.user.offset;
        this.catalog = saved;
        return saved;
      }
    }
    return this.refresh(user);
  }

  async refresh(user) {
    this.attemptedAt = Date.now();
    const account = user || await this.client.authenticate();
    const api = this.client;
    const responses = await Promise.allSettled([
      api.categories('live'), api.liveStreams(),
      api.categories('vod'), api.vodStreams(),
      api.categories('series'), api.series(),
    ]);
    const denied = responses.find(r => r.reason?.code === 'auth');
    if (denied) throw denied.reason;
    const lists = responses.filter((_, i) => i % 2 === 1);
    if (!lists.some(r => r.value?.length)) {
      throw lists.find(r => r.reason)?.reason || new XtreamError('empty');
    }
    const catalog = { user: account, updatedAt: Date.now(), partial: false };
    for (const [index, kind] of KINDS.entries()) {
      const previous = this.catalog?.[kind];
      const cats = responses[2 * index].value;
      const items = lists[index].value;
      // Uma falha localizada não deve remover as demais seções nem apagar
      // uma lista válida com uma resposta vazia transitória.
      const keep = !items?.length && previous?.items.length;
      if (!cats || !items || keep) catalog.partial = true;
      if (items && kind !== 'live') {
        for (const it of items) it.launch = fresh(it.added, 120 * CATALOG_TTL);
      }
      catalog[kind] = {
        categories: keep || (!cats?.length && previous) ? previous.categories : categories(kind, cats || []),
        items: keep ? previous.items : items || [],
      };
    }
    Object.assign(catalog, highlights(catalog));
    if (this.disposed) throw new XtreamError('cancelled');
    this.cacheSaved = await this.cache.write('catalog', catalog, catalog.updatedAt);
    this.catalog = catalog;
    return catalog;
  }

  // Compartilha o pedido entre Hero, detalhes e player. Após atualizar a
  // playlist, as fichas e o EPG só serão renovados quando estiverem visíveis.
  async cached(key, ttl, fetcher) {
    if (this.pending.has(key)) return this.pending.get(key);
    const task = async () => {
      const saved = await this.cache.read(key);
      if (this.disposed) throw new XtreamError('cancelled');
      if (saved && saved.time >= this.catalog.updatedAt && fresh(saved.time, ttl)) return saved.data;
      try {
        if (globalThis.navigator?.onLine === false) throw new XtreamError('network');
        const result = await fetcher();
        if (this.disposed) throw new XtreamError('cancelled');
        await this.cache.write(key, result);
        return result;
      } catch (error) {
        if (saved && !['auth', 'cancelled'].includes(error.code)) return saved.data;
        throw error;
      }
    };
    const promise = task().finally(() => this.pending.delete(key));
    this.pending.set(key, promise);
    return promise;
  }

  async detail(kind, id) {
    const item = this.catalog[kind]?.items.find(x => x.id === id);
    if (!item) throw new XtreamError('empty');
    const details = await this.cached(`${kind}:${id}`, CATALOG_TTL, () =>
      kind === 'series' ? this.client.seriesInfo(id) : this.client.vodInfo(id));
    return { ...item, ...details };
  }

  async epg(id, full = false) {
    const listings = await this.cached(`epg:${id}`, EPG_TTL, () => this.client.epg(id)).catch(() => []);
    if (listings.length || !full) return listings;
    return this.cached(`guide:${id}`, EPG_TTL, () => this.client.epg(id, true)).catch(() => []);
  }

  streamUrl(kind, item, ext) {
    return this.client.streamUrl(kind, item, ext || this.catalog.user.liveExt);
  }

  dispose() {
    this.disposed = true;
    this.client.cancel();
    return this.cache.clear();
  }
}

let provider = null;
export const getProvider = () => provider;

export async function loadCatalog(session, options) {
  const next = session.demo ? new DemoProvider() : new XtreamProvider(session);
  const catalog = await next.load(options);
  provider = next;
  store.setSession(next.session);
  store.catalog = catalog;
  store.cacheSaved = next.cacheSaved !== false;
  store.emit('catalog:loaded');
}

export function endSession() {
  const previous = provider;
  provider = null;
  store.setSession(null);
  return previous?.dispose?.();
}

export function needsRefresh(now = Date.now()) {
  if (provider?.kind !== 'xtream' || store.refreshing || !store.catalog) return false;
  const { updatedAt, user, partial } = store.catalog;
  const expired = user.expires && user.expires <= now;
  const ttl = partial ? 15 * 60 * 1000 : CATALOG_TTL;
  return (expired || !fresh(updatedAt, ttl, now)) && !fresh(provider.attemptedAt, 60000, now);
}

export async function refreshCatalog() {
  const current = provider;
  if (current?.kind !== 'xtream' || store.refreshing) return;
  store.refreshing = true;
  try {
    const catalog = await current.refresh();
    if (provider !== current) return;
    store.catalog = catalog;
    store.cacheSaved = current.cacheSaved;
    store.emit('catalog:refreshed');
  } catch (error) {
    if (provider !== current) return;
    if (error.code === 'auth') {
      endSession();
      store.emit('catalog:denied');
    } else {
      store.emit('catalog:stale');
    }
  } finally {
    if (provider === current) store.refreshing = false;
  }
}

/** Contagens em uma passagem, mesmo quando há centenas de categorias. */
export function countsFor(kind) {
  const items = store.catalog[kind].items;
  const counts = new Map([['all', items.length]]);
  const increment = id => counts.set(id, (counts.get(id) || 0) + 1);
  for (const item of items) {
    if (store.inWatchlist(keyOf(kind, item))) increment(kind === 'live' ? 'fav' : 'watchlist');
    if (item.launch) increment('launches');
    if (item.catIds) item.catIds.forEach(increment);
    else increment(item.catId);
  }
  return counts;
}

export function listFor(kind, catId) {
  const items = store.catalog?.[kind]?.items || [];
  if (catId === 'watchlist' || (kind === 'live' && catId === 'fav')) return items.filter(it => store.inWatchlist(keyOf(kind, it)));
  if (catId === 'launches') return items.filter(it => it.launch);
  if (catId && catId !== 'all') return items.filter(it => it.catId === catId || it.catIds?.includes(catId));
  return items;
}

function normalize(s = '') {
  return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

export function searchAll(query) {
  const q = normalize(query);
  const pick = kind => {
    const matches = [];
    for (const item of listFor(kind, 'all')) {
      if (normalize(item.name || item.title).includes(q)) matches.push(item);
      if (matches.length === 24) break;
    }
    return matches;
  };
  return { live: pick('live'), vod: pick('vod'), series: pick('series') };
}
