import { rememberUser } from '../core/accounts.js';
import { CATALOG_TTL, DAY, EPG_TTL, PlaylistCache, fresh } from '../core/cache.js';
import { store } from '../core/store.js';
import { demoCatalog } from './demo.js';
import { findMovieId, wallpaperKey, wallpaperUrl } from './wallpaper.js';
import { guideWindow, nowPlaying, XtreamClient, XtreamError } from './xtream.js';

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
    // Conserva a arte dos destaques locais que pertencem aos lançamentos.
    const releases = movies.filter(it => it.launch);
    const art = demoCatalog.featured.filter(it => it.kind === 'vod' && releases.some(m => m.id === it.id));
    this.catalog = {
      live: { categories: demoCatalog.liveCategories, items: demoCatalog.channels },
      vod: { categories: demoCatalog.vodCategories, items: movies },
      series: { categories: demoCatalog.seriesCategories, items: demoCatalog.series },
      featured: [...art, ...releases.filter(m => !art.some(it => it.id === m.id))].slice(0, 12).map(m => asTile('vod', m)),
      trending: { vod: demoCatalog.trendingItems, series: demoCatalog.series.slice(0, 10).map(s => asTile('series', s)) },
      user: { username: demoSession.username, status: 'Demo' },
    };
    return this.catalog;
  }

  async detail(kind, id) { return this.catalog[kind].items.find(x => x.id === id); }
  // A grade simulada fica restrita ao modo de demonstração.
  async epg(id) {
    const ch = this.catalog.live.items.find(item => item.id === id);
    if (!ch) return [];
    this.startedAt ??= Date.now();
    const hour = 3600000;
    const first = Math.floor((this.startedAt - ch.epg.progress * hour) / 60000) * 60000;
    const schedule = [
      [ch.epg.title, `Programação de demonstração de ${ch.name}.`],
      ['Giro de notícias', 'Os principais acontecimentos do Brasil e do mundo.'],
      ['Em destaque', 'Reportagens especiais sobre cultura, esportes e tecnologia.'],
      ['Entrevista', 'Uma conversa com os convidados do dia.'],
      ['Panorama', 'Histórias e curiosidades de diferentes regiões do país.'],
      ['Especial da semana', 'Uma seleção dos melhores momentos da semana.'],
    ];
    return guideWindow(schedule.map(([title, desc], i) => ({
      title, desc, start: first + i * hour, end: first + (i + 1) * hour,
    })));
  }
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

function asTile(kind, item) {
  return { ...item, kind, key: keyOf(kind, item) };
}

function ranked(kind, items) {
  return [...items].sort((a, b) =>
    Number(!!(b.backdrop || b.poster)) - Number(!!(a.backdrop || a.poster)) ||
    (b.rating || 0) - (a.rating || 0) || b.added - a.added
  ).slice(0, 10).map(item => asTile(kind, item));
}

// A pasta do provedor prevalece sobre a idade do cadastro e a nota.
function highlights(catalog) {
  const movies = catalog.vod.items;
  const trending = { vod: ranked('vod', movies), series: ranked('series', catalog.series.items) };
  const folders = new Set(catalog.vod.categories
    .filter(c => /(?:^|[^a-z])lancamentos?(?:[^a-z]|$)/.test(normalize(c.name)))
    .map(c => c.id));
  let launches = movies.filter(m => folders.has(m.catId) || m.catIds?.some(id => folders.has(id)));
  if (!launches.length) launches = movies.filter(m => m.launch);
  let featured = launches.sort((a, b) => b.added - a.added).slice(0, 12).map(m => asTile('vod', m));
  // Catálogos sem a pasta continuam navegáveis, inclusive os só de TV.
  if (!featured.length) featured = trending.vod.length ? trending.vod : trending.series.slice(0, 5);
  if (!featured.length) featured = catalog.live.items.slice(0, 5).map(ch =>
    asTile('live', { ...ch, title: ch.name, poster: ch.logo }));
  return { trending, featured };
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
    this.epgMemory = new Map();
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
        // Migra o snapshot com a antiga grade mista sem baixar a playlist de novo.
        if (!saved.trending?.vod || !saved.trending?.series) Object.assign(saved, highlights(saved));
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
        for (const it of items) it.launch = fresh(it.added, 120 * DAY);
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
  async cached(key, ttl, fetcher, { revision, legacy } = {}) {
    // Uma ficha em trânsito pertence à playlist que iniciou a consulta.
    // O painel pode dar o mesmo stream_id a outro filme após uma atualização.
    const catalog = this.catalog;
    const pendingKey = revision ? `${key}:${catalog.updatedAt}:${revision}` : key;
    if (this.pending.has(pendingKey)) return this.pending.get(pendingKey);
    const task = async () => {
      const saved = await this.cache.read(key);
      if (this.disposed) throw new XtreamError('cancelled');
      const same = saved && saved.revision === revision;
      const previous = saved && saved.time >= catalog.updatedAt && (!saved.revision || saved.revision === legacy);
      if (same && saved.time >= catalog.updatedAt && fresh(saved.time, ttl)) return saved.data;
      try {
        if (globalThis.navigator?.onLine === false) throw new XtreamError('network');
        const result = await fetcher();
        if (this.disposed) throw new XtreamError('cancelled');
        if (!revision || this.catalog === catalog) await this.cache.write(key, result, Date.now(), revision);
        return result;
      } catch (error) {
        if ((same || previous) && !['auth', 'cancelled'].includes(error.code)) return saved.data;
        throw error;
      }
    };
    const promise = task().finally(() => this.pending.delete(pendingKey));
    this.pending.set(pendingKey, promise);
    return promise;
  }

  async detail(kind, id) {
    const item = this.catalog[kind]?.items.find(x => x.id === id);
    if (!item) throw new XtreamError('empty');
    // As fichas até a 1.1.5 não guardavam todas as alternativas de imagem.
    // Renovar só a ficha consultada, conservando o cache anterior se estiver offline.
    const read = () => kind === 'series' ? this.client.seriesInfo(id) : this.client.vodInfo(id);
    const version = kind === 'vod' ? { revision: wallpaperKey(item), legacy: 'wallpaper-1' } : undefined;
    const details = await this.cached(`${kind}:${id}`, CATALOG_TTL, read, version);
    return { ...item, ...details };
  }

  async wallpaper(movie, signal) {
    if (movie.kind !== 'vod' || this.disposed || signal.aborted) return '';
    if (movie.imdbId) return wallpaperUrl(movie.imdbId);
    // Só os campos de identificação do filme. Ignorar até títulos malformados
    // que repitam os dados de acesso da própria conta.
    const reserved = [this.session.username, this.session.password, new URL(this.session.url).hostname]
      .map(s => s.normalize('NFKC').toLowerCase());
    const { id: movieId, tmdbId, year, title, originalTitle, listTitle } = movie;
    const query = {
      id: movieId, tmdbId, year, title, originalTitle, listTitle,
      acceptName(name) {
        const text = name.toLowerCase();
        return !reserved.some(s => text === s || (s.length > 3 && text.includes(s)));
      },
    };
    const id = await this.cached(wallpaperKey(query), 30 * 60000, () => findMovieId(query, signal));
    return wallpaperUrl(id);
  }

  peekEpg(id) {
    const saved = this.epgMemory.get(id);
    if (!saved || saved.revision !== this.catalog?.updatedAt || !fresh(saved.time, 30000)) return null;
    return guideWindow(saved.rows);
  }

  async epg(id, full = false, onPartial) {
    const read = (key, extended, limit) => this.cached(`${key}:${id}`, EPG_TTL,
      async () => guideWindow(await this.client.epg(id, extended, limit))).catch(() => []);
    const revision = this.catalog?.updatedAt;
    const cachedSummary = this.peekEpg(id);
    const summary = cachedSummary ? Promise.resolve(cachedSummary) : read('epg', false).then(rows => {
      if (!this.disposed && rows.length && this.catalog?.updatedAt === revision) {
        if (this.epgMemory.size >= 500 && !this.epgMemory.has(id)) this.epgMemory.delete(this.epgMemory.keys().next().value);
        this.epgMemory.set(id, { rows, time: Date.now(), revision });
      }
      return rows;
    });
    if (!full) return guideWindow(await summary);

    // Uma fonte lenta não esconde a grade que a outra já trouxe. O player
    // independe das duas e a grade de cards nunca aciona o caminho completo.
    const progress = async promise => {
      const rows = guideWindow(await promise);
      if (rows.length) onPartial?.(rows);
      return rows;
    };
    const [table, short] = await Promise.all([progress(read('guide', true)), progress(summary)]);
    let result = guideWindow([...table, ...short]);
    const future = rows => rows.some(row => row.start > Date.now());
    if (!this.disposed && !future(table)) {
      // Alguns painéis têm apenas get_short_epg e respeitam o limite informado.
      const more = await read('extended', false, 240);
      result = guideWindow([...result, ...more]);
    }
    if (this.disposed || (nowPlaying(result) && future(result))) return result;
    const xmlId = this.catalog.live.items.find(ch => ch.id === id)?.epgChannelId;
    if (!xmlId || /^(null|0|n\/a)$/i.test(xmlId)) return result;
    if (result.length) onPartial?.(result);
    const extra = await this.cached(`xml:${xmlId}`, EPG_TTL, async () => {
      // Uma única leitura, compartilhada por todos os canais do mesmo painel.
      if (!fresh(this.xml?.time, EPG_TTL) || this.xml.time < this.catalog.updatedAt) {
        const ids = new Set(this.catalog.live.items.map(ch => ch.epgChannelId).filter(Boolean));
        this.xml = { time: Date.now(), index: this.client.xmltv(ids) };
      }
      return guideWindow((await this.xml.index).get(xmlId) || []);
    }).catch(() => []);
    return guideWindow([...result, ...extra]);
  }

  streamUrl(kind, item, ext) {
    return this.client.streamUrl(kind, item, ext || this.catalog.user.liveExt);
  }

  dispose() {
    this.disposed = true;
    this.client.cancel();
    this.epgMemory.clear();
    return this.cache.clear();
  }
}

let provider = null;
export const getProvider = () => provider;

export async function loadCatalog(session, options) {
  const next = session.demo ? new DemoProvider() : new XtreamProvider(session);
  const catalog = await next.load(options);
  // Só depois da autenticação e da playlist válidas. Inclui a sessão do 1.1.2.
  store.usersSaved = await rememberUser(next.session);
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
  const { updatedAt, user } = store.catalog;
  const expired = user.expires && user.expires <= now;
  return (expired || !fresh(updatedAt, CATALOG_TTL, now)) && !fresh(provider.attemptedAt, 60000, now);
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
