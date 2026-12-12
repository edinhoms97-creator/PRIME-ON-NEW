import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findMovieId, wallpaperUrl } from '../web/js/api/wallpaper.js';

const search = 'https://v3-cinemeta.strem.io/catalog/movie/top/search=';
const find = movie => findMovieId(movie, new AbortController().signal);

test('somente IDs de filme válidos geram endereços de wallpaper, não de pôster', () => {
  assert.equal(wallpaperUrl('tt1234567'), 'https://images.metahub.space/background/medium/tt1234567/img');
  for (const id of ['tt0000000', 'tt1234', '1234567', 'tt1234567/img', 'https://panel.test', undefined]) {
    assert.equal(wallpaperUrl(id), '');
  }
});

test('ID numérico do filme é resolvido sem enviar nome, endereço do painel ou credenciais', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json({
    results: { bindings: [{ imdb: { value: 'tt1234567' } }] },
  }));
  const id = await find({ id: '201', tmdbId: '123', title: 'Só pelo identificador', username: 'privado', password: 'não enviar' });
  assert.equal(id, 'tt1234567');
  assert.equal(request.mock.callCount(), 1);
  const [url, options] = request.mock.calls[0].arguments;
  const api = new URL(url);
  assert.equal(api.origin + api.pathname, 'https://query.wikidata.org/sparql');
  assert.deepEqual(Object.fromEntries(api.searchParams), {
    format: 'json', query: 'SELECT DISTINCT ?imdb WHERE { ?film wdt:P4947 "123"; wdt:P345 ?imdb } LIMIT 2',
  });
  assert.equal(options.credentials, 'omit');
  assert.equal(options.referrerPolicy, 'no-referrer');
  assert.equal(options.redirect, 'error');
  assert.deepEqual(options.headers, { Accept: 'application/json' });
});

test('título com etiquetas, acentuação e homônimos: ano e tipo precisam conferir', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json({ metas: [
    { name: 'Ação', type: 'series', year: 2024, id: 'tt0001000' },
    { name: 'Ação', type: 'movie', year: 1995, id: 'tt0001001' },
    { name: 'Ação Dois', type: 'movie', year: 2024, id: 'tt0001002' },
    { name: 'ACAO', type: 'movie', releaseInfo: '2024', imdb_id: 'tt0001003', poster: 'https://cover.test' },
  ] }));
  assert.equal(await find({ title: 'Ação (2024) [LANÇAMENTO] [4K] - Dublado' }), 'tt0001003');
  assert.equal(request.mock.calls[0].arguments[0], search + 'A%C3%A7%C3%A3o.json');
  assert.equal(await find({ title: 'Ação' }), ''); // mesmo nome com anos distintos
  assert.equal(await find({ title: 'Ação', year: '2022' }), '');
  assert.equal(await find({ title: 'Ação Dois', year: '2024' }), 'tt0001002');
});

test('tenta o nome original se não encontrar ID e nunca abre links vindos dos resultados', async t => {
  const request = t.mock.method(globalThis, 'fetch', async url => {
    if (!url.startsWith(search)) return new Response('', { status: 503 });
    return Response.json({ metas: [{ name: 'Sky & Sea', year: 2025, id: 'tt7654321', background: 'https://img.test/unknown' }] });
  });
  const id = await find({ title: 'Céu e Mar', originalTitle: 'Sky & Sea', tmdbId: '345', year: 2025 });
  assert.equal(id, 'tt7654321');
  assert.equal(request.mock.callCount(), 2);
  assert.equal(request.mock.calls[1].arguments[0], search + 'Sky%20%26%20Sea.json');
  assert.equal(wallpaperUrl(id), 'https://images.metahub.space/background/medium/tt7654321/img');
});

test('não faz pesquisa com URL, valor de login ou nome genérico; encerra a busca junto com o slide', async t => {
  const controller = new AbortController();
  const request = t.mock.method(globalThis, 'fetch', async (_, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('cancelado')));
  }));
  for (const title of ['https://panel.test', 'login=conta', 'Sem título', '[Lançamento]', 'a@panel.test', '']) {
    assert.equal(await find({ title }), '');
  }
  assert.equal(request.mock.callCount(), 0);
  const task = findMovieId({ title: 'Filme', originalTitle: 'Movie' }, controller.signal);
  controller.abort();
  await assert.rejects(task, /cancelado/);
  assert.equal(request.mock.callCount(), 1);
  assert.equal(request.mock.calls[0].arguments[1].signal.aborted, true);
});

test('reconhece pelo ID um resultado em outro idioma, sem substituir por uma correspondência parcial', async t => {
  t.mock.method(globalThis, 'fetch', async url => Response.json(url.startsWith(search) ? { metas: [
    { id: 'tt1010001', name: 'Horizonte distante', moviedb_id: 998, year: 2025 },
    { id: 'tt1010002', name: 'Horizon', moviedb_id: 999, year: 2025 },
  ] } : { results: { bindings: [] } }));
  assert.equal(await find({ title: 'Horizonte', tmdbId: '999', year: '2025' }), 'tt1010002');
});

test('Chick Flick: busca só o nome, preserva o ano e considera o título local e os nomes alternativos', async t => {
  const request = t.mock.method(globalThis, 'fetch', async url => Response.json({ metas: url === search + 'Chick%20Flick.json' ? [
    { type: 'movie', title: 'Chick Flick', id: 'tt1811111', year: 2007 },
    { type: 'movie', name: 'Nome internacional', imdbId: 'tt1822222', aliases: ['Chick Flick'], releaseInfo: '2023' },
  ] : [] }));
  for (const title of ['Chick Flick [LANÇAMENTO]', 'Chick Flick (2023) [FULL HD] [DUB/LEG]',
    '4K | Chick Flick - WEB-DL 1080p Dual Áudio', 'Chick Flick - 2023 [4K] (Dublado) H.265',
    'Chick Flick (FULL HD DUB) {Lançamento} | PT-BR', 'Chick Flick [2023] UHD - HDR10+']) {
    const year = title.includes('2023') ? undefined : 2023;
    assert.equal(await find({ title, year }), 'tt1822222', title);
  }
  assert.equal(request.mock.callCount(), 6);
  assert.equal(await find({ title: 'Nome diferente', listTitle: 'Chick Flick [Lançamento]', year: 2023 }), 'tt1822222');
  assert.equal(request.mock.callCount(), 8);
  assert.equal(await find({ title: 'Chick Flick', year: 2022 }), '');
});

test('não descarta números do nome nem aceita um identificador de filme conflitante', async t => {
  const request = t.mock.method(globalThis, 'fetch', async url => Response.json(url.startsWith(search) ? { metas: [
    { name: 'Filme 2049', id: 'tt1555555', tmdb_id: 22, year: 2017 },
  ] } : { results: { bindings: [] } }));
  assert.equal(await find({ title: 'Filme 2049 (2017) - 4K HDR', tmdbId: '44' }), '');
  assert.equal(request.mock.calls[1].arguments[0], search + 'Filme%202049.json');
  assert.equal(await find({ title: 'Filme 2049 (2017) - 4K HDR' }), 'tt1555555');
});
