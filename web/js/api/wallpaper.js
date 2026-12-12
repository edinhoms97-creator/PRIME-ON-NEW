// Consulta de arte do Hero, independente da API autenticada de reprodução.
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

// Remover etiquetas do painel só na busca, não no título mostrado na Home.
function movieName(value) {
  if (typeof value !== 'string' || value.length > 240) return '';
  if (/[\\/@=<>%]|\w+\.[a-z]{2,}\b|(?:senha|password|username|usuário):/i.test(value)) return '';
  const name = value.replace(/\[[^\]]*\]/g, ' ')
    .replace(/\((?:\d{4}|lan[cç]amento|dub(?:lado)?|leg(?:endado)?|dual|4k|[fu]?hd)\)/gi, ' ')
    .replace(/(?:\s+(?:[-–|]\s*)?(?:lan[cç]amento|dub(?:lado)?|leg(?:endado)?|dual|4k|[fu]?hd|\d{3,4}p))+\s*$/i, '')
    .replace(/\s+/g, ' ').trim();
  if (name.length > 140 || !normalized(name) || /^(?:sem t[ií]tulo|null|undefined|0)$/i.test(name)) return '';
  return name;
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

export async function findMovieId({ tmdbId, originalTitle, title, year }, signal) {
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

  const names = new Map();
  for (const text of [originalTitle, title]) {
    const name = movieName(text);
    if (name) names.set(normalized(name), name);
    year ||= typeof text === 'string' && text.match(/[\[(]((?:19|20)\d{2})[\])]/)?.[1];
  }
  for (const name of names.values()) {
    if (signal.aborted) break;
    const data = await readCatalog(SEARCH + encodeURIComponent(name) + '.json', signal);
    if (!Array.isArray(data?.metas)) { unavailable = true; continue; }
    const films = data.metas.filter(film => film && (!film.type || film.type === 'movie'));
    const imdb = film => film.imdb_id || film.id;
    if (tmdbId) {
      // Um título brasileiro pode aparecer no resultado com o nome internacional.
      const exact = films.filter(film => String(film.moviedb_id || film.tmdb_id) === String(tmdbId));
      const id = uniqueId(exact.map(imdb));
      if (id) return id;
    }
    const matches = films.filter(film => {
      const released = String(film.year || film.releaseInfo || film.released).match(/\b(?:19|20)\d{2}\b/)?.[0];
      if (year && released !== String(year)) return false;
      const titles = [film.name, film.originalTitle, film.original_title, ...(Array.isArray(film.aliases) ? film.aliases : [])];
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
