// Consulta de arte do Hero e da ficha, independente da API autenticada de reprodução.
// Só o ID público pode compor a URL da imagem. Nunca usar o pôster ou uma URL
// arbitrária devolvida pela busca como se fosse o fundo do filme.
const IMDB = /^tt(?!0+$)\d{7,10}$/;
const SEARCH = 'https://v3-cinemeta.strem.io/catalog/movie/top/search=';
const MAPPING = 'https://query.wikidata.org/sparql?format=json&query=';

export function wallpaperUrl(id) {
  return typeof id === 'string' && IMDB.test(id) ? `https://images.metahub.space/background/medium/${id}/img` : '';
}

function uniqueId(ids) {
  const matches = new Set(ids.filter(id => typeof id === 'string' && IMDB.test(id)));
  return matches.size === 1 ? [...matches][0] : '';
}

function normalized(name) {
  return name.normalize('NFD').toLowerCase().replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]/gu, '');
}

// Remover rótulos só nas extremidades, sem mudar o título da interface
// nem confundir, por exemplo, o número de uma sequência com o ano.
const label = /lan[cç]amentos?|(?:full\s*|[fu])?hd|[248]k|\d{3,4}p|hdr(?:10\+?)?|web[- ]?(?:dl|rip)|blu[- ]?ray|[xh]\.?26[45]|hevc|dual(?:\s+[aá]udio)?|dub(?:lado)?(?:\s*\/\s*leg)?|leg(?:endado)?|pt[- ]?br/;
const separators = /[\s|•:–—_-]+/;
const prefix = new RegExp(`^(?:${label.source})(?:${separators.source}|$)`, 'i');
const suffix = new RegExp(`(?:^|${separators.source})(?:${label.source})$`, 'i');

function stripLabels(text) {
  let previous;
  do {
    previous = text;
    text = text.replace(/^[\s|•:–—_-]+|[\s|•:–—_-]+$/g, '').replace(prefix, '').replace(suffix, '');
  } while (text !== previous);
  return text;
}

function movieName(value, year) {
  if (typeof value !== 'string' || value.length > 240) return '';
  const text = value.normalize('NFKC').replace(/\[[^\]]*\]|\{[^}]*\}/g, ' ')
    .replace(/\(([^()]*)\)/g, (part, inside) => /^(19|20)\d{2}$/.test(inside.trim()) || !stripLabels(inside) ? ' ' : part)
    .replace(/\s+/g, ' ');
  let name = stripLabels(text);
  if (year && name.endsWith(' ' + year)) name = stripLabels(name.slice(0, -5));
  if (/[\\/@=<>%]|\w+\.[a-z]{2,}\b|(?:senha|password|username|usuário)\s*:/i.test(name)) return '';
  if (name.length > 140 || !normalized(name) || /^(?:sem t[ií]tulo|null|undefined|0)$/i.test(name)) return '';
  return name;
}

// A ficha pode trazer um nome internacional diferente daquele da lista.
// Cache e busca usam exatamente as mesmas chaves, incluindo o ano do filme.
function terms({ originalTitle, title, listTitle, year, acceptName }) {
  const texts = [originalTitle, title, listTitle];
  for (const text of texts) {
    if (typeof text !== 'string' || text.length > 240) continue;
    year ||= text.match(/[([{]\s*((?:19|20)\d{2})\s*[)\]}]/)?.[1]
      || text.match(/(?:\s[-–—]|[|•])\s*((?:19|20)\d{2})(?=\s|$)/)?.[1];
  }
  const names = new Map();
  for (const text of texts) {
    const name = movieName(text, year);
    if (!name || (acceptName && !acceptName(name))) continue;
    const key = normalized(name);
    if (!names.has(key)) names.set(key, name);
  }
  return { names, year };
}

export function wallpaperKey(movie) {
  const { names, year } = terms(movie);
  return `wallpaper:2:${movie.id}:${movie.imdbId || ''}:${movie.tmdbId || ''}:${year || ''}:${[...names.keys()].join(':')}`;
}

async function readCatalog(url, signal) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal.addEventListener('abort', cancel);
  const timer = setTimeout(cancel, 2000);
  try {
    const native = globalThis.PrimeNative?.apiVersion?.() === 2;
    const headers = { Accept: 'application/json' };
    if (native) headers['X-Prime-Catalog'] = url;
    const response = await fetch(native ? '/wallpaper-api' : url, {
      headers, signal: controller.signal, credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
    });
    return response.ok ? await response.json() : null;
  } catch (error) {
    if (signal.aborted) throw error;
    return null;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
  }
}

export async function findMovieId(movie, signal) {
  const { tmdbId } = movie;
  let unavailable = false;
  // P4947 e P345 são os identificadores públicos do mesmo filme no Wikidata.
  // Não há chave nem chamada à API do TMDb.
  if (!signal.aborted && /^[1-9]\d{0,9}$/.test(tmdbId)) {
    const query = `SELECT DISTINCT ?imdb WHERE { ?film wdt:P4947 "${tmdbId}"; wdt:P345 ?imdb } LIMIT 2`;
    const result = await readCatalog(MAPPING + encodeURIComponent(query), signal);
    const rows = result?.results?.bindings;
    const id = Array.isArray(rows) && uniqueId(rows.map(row => row?.imdb?.value));
    if (id) return id;
    if (!Array.isArray(rows)) unavailable = true;
  }

  const { names, year } = terms(movie);
  for (const name of names.values()) {
    if (signal.aborted) break;
    const data = await readCatalog(SEARCH + encodeURIComponent(name) + '.json', signal);
    if (!Array.isArray(data?.metas)) { unavailable = true; continue; }
    const films = data.metas.filter(film => film && (!film.type || film.type === 'movie'));
    const imdb = film => film.imdb_id || film.imdbId || film.id;
    if (tmdbId) {
      // Um título brasileiro pode aparecer no resultado com o nome internacional.
      const exact = films.filter(film => String(film.moviedb_id || film.tmdb_id) === String(tmdbId));
      const id = uniqueId(exact.map(imdb));
      if (id) return id;
    }
    const matches = films.filter(film => {
      const numeric = film.moviedb_id || film.tmdb_id;
      if (tmdbId && numeric && String(numeric) !== String(tmdbId)) return false;
      const released = String(film.year || film.releaseInfo || film.released || film.release_date).match(/\b(?:19|20)\d{2}\b/)?.[0];
      if (year && released !== String(year)) return false;
      const titles = [film.name, film.title, film.originalTitle, film.original_title, ...(Array.isArray(film.aliases) ? film.aliases : [])];
      return titles.some(t => typeof t === 'string' && names.has(normalized(t)));
    });
    const id = uniqueId(matches.map(imdb));
    if (id) return id;
  }
  // Não transformar uma interrupção de rede ou troca de slide num resultado
  // negativo em cache para as próximas visitas ao título.
  if (signal.aborted || unavailable) throw new Error('Consulta de arte interrompida.');
  return '';
}
