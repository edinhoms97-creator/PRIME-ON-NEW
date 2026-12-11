import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CATALOG_TTL, PlaylistCache, fresh } from '../web/js/core/cache.js';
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
  assert.deepEqual(catalog.featured.map(item => item.key), ['vod:7', 'series:7']);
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
