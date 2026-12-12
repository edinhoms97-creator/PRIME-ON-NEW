import { DAY, EPG_WINDOW } from '../core/cache.js';
import { guideEntries, readXmltv, serverOffset } from './epg.js';

/** Normalização do player_api.php. Nada de corpo, URL ou erro bruto nos diagnósticos. */
const MESSAGES = {
  url: 'Informe um host válido ou a URL HTTP/HTTPS do painel Xtream Codes.',
  network: 'Não foi possível conectar. Confira a rede e o host. No navegador, verifique HTTPS e a permissão de CORS do provedor.',
  timeout: 'O servidor demorou demais para responder. Tente novamente em instantes.',
  http: 'O servidor respondeu com erro. Confira a URL e o status da conta.',
  parse: 'Resposta inválida. Confira se a URL aponta para um painel Xtream Codes.',
  auth: 'Usuário ou senha inválidos, ou conta inativa.',
  empty: 'O servidor não retornou conteúdo. Tente atualizar mais tarde.',
  stream: 'Dados de reprodução inválidos. Atualize a playlist.',
  cancelled: 'Operação cancelada.',
};

export class XtreamError extends Error {
  constructor(code, message = MESSAGES[code]) {
    super(message);
    this.name = 'XtreamError';
    this.code = code;
  }
}

function clean(value) {
  return typeof value === 'string' || typeof value === 'number'
    ? String(value).replace(/\s+/g, ' ').trim() : '';
}

// O id também é usado nas rotas, nas chaves da grade e nos seletores de favoritos.
function idOf(value) {
  const id = clean(value);
  return /^[\w-]+$/.test(id) ? id : '';
}

function rows(value) {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object' && Object.keys(value).every(k => /^\d+$/.test(k))) {
    return Object.values(value);
  }
  throw new XtreamError('parse');
}

function list(value, idKey, project) {
  const result = new Map();
  const source = rows(value);
  source.forEach((row, i) => {
    const id = idOf(row?.[idKey]);
    if (id && !result.has(id)) result.set(id, { id, ...project(row, i) });
  });
  if (source.length && !result.size) throw new XtreamError('parse');
  return [...result.values()];
}

function category(row) {
  const ids = Array.isArray(row.category_ids) ? row.category_ids.map(idOf).filter(Boolean) : [];
  const catId = idOf(row.category_id) || ids[0] || '';
  return ids.length ? { catId, catIds: [...new Set([catId, ...ids])] } : { catId };
}

function extension(value, fallback = '') {
  const ext = clean(value).toLowerCase().replace(/^\./, '');
  return /^[a-z0-9]{1,10}$/.test(ext) ? ext : fallback;
}

function rating(row) {
  return Number.parseFloat(clean(row.rating).replace(',', '.')) || Number(row.rating_5based) * 2 || 0;
}

// IDs públicos da ficha não são o stream_id local do painel. Guardar só o ID,
// inclusive quando o provedor informa um link em vez do número.
function movieIds(row) {
  const ids = {};
  for (const value of [row.imdb_id, row.imdb, row.imdbId, row.imdbID, row.imdb_url, row.imdb_link, row.external_ids?.imdb_id]) {
    if (!value) continue;
    const code = clean(value).match(/^(?:https?:\/\/(?:www\.|m\.)?imdb\.com\/title\/)?(?:tt)?(\d{6,10})(?:[/?#].*)?$/i)?.[1];
    if (Number(code)) { ids.imdbId = 'tt' + code.padStart(7, '0'); break; }
  }
  // Há painéis Xtream que colocam o link público do filme em kinopoisk_url.
  // Não interpretar um número de outro catálogo como ID do filme.
  const link = clean(row.kinopoisk_url);
  for (const value of [row.tmdb_id, row.tmdb, row.tmdbId, row.tmdbID, row.tmdb_url,
    row.tmdb_movie_id, row.external_ids?.tmdb_id, /^https?:\/\//i.test(link) ? link : '']) {
    if (!value) continue;
    const code = clean(value).match(/^(?:https?:\/\/(?:www\.)?themoviedb\.org\/movie\/)?([1-9]\d{0,9})(?:[-/?#].*)?$/i)?.[1];
    if (code) { ids.tmdbId = code; break; }
  }
  return ids;
}

// Alguns painéis serializam a própria ficha dentro de info ou movie_data.
function movieFields(value) {
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch { return {}; }
  }
  if (value && typeof value === 'object' && '0' in value) value = value[0];
  return value && typeof value === 'object' ? value : {};
}

// A maioria dos painéis usa segundos Unix. Alguns retornam milissegundos.
export function epoch(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? (n < 1e12 ? n * 1000 : n) : 0;
}

// A janela é móvel. Também é aplicada na leitura de um guia salvo/offline.
export function guideWindow(entries, now = Date.now()) {
  const limit = now + EPG_WINDOW;
  const programs = new Map();
  let incomplete;
  for (const entry of entries) {
    if (!entry?.title) continue;
    const { start, end, title } = entry;
    if ((end && end <= now) || start >= limit || (start && end && end <= start)) continue;
    // Sem início não há como ordenar uma atração futura. Aceitar no máximo
    // uma como resumo se o painel não enviou o horário do programa atual.
    if (!start) {
      if (!incomplete && (!end || end <= limit)) incomplete = entry;
      continue;
    }
    if (!end && start < now - DAY) continue;
    const saved = programs.get(start);
    if (!saved) programs.set(start, entry);
    else if (title === saved.title) programs.set(start, {
      ...saved, end: saved.end || end, desc: saved.desc || entry.desc,
    });
  }
  const upcoming = [];
  let current;
  for (const row of programs.values()) {
    if (row.start > now) upcoming.push(row);
    else if (!current || row.start > current.start) current = row;
  }
  upcoming.sort((a, b) => a.start - b.start);
  if (current || incomplete) upcoming.unshift(current || incomplete);
  return upcoming;
}

export function nowPlaying(entries, now = Date.now()) {
  const current = entries.find(e => (!e.start || e.start <= now) && (!e.end || e.end > now));
  if (!current) return null;
  const { start, end } = current;
  const progress = start && end > start ? (now - start) / (end - start) : 0;
  return { ...current, progress };
}

export class XtreamClient {
  constructor({ url, username, password, timeout = 20000 } = {}) {
    this.base = XtreamClient.normalizeUrl(url);
    this.username = String(username || '').trim();
    this.password = String(password || '');
    if (!this.username || !this.password || [this.username, this.password].some(part => /^\.{1,2}$/.test(part))) {
      throw new XtreamError('auth');
    }
    this.timeout = timeout;
    this.offset = 0;
    this.active = new Set();
  }

  static normalizeUrl(value = '') {
    const raw = String(value).trim();
    try {
      if (!raw || /[\\\s]/.test(raw) || raw.startsWith('/')) throw new Error();
      const url = new URL(raw.includes('://') ? raw : `https://${raw}`);
      if (!/^https?:$/.test(url.protocol) || !url.hostname || url.username || url.password) throw new Error();
      const path = url.pathname.replace(/\/+$/, '').replace(/\/(?:player_api|get)\.php$/i, '');
      return url.origin + path.replace(/\/+$/, '');
    } catch { throw new XtreamError('url'); }
  }

  get credentials() { return { url: this.base, username: this.username, password: this.password }; }

  buildUrl(action, extra, xmltv = false) {
    const params = new URLSearchParams({ username: this.username, password: this.password });
    if (action) params.set('action', action);
    for (const [name, value] of Object.entries(extra || {})) {
      if (value != null) params.set(name, value);
    }
    return `${this.base}/${xmltv ? 'xmltv' : 'player_api'}.php?${params}`;
  }

  cancel() {
    for (const controller of this.active) controller.abort();
  }

  async request(action, extra, xmlChannels) {
    const controller = new AbortController();
    this.active.add(controller);
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, this.timeout);
    try {
      const url = this.buildUrl(action, extra, !!xmlChannels);
      // O WebView intercepta esta rota local em uma thread de I/O. Não existe
      // proxy público e a URL autenticada nunca entra no histórico do WebView.
      const native = globalThis.PrimeNative?.apiVersion?.() === 2;
      const headers = { Accept: xmlChannels ? 'application/xml,text/xml,*/*' : 'application/json,text/plain,*/*' };
      if (native) headers['X-Prime-Endpoint'] = url;
      const res = await fetch(native ? '/xtream-api' : url, {
        headers, signal: controller.signal, cache: 'no-store', credentials: 'omit',
        referrerPolicy: 'no-referrer', redirect: 'error',
      });
      if (res.status === 401 || (res.status === 403 && !action)) throw new XtreamError('auth');
      if (res.status === 408 || res.status === 504) throw new XtreamError('timeout');
      if (native && res.status === 502) throw new XtreamError('network');
      if (!res.ok) throw new XtreamError('http', `${MESSAGES.http} (HTTP ${res.status})`);
      if (xmlChannels) return await readXmltv(res.body, xmlChannels);
      const text = (await res.text()).trim(); // o timeout também cobre o download do corpo
      if (!text) throw new XtreamError('empty');
      let result;
      try { result = JSON.parse(text); } catch { throw new XtreamError('parse'); }
      if (result == null) throw new XtreamError('empty');
      if (result?.user_info && ['0', 'false'].includes(String(result.user_info.auth))) throw new XtreamError('auth');
      return result;
    } catch (err) {
      if (err instanceof XtreamError) throw err;
      if (controller.signal.aborted) throw new XtreamError(timedOut ? 'timeout' : 'cancelled');
      throw new XtreamError('network');
    } finally {
      clearTimeout(timer);
      this.active.delete(controller);
    }
  }

  async authenticate() {
    const data = await this.request();
    const info = data?.user_info;
    const status = clean(info?.status);
    if (!info || (!status && info.auth == null)) throw new XtreamError('parse');
    if ((info.auth != null && !['1', 'true'].includes(String(info.auth))) || (status && !/^active$/i.test(status))) {
      throw new XtreamError('auth');
    }
    const expires = epoch(info.exp_date);
    if (expires && expires <= Date.now()) throw new XtreamError('auth', 'Sua conta está expirada.');
    const server = data.server_info || {};
    this.offset = serverOffset(server);
    const formats = Array.isArray(info.allowed_output_formats) ? info.allowed_output_formats : [];
    return {
      username: this.username, status: status || 'Active', expires, offset: this.offset,
      liveExt: formats.includes('ts') && !formats.includes('m3u8') ? 'ts' : 'm3u8',
    };
  }

  // Apenas arte do provedor. Não persistir direct_source, links com login ou HTML.
  image(value) {
    const src = clean(Array.isArray(value) ? value.find(Boolean) : value);
    if (!src || /^(null|undefined|N\/A)$/i.test(src)) return '';
    try {
      const url = new URL(src, `${this.base}/`);
      if (!/^https?:$/.test(url.protocol) || url.username || url.password || /[?&](?:username|password)=/i.test(url.search)) return '';
      if (url.pathname.includes(`/${encodeURIComponent(this.username)}/${encodeURIComponent(this.password)}/`)) return '';
      return url.href;
    } catch { return ''; }
  }

  async categories(kind) {
    const data = await this.request(`get_${kind}_categories`);
    return list(data, 'category_id', c => ({ name: clean(c.category_name) || 'Sem nome' }));
  }

  async liveStreams() {
    const data = await this.request('get_live_streams');
    return list(data, 'stream_id', (s, i) => {
      const [logo = '', ...alternatives] = this.imageList([s.stream_icon, s.tvg_logo, s.logo]);
      return {
        num: Number(s.num) || i + 1,
        name: clean(s.name) || `Canal ${i + 1}`,
        logo, ...(alternatives.length ? { otherImages: alternatives } : {}),
        epgChannelId: clean(s.epg_channel_id || s.tvg_id).toLowerCase(),
        ...category(s),
      };
    });
  }

  async epg(id, full = false, limit = 6) {
    const data = await this.request(full ? 'get_simple_data_table' : 'get_short_epg', {
      stream_id: id, limit: full ? null : limit,
    });
    return guideEntries(data, this.offset);
  }

  xmltv(channelIds) {
    return this.request(null, null, channelIds);
  }

  // As artes podem vir como URL, lista serializada ou descritor de imagem.
  imageList(values) {
    const choices = new Set();
    for (let value of values) {
      if (!value) continue;
      if (typeof value === 'string' && /^[\[{]/.test(value.trimStart())) {
        try { value = JSON.parse(value); } catch { continue; }
      }
      if (value && typeof value === 'object' && '0' in value && !Array.isArray(value)) value = Object.values(value);
      for (const entry of Array.isArray(value) ? value : [value]) {
        const src = entry?.url || entry?.src || entry?.file_path || entry?.path || entry?.image || entry;
        if (typeof src !== 'string' || src === '0') continue;
        const url = this.image(src.replace(/\\\//g, '/').replace(/&amp;/gi, '&'));
        if (url) choices.add(url);
        if (choices.size === 6) return [...choices];
      }
    }
    return [...choices];
  }

  backdrops(row) {
    return this.imageList([row.backdrop_path, row.backdrop, row.fanart, row.fanart_path, row.background_image,
      row.backdrop_url, row.landscape, row.wallpaper, row.wallpaper_url, row.wallpaper_path, row.background,
      row.background_url, row.background_path, row.fanart_url, row.backdrops, row.wallpapers, row.images?.backdrops,
      row.backdropPath, row.backdropUrl, row.movie_backdrop, row.images?.backdrop, row.images?.background]);
  }

  metadata(row) {
    const [backdrop, ...alternatives] = this.backdrops(row);
    const [poster, ...otherImages] = this.imageList([row.cover_big, row.movie_image, row.cover, row.stream_icon]);
    const date = clean(row.year || row.releaseDate || row.releasedate || row.release_date);
    const title = clean(row.name || row.title);
    const original = clean(row.original_title || row.o_name || row.original_name || row.originalTitle || row.title);
    const data = {
      title, originalTitle: original !== title && !/[\\/@=]/.test(original) ? original : '',
      ...movieIds(row), poster, otherImages: otherImages.length ? otherImages : null,
      backdrop, altBackdrops: alternatives.length ? alternatives : null,
      plot: clean(row.plot || row.description),
      year: date.match(/\b(?:19|20)\d\d\b/)?.[0],
      genre: clean(row.genre), duration: clean(row.duration), cert: clean(row.certification || row.age),
      rating: rating(row), cast: clean(row.cast || row.actors), director: clean(row.director),
    };
    // Campos ausentes de get_*_info não apagam os que vieram na listagem.
    return Object.fromEntries(Object.entries(data).filter(([, value]) => value));
  }

  async vodStreams() {
    const data = await this.request('get_vod_streams');
    return list(data, 'stream_id', m => ({
      title: 'Sem título', ...this.metadata(m), ...category(m),
      ext: extension(m.container_extension), added: epoch(m.added),
    }));
  }

  async vodInfo(id) {
    const data = movieFields(await this.request('get_vod_info', { vod_id: id }));
    const movie = movieFields(data.movie_data);
    const fields = movieFields(data.info ?? data);
    const base = this.metadata(movie);
    const detail = this.metadata(fields);
    const info = { ...movieIds(data), ...base, ...detail };
    // Não perder alternativas quando info e movie_data contêm imagens distintas.
    const choices = new Set([detail.backdrop, ...(detail.altBackdrops || []),
      base.backdrop, ...(base.altBackdrops || []), ...this.backdrops(data)]);
    const [first, ...extra] = [...choices].filter(Boolean);
    if (first) info.backdrop = first;
    if (extra.length) info.altBackdrops = extra;
    const other = new Set([...(detail.otherImages || []), base.poster, ...(base.otherImages || []),
      ...this.imageList([data.cover_big, data.movie_image, data.cover, data.stream_icon])]);
    const images = [...other].filter(url => url && url !== info.poster && !choices.has(url));
    if (images.length) info.otherImages = images;
    else delete info.otherImages;
    const ext = extension(movie.container_extension || fields.container_extension);
    if (!Object.keys(info).length && !ext) throw new XtreamError('empty');
    if (ext) info.ext = ext;
    return { ...info, streamId: idOf(movie.stream_id) || id };
  }

  async series() {
    const data = await this.request('get_series');
    return list(data, 'series_id', s => ({
      title: 'Sem título', ...this.metadata(s), ...category(s), added: epoch(s.last_modified || s.added),
    }));
  }

  async seriesInfo(id) {
    const data = await this.request('get_series_info', { series_id: id });
    const episodes = [];
    const seen = new Set();
    for (const [group, value] of Object.entries(data.episodes || {})) {
      // Há painéis com temporadas indexadas, arrays de arrays ou episódios planos.
      if (!value || typeof value !== 'object') continue;
      const flat = value.id != null || value.stream_id != null;
      const items = flat ? [value] : Object.values(value);
      for (const ep of items) {
        const episodeId = idOf(ep?.id ?? ep?.stream_id);
        if (!episodeId || seen.has(episodeId)) continue;
        seen.add(episodeId);
        const season = Number(ep.season ?? (flat ? 1 : group));
        const num = Number(ep.episode_num) || 0;
        episodes.push({
          id: episodeId, season: Number.isFinite(season) ? season : 1, ep: num,
          title: clean(ep.title) || `Episódio ${num}`,
          ext: extension(ep.container_extension, 'mp4'),
          duration: clean(ep.info?.duration), plot: clean(ep.info?.plot), still: this.image(ep.info?.movie_image),
        });
      }
    }
    episodes.sort((a, b) => a.season - b.season || a.ep - b.ep);
    const seasons = new Set(episodes.map(e => e.season));
    for (const season of Object.values(data.seasons || {})) {
      if (season?.season_number != null && Number.isFinite(Number(season.season_number))) seasons.add(Number(season.season_number));
    }
    if (!episodes.length) throw new XtreamError('empty', 'O provedor não retornou episódios para esta série.');
    return { ...this.metadata(data.info || {}), seasons: [...seasons].sort((a, b) => a - b), episodes };
  }

  streamUrl(kind, item, liveExt = 'm3u8') {
    const path = { live: 'live', vod: 'movie', episode: 'series' }[kind];
    const id = idOf(item?.streamId || item?.id);
    if (!path || !id) throw new XtreamError('stream');
    const ext = kind === 'live' ? extension(liveExt, 'm3u8') : extension(item.ext, 'mp4');
    const segments = [this.username, this.password, id].map(encodeURIComponent).join('/');
    return `${this.base}/${path}/${segments}.${ext}`;
  }
}
