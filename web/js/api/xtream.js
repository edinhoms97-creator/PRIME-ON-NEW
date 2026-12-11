/**
 * xtream.js — camada de acesso ao Xtream Codes (player_api.php).
 *
 * Responsabilidades:
 *  - montar URLs, autenticar, listar categorias/conteúdo e montar streams;
 *  - normalizar as respostas cruas para os modelos do app;
 *  - traduzir falhas (rede, CORS, HTTP, JSON, credenciais) em erros legíveis.
 *
 * Nada aqui conhece a UI: qualquer tela consome os modelos normalizados.
 */

export class XtreamError extends Error {
  constructor(code, message, detail) {
    super(message);
    this.name = 'XtreamError';
    this.code = code;       // network | timeout | http | parse | auth | empty
    this.detail = detail || null;
  }
}

const MESSAGES = {
  network: 'Não foi possível falar com o servidor. Verifique a URL, a conexão e se o provedor libera acesso externo (CORS).',
  timeout: 'O servidor demorou demais para responder. Tente novamente em instantes.',
  http: 'O servidor respondeu com erro. Confira a URL e o status da sua conta.',
  parse: 'O servidor respondeu em um formato inesperado. Confira se a URL é de um painel Xtream Codes.',
  auth: 'Usuário ou senha inválidos, ou conta expirada.',
  empty: 'A conta não retornou nenhum conteúdo.',
};

export class XtreamClient {
  constructor({ url, username, password, timeout = 15000 } = {}) {
    this.base = XtreamClient.normalizeUrl(url);
    this.username = (username || '').trim();
    this.password = password || '';
    this.timeout = timeout;
  }

  static normalizeUrl(url = '') {
    let u = String(url).trim().replace(/\/+$/, '');
    if (!u) return '';
    if (!/^https?:\/\//i.test(u)) u = `http://${u}`;
    return u.replace(/\/player_api\.php.*$/i, '');
  }

  get credentials() { return { url: this.base, username: this.username, password: this.password }; }

  buildUrl(action, extra = {}) {
    const params = new URLSearchParams({
      username: this.username,
      password: this.password,
      ...(action ? { action } : {}),
      ...Object.fromEntries(Object.entries(extra).filter(([, v]) => v !== undefined && v !== null)),
    });
    return `${this.base}/player_api.php?${params.toString()}`;
  }

  async request(action, extra = {}) {
    const url = this.buildUrl(action, extra);

    // No APK, a ponte nativa faz a chamada: sem CORS e com user-agent próprio.
    const bridge = globalThis.PrimeNative;
    if (bridge && typeof bridge.httpGet === 'function') {
      let raw;
      try {
        raw = bridge.httpGet(url);
      } catch (err) {
        throw new XtreamError('network', MESSAGES.network, String(err?.message || err));
      }
      let res;
      try { res = JSON.parse(raw); } catch { throw new XtreamError('parse', MESSAGES.parse); }
      if (!res.ok) {
        if (res.error === 'http') throw new XtreamError('http', `${MESSAGES.http} (HTTP ${res.status})`, res.status);
        throw new XtreamError('network', MESSAGES.network, res.message || '');
      }
      try { return JSON.parse(res.body); } catch { throw new XtreamError('parse', MESSAGES.parse, String(res.body || '').slice(0, 120)); }
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeout);
    let res;
    try {
      res = await fetch(url, {
        signal: ctrl.signal,
        cache: 'no-store',
        headers: { accept: 'application/json,text/plain,*/*' },
      });
    } catch (err) {
      clearTimeout(timer);
      if (err?.name === 'AbortError') throw new XtreamError('timeout', MESSAGES.timeout);
      // TypeError = rede/CORS/URL inválida
      throw new XtreamError('network', MESSAGES.network, String(err?.message || err));
    }
    clearTimeout(timer);

    if (!res.ok) throw new XtreamError('http', `${MESSAGES.http} (HTTP ${res.status})`, res.status);
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      throw new XtreamError('parse', MESSAGES.parse, text.slice(0, 120));
    }
  }

  /* ------------------------------------------------------------- conta --- */
  async authenticate() {
    const data = await this.request(null);
    const info = data?.user_info;
    if (!info) throw new XtreamError('parse', MESSAGES.parse);
    if (String(info.auth) === '0' || info.auth === 0 || info.auth === false) {
      throw new XtreamError('auth', info?.message || MESSAGES.auth);
    }
    const exp = Number(info.exp_date);
    if (exp && exp * 1000 < Date.now()) throw new XtreamError('auth', 'Sua conta está expirada.');
    return { userInfo: info, serverInfo: data?.server_info || {} };
  }

  /* -------------------------------------------------------- categorias --- */
  async categories(kind) {
    const map = { live: 'get_live_categories', vod: 'get_vod_categories', series: 'get_series_categories' };
    const rows = await this.request(map[kind]);
    return (Array.isArray(rows) ? rows : []).map((c) => ({
      id: String(c.category_id),
      name: clean(c.category_name) || 'Sem nome',
      parentId: c.parent_id ? String(c.parent_id) : null,
    }));
  }

  /* ------------------------------------------------------------- live ---- */
  async liveStreams() {
    const rows = await this.request('get_live_streams');
    return (Array.isArray(rows) ? rows : []).map((s, i) => ({
      id: String(s.stream_id),
      num: Number(s.num) || i + 1,
      name: clean(s.name) || `Canal ${s.stream_id}`,
      logo: s.stream_icon || '',
      catId: String(s.category_id || ''),
      epgChannelId: s.epg_channel_id || null,
      archive: !!Number(s.tv_archive),
    }));
  }

  /** EPG atual de um canal (get_short_epg). Silencioso: falha = sem EPG. */
  async shortEpg(streamId, limit = 1) {
    try {
      const data = await this.request('get_short_epg', { stream_id: streamId, limit });
      const rows = data?.epg_listings || [];
      return rows.map((e) => ({
        title: b64(e.title) || clean(e.title) || '',
        desc: b64(e.description) || '',
        start: e.start ? new Date(`${e.start.replace(' ', 'T')}Z`) : null,
        end: e.end ? new Date(`${e.end.replace(' ', 'T')}Z`) : null,
      }));
    } catch { return []; }
  }

  async epgTable(streamId) {
    try {
      const data = await this.request('get_simple_data_table', { stream_id: streamId });
      return (data?.epg_listings || []).map((e) => ({
        title: b64(e.title) || '',
        desc: b64(e.description) || '',
        start: e.start ? new Date(`${e.start.replace(' ', 'T')}Z`) : null,
        end: e.end ? new Date(`${e.end.replace(' ', 'T')}Z`) : null,
      }));
    } catch { return []; }
  }

  /* --------------------------------------------------------------- VOD --- */
  async vodStreams() {
    const rows = await this.request('get_vod_streams');
    return (Array.isArray(rows) ? rows : []).map((m) => ({
      id: String(m.stream_id),
      title: clean(m.name) || 'Sem título',
      poster: m.stream_icon || '',
      rating: Number(m.rating) || Number(m.rating_5based) * 2 || 0,
      catId: String(m.category_id || ''),
      ext: m.container_extension || 'mp4',
      added: m.added ? Number(m.added) : null,
    }));
  }

  async vodInfo(id) {
    const data = await this.request('get_vod_info', { vod_id: id });
    const info = data?.info || {};
    const movie = data?.movie_data || {};
    return {
      id: String(id),
      title: clean(info.name || movie.name) || '',
      poster: info.movie_image || info.cover_big || '',
      backdrop: info.backdrop_path?.[0] || info.movie_image || '',
      plot: clean(info.description || info.plot) || '',
      year: (info.releasedate || '').slice(0, 4) || '',
      rating: Number(info.rating) || 0,
      genre: clean(info.genre) || '',
      duration: info.duration || '',
      cast: clean(info.cast) || '',
      director: clean(info.director) || '',
      ext: movie.container_extension || 'mp4',
      streamId: String(movie.stream_id || id),
    };
  }

  /* ------------------------------------------------------------ séries --- */
  async series() {
    const rows = await this.request('get_series');
    return (Array.isArray(rows) ? rows : []).map((s) => ({
      id: String(s.series_id),
      title: clean(s.name) || 'Sem título',
      poster: s.cover || '',
      backdrop: s.backdrop_path?.[0] || '',
      plot: clean(s.plot) || '',
      rating: Number(s.rating) || 0,
      genre: clean(s.genre) || '',
      year: (s.releaseDate || '').slice(0, 4) || '',
      catId: String(s.category_id || ''),
      lastModified: s.last_modified || null,
    }));
  }

  async seriesInfo(id) {
    const data = await this.request('get_series_info', { series_id: id });
    const info = data?.info || {};
    const seasons = (data?.seasons || []).map((s) => Number(s.season_number)).filter(Boolean);
    const episodes = [];
    for (const [season, list] of Object.entries(data?.episodes || {})) {
      for (const ep of list || []) {
        episodes.push({
          id: String(ep.id),
          title: clean(ep.title) || `Episódio ${ep.episode_num}`,
          season: Number(ep.season) || Number(season),
          ep: Number(ep.episode_num) || 0,
          ext: ep.container_extension || 'mp4',
          duration: ep?.info?.duration || '',
          plot: clean(ep?.info?.plot) || '',
          still: ep?.info?.movie_image || '',
          rating: Number(ep?.info?.rating) || 0,
        });
      }
    }
    episodes.sort((a, b) => a.season - b.season || a.ep - b.ep);
    return {
      info: {
        title: clean(info.name) || '',
        poster: info.cover || info.cover_big || '',
        backdrop: info.backdrop_path?.[0] || '',
        plot: clean(info.plot) || '',
        genre: clean(info.genre) || '',
        rating: Number(info.rating) || 0,
        year: (info.releaseDate || '').slice(0, 4) || '',
        cast: clean(info.cast) || '',
        episodeRunTime: info.episode_run_time || '',
      },
      seasons: seasons.length ? seasons : [...new Set(episodes.map((e) => e.season))],
      episodes,
    };
  }

  /* ------------------------------------------------------------ streams -- */
  liveUrl(streamId, ext = 'm3u8') { return `${this.base}/live/${this.username}/${this.password}/${streamId}.${ext}`; }
  vodUrl(streamId, ext = 'mp4') { return `${this.base}/movie/${this.username}/${this.password}/${streamId}.${ext}`; }
  seriesUrl(episodeId, ext = 'mp4') { return `${this.base}/series/${this.username}/${this.password}/${episodeId}.${ext}`; }
}

/* ---------------------------------------------------------------- utils -- */
function clean(v) {
  if (v == null) return '';
  return String(v).replace(/\s+/g, ' ').trim();
}

/** Alguns painéis devolvem título/descrição do EPG em base64. */
function b64(v) {
  if (!v || typeof v !== 'string') return '';
  if (v.length % 4 !== 0 || !/^[A-Za-z0-9+/=]+$/.test(v)) return '';
  try {
    const out = atob(v);
    if (/[^\x20-\x7E\u00A0-\uFFFF]/.test(out)) return '';
    return clean(out);
  } catch { return ''; }
}
