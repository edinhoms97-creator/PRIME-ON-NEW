import { fresh } from '../core/cache.js';
import { clear, h } from '../core/dom.js';

// Uma única imagem já carregada para a passagem Home ↔ ficha. Não guardar
// uma coleção de bitmaps na TV, nem compartilhar entre contas ou playlists.
const lastImage = new WeakMap();
const EXTERNAL = 1, LIST = 2, DETAIL = 3;

export function landscape(src, signal) {
  if (!src || signal.aborted) return;
  return new Promise(resolve => {
    const image = h('img', { alt: '', decoding: 'async', referrerpolicy: 'no-referrer' });
    const cancel = () => finish(false);
    const timer = setTimeout(cancel, 4000);
    function finish(ok) {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      image.onload = image.onerror = null;
      if (!ok) image.removeAttribute('src');
      resolve(ok ? image : null);
    }
    // Alguns painéis repetem a mesma URL em vários campos. Verificar a
    // imagem de verdade antes de exibi-la, incluindo fundos 4:3 da ficha.
    image.onload = () => {
      if (image.naturalHeight < 80 || image.naturalWidth <= image.naturalHeight) return cancel();
      if (image.decode) image.decode().then(() => finish(true), cancel);
      else finish(true);
    };
    image.onerror = cancel;
    signal.addEventListener('abort', cancel);
    image.src = src;
  });
}

function sources(detail, summary, movie) {
  const urls = [detail?.backdrop, ...(detail?.altBackdrops || []), summary.backdrop, ...(summary.altBackdrops || [])];
  // A ficha também recebe imagens horizontais em movie_image e cover_big.
  // Só considerá-las depois dos backdrops explícitos. Nunca usar um pôster vertical.
  if (movie) urls.push(detail?.poster, ...(detail?.otherImages || []), summary.poster, ...(summary.otherImages || []));
  return [...new Set(urls.filter(Boolean))];
}

// Só a arte de fato exibida pode ser reutilizada na ficha. Uma sondagem de
// outro filme em segundo plano não deve tirar a imagem atual da tela ou do cache.
export function mountBackdrop(host, provider, item, image, rank) {
  if (host.firstChild !== image) clear(host).appendChild(image);
  if (item.kind === 'vod' && provider.kind === 'xtream') {
    lastImage.set(provider.catalog, { id: item.id, rank, image, time: Date.now() });
  }
}

export function showBackdrop(host, provider, summary, details, signal) {
  signal.addEventListener('abort', () => clear(host), { once: true });
  return findBackdrop(provider, summary, details, signal,
    (image, rank) => mountBackdrop(host, provider, summary, image, rank));
}

// A ficha e o Hero compartilham a busca, mas o Hero só cria o destaque
// quando já existe uma imagem horizontal pronta para exibição.
export async function findBackdrop(provider, summary, details, signal, ready) {
  const movie = summary.kind === 'vod' && provider.kind === 'xtream';
  const catalog = provider.catalog;
  const probes = new Map();
  const load = src => {
    if (!probes.has(src)) probes.set(src, landscape(src, signal));
    return probes.get(src);
  };
  let priority = 0, bestImage;
  const cached = movie && lastImage.get(catalog);
  if (cached?.id === summary.id && fresh(cached.time, 30 * 60000)) {
    probes.set(cached.image.src, cached.image);
    display(cached.image, cached.rank);
  }

  function display(image, rank) {
    if (!image || signal.aborted || rank < priority) return;
    priority = rank;
    bestImage = image;
    ready(image, rank);
  }

  // No máximo duas sondagens de cada vez. Uma URL quebrada ou lenta não
  // bloqueia a seguinte, mas a ordem da ficha prevalece sobre a da rede.
  async function panel(detail, rank) {
    const urls = sources(detail, summary, movie);
    if (bestImage && bestImage.src === urls[0]) return display(bestImage, rank);
    let next = 0, best = urls.length;
    async function probe() {
      while (!signal.aborted && priority <= rank && next < best) {
        const index = next++;
        const image = await load(urls[index]);
        if (image && index < best) {
          best = index;
          display(image, rank);
        }
      }
    }
    await Promise.all([probe(), probe()]);
  }

  let film = summary, lookup, pending;
  function external() {
    if (!movie || signal.aborted || priority > EXTERNAL) return;
    if (lookup !== film) {
      lookup = film;
      pending = fetchArt(film);
    }
    return pending;
  }
  async function fetchArt(entry) {
    const src = await provider.wallpaper(entry, signal).catch(() => '');
    if (!src || signal.aborted || priority > EXTERNAL || entry !== film) return;
    const image = await load(src);
    if (entry === film) display(image, EXTERNAL);
  }

  // Uma resposta da lista ou do catálogo pode adiantar a imagem em uma
  // conexão lenta, mas nunca impedir que o fundo da ficha a substitua.
  const provisional = details && setTimeout(() => panel(null, LIST), 350);
  const deadline = movie && setTimeout(external, 2200);
  const stop = () => {
    clearTimeout(provisional);
    clearTimeout(deadline);
  };
  signal.addEventListener('abort', stop, { once: true });
  try {
    const detail = await details?.catch(() => null);
    clearTimeout(provisional);
    if (signal.aborted) return;
    if (detail) film = { ...summary, ...detail, listTitle: summary.title };
    await panel(detail, detail ? DETAIL : LIST);
    clearTimeout(deadline);
    await external();
  } finally {
    stop();
    signal.removeEventListener('abort', stop);
  }
}
