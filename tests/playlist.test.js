import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CATALOG_TTL, DAY, PlaylistCache, fresh } from '../web/js/core/cache.js';
import { XtreamProvider, loadCatalog, getProvider, refreshCatalog, endSession, needsRefresh, countsFor, listFor } from '../web/js/api/provider.js';
import { store } from '../web/js/core/store.js';

const account = name => ({ url: 'https://painel.test', username: name, password: 'dado-sintético' });
const responses = () => ({
  login: { user_info: { auth: 1, password: 'não deve ser salvo' } },
  get_live_categories: [{ category_id: 12, category_name: 'TV' }],
  get_live_streams: [{ stream_id: 7, name: 'Canal', category_id: '12', direct_source: 'não deve ser salvo' }],
  get_vod_categories: [{ category_id: 4, category_name: 'Drama' }],
  get_vod_streams: [{ stream_id: 7, category_ids: [4, 6], name: 'Filme', container_extension: 'mkv' }],
  get_vod_info: { info: { description: 'História' } },
  get_series_categories: [],
  get_series: [{ series_id: 7, name: 'Série' }],
  get_series_info: { episodes: { 1: [{ id: 25, episode_num: 1 }] } },
  get_short_epg: { epg_listings: [{ title: 'Notícias' }] },
});

function panel(t) {
  const data = responses();
  const calls = [];
  t.mock.method(globalThis, 'fetch', async url => {
    const action = new URL(url).searchParams.get('action') || 'login';
    calls.push(action);
    if (data[action] === undefined) throw new TypeError('CORS');
    return Response.json(data[action]);
  });
  return { data, calls };
}

test('catalogar sem rajada de EPG, distinguir os tipos de id igual e reabrir offline sem nova requisição', async t => {
  const { calls, data } = panel(t);
  const session = account('cache');
  const first = new XtreamProvider(session);
  const catalog = await first.load();
  assert.deepEqual(catalog.featured.map(item => item.key), ['vod:7']);
  assert.deepEqual(catalog.trending.vod.map(item => item.key), ['vod:7']);
  assert.deepEqual(catalog.trending.series.map(item => item.key), ['series:7']);
  assert.equal(calls.length, 7);
  const details = await Promise.all([first.detail('vod', '7'), first.detail('vod', '7')]);
  assert.equal(calls.length, 8);
  assert.equal(details[1].ext, 'mkv');
  await first.detail('series', '7');
  await first.epg('7');
  const snapshot = await first.cache.read('catalog');
  assert.ok(snapshot.time > 0);
  assert.doesNotMatch(JSON.stringify(snapshot), /não deve ser salvo|dado-sintético/);
  for (const action in data) delete data[action];
  const count = calls.length;
  const second = new XtreamProvider(session);
  assert.equal((await second.load({ restore: true })).updatedAt, catalog.updatedAt);
  assert.equal((await second.detail('vod', '7')).plot, 'História');
  assert.equal((await second.detail('series', '7')).episodes[0].id, '25');
  assert.equal((await second.epg('7'))[0].title, 'Notícias');
  assert.equal(calls.length, count);
  assert.equal(await new PlaylistCache(account('outra')).read('catalog'), null);
  // Mesmo usuário, nova tentativa de login não pode ignorar senha inválida.
  data.login = { user_info: { auth: 0 } };
  await assert.rejects(new XtreamProvider(session).load(), { code: 'auth' });
});

test('atualizar sob demanda sem destruir o último catálogo em falhas totais ou parciais', async t => {
  const { data, calls } = panel(t);
  await loadCatalog(account('refresh'));
  const before = store.catalog;
  const provider = getProvider();
  assert.equal(countsFor('vod').get('6'), 1);
  assert.equal(listFor('vod', '4')[0].id, '7');
  assert.equal(needsRefresh(), false);
  assert.equal(CATALOG_TTL, 72 * 3600000);
  assert.equal(needsRefresh(before.updatedAt + CATALOG_TTL - 1), false);
  assert.equal(needsRefresh(before.updatedAt + CATALOG_TTL), true);
  assert.equal(fresh(before.updatedAt + 1, CATALOG_TTL, before.updatedAt), false);
  delete data.login;
  await refreshCatalog();
  assert.equal(store.catalog, before);
  data.login = responses().login;
  data.get_vod_streams = [];
  data.get_series = [];
  data.get_live_streams = [];
  await refreshCatalog();
  assert.equal(store.catalog, before);
  data.get_live_streams = [{ stream_id: 8, name: 'Novo' }];
  delete data.get_vod_streams;
  const count = calls.length;
  await Promise.all([refreshCatalog(), refreshCatalog()]);
  assert.equal(calls.length, count + 7);
  assert.equal(store.catalog.partial, true);
  assert.equal(store.catalog.live.items[0].name, 'Novo');
  assert.equal(store.catalog.vod.items[0].title, 'Filme');
  assert.equal(store.catalog.series.items[0].title, 'Série');
  await endSession();
  assert.equal(store.catalog, null);
  assert.equal(await provider.cache.read('catalog'), null);
});

test('playlist só com TV tem destaque; cota de cache não impede navegação', async t => {
  const { data } = panel(t);
  data.get_series = data.get_vod_streams = [];
  const provider = new XtreamProvider(account('live'));
  t.mock.method(provider.cache, 'write', async () => false);
  const catalog = await provider.load();
  assert.equal(provider.cacheSaved, false);
  assert.equal(catalog.featured[0].key, 'live:7');
});

test('cache vencido abre de imediato, mas revogação explícita de acesso encerra a sessão', async t => {
  const { data, calls } = panel(t);
  const session = account('expired');
  const first = new XtreamProvider(session);
  const catalog = await first.load();
  catalog.updatedAt -= CATALOG_TTL + 1;
  await first.cache.write('catalog', catalog, catalog.updatedAt);
  await loadCatalog(session, { restore: true });
  assert.equal(calls.length, 7);
  assert.equal(needsRefresh(), true);
  data.login = { user_info: { auth: 0 } };
  await refreshCatalog();
  assert.equal(store.session, null);
  assert.equal(store.catalog, null);
});

test('Hero usa até 12 filmes da pasta Lançamentos, inclusive em categoria secundária e cache antigo', async t => {
  const { data, calls } = panel(t);
  const session = account('lancamentos');
  data.get_vod_categories.push({ category_id: 77, category_name: '🎬 Filmes • LANÇAMENTOS 4K' });
  data.get_vod_streams = Array.from({ length: 15 }, (_, i) => ({
    stream_id: 100 + i, name: `Lançamento ${i}`, added: Date.now() - (160 - i) * DAY,
    category_id: i === 14 ? 4 : 77, category_ids: i === 14 ? [4, 77] : [],
  }));
  data.get_vod_streams.push({ stream_id: 3, category_id: 4, name: 'Outra pasta', rating: 10, added: Date.now() - DAY });
  const first = new XtreamProvider(session);
  const catalog = await first.load();
  const expected = Array.from({ length: 12 }, (_, i) => `vod:${114 - i}`);
  assert.deepEqual(catalog.featured.map(item => item.key), expected);
  assert.equal(catalog.trending.vod[0].key, 'vod:3');
  assert.equal(catalog.featured[0].launch, false); // Novos & Recentes continua usando 120 dias.
  const old = [catalog.trending.series[0], catalog.trending.vod[0]];
  await first.cache.write('catalog', { ...catalog, featured: old, trending: old });
  const restored = await new XtreamProvider(session).load({ restore: true });
  assert.deepEqual(restored.featured.map(item => item.key), expected);
  assert.equal(restored.trending.series[0].key, 'series:7');
  assert.equal(calls.length, 7);
  data.get_vod_streams = data.get_vod_streams.slice(-3);
  assert.deepEqual((await first.refresh()).featured.map(item => item.key), ['vod:114', 'vod:113']);
});

test('somente os detalhes pedem o guia completo; combina o resumo e limita também os dados salvos a 72 h', async t => {
  const { data, calls } = panel(t);
  const provider = new XtreamProvider(account('guia'));
  const now = Date.now();
  const program = (title, start, end) => ({ title, start_timestamp: start, end_timestamp: end });
  const next = program('Esporte', now + 60000, now + 3600000);
  data.get_short_epg.epg_listings = [program('Jornal', now - 60000, next.start_timestamp), next];
  data.get_simple_data_table = { epg_listings: [
    program('Fora do limite', now + 3 * DAY + 60000, now + 4 * DAY),
    program('Filme', now + 2 * DAY, now + 2 * DAY + 3600000),
    { ...next, description: 'Campeonato' }, program('Anterior', now - DAY, now - 60000),
  ] };
  await provider.load();
  const titles = list => list.map(e => e.title);
  assert.deepEqual(titles(await provider.epg('7')), ['Jornal', 'Esporte']);
  assert.equal(calls.includes('get_simple_data_table'), false);
  const guide = await provider.epg('7', true);
  assert.deepEqual(titles(guide), ['Jornal', 'Esporte', 'Filme']);
  assert.equal(guide[1].desc, 'Campeonato');
  assert.deepEqual(titles((await provider.cache.read('guide:7')).data), ['Esporte', 'Filme']);
  assert.deepEqual(await provider.epg('7', true), guide);
  assert.equal(calls.filter(a => a === 'get_simple_data_table').length, 1);
  assert.equal(calls.filter(a => a === 'get_short_epg').length, 1);
  delete data.get_simple_data_table;
  assert.deepEqual(titles(await provider.epg('8', true)), ['Jornal', 'Esporte']);
  delete data.get_short_epg;
  assert.deepEqual(await provider.epg('9', true), []);
});

test('sem tabela completa, amplia o resumo; XMLTV sob demanda é compartilhado entre canais vinculados', async t => {
  const { data } = panel(t);
  data.get_live_streams = [7, 8, 9].map(id => ({ stream_id: id, name: 'Canal ' + id, epg_channel_id: `TV${id}.br` }));
  const provider = new XtreamProvider(account('xmltv'));
  await provider.load();
  const now = Date.now();
  const line = { title: 'Resumo', start: now - 60000, end: now + 60000 };
  t.mock.method(provider.client, 'epg', async (id, full, limit) => {
    if (full) throw new Error();
    if (id !== '7') return [];
    return limit > 6 ? [line, { title: 'Próximo', start: line.end, end: now + 600000 }] : [line];
  });
  const xml = t.mock.method(provider.client, 'xmltv', async () => new Map([
    ['tv8.br', [{ ...line, title: 'Canal oito' }]], ['tv9.br', [{ ...line, title: 'Canal nove' }]],
  ]));
  const titles = rows => rows.map(e => e.title);
  assert.deepEqual(titles(await provider.epg('7', true)), ['Resumo', 'Próximo']);
  assert.deepEqual(await provider.epg('9'), []);
  assert.equal(xml.mock.callCount(), 0);
  const guides = await Promise.all(['8', '9', '8'].map(id => provider.epg(id, true)));
  assert.deepEqual(guides.map(titles), [['Canal oito'], ['Canal nove'], ['Canal oito']]);
  assert.equal(xml.mock.callCount(), 1);
});

test('Usuários guarda somente entradas aceitas, inclusive a sessão antiga, e não perde acessos ao sair', async t => {
  const { data } = panel(t);
  const { savedUsers, forgetUser } = await import('../web/js/core/accounts.js');
  const users = () => savedUsers().then(list => list.filter(item => item.username.startsWith('conta-')));
  const a = account('conta-a');
  const b = account('conta-b');
  data.login.user_info.auth = 0;
  await assert.rejects(loadCatalog(a), { code: 'auth' });
  assert.deepEqual(await users(), []);
  data.login = responses().login;
  await new XtreamProvider(a).load(); // 1.1.2: sessão e catálogo, ainda sem registro de Usuários
  await loadCatalog(a, { restore: true });
  await endSession();
  assert.deepEqual(await users(), [a]);
  await loadCatalog(b);
  await endSession();
  await loadCatalog({ demo: true });
  await endSession();
  assert.deepEqual(await users(), [b, a]);
  const updated = { ...a, password: 'novo-dado-de-teste' };
  await loadCatalog(updated);
  await endSession();
  assert.deepEqual(await users(), [updated, b]);
  const raw = await new Promise(resolve => {
    const request = indexedDB.open('primeon.accounts');
    request.onsuccess = () => {
      const read = request.result.transaction('vault').objectStore('vault').get('users');
      read.onsuccess = () => { request.result.close(); resolve(read.result); };
    };
  });
  assert.equal(raw.key.extractable, false);
  assert.equal(raw.key.algorithm.name, 'AES-GCM');
  assert.doesNotMatch(JSON.stringify(raw), /novo-dado-de-teste|dado-sintético|conta-a/);
  await forgetUser(updated);
  assert.deepEqual(await users(), [b]);
  await forgetUser(b);
  assert.deepEqual(await users(), []);
});

test('a atualização só renova a ficha legada consultada e não perde a anterior em falha', async t => {
  const { data, calls } = panel(t);
  const session = account('artes');
  const first = new XtreamProvider(session);
  await first.load();
  await first.cache.write('vod:7', { plot: 'Ficha da 1.1.4', poster: '/poster.jpg' });
  const next = new XtreamProvider(session);
  await next.load({ restore: true });
  delete data.get_vod_info;
  assert.equal((await next.detail('vod', '7')).plot, 'Ficha da 1.1.4');
  data.get_vod_info = { info: { imdb_id: 'tt1701001', plot: 'Ficha renovada' } };
  const movie = { kind: 'vod', ...await next.detail('vod', '7') };
  assert.equal(movie.plot, 'Ficha renovada');
  assert.equal(await next.wallpaper(movie, new AbortController().signal), 'https://images.metahub.space/background/medium/tt1701001/img');
  assert.equal((await next.detail('vod', '7')).imdbId, movie.imdbId);
  assert.deepEqual(calls.slice(7), ['get_vod_info', 'get_vod_info']);
});

test('a busca externa isola a conta, não retransmite nomes privados nem memoriza falha da rede', async t => {
  const { calls } = panel(t);
  const session = account('acesso-privado');
  const provider = new XtreamProvider(session);
  await provider.load();
  const lookup = movie => provider.wallpaper({ kind: 'vod', id: '7', ...movie }, new AbortController().signal);
  assert.equal(await lookup({ title: session.username, originalTitle: `Item ${session.password}` }), '');
  assert.equal(await lookup({ title: 'painel.test' }), '');
  assert.equal(await lookup({ listTitle: `${session.username.toUpperCase()} [Lançamento]`,
    originalTitle: `HD | ${session.password.toUpperCase()}`, title: 'painel.test [4K]' }), '');
  assert.equal(await lookup({ title: 'Canal', kind: 'live' }), '');
  assert.equal(calls.length, 7);
  const short = new XtreamProvider(account('AB'));
  await short.load();
  const response = t.mock.method(globalThis, 'fetch', async () => { throw new Error('sem rede'); });
  assert.equal(await short.wallpaper({ id: '7', kind: 'vod', title: 'AB - 2023 [LANÇAMENTO]' }, new AbortController().signal), '');
  assert.equal(response.mock.callCount(), 0);
  const movie = { title: 'Luzes', year: '2025' };
  await assert.rejects(lookup(movie));
  response.mock.mockImplementation(async () => Response.json({ metas: [{ name: 'Luzes', year: 2025, id: 'tt1000123' }] }));
  assert.equal(await lookup(movie), 'https://images.metahub.space/background/medium/tt1000123/img');
  assert.equal(await lookup(movie), 'https://images.metahub.space/background/medium/tt1000123/img');
  assert.equal(response.mock.callCount(), 2);
});

test('correção da 1.1.5: renova apenas a ficha acessada e reaproveita a busca sem etiquetas por filme e ano', async t => {
  const { data, calls } = panel(t);
  const session = account('cache-wallpapers');
  const previous = new XtreamProvider(session);
  await previous.load();
  await previous.cache.write('vod:7', { plot: 'Anterior', poster: 'https://img.test/capa.jpg' }, Date.now(), 'wallpaper-1');
  data.get_vod_info.info = { plot: 'Atual', name: 'Chick Flick [LANÇAMENTO]', year: 2023,
    cover_big: 'https://img.test/capa.jpg', movie_image: 'https://img.test/cena.jpg' };
  const provider = new XtreamProvider(session);
  await provider.load({ restore: true });
  const info = await provider.detail('vod', '7');
  assert.deepEqual(info.otherImages, ['https://img.test/cena.jpg']);
  assert.equal((await provider.detail('vod', '7')).plot, 'Atual');
  assert.deepEqual(calls.slice(7), ['get_vod_info']);
  const search = t.mock.method(globalThis, 'fetch', async () => Response.json({ metas: [
    { name: 'Chick Flick', id: 'tt1234507', year: 2023 }, { name: 'Chick Flick', id: 'tt1234508', year: 1990 },
  ] }));
  const lookup = changes => provider.wallpaper({ ...info, kind: 'vod', ...changes }, new AbortController().signal);
  const src = await lookup({});
  assert.match(src, /tt1234507/);
  assert.equal(await lookup({ title: 'Chick Flick [HD] - Dublado' }), src);
  assert.equal(search.mock.callCount(), 1);
  assert.match(await lookup({ year: '1990' }), /tt1234508/);
  assert.equal(search.mock.callCount(), 2);
  await lookup({ id: '8' });
  assert.equal(search.mock.callCount(), 3);
});

test('Hero: o mesmo stream_id em outra playlist não herda uma ficha antiga nem uma resposta em trânsito', async t => {
  const { data } = panel(t);
  const provider = new XtreamProvider(account('catalogos'));
  await provider.load();
  const requested = Promise.withResolvers();
  const old = Promise.withResolvers();
  const query = t.mock.method(provider.client, 'vodInfo', async () => {
    requested.resolve();
    return old.promise;
  });
  const before = provider.detail('vod', '7');
  await requested.promise;
  data.get_vod_streams[0].name = 'Segundo filme [4K]';
  await provider.refresh();
  query.mock.mockImplementation(async () => ({ backdrop: 'nova.jpg' }));
  try { assert.equal((await provider.detail('vod', '7')).backdrop, 'nova.jpg'); }
  finally { old.resolve({ backdrop: 'antiga.jpg' }); }
  await before;
  assert.equal((await provider.detail('vod', '7')).backdrop, 'nova.jpg');
  assert.equal(query.mock.callCount(), 2);
  query.mock.mockImplementation(async () => { throw new Error('sem ficha'); });
  data.get_vod_streams[0].name = 'Segundo filme [Lançamento]';
  await provider.refresh();
  assert.equal((await provider.detail('vod', '7')).backdrop, 'nova.jpg'); // mesmo título, outra etiqueta
  data.get_vod_streams[0].name = 'Terceiro filme';
  await provider.refresh();
  await assert.rejects(provider.detail('vod', '7'), /sem ficha/);
});
