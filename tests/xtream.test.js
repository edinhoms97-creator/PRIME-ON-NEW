import { test } from 'node:test';
import assert from 'node:assert/strict';
import { XtreamClient, guideWindow, nowPlaying } from '../web/js/api/xtream.js';

const session = { url: ' painel.test:8443/prefixo/player_api.php?x=ignorado ', username: 'A B/é', password: '#?+/&' };
const make = extra => new XtreamClient({ ...session, ...extra });

test('host, subpasta, porta, query e segmentos de stream codificados', () => {
  const client = make();
  const api = new URL(client.buildUrl('get_series_info', { series_id: '15' }));
  assert.equal(client.base, 'https://painel.test:8443/prefixo');
  assert.equal(api.pathname, '/prefixo/player_api.php');
  assert.deepEqual(Object.fromEntries(api.searchParams), {
    username: session.username, password: session.password, action: 'get_series_info', series_id: '15',
  });
  for (const [kind, path, ext] of [['live', 'live', 'm3u8'], ['vod', 'movie', 'mp4'], ['episode', 'series', 'mkv']]) {
    assert.equal(client.streamUrl(kind, { id: '9', ext: kind === 'episode' ? 'mkv' : '' }),
      `${client.base}/${path}/A%20B%2F%C3%A9/%23%3F%2B%2F%26/9.${ext}`);
  }
  assert.equal(make({ url: 'http://tv.test:8080/' }).base, 'http://tv.test:8080');
  for (const url of ['', 'ftp://test', 'file:///etc', 'bad host', 'https://user:test@tv.test', '//tv.test']) {
    assert.throws(() => make({ url }), { code: 'url' });
  }
  assert.throws(() => client.streamUrl('vod', { id: '../x' }), { code: 'stream' });
});

test('não expõe resposta, URL ou credenciais em erros de rede, autenticação ou JSON', async t => {
  const api = make();
  const marker = 'privado';
  const fetch = t.mock.method(globalThis, 'fetch', () => Promise.reject(new TypeError(marker)));
  await assert.rejects(api.authenticate(), e => e.code === 'network' && !e.message.includes(marker));
  for (const [body, status, code] of [
    ['<html>privado</html>', 200, 'parse'], [' ', 200, 'empty'], ['null', 200, 'empty'],
    ['{}', 200, 'parse'], ['{}', 401, 'auth'], ['{}', 500, 'http'], ['{}', 504, 'timeout'],
    [{ user_info: { auth: '0', message: marker } }, 200, 'auth'],
    [{ user_info: { auth: true, status: 'Disabled' } }, 200, 'auth'],
    [{ user_info: { auth: 1, exp_date: 1000 } }, 200, 'auth'],
  ]) {
    fetch.mock.mockImplementation(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));
    await assert.rejects(api.authenticate(), e => e.code === code && !e.message.includes(marker));
  }
});

test('timeout inclui o consumo do corpo e solta o controller', async t => {
  const api = make({ timeout: 10 });
  t.mock.method(globalThis, 'fetch', async (_, { signal }) => ({
    ok: true, status: 200,
    text: () => new Promise((_, reject) => signal.addEventListener('abort', reject)),
  }));
  await assert.rejects(api.authenticate(), { code: 'timeout' });
  assert.equal(api.active.size, 0);
});

test('o APK usa rota local assíncrona; não trata a sessão como parte do catálogo', async t => {
  const api = make();
  globalThis.PrimeNative = { apiVersion: () => 2 };
  t.after(() => { delete globalThis.PrimeNative; });
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({
    user_info: { auth: '1', status: 'Active', password: session.password, allowed_output_formats: ['ts'] },
  }));
  const user = await api.authenticate();
  const [url, opts] = fetch.mock.calls[0].arguments;
  assert.equal(url, '/xtream-api');
  assert.equal(opts.headers['X-Prime-Endpoint'], api.buildUrl());
  assert.equal(user.liveExt, 'ts');
  assert.equal(user.password, undefined);
});

test('EPG UTF-8 e texto comum, horário do painel e progresso usando o programa atual', async t => {
  const api = make();
  const start = Date.UTC(2026, 11, 11, 18);
  api.offset = -3 * 3600000;
  t.mock.method(api, 'request', async () => ({ epg_listings: [
    { title: Buffer.from('Notícias à tarde').toString('base64'), description: 'Sem legenda', start_timestamp: start / 1000, stop_timestamp: start / 1000 + 1800 },
    { title: 'Esporte ao vivo', start: '2026-12-11 15:30:00', end: '2026-12-11 16:00:00' },
  ] }));
  const rows = await api.epg(123);
  const current = nowPlaying(rows, start + 900000);
  assert.equal(current.title, 'Notícias à tarde');
  assert.equal(current.desc, 'Sem legenda');
  assert.equal(current.progress, 0.5);
  assert.equal(nowPlaying(rows, start + 1800000).title, 'Esporte ao vivo');
  assert.equal(nowPlaying(rows, start + 3600000), null);
});

test('séries agrupadas ou planas, especiais T0, extensões por episódio e fichas de filmes', async t => {
  const api = make();
  const fetch = t.mock.method(api, 'request', async () => ({
    info: { name: 'Série', releaseDate: '2025-03-10', backdrop_path: '/fundo.jpg' },
    seasons: { a: { season_number: '1' } }, episodes: {
      2: [{ id: '4', episode_num: 3, container_extension: 'mkv' }, { id: '3', episode_num: 1 }],
      0: [{ id: '1', season: 0, episode_num: 2 }], 1: [null, { id: 2, episode_num: 1 }],
    },
  }));
  const result = await api.seriesInfo('11');
  assert.equal(result.backdrop, 'https://painel.test:8443/fundo.jpg');
  assert.deepEqual(result.seasons, [0, 1, 2]);
  assert.deepEqual(result.episodes.map(e => e.id), ['1', '2', '3', '4']);
  assert.equal(result.episodes[3].ext, 'mkv');
  fetch.mock.mockImplementation(async () => ({ episodes: [{ id: 6, season: 3, episode_num: 2 }] }));
  assert.deepEqual((await api.seriesInfo('12')).seasons, [3]);
  fetch.mock.mockImplementation(async () => ({ info: { plot: 'Resumo', backdrop_path: ['https://img.test/bg'] }, movie_data: { container_extension: 'avi', stream_id: 28 } }));
  const movie = await api.vodInfo(1);
  assert.deepEqual(movie, { plot: 'Resumo', backdrop: 'https://img.test/bg', ext: 'avi', streamId: '28' });
  assert.equal(api.image('javascript:alert(1)'), '');
  assert.equal(api.image('https://img.test/?password=hidden'), '');
});

test('janela móvel da programação trata horários incompletos, repetidos e o corte exato de três dias', () => {
  const now = Date.UTC(2026, 11, 11, 18);
  const limit = now + 72 * 3600000;
  const rows = [
    null, {}, { title: 'Só o título' },
    { title: 'Fora', start: limit, end: limit + 3600000 },
    { title: 'Último', start: limit - 1000 },
    { title: 'Anterior', start: now - 1000, end: now },
    { title: 'Agora', start: now }, { title: 'Agora', start: now, desc: 'Resumo' },
    { title: 'Inválido', start: now + 3000, end: now + 2000 },
    { title: 'Próximo', start: now + 1000, end: now + 3000 },
  ];
  const guide = guideWindow(rows, now);
  assert.deepEqual(guide.map(e => e.title), ['Agora', 'Próximo', 'Último']);
  assert.equal(nowPlaying(guide, now).desc, 'Resumo');
  assert.equal(nowPlaying(guideWindow(guide, now + 1000), now + 1000).title, 'Próximo');
  assert.deepEqual(guideWindow([{ title: 'Resumo' }], now), [{ title: 'Resumo' }]);
});

test('aceita backdrop e fanart do painel, inclusive arrays em texto, sem links inválidos ou com login', () => {
  const client = make();
  const metadata = client.metadata({
    backdrop_path: JSON.stringify(['javascript:alert(1)', 'https://img.test/1.jpg', 'https://img.test/1.jpg']),
    fanart: ['https://img.test/?password=teste', '/alternativa.jpg'],
  });
  assert.equal(metadata.backdrop, 'https://img.test/1.jpg');
  assert.deepEqual(metadata.altBackdrops, ['https://painel.test:8443/alternativa.jpg']);
  assert.equal(client.metadata({ backdrop_path: [], fanart: '/fundo.jpg' }).backdrop, 'https://painel.test:8443/fundo.jpg');
});

test('Hero tem as artes alternativas da ficha e de movie_data sem mudar o pôster do catálogo', async t => {
  const client = make();
  t.mock.method(client, 'request', async () => ({
    movie_data: { stream_id: 3, backdrop_path: ['/cena.jpg'], stream_icon: '/mini.jpg' },
    info: {
      cover_big: '/capa.jpg', movie_image: '/horizontal.jpg', backdrop_path: ['/capa.jpg'],
      landscape: 'https://img.test/?password=teste', stream_icon: 'javascript:alert(1)',
    },
  }));
  const film = await client.vodInfo(3);
  assert.equal(film.poster, client.image('/capa.jpg'));
  assert.equal(film.backdrop, client.image('/capa.jpg'));
  // Manter separadas as imagens ambíguas: só concorrem depois dos fundos
  // explícitos e ainda precisam ser validadas pelas dimensões.
  assert.deepEqual(film.altBackdrops, [client.image('/cena.jpg')]);
  assert.deepEqual(film.otherImages, ['/horizontal.jpg', '/mini.jpg'].map(x => client.image(x)));
});

test('EPG aceita listas diretas e aninhadas, Base64, relógio IANA e datas absolutas', async t => {
  const api = make();
  const result = t.mock.method(api, 'request', async () => ({
    user_info: { auth: 1 }, server_info: { timezone: 'America/Sao_Paulo' },
  }));
  await api.authenticate();
  assert.equal(api.offset, -10800000);
  const first = { title: Buffer.from('Notícias e ação').toString('base64'), desc: 'Manhã no estado',
    start: '2026-12-11 09:00:00', stop: '2026-12-11T13:00:00Z' };
  const second = { name: 'Jornal', start_time: '1796994000', stop_time: '20261211110000 -0300' };
  for (const response of [[first, second], { data: { epg: { '2026-12-11': [first, second] } } },
    { epg_listings: { 58: first, 42: second }, info: { title: 'Não é um programa' } }]) {
    result.mock.mockImplementation(async () => response);
    const rows = await api.epg('9');
    assert.deepEqual(rows, [
      { title: 'Notícias e ação', desc: 'Manhã no estado', start: Date.UTC(2026, 11, 11, 12), end: Date.UTC(2026, 11, 11, 13) },
      { title: 'Jornal', desc: '', start: Date.UTC(2026, 11, 11, 13), end: Date.UTC(2026, 11, 11, 14) },
    ]);
  }
});

test('XMLTV na ponte Android: fuso explícito, UTF-8, CDATA, entidades e filtro de canal e data', async t => {
  const api = make();
  globalThis.PrimeNative = { apiVersion: () => 2 };
  t.after(() => { delete globalThis.PrimeNative; });
  const now = Date.UTC(2026, 11, 11, 12);
  t.mock.method(Date, 'now', () => now);
  const xml = `<?xml version="1.0" encoding="utf-8"?><tv>
    <programme channel="HD.br" start="20261211083000 -0300" stop="20261211093000 -0300">
      <title>Ação &amp; Informação</title><desc><![CDATA[O noticiário.]]></desc></programme>
    <programme channel="outro" start="20261211123000 +0000"><title>Outro canal</title></programme>
    <programme channel="HD.br" start="20261214120000 +0000"><title>Fora da janela</title></programme>
    <programme channel="HD.br" start="20261211110000 +0000" stop="20261211120000 +0000"><title>Passou</title></programme>
  </tv>`;
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(new ReadableStream({
    start(c) {
      const bytes = new TextEncoder().encode(xml);
      for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.subarray(i, i + 7));
      c.close();
    },
  })));
  const index = await api.xmltv(new Set(['hd.br']));
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, '/xtream-api');
  const endpoint = new URL(options.headers['X-Prime-Endpoint']);
  assert.equal(endpoint.pathname, '/prefixo/xmltv.php');
  assert.equal(endpoint.searchParams.get('username'), session.username);
  assert.equal(index.size, 1);
  assert.deepEqual(index.get('hd.br'), [{
    title: 'Ação & Informação', desc: 'O noticiário.', start: now - 1800000, end: now + 1800000,
  }]);
});

test('wallpapers da lista e da ficha, IDs públicos e nomes originais de painéis diferentes', async t => {
  const client = make();
  const item = client.metadata({
    name: 'Filme [LEG]', o_name: 'Nome original', cover: '/capa.jpg',
    wallpaper: '[{"url":"/fundo.jpg"}]', wallpaper_path: { 0: '/fundo.jpg', 1: '/fundo2.jpg' },
    images: { backdrops: [{ file_path: '/fundo3.jpg' }] }, imdb_url: 'https://www.imdb.com/title/tt1234567/?ref=a',
    tmdb_url: 'https://www.themoviedb.org/movie/123-um-filme?language=pt-BR',
  });
  assert.equal(item.title, 'Filme [LEG]');
  assert.equal(item.originalTitle, 'Nome original');
  assert.equal(item.poster, client.image('/capa.jpg'));
  assert.equal(item.backdrop, client.image('/fundo.jpg'));
  assert.deepEqual(item.altBackdrops, ['/fundo2.jpg', '/fundo3.jpg'].map(url => client.image(url)));
  assert.equal(item.imdbId, 'tt1234567');
  assert.equal(item.tmdbId, '123');
  assert.equal(client.metadata({ imdb_id: 123456 }).imdbId, 'tt0123456');
  assert.deepEqual(client.metadata({ tmdb_id: '0', imdb_id: 'tt0000000', imdb: 'https://panel.test/tt7654321' }), {});
  const request = t.mock.method(client, 'request', async () => ({
    movie_data: { stream_id: 12, tmdb_id: 745, background_url: '/cena2.jpg' },
    info: { backdrop_path: '/cena1.jpg', original_title: 'Um título', imdb_id: 'tt1000100' },
    wallpaper_url: '/cena3.jpg',
  }));
  const details = await client.vodInfo(12);
  assert.equal(details.tmdbId, '745');
  assert.equal(details.imdbId, 'tt1000100');
  assert.equal(details.originalTitle, 'Um título');
  assert.deepEqual([details.backdrop, ...details.altBackdrops], [1, 2, 3].map(n => client.image(`/cena${n}.jpg`)));
  request.mock.mockImplementation(async () => [{ stream_id: 12, tmdb: '1234', imdb: 'tt7654321', movie_image: '/capa.jpg' }]);
  const [movie] = await client.vodStreams();
  assert.equal(movie.tmdbId, '1234');
  assert.equal(movie.imdbId, 'tt7654321');
  assert.equal(movie.backdrop, undefined);
  assert.equal(movie.altBackdrops, undefined);
});

test('logos de canal: preserva a original e só aceita alternativas de imagem válidas', async t => {
  const client = make();
  t.mock.method(client, 'request', async () => [
    { stream_id: '1', stream_icon: '/original.png', tvg_logo: ['/original.png', { url: '/alternativa.png' }] },
    { stream_id: '2', stream_icon: '0', logo: JSON.stringify({ src: '/canal.png' }) },
    { stream_id: '3', stream_icon: 'javascript:void(0)', logo: '/privada.jpg?a=1&amp;password=x' },
  ]);
  const [first, second, none] = await client.liveStreams();
  assert.equal(first.logo, client.image('/original.png'));
  assert.deepEqual(first.otherImages, [client.image('/alternativa.png')]);
  assert.equal(second.logo, client.image('/canal.png'));
  assert.equal(none.logo, '');
  assert.equal(none.otherImages, undefined);
});

test('ficha em texto e movie_data em lista: preserva a ordem das fontes e não usa artes autenticadas', async t => {
  const client = make();
  t.mock.method(client, 'request', async () => ({
    info: JSON.stringify({
      name: 'Chick Flick [Lançamento]', imdb_link: 'https://www.imdb.com/title/tt1234567/',
      cover_big: '/capa.jpg', movie_image: '/panorâmica.jpg',
      backdropPath: JSON.stringify([{ path: '/cena.jpg' }, { image: '/outra.jpg' }]),
      fanart: 'https://cdn.test/a.jpg?a=1&amp;password=invalida',
    }),
    movie_data: [{ backdrop_url: '/base.jpg', cover_big: '/capa.jpg', container_extension: 'mkv' }],
    images: { background: { url: 'https://cdn.test/bg.jpg?a=1&amp;b=2' } },
    stream_icon: 'https://user@panel.test/image.jpg',
  }));
  const film = await client.vodInfo('1');
  assert.equal(film.title, 'Chick Flick [Lançamento]');
  assert.equal(film.ext, 'mkv');
  assert.equal(film.imdbId, 'tt1234567');
  assert.deepEqual([film.backdrop, ...film.altBackdrops],
    ['/cena.jpg', '/outra.jpg', '/base.jpg', 'https://cdn.test/bg.jpg?a=1&b=2'].map(src => client.image(src)));
  assert.equal(film.poster, client.image('/capa.jpg'));
  assert.deepEqual(film.otherImages, [client.image('/panorâmica.jpg')]);
});

test('fichas de filme planas e com índice numérico não perdem a imagem e o identificador público', async t => {
  const client = make();
  const row = { original_title: 'Chick Flick', backdrop_path: ['/cinema.jpg'], kinopoisk_url: 'https://www.themoviedb.org/movie/123-abc' };
  const request = t.mock.method(client, 'request');
  for (const shape of [row, [row], { info: { 0: row } }, { movie_data: JSON.stringify(row) }]) {
    request.mock.mockImplementation(async () => shape);
    const film = await client.vodInfo('3');
    assert.equal(film.backdrop, client.image('/cinema.jpg'));
    assert.equal(film.originalTitle, row.original_title);
    assert.equal(film.tmdbId, '123');
  }
  for (const kinopoisk_url of ['123', 'https://outro.test/movie/123', 'https://www.themoviedb.org/tv/123']) {
    assert.equal(client.metadata({ kinopoisk_url }).tmdbId, undefined);
  }
});
