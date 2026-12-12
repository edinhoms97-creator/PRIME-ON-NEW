import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolve, sep } from 'node:path';
import { readFileSync } from 'node:fs';

const origin = 'https://app.test';
const root = resolve('build/assets/www');
const errors = new WeakMap();

test.beforeEach(async ({ page }) => {
  const log = [];
  errors.set(page, log);
  page.on('pageerror', error => log.push(error.message));
  // Todo o frontend e o provedor são locais ao teste. Nunca sair para a Internet.
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    // A consulta nativa do wallpaper é uma rota virtual, não um arquivo do
    // bundle. Sem uma resposta simulada específica, o catálogo fica offline.
    if (url.origin !== origin || url.pathname === '/wallpaper-api') return route.abort();
    const path = resolve(root, '.' + url.pathname);
    if (!path.startsWith(root + sep)) return route.abort();
    await route.fulfill({ path });
  });
});

test.afterEach(async ({ page }) => { expect(errors.get(page)).toEqual([]); });

async function go(page, route) {
  await page.locator(`[data-nav="${route}"]`).click();
  await expect(page.locator(`[data-nav="${route}"]`)).toHaveClass(/is-active/);
}

async function leavePlayer(page) {
  if (await page.locator('.pmenu-layer').count()) return page.evaluate(() => window.primeBack());
  if (await page.locator('.player:not(.is-preview):not(.is-idle)').count()) {
    await page.evaluate(() => window.primeBack());
    await expect(page.locator('.player')).toHaveClass(/is-idle/);
  }
  await page.evaluate(() => window.primeBack());
}

function data() {
  return {
    login: { user_info: { auth: 1, status: 'Active' } },
    get_live_categories: [{ category_id: 1, category_name: 'Notícias' }],
    get_live_streams: Array.from({ length: 130 }, (_, n) => ({ stream_id: n + 12, num: n + 1, name: `Canal ${n + 1}`, category_id: 1 })),
    get_short_epg: { epg_listings: [{ title: 'Jornal do dia' }] },
    get_vod_categories: [{ category_id: 1, category_name: 'Filmes' }],
    get_vod_streams: [{ stream_id: 3, category_id: 1, name: 'O Filme', container_extension: 'webm' }],
    get_vod_info: { info: { plot: 'Uma sinopse completa.', releasedate: '2025-03-01', genre: 'Drama' } },
    get_series_categories: [{ category_id: 1, category_name: 'Séries' }],
    get_series: [{ series_id: 3, category_id: 1, name: 'A Série' }],
    get_series_info: {
      info: { plot: 'Outro resumo', backdrop_path: ['https://panel.test/inexistente.jpg'] },
      episodes: { 1: [{ id: '50', episode_num: 1 }], 2: [{ id: '51', episode_num: 1, container_extension: 'mkv' }] },
    },
  };
}

async function prepareLogin(page, catalog, native = false) {
  const calls = [];
  const endpoint = native ? `${origin}/xtream-api` : 'https://panel.test/player_api.php*';
  await page.route(endpoint, async route => {
    const req = route.request();
    const url = new URL(native ? req.headers()['x-prime-endpoint'] : req.url());
    const action = url.searchParams.get('action') || 'login';
    calls.push(action);
    const body = await catalog[action];
    if (!body) return route.abort();
    return route.fulfill({ json: body, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.goto(`${origin}/index.html`);
  await page.locator('.field input').nth(0).fill('panel.test');
  await page.locator('.field input').nth(1).fill('teste');
  await page.locator('.field input').nth(2).fill('simulado');
  return calls;
}

async function login(page, catalog, native = false) {
  const calls = await prepareLogin(page, catalog, native);
  await page.locator('.login-btn').click();
  // A Home também é navegável quando nenhum filme tem wallpaper.
  await expect(page.locator('[data-nav=home].is-active')).toBeVisible();
  return calls;
}

test('a arte de abertura aparece antes do JavaScript e só na inicialização', async ({ page }) => {
  const gate = Promise.withResolvers();
  await page.route('**/js/bundle.js', async route => {
    await gate.promise;
    return route.fallback();
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(`${origin}/index.html`, { waitUntil: 'commit' });
  const splash = page.locator('#splash');
  try {
    await expect(splash).toBeVisible();
    await expect(splash).toHaveJSProperty('naturalWidth', 1280);
    await expect(splash).toHaveJSProperty('naturalHeight', 720);
    await expect(splash).toHaveCSS('object-fit', 'cover');
    expect(await splash.boundingBox()).toEqual({ x: 0, y: 0, width: 1280, height: 720 });
    await expect(page.locator('.login-card')).toHaveCount(0);
  } finally {
    gate.resolve();
  }
  await expect(splash).toHaveCount(0);
  await expect(page.locator('.login-title')).toHaveText('XTREAM CODES');
  await expect(page.locator('.brand-logo, img[src*="prime-on-"]')).toHaveCount(0);
  await expect(page.locator('.field input').first()).toBeFocused();
  await page.locator('button.login-link').click();
  await expect(page.locator('.brand')).toHaveText('PRIME ON');
  await expect(page.locator('.brand img, img[src*="prime-on-"]')).toHaveCount(0);
  await go(page, 'tv');
  await page.getByRole('link', { name: 'PRIME ON' }).click();
  await expect(page.locator('.hero-title')).toBeVisible();
  await expect(splash).toHaveCount(0);
});

test('falha na imagem de abertura não impede a entrada', async ({ page }) => {
  await page.route('**/prime-on-splash.png', route => route.abort());
  await page.goto(`${origin}/index.html`);
  await expect(page.locator('#splash')).toHaveCount(0);
  await page.locator('button.login-link').click();
  await expect(page.locator('.hero-title')).toBeVisible();
});

test('preserva a grade da TV e a hierarquia do Hero em tamanhos distintos', async ({ page }) => {
  await page.goto(`${origin}/index.html?demo=1`);
  // Apenas três dos doze candidatos da demo têm wallpaper.
  await expect(page.locator('.hero-dots button')).toHaveCount(3);
  await expect(page.locator('.rail-section .section-title')).toHaveText(['Filmes em alta', 'Séries em alta', 'Canais']);
  for (const [width, height] of [[1376, 768], [800, 450], [640, 360], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('.hero-title')).toHaveText('O ÚLTIMO IMPÉRIO');
    const positions = await page.evaluate(() => {
      const bounds = selector => document.querySelector(selector).getBoundingClientRect();
      return [bounds('.header').bottom, bounds('.hero-title').top, bounds('.hero-actions').bottom, bounds('.hero-dots').top, bounds('.rail-section').top];
    });
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    const sizes = [];
    for (const selector of ['.tile-card', '.hist-card', 'tv', 'filmes', 'series', 'novos']) {
      if (selector[0] !== '.') await go(page, selector);
      const card = page.locator(selector[0] === '.' ? selector : '.grid > button').first();
      await expect(card).toBeAttached();
      const { width: w, height: h } = await card.boundingBox();
      expect(Math.abs(w / h - 187 / 218)).toBeLessThan(.003);
      sizes.push(w);
    }
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThan(2);
    await go(page, 'home');
  }
});

test('Ficha de filme e de série: capa 2:3, botões, metadados e episódios proporcionais', async ({ page }) => {
  for (const [kind, id] of [['vod', 101], ['series', 201]]) {
    await page.goto(`${origin}/index.html?demo=1#/detalhe/${kind}/${id}`);
    await expect(page.locator('.detail-actions .btn-primary')).toBeFocused();
    await expect(page.locator('.detail-poster img')).toHaveCSS('object-fit', 'contain');
    for (const [width, height] of [[1376, 768], [1280, 720], [838, 393], [640, 360], [390, 844]]) {
      await page.setViewportSize({ width, height });
      const layout = await page.evaluate(() => {
        const box = sel => document.querySelector(sel)?.getBoundingClientRect().toJSON();
        return {
          rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
          width: document.querySelector('.detail-scroll').scrollWidth,
          poster: box('.detail-poster'), info: box('.detail-info'), play: box('.detail-actions .btn-primary'),
          watch: box('.detail-actions .btn-ghost'), back: box('.detail-close'),
          meta: box('.detail-meta span'), next: box('.detail-meta span+span'),
          key: box('.tech-item span'), value: box('.tech-item span+span'),
          tab: box('.season-tabs button'), second: box('.season-tabs button+button'),
          ep: box('.ep'), below: box('.ep+.ep'), image: box('.ep-thumb'), text: box('.ep-main'),
        };
      });
      const { rem, poster, info, play, watch, back, meta, next, key, value, tab, second, ep, below, image, text } = layout;
      expect(layout.width).toBe(width);
      expect(poster.width).toBeCloseTo(width > 580 ? 13.5 * rem : .26 * width, 1);
      expect(poster.height).toBeCloseTo(poster.width * 1.5, 1);
      expect(info.left - poster.right).toBeCloseTo((width > 580 ? 2 : 1.1) * rem, 1);
      expect(next.left - meta.right).toBeCloseTo(.6 * rem, 1);
      expect(back.height).toBeCloseTo(2.25 * rem, 1);
      expect(play.height).toBeCloseTo(2.9 * rem, 1);
      expect(play.height).toBe(watch.height);
      expect(play.top).toBe(watch.top);
      expect(watch.left - play.right).toBeCloseTo(.65 * rem, 1);
      if (kind === 'vod') {
        expect(value.left - key.right).toBeCloseTo(.6 * rem, 1);
      } else {
        expect(tab.height).toBeCloseTo(1.85 * rem, 1);
        expect(second.left - tab.right).toBeCloseTo(.5 * rem, 1);
        expect(below.top - ep.bottom).toBeCloseTo(.5 * rem, 1);
        expect(image.width / image.height).toBeCloseTo(16 / 9, 2);
        expect(text.left - image.right).toBeCloseTo(rem, 1);
      }
    }
  }
});

test('Controle na ficha não pula abas de temporada, acompanha os episódios e preserva o foco ao voltar', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await page.goto(`${origin}/index.html?demo=1#/series`);
  const card = page.locator('.poster-card').first();
  await expect(card).toBeFocused();
  const press = key => page.keyboard.press(key);
  await press('Enter');
  const actions = page.locator('.detail-actions button');
  const tabs = page.locator('.season-tabs button');
  const episodes = page.locator('.ep');
  await expect(actions.first()).toBeFocused();
  await press('ArrowRight');
  await expect(actions.last()).toBeFocused();
  await press('Enter');
  await expect(actions.last()).toHaveText('Na Watch List');
  await press('ArrowDown');
  await expect(tabs.first()).toBeFocused();
  await press('ArrowRight');
  await expect(tabs.last()).toBeFocused();
  await expect(tabs.first()).toHaveAttribute('aria-pressed', 'true');
  await press('Enter');
  await expect(tabs.last()).toHaveAttribute('aria-pressed', 'true');
  await expect(episodes.first().locator('.ep-num')).toHaveText('T2 • E1');
  for (let i = 0; i < 8; i++) {
    await press('ArrowDown');
    await expect(episodes.nth(i)).toBeFocused();
    await expect(episodes.nth(i)).toBeInViewport({ ratio: .99 });
  }
  await press('Enter');
  await expect(page.locator('.player-sub')).toContainText('S02E08');
  await leavePlayer(page);
  await expect(episodes.last()).toBeFocused();
  for (let i = 0; i < 8; i++) await press('ArrowUp');
  await expect(tabs.last()).toBeFocused();
  await expect(tabs.last()).toBeInViewport({ ratio: .99 });
  await press('Escape');
  await expect(card).toBeFocused();
  await expect(card.locator('.wl-btn')).toHaveAttribute('aria-pressed', 'true');
});

test('Ficha com várias temporadas, textos longos e imagens ausentes mantém as opções legíveis', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  const catalog = data();
  const poster = `${origin}/assets/img/poster-eclipse.jpg`;
  const broken = 'https://panel.test/indisponivel.jpg';
  catalog.get_series[0].stream_icon = poster;
  catalog.get_series_info = {
    info: { cover_big: broken, plot: 'Sinopse da série. '.repeat(90), genre: 'Drama e Suspense' },
    episodes: Array.from({ length: 16 }, (_, i) => ({
      season: i + 1, id: i + 25, episode_num: 1, title: 'O primeiro episódio ', info: { movie_image: broken, duration: '00:48:00' },
    })),
  };
  await login(page, catalog);
  await go(page, 'series');
  await page.locator('.poster-card').click();
  const tabs = page.locator('.season-tabs .chip');
  await expect(tabs).toHaveCount(16);
  const play = page.locator('.detail-actions .btn-primary');
  await expect(play).toBeFocused();
  await expect(play).toBeInViewport({ ratio: .99 });
  await expect(page.locator('.detail-poster img')).toHaveAttribute('src', poster);
  const rows = await tabs.evaluateAll(list => list.map(t => t.getBoundingClientRect().toJSON()));
  const row2 = rows.findIndex(r => r.y > rows[0].y);
  expect(row2).toBeGreaterThan(0);
  expect(rows[row2].y - rows[0].bottom).toBeCloseTo(5.25, 1);
  expect(rows[row2].x).toBe(rows[0].x);
  await tabs.last().click();
  await expect(page.locator('.ep-num')).toHaveText('T16 • E1');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.ep')).toBeFocused();
  const thumb = page.locator('.ep-thumb img');
  await expect(thumb).toHaveAttribute('src', poster);
  await expect(thumb).toHaveCSS('object-fit', 'contain');
  const box = await thumb.boundingBox();
  expect(box.width / box.height).toBeCloseTo(16 / 9, 2);
});

test('Voltar da ficha mantém filtro, pasta, rolagens e foco além dos primeiros 60 filmes e séries', async ({ page }) => {
  const catalog = data();
  const folders = Array.from({ length: 34 }, (_, i) => ({ category_id: i + 1, category_name: `Grupo ${i + 1}` }));
  catalog.get_vod_categories = catalog.get_series_categories = folders;
  catalog.get_vod_info.info.backdrop_path = `${origin}/assets/img/hist-1.jpg`;
  const items = Array.from({ length: 135 }, (_, i) => ({
    category_id: 28, name: i === 0 ? 'Um título muito extenso '.repeat(7) : `Obra ${i}`,
    stream_icon: i === 0 ? 'https://panel.test/falha.jpg' : '',
  }));
  catalog.get_vod_streams = items.map((it, i) => ({ ...it, stream_id: 200 + i }));
  catalog.get_series = items.map((it, i) => ({ ...it, series_id: 300 + i }));
  await login(page, catalog);
  for (const route of ['filmes', 'series']) {
    await go(page, route);
    const filter = page.locator('.side-search input');
    await filter.fill('Grupo');
    await expect(page.locator('.side-cat')).toHaveCount(34);
    const folder = page.locator('.side-cat[data-cat="28"]');
    await folder.click();
    await expect(folder.locator('.side-count')).toHaveText('(135)');
    const cards = page.locator('.poster-card');
    await expect(cards).toHaveCount(60);
    await expect(cards.first().locator('.no-art .missing-art')).toBeVisible();
    await expect(cards.first().locator('.poster-label')).toHaveCSS('text-overflow', 'ellipsis');
    expect((await cards.first().boundingBox()).height).toBeCloseTo((await cards.nth(1).boundingBox()).height, 1);
    await cards.nth(59).scrollIntoViewIfNeeded();
    await expect(cards).toHaveCount(120);
    const card = cards.nth(77);
    await card.evaluate(b => { b.scrollIntoView({ block: 'center' }); b.focus({ preventScroll: true }); });
    const position = () => page.evaluate(() => ['.sidebar', '.catalog-main'].map(sel => document.querySelector(sel).scrollTop));
    const before = await position();
    expect(Math.min(...before)).toBeGreaterThan(0);
    if (route === 'filmes') await page.keyboard.press('Enter');
    else await card.click();
    await expect(page.locator('.detail-title')).toHaveText('Obra 77');
    if (route === 'filmes') await leavePlayer(page);
    else await page.locator('.detail-close').click();
    await expect(card).toBeFocused();
    await expect(card).toBeInViewport({ ratio: .99 });
    await expect(folder).toHaveClass(/is-active/);
    await expect(filter).toHaveValue('Grupo');
    expect(await position()).toEqual(before);
    await page.keyboard.press('ArrowDown');
    await expect(cards.nth(77 + 5)).toBeFocused();
    await cards.nth(119).scrollIntoViewIfNeeded();
    await expect(cards).toHaveCount(135);
  }
});

test('capa com falha e clique longo do mouse não deslocam a grade nem abrem a ficha', async ({ page }) => {
  const gate = Promise.withResolvers();
  await page.route('**/poster-sombra-da-noite.jpg', async route => { await gate.promise; await route.abort(); });
  await page.goto(`${origin}/index.html?demo=1#/filmes`, { waitUntil: 'domcontentloaded' });
  const cards = page.locator('.poster-card');
  await expect(cards.first()).toBeFocused();
  const below = await cards.nth(5).boundingBox();
  gate.resolve();
  await expect(cards.first().locator('.poster-label')).toHaveText('SOMBRA DA NOITE');
  await expect(cards.first().locator('.poster-label')).toBeVisible();
  expect(await cards.nth(5).boundingBox()).toEqual(below);
  await cards.nth(1).hover();
  await page.mouse.down();
  await expect(cards.nth(1).locator('.wl-btn')).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.up();
  expect(await cards.nth(5).boundingBox()).toEqual(below);
  await expect(page.locator('.detail')).toHaveCount(0);
  await page.locator('[data-cat=watchlist]').click();
  await expect(cards).toHaveCount(1);
  await cards.first().click();
  await page.getByText('Na Watch List', { exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-cat=watchlist]')).toBeFocused();
  await expect(cards).toHaveCount(0);
});

test('os cards da Home e da grade usam artes alternativas do mesmo item quando o primeiro endereço falha', async ({ page }) => {
  const catalog = data();
  const images = `${origin}/assets/img/`;
  const missing = 'https://panel.test/indisponivel.jpg';
  Object.assign(catalog.get_vod_streams[0], { cover_big: missing, stream_icon: images + 'conexao.jpg' });
  catalog.get_vod_info.info.backdrop_path = images + 'hist-1.jpg';
  Object.assign(catalog.get_series[0], { cover: missing, stream_icon: images + 'poster-eclipse.jpg' });
  const logo = images + 'logo-espn.png';
  Object.assign(catalog.get_live_streams[0], { stream_icon: missing, tvg_logo: { url: logo } });
  await page.addInitScript(() => {
    const key = 'primeon.v2.' + JSON.stringify(['https://panel.test', 'teste']) + '.history';
    localStorage.setItem(key, JSON.stringify([{ key: 'live:12', kind: 'live', id: '12', title: 'Canal 1' }]));
  });
  await login(page, catalog);
  const check = async (selector, url) => {
    const img = page.locator(selector).first();
    await img.scrollIntoViewIfNeeded();
    await expect(img).toHaveAttribute('src', url);
    await img.evaluate(el => el.decode());
    await expect(img).toBeVisible();
  };
  await check('.tile-card[data-key="vod:3"] img', images + 'conexao.jpg');
  await check('.tile-card[data-key="series:3"] img', images + 'poster-eclipse.jpg');
  await check('.hist-card img', logo);
  await go(page, 'tv');
  await check('.ch-logo img', logo);
  await go(page, 'filmes');
  await check('.poster-card img', images + 'conexao.jpg');
  await go(page, 'series');
  await check('.poster-card img', images + 'poster-eclipse.jpg');
});

test('rotação, seleção por controle, detalhes e reprodução de demonstração', async ({ page }) => {
  await page.clock.install();
  await page.goto(`${origin}/index.html?demo=1`);
  await expect(page.locator('.hero-title')).toHaveText('O ÚLTIMO IMPÉRIO');
  await expect(page.locator('.hero-dots button')).toHaveCount(3);
  await page.clock.fastForward(9100);
  await expect(page.locator('.hero-title')).toHaveText('SOMBRA DA NOITE');
  await page.locator('.hero-dots button').nth(1).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.hero-title')).toHaveText('O CONFRONTO');
  await page.getByText('Mais informações').click();
  await expect(page.locator('.detail-title')).toHaveText('O CONFRONTO');
  await expect(page.locator('.detail-bg img')).toHaveAttribute('src', /hist-2\.jpg$/);
  await page.locator('.detail-close').click();
  await page.locator('.tile-card[data-key="series:201"]').click();
  await expect(page.locator('.detail-title')).toHaveText('CIDADE ESCURA');
  await page.getByText('Temporada 2').click();
  await page.locator('.ep').first().click();
  await expect(page.locator('.player-sub')).toContainText('S02E01');
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.seek-times span').first()).toHaveText('00:20');
  await leavePlayer(page);
  await expect(page.locator('.player')).toHaveCount(0);
  await page.locator('.detail-close').click();
  await expect(page.locator('.hist-card').first()).toHaveAttribute('data-key', 'live:1');
  await page.locator('.tile-card[data-key="series:201"]').click();
  await expect(page.locator('.season-tabs .is-active')).toHaveText('Temporada 2');
});

test('EPG, paginação, cache ao reabrir, atualização manual e fallback em falha', async ({ page }) => {
  const catalog = data();
  catalog.get_vod_info.info.backdrop_path = `${origin}/assets/img/hist-1.jpg`;
  const calls = await login(page, catalog);
  await expect(page.locator('.hero-plot')).toHaveText('Uma sinopse completa.');
  const count = calls.length;
  await page.reload();
  await expect(page.locator('.hero-plot')).toHaveText('Uma sinopse completa.');
  expect(calls.length).toBe(count);
  await go(page, 'tv');
  await expect(page.locator('.ch-epg').first()).toHaveText('Jornal do dia');
  expect(calls.filter(c => c === 'get_short_epg').length).toBeLessThan(24);
  await expect(page.locator('.ch-card')).toHaveCount(60);
  await page.locator('.ch-card').last().scrollIntoViewIfNeeded();
  await expect(page.locator('.ch-card')).toHaveCount(120);
  await page.locator('.ch-card').nth(70).locator('.ch-epg').click();
  await expect(page.locator('.guide-name')).toHaveText('Canal 71');
  await expect(page.locator('.guide-channel[aria-selected=true]')).toBeInViewport();
  await expect(page.locator('.guide-title').first()).toHaveText('Jornal do dia');
  await expect(page.locator('.guide-note')).toHaveText('O canal não informou os próximos programas.');
  await page.locator('.guide-brand').click();
  await go(page, 'home');
  catalog.get_vod_streams[0].name = 'Filme atualizado';
  await page.locator('.header .avatar').click();
  await expect(page.locator('.menu')).toContainText('Última atualização:');
  await page.getByText('Atualizar playlist', { exact: true }).click();
  await expect(page.locator('.hero-title')).toHaveText('Filme atualizado');
  delete catalog.login;
  await page.locator('.header .avatar').click();
  await page.getByText('Atualizar playlist', { exact: true }).click();
  await expect(page.locator('.toasts')).toContainText('Mantivemos a última playlist salva');
  await expect(page.locator('.hero-title')).toHaveText('Filme atualizado');
  await page.locator('.header .avatar').click();
  await page.getByText('Sair da conta').click();
  await expect(page.locator('.login-card')).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain('simulado');
});

test('com contrato da ponte Android: episódios, zapping real, erro, repetição e Voltar', async ({ page }) => {
  await page.addInitScript(() => {
    window.mediaLog = [];
    window.areas = [];
    window.volumes = [];
    window.light = [];
    window.aspects = [];
    window.PrimeNative = {
      apiVersion: () => 2, isPhone: () => true, getBrightness: () => .62,
      setBrightness: value => window.light.push(value),
      mediaStart(id, url, startAt, live, volume, cover) {
        window.mediaLog.push({ id, path: new URL(url).pathname, startAt, live, volume, cover });
        window.primeMediaEvent(id, 'playing', startAt, live ? 0 : 600, 60, '');
      },
      mediaBounds(id, ...area) { window.areas.push([id, ...area]); },
      mediaVolume(id, level) { window.volumes.push([id, level]); },
      mediaPlay() {}, mediaAspect(id, mode) { window.aspects.push([id, mode]); }, mediaSeek() {}, setFullscreen() {},
      setLiveFill(fill) { window.edgeToEdge = fill; },
      mediaStop(id) { window.mediaLog.push({ stop: id }); },
    };
  });
  const log = () => page.evaluate(() => window.mediaLog);
  const catalog = data();
  catalog.get_vod_streams = []; // preserva o acesso direto à série quando a conta não tem filmes
  await login(page, catalog, true);
  await expect(page.locator('.hero-plot')).toHaveText('Outro resumo');
  await expect(page.locator('.hero-media img')).toHaveCount(0); // sem fundo de outro título
  await page.locator('.hero-actions .btn-primary').click();
  expect((await log())[0]).toMatchObject({ path: '/series/teste/simulado/50.mp4', cover: false });
  await leavePlayer(page);
  await page.getByText('Mais informações').click();
  await page.getByText('Temporada 2').click();
  await page.locator('.ep').first().click();
  expect((await log()).at(-1).path).toBe('/series/teste/simulado/51.mkv');
  await page.evaluate(() => window.primeSuspend());
  await expect(page.locator('html')).not.toHaveClass(/native-player/);
  await page.locator('.detail-close').click();
  await go(page, 'tv');
  await page.locator('.ch-card').nth(7).click();
  await expect(page.locator('.guide-name')).toHaveText('Canal 8');
  await expect(page.locator('.player button, .player [role=button]')).toHaveCount(0);
  const videoId = (await log()).at(-1).id;
  expect((await log()).at(-1)).toMatchObject({ live: true, volume: 1, cover: false });
  const mini = await page.locator('.guide-screen').boundingBox();
  const { width, height } = page.viewportSize();
  expect(await page.evaluate(() => window.areas.at(-1))).toEqual([videoId, mini.x / width, mini.y / height,
    (mini.x + mini.width) / width, (mini.y + mini.height) / height]);
  await page.keyboard.press('Enter');
  await expect(page.locator('.player-title')).toHaveText('Canal 8');
  expect(await page.evaluate(() => window.areas.at(-1))).toEqual([videoId, 0, 0, 1, 1]);
  expect(await page.evaluate(() => [window.aspects.at(-1), window.edgeToEdge])).toEqual([[videoId, 'fill'], true]);
  expect(await page.evaluate(() => window.volumes)).toEqual([]); // sem alternar mudo ao expandir
  expect((await log()).at(-1).id).toBe(videoId);
  await page.keyboard.press('a');
  expect(await page.evaluate(() => [window.aspects.at(-1), window.edgeToEdge])).toEqual([[videoId, 'contain'], false]);
  await page.keyboard.press('PageDown');
  await expect(page.locator('.player-title')).toHaveText('Canal 9');
  expect((await log()).at(-1)).toMatchObject({ path: '/live/teste/simulado/20.m3u8', cover: false });
  await page.keyboard.press('a');
  await page.keyboard.press('PageUp');
  expect((await log()).at(-1).path).toBe('/live/teste/simulado/19.m3u8');
  const emitError = () => page.evaluate(() => window.primeMediaEvent(window.mediaLog.at(-1).id, 'error', 0, 0, 0, 'network'));
  await emitError();
  expect((await log()).at(-1)).toMatchObject({ path: '/live/teste/simulado/19.ts', cover: true });
  await emitError();
  await expect(page.locator('.err-text')).toBeVisible();
  await page.getByText('Tentar novamente').click();
  const retry = (await log()).at(-1).id;
  expect((await log()).at(-1).volume).toBe(1);
  await expect(page.locator('.player-level')).toHaveCount(0);
  await leavePlayer(page);
  await expect(page.locator('.player.is-preview .guide-epg')).toBeVisible();
  expect(await page.evaluate(() => window.volumes)).toEqual([]);
  expect(await page.evaluate(() => [window.aspects.at(-1), window.edgeToEdge])).toEqual([[retry, 'contain'], false]);
  expect((await log()).at(-1).id).toBe(retry);
  expect(await page.evaluate(() => window.light)).toEqual([]);
  const before = await log();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.guide-channels')).toHaveAttribute('aria-activedescendant', 'guide-8');
  await expect(page.locator('.guide-channel[aria-selected=true] b')).toHaveText('Canal 8');
  await expect(page.locator('.guide-station')).toContainText('Canal 9');
  // Antes desta correção a seta parava a mídia imediatamente e sintonizava em 260 ms.
  await page.waitForTimeout(400);
  expect(await log()).toEqual(before);
  await page.keyboard.press('Enter');
  await expect(page.locator('.guide-name')).toHaveText('Canal 9');
  expect((await log()).slice(before.length)).toEqual([{ stop: retry },
    expect.objectContaining({ path: '/live/teste/simulado/20.m3u8', live: true, volume: 1, cover: false })]);
  const changed = (await log()).at(-1).id;
  expect(changed).not.toBe(retry);
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => window.aspects.at(-1))).toEqual([changed, 'fill']);
  expect(await page.evaluate(() => window.light)).toEqual([]);
  await leavePlayer(page);
  await page.keyboard.press('ArrowDown');
  expect((await log()).at(-1).id).toBe(changed);
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await log()).at(-1)).toMatchObject({ live: true, volume: 1 });
  const muted = (await log()).at(-1).id;
  await page.keyboard.press('ArrowDown');
  await page.evaluate(() => window.primeSuspend());
  await expect(page.locator('.player')).toHaveCount(0);
  await page.waitForTimeout(350);
  expect((await log()).at(-1).stop).toBe(muted);
  const events = await log();
  expect(events.filter(e => e.id).map(e => e.id)).toEqual(events.filter(e => e.stop).map(e => e.stop));
});

// Arquivo local de teste com índice de busca e áudio, sem mídia do usuário.
function movie(path) {
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=gray:s=160x120:r=5', '-f', 'lavfi', '-i', 'sine=frequency=200', '-t', '25', '-c:v', 'libvpx', '-g', '5', '-c:a', 'libvorbis', path]);
  return readFileSync(path);
}

test.describe('Reprodução em smartphone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 844, height: 390 },
    userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36' });

  test('vídeo real da Home: proporção, play, pause, aspecto e liberação de áudio', async ({ page }) => {
    const video = movie(test.info().outputPath('teste.webm'));
    await page.route('https://panel.test/movie/**', route => {
      const range = route.request().headers().range;
      const offset = Number(range?.match(/bytes=(\d+)-/)?.[1]) || 0;
      const headers = { 'accept-ranges': 'bytes' };
      if (range) headers['content-range'] = `bytes ${offset}-${video.length - 1}/${video.length}`;
      return route.fulfill({ body: video.subarray(offset), status: range ? 206 : 200, headers, contentType: 'video/webm' });
    });
    const catalog = data();
    catalog.get_vod_info.info.backdrop_path = `${origin}/assets/img/hist-1.jpg`;
    await login(page, catalog);
    await page.locator('.hero-actions .btn-primary').click();
    const player = page.locator('.player');
    const media = player.locator('video');
    await expect(media).toHaveCSS('object-fit', 'contain');
    await expect.poll(() => media.evaluate(v => v.videoWidth)).toBe(160);
    await expect.poll(() => media.evaluate(v => v.currentTime)).toBeGreaterThan(0);
    await media.click({ position: { x: 180, y: 100 } });
    await expect(player).toHaveClass(/is-idle/);
    expect(await media.evaluate(v => v.paused)).toBe(false);
    await media.click({ position: { x: 180, y: 100 } });
    await expect(player).not.toHaveClass(/is-idle/);
    await player.locator('.is-main').click();
    expect(await media.evaluate(v => v.paused)).toBe(true);
    await media.click({ position: { x: 180, y: 100 } });
    await expect(player).toHaveClass(/is-idle/);
    expect(await media.evaluate(v => v.paused)).toBe(true);
    await media.click({ position: { x: 180, y: 100 } });
    await expect(player).not.toHaveClass(/is-idle/);
    await player.locator('[title="Avançar 10s"]').click();
    await expect.poll(() => media.evaluate(v => v.currentTime)).toBeGreaterThanOrEqual(10);
    await player.locator('.seek-input').fill('4');
    await expect.poll(() => media.evaluate(v => v.currentTime)).toBeCloseTo(4, 0);
    await expect(player.locator('.tracks-button, .quality-button').filter({ visible: true })).toHaveCount(0);
    await expect(player.locator('.player-resolution')).toHaveText('120p');
    await player.locator('.speed-button').click();
    await player.locator('.pmenu [data-value="1.5"]').click();
    expect(await media.evaluate(v => [v.playbackRate, v.paused])).toEqual([1.5, true]);
    await expect(player.locator('.player-level')).toHaveCount(0);
    await page.keyboard.press('m');
    expect(await media.evaluate(v => [v.volume, v.muted])).toEqual([1, false]);
    await page.keyboard.press('a');
    await expect(media).toHaveCSS('object-fit', 'cover');
    await page.keyboard.press('a');
    await expect(media).toHaveCSS('object-fit', 'contain');
    await player.locator('.aspect-button').click();
    await player.locator('[data-value="4:3"]').click();
    const box = await media.boundingBox();
    expect(box.width / box.height).toBeCloseTo(4 / 3, 2);
    await page.keyboard.press('Space');
    await expect.poll(() => media.evaluate(v => v.paused)).toBe(false);
    await player.locator('.is-main').click();
    await player.locator('.seek-input').fill('12');
    await expect.poll(() => media.evaluate(v => v.currentTime)).toBeCloseTo(12, 0);
    await media.evaluate(v => { window.lastVideo = v; });
    await leavePlayer(page);
    await expect(player).toHaveCount(0);
    expect(await page.evaluate(() => [window.lastVideo.paused, window.lastVideo.hasAttribute('src')])).toEqual([true, false]);
    await page.locator('.hero-actions .btn-primary').click();
    await expect.poll(() => media.evaluate(v => v.currentTime)).toBeGreaterThanOrEqual(12);
    await expect(player.locator('.player-title')).toHaveText('O Filme');
    await page.keyboard.press('Escape');
  });
});

// O sinal tem marcas brancas nos quatro cantos. Elas devem alcançar as
// bordas físicas em Preencher e as bordas do vídeo em Ajustar e na prévia.
async function checkCorners(video, proportional = true) {
  const { width, height } = await video.boundingBox();
  const image = await video.screenshot();
  const pixels = execFileSync('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-vf', 'scale=160:90', '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:1'], { input: image });
  expect(pixels.length).toBe(160 * 90);
  const ratio = proportional ? await video.evaluate(v => v.videoWidth / v.videoHeight) / (width / height) : 1;
  const x = Math.floor(80 - 72 * Math.min(1, ratio));
  const y = Math.floor(45 - 40.5 * Math.min(1, 1 / ratio));
  for (const col of [x, 159 - x]) for (const row of [y, 89 - y]) {
    expect(pixels[160 * row + col]).toBeGreaterThan(190);
    if (x > 12) expect(pixels[160 * row + 5]).toBeLessThan(70);
    if (y > 7) expect(pixels[160 * 3 + col]).toBeLessThan(70);
    if (!proportional) expect(pixels[160 * (row < 45 ? 2 : 87) + (col < 80 ? 2 : 157)]).toBeGreaterThan(185);
  }
  // Em tela cheia o botão Pausar fica exatamente no centro do sinal.
  expect(pixels[160 * 45 + (proportional ? 80 : 60)]).toBeLessThan(70);
}

for (const [format, w, h] of [['m3u8', 160, 120], ['ts', 160, 120], ['m3u8', 320, 180]]) {
  test(`TV real em ${format} ${w}×${h} usando o transporte empacotado`, async ({ page }) => {
    const supported = await page.evaluate(() => MediaSource.isTypeSupported('video/mp4; codecs="avc1.42E01E, mp4a.40.2"'));
    test.skip(!supported, 'Chromium sem suporte a H.264/AAC');
    const signal = `color=c=black:s=${w}x${h}:r=15` + [[0, 0], [0, 9], [9, 0], [9, 9]]
      .map(([x, y]) => `,drawbox=x=${x * w / 10}:y=${y * h / 10}:w=${w / 10}:h=${h / 10}:c=white:t=fill`).join('');
    const segment = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', signal, '-f', 'lavfi', '-i', 'sine=frequency=300', '-t', '10', '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '15', '-c:a', 'aac', '-f', 'mpegts', 'pipe:1']);
    const catalog = data();
    catalog.get_series = catalog.get_vod_streams = [];
    catalog.login.user_info.allowed_output_formats = [format];
    const requested = [];
    await page.route('https://panel.test/live/**', route => {
      const file = new URL(route.request().url()).pathname.split('/').pop();
      requested.push(file);
      const headers = { 'access-control-allow-origin': '*' };
      return route.fulfill(file.endsWith('.ts') ? { body: segment, contentType: 'video/mp2t', headers } : {
        contentType: 'application/vnd.apple.mpegurl', headers,
        body: '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:10\n#EXT-X-MEDIA-SEQUENCE:0\n#EXTINF:10,\nbloco.ts\n#EXT-X-ENDLIST\n',
      });
    });
    await login(page, catalog);
    await page.locator('.hero-actions .btn-primary').click();
    const video = page.locator('video');
    await expect.poll(() => video.evaluate(v => v.currentTime)).toBeGreaterThan(0);
    const initial = await video.evaluate(v => { window.initial = v; return [v.videoWidth, v.videoHeight, v.muted, v.volume]; });
    expect(initial).toEqual([w, h, false, 1]);
    await expect.poll(() => video.evaluate(v => v.webkitAudioDecodedByteCount)).toBeGreaterThan(0);
    await expect(video).toHaveCSS('object-fit', 'contain');
    await expect(page.locator('.guide-epg')).toContainText('Jornal do dia');
    await checkCorners(video);
    // O mesmo vídeo deve continuar avançando, inclusive ao mudar a pasta do guia.
    const before = await video.evaluate(v => v.currentTime);
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.guide-category')).toHaveText('Notícias');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('.guide-station')).toContainText('Canal 2');
    await expect.poll(() => video.evaluate(v => v.currentTime)).toBeGreaterThan(before + .4);
    expect(await video.evaluate(v => v === window.initial && !v.paused && !v.muted)).toBe(true);
    expect(requested.some(file => file.startsWith('13.'))).toBe(false);
    await page.keyboard.press('ArrowUp');
    await page.locator('.guide-screen').click();
    await expect(page.locator('.player-hud')).toBeVisible();
    await video.click({ position: { x: 300, y: 320 } });
    expect(await video.evaluate(v => v === window.initial && !v.paused && !v.muted)).toBe(true);
    await expect(page.locator('.player-level')).toHaveCount(0);
    await page.keyboard.press('m');
    expect(await video.evaluate(v => v.volume === 1 && !v.muted)).toBe(true);
    // Conferir o vídeo composto com os controles visíveis, inclusive em 20:9.
    for (const [width, height] of [[w === 320 ? 2400 : 960, w === 320 ? 1080 : 432], [800, 600], [1280, 720]]) {
      await page.setViewportSize({ width, height });
      expect(await video.boundingBox()).toEqual({ x: 0, y: 0, width, height });
      await expect(video).toHaveCSS('object-fit', 'fill');
      await checkCorners(video, false);
    }
    await page.keyboard.press('a');
    await expect(video).toHaveCSS('object-fit', 'contain');
    await expect(page.locator('.player-notice')).toContainText('Proporção original');
    await page.addStyleTag({ content: '.player-hud{visibility:hidden}' });
    await checkCorners(video);
    await page.keyboard.press('Escape');
    await expect(video).toHaveCSS('object-fit', 'contain');
    await page.keyboard.press('Enter');
    await expect(video).toHaveCSS('object-fit', 'contain'); // opção mantida ao reexpandir
    await page.keyboard.press('a');
    await expect(video).toHaveCSS('object-fit', 'fill');
    await leavePlayer(page);
    await expect(video).toHaveCSS('object-fit', 'contain');
    await checkCorners(video);
    await expect(page.locator('.guide-epg')).toBeVisible();
    expect(await video.evaluate(v => v === window.initial && !v.paused && !v.muted && v.volume === 1)).toBe(true);
    expect(requested).toContain(`12.${format}`);
    expect(requested).not.toContain(format === 'ts' ? '12.m3u8' : '12.ts');
    await page.keyboard.press('Escape');
    await expect(page.locator('video')).toHaveCount(0);
  });
}

test('HUD da TV deixa os quatro cantos livres e separa o EPG, a identificação e os controles', async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => {
    window.PrimeNative = {
      apiVersion: () => 2, mediaCover() {}, mediaStop() {},
      mediaStart(id) { window.primeMediaEvent(id, 'playing', 0, 0, 0, ''); },
    };
  });
  const catalog = data();
  catalog.get_series = catalog.get_vod_streams = [];
  catalog.get_live_streams[0].name = 'ANIMAL PLANET HD';
  catalog.get_short_epg.epg_listings[0].title = 'Dra. Dee: Veterinária do Alasca';
  await login(page, catalog, true);
  await page.locator('.hero-actions .btn-primary').click();
  await page.locator('.guide-screen').click();
  await expect(page.locator('.player-title')).toHaveText('ANIMAL PLANET HD');
  await expect(page.locator('.player-sub')).toContainText('Dra. Dee');
  for (const [width, height] of [[854, 384], [2400, 1080], [1920, 1080], [1280, 720], [720, 320], [640, 360], [568, 264]]) {
    await page.setViewportSize({ width, height });
    const overlap = await page.evaluate(() => {
      // O novo cabeçalho inclui Voltar à esquerda. A área do sinal não muda
      // quando aparece o EPG e nenhum controle invade os quatro cantos (5%).
      const bad = [];
      for (const node of document.querySelectorAll('.player-info, .player-meta, .player-epg, .player-hud button, .player-hud input')) {
        if (!node.offsetWidth || node.closest('.epg-rows')) continue;
        const box = node.getBoundingClientRect();
        if (box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight) bad.push('fora da tela');
        if ((box.left < .05 * innerWidth || box.right > .95 * innerWidth) &&
            (box.top < .05 * innerHeight || box.bottom > .95 * innerHeight)) bad.push(node.title || node.className);
      }
      const box = s => document.querySelector(s).getBoundingClientRect();
      const panel = box('.player-epg');
      if (panel.bottom > box('.player-controls').top || panel.left < box('.player-center').right) bad.push('painel');
      const frame = box('.player-frame');
      if (frame.width !== innerWidth || frame.height !== innerHeight) bad.push('sinal');
      return bad;
    });
    expect(overlap, `${width}×${height}`).toEqual([]);
  }
  await page.evaluate(() => {
    document.querySelector('.player-title').textContent = 'Nome do canal '.repeat(15);
    document.querySelector('.player-sub').textContent = 'Programa '.repeat(25);
  });
  const info = await page.locator('.player-info').boundingBox();
  const close = await page.locator('.player-top-actions').boundingBox();
  const meta = await page.locator('.player-meta').boundingBox();
  expect(close.x + close.width).toBeLessThan(info.x);
  expect(info.x + info.width).toBeLessThan(meta.x);
  await page.locator('.player-top-actions button').click();
  await expect(page.locator('.guide-screen')).toBeVisible();
});

test('Ver tudo por seção da Home e favoritos com controle remoto', async ({ page }) => {
  await page.goto(`${origin}/index.html?demo=1`);
  for (const [i, title, kind] of [[0, 'FILMES EM ALTA', 'vod'], [1, 'SÉRIES EM ALTA', 'series'], [2, 'CANAIS', 'live']]) {
    const rail = page.locator('.rail-section').nth(i);
    const keys = await rail.locator('[data-key]').evaluateAll(cards => cards.map(card => card.dataset.key));
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.every(key => key.startsWith(kind + ':'))).toBe(true);
    await rail.getByText('Ver tudo').click();
    await expect(page.locator('.catalog-title')).toHaveText(title);
    expect(await page.locator('.grid [data-key]').evaluateAll(cards => cards.map(card => card.dataset.key))).toEqual(keys);
    await leavePlayer(page);
    await expect(page.locator('.hero-title')).toBeVisible();
  }
  await go(page, 'tv');
  const channel = page.locator('.ch-card').first();
  await channel.focus();
  await page.keyboard.press('ContextMenu');
  await expect(channel.locator('.wl-btn')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-cat="fav"]').click();
  await expect(page.locator('.ch-card')).toHaveCount(1);
});

test('entrada restaura o formulário no erro e mantém o carregamento até a última lista', async ({ page }) => {
  const catalog = data();
  catalog.get_vod_info.info.backdrop_path = `${origin}/assets/img/hist-1.jpg`;
  catalog.login = { user_info: { auth: 0 } };
  const calls = await prepareLogin(page, catalog);
  await page.locator('.login-btn').click();
  await expect(page.locator('.login-msg')).toContainText('inválidos');
  await expect(page.locator('.field input').nth(1)).toHaveValue('teste');
  catalog.login = data().login;
  let finish;
  catalog.get_series = new Promise(resolve => { finish = resolve; });
  await page.locator('.login-btn').click();
  await expect.poll(() => calls).toContain('get_series');
  await expect(page.locator('.loading-screen[role="status"]')).toContainText('Carregando playlist');
  await expect(page.locator('.loading-screen .login-title')).toHaveText('PRIME ON');
  await expect(page.locator('.loading-screen img')).toHaveCount(0);
  await expect(page.locator('.loading-screen .spinner')).toBeVisible();
  await expect(page.locator('.login-form, .hero')).toHaveCount(0);
  finish(data().get_series);
  await expect(page.locator('.hero-title')).toHaveText('O Filme');
  await expect(page.locator('.loading-screen')).toHaveCount(0);
});

test('Hero usa o fanart da ficha sem busca externa e a atualização automática respeita os três dias', async ({ page }) => {
  await page.clock.install();
  const catalog = data();
  catalog.get_vod_categories.push({ category_id: 9, category_name: 'Lançamentos' });
  catalog.get_vod_streams.push({ stream_id: 4, name: 'Estreia', category_id: 9, stream_icon: `${origin}/assets/img/hero.jpg` });
  catalog.get_vod_info.info.backdrop_path = ['https://panel.test/inexistente.jpg'];
  catalog.get_vod_info.info.fanart = `${origin}/assets/img/hist-1.jpg`;
  const external = [];
  page.on('request', req => { if (!['app.test', 'panel.test'].includes(new URL(req.url()).hostname)) external.push(req.url()); });
  const calls = await login(page, catalog);
  await expect(page.locator('.hero-title')).toHaveText('Estreia');
  await expect(page.locator('.hero-dots button')).toHaveCount(1);
  await expect(page.locator('.hero-media img')).toHaveAttribute('src', catalog.get_vod_info.info.fanart);
  catalog.get_vod_streams[1].name = 'Nova estreia';
  await page.clock.fastForward(71 * 3600000);
  await expect(page.locator('.hero-title')).toHaveText('Estreia');
  expect(calls.filter(action => action === 'login')).toHaveLength(1);
  await page.clock.fastForward(61 * 60000);
  await expect(page.locator('.hero-title')).toHaveText('Nova estreia');
  expect(calls.filter(action => action === 'get_vod_streams')).toHaveLength(2);
  expect(external).toEqual([]);
});

test('Hero escolhe pela proporção, mesmo quando o primeiro fundo válido é um pôster', async ({ page }) => {
  await page.setViewportSize({ width: 838, height: 393 });
  const catalog = data();
  const poster = `${origin}/assets/img/poster-o-confronto.jpg`;
  const wide = `${origin}/assets/img/hist-1.jpg`;
  catalog.get_vod_categories[0].category_name = 'Lançamentos';
  catalog.get_vod_streams = [
    { stream_id: 1, category_id: 1, name: 'Título A', stream_icon: poster, backdrop_path: [poster, wide] },
    { stream_id: 2, category_id: 1, name: 'Título B', stream_icon: poster, backdrop_path: [wide] },
  ];
  await login(page, catalog);
  const image = page.locator('.hero-media img');
  await expect(image).toHaveAttribute('src', wide);
  await expect(image).toHaveCSS('object-fit', 'contain');
  await expect(image).toHaveCSS('object-position', '100% 50%');
  const frame = await image.boundingBox();
  await expect(page.locator('.tile-card[data-key="vod:1"] .tile img')).toHaveAttribute('src', poster);
  await page.locator('.hero-dots button').nth(1).click();
  await expect(page.locator('.hero-title')).toHaveText('Título B');
  await expect(image).toHaveAttribute('src', wide);
  expect(await image.boundingBox()).toEqual(frame);
});

test('Hero nunca exibe capa: usa o ID do filme, encaixa o wallpaper e descarta o fundo anterior', async ({ page }) => {
  const catalog = data();
  const poster = `${origin}/assets/img/poster-ultimo-suspiro.jpg`;
  const late = 'https://panel.test/imagem-atrasada.jpg';
  const wallpaper = 'https://images.metahub.space/background/medium/tt1900432/img';
  const gate = Promise.withResolvers();
  const requested = Promise.withResolvers();
  await page.route(late, async route => {
    requested.resolve();
    await gate.promise;
    await route.fulfill({ path: resolve(root, 'assets/img/hist-2.jpg') });
  });
  await page.route(wallpaper, route => route.fulfill({ path: resolve(root, 'assets/img/hist-1.jpg') }));
  catalog.get_vod_categories[0].category_name = 'Lançamentos';
  catalog.get_vod_streams = [
    { stream_id: 1, name: 'Primeiro', category_id: 1, backdrop_path: [late] },
    { stream_id: 2, name: 'Segundo', category_id: 1, stream_icon: poster, imdb_id: 'tt1900432' },
  ];
  await login(page, catalog);
  await requested.promise;
  await page.evaluate(() => {
    window.seen = Array.from(document.querySelectorAll('.hero-media img'), image => image.src);
    const log = changes => changes.forEach(change => change.addedNodes.forEach(node => window.seen.push(node.src)));
    new MutationObserver(log).observe(document.querySelector('.hero-media'), { childList: true });
  });
  try {
    // Não criar um ponto ou exibir o título do primeiro enquanto sua imagem não chega.
    await expect(page.locator('.hero-dots button')).toHaveAttribute('aria-label', 'Destaque 1: Segundo');
    await expect(page.locator('.hero-media img')).toHaveAttribute('src', wallpaper);
  } finally { gate.resolve(); }
  await expect(page.locator('.hero-dots button')).toHaveCount(2);
  await expect(page.locator('.hero-dots button.is-active')).toHaveAttribute('aria-label', 'Destaque 2: Segundo');
  const image = page.locator('.hero-media img');
  for (const [width, height] of [[838, 393], [1376, 768], [640, 360], [1920, 1080], [2400, 1080]]) {
    await page.setViewportSize({ width, height });
    await expect(image).toHaveCSS('object-fit', 'contain');
    // Ler os dois retângulos no mesmo frame durante o redimensionamento.
    const { box, hero, aspect } = await image.evaluate(i => ({
      box: i.getBoundingClientRect().toJSON(), hero: i.closest('.hero').getBoundingClientRect().toJSON(),
      aspect: i.naturalWidth / i.naturalHeight,
    }));
    expect(box.width / box.height).toBeCloseTo(aspect, 3);
    expect(box.y).toBeCloseTo(hero.y, 1);
    expect(box.height).toBeCloseTo(hero.height, 1);
    expect(box.x).toBeGreaterThanOrEqual(hero.x);
    expect(box.right).toBeCloseTo(hero.right, 1);
  }
  expect(await page.evaluate(() => window.seen)).toEqual([wallpaper]);
  await expect(page.locator('.hero-title')).toHaveText('Segundo');
  await page.getByText('Mais informações').click();
  await expect(page.locator('.detail-title')).toHaveText('Segundo');
  await expect(page.locator('.detail-bg img')).toHaveAttribute('src', wallpaper);
  await expect(page.locator('.detail-poster img')).toHaveAttribute('src', poster);
});

test('Hero só gira entre wallpapers válidos e mantém o filme atual se o próximo demorar ou expirar', async ({ page }) => {
  await page.clock.install();
  const catalog = data();
  const first = `${origin}/assets/img/hist-1.jpg`;
  const other = 'https://panel.test/proximo.jpg';
  const poster = `${origin}/assets/img/poster-o-confronto.jpg`;
  const gate = Promise.withResolvers();
  const secondLoad = Promise.withResolvers();
  let hits = 0;
  await page.route(other, async route => {
    const hit = ++hits;
    if (hit === 1) await gate.promise;
    if (hit === 2) await secondLoad.promise;
    if (hit > 2) return route.abort();
    await route.fulfill({ path: resolve(root, 'assets/img/hist-2.jpg'), headers: { 'cache-control': 'no-store' } });
  });
  catalog.get_vod_categories[0].category_name = 'Lançamentos';
  catalog.get_vod_streams = [first, poster, 'https://panel.test/quebrado.jpg', other].map((src, i) => ({
    name: `Filme ${i + 1}`, category_id: 1, stream_id: i + 1, stream_icon: poster, backdrop_path: [src],
  }));
  await login(page, catalog);
  const dots = page.locator('.hero-dots button');
  const title = page.locator('.hero-title');
  const image = page.locator('.hero-media img');
  try {
    await expect.poll(() => hits).toBe(1);
    await expect(dots).toHaveCount(1);
    await expect(title).toHaveText('Filme 1');
    await expect(image).toHaveAttribute('src', first);
    gate.resolve();
    await expect(dots).toHaveCount(2);
    await expect(dots.last()).toHaveAttribute('aria-label', 'Destaque 2: Filme 4');
    await page.clock.fastForward(9100);
    await expect.poll(() => hits).toBe(2);
    await expect(title).toHaveText('Filme 1');
    await expect(image).toHaveAttribute('src', first);
  } finally { gate.resolve(); secondLoad.resolve(); }
  await expect(title).toHaveText('Filme 4');
  await expect(image).toHaveAttribute('src', other);
  await page.clock.fastForward(9100);
  await expect(title).toHaveText('Filme 1');
  await dots.last().click();
  await expect(dots).toHaveCount(1);
  await page.clock.fastForward(19000);
  await expect(title).toHaveText('Filme 1');
  await expect(image).toHaveAttribute('src', first);
  await go(page, 'filmes');
  await expect(page.locator('.poster-card')).toHaveCount(4);
});

test('Hero e ficha de Chick Flick: imagem horizontal em movie_image, cache ao navegar e capa só no card', async ({ page }) => {
  const catalog = data();
  const name = 'Chick Flick [Lançamento]';
  const poster = `${origin}/assets/img/poster-o-confronto.jpg`;
  const scene = 'https://panel.test/cena.jpg';
  catalog.get_vod_streams[0] = { stream_id: 3, name, stream_icon: poster, year: 2023 };
  catalog.get_vod_info = { info: { cover_big: poster, backdrop_path: [poster], movie_image: scene, plot: 'Ficha completa.' } };
  const external = [];
  page.on('request', req => { if (!['app.test', 'panel.test'].includes(new URL(req.url()).hostname)) external.push(req.url()); });
  let loads = 0;
  await page.route(scene, route => {
    loads++;
    return route.fulfill({ body: '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="#777"/></svg>',
      contentType: 'image/svg+xml', headers: { 'cache-control': 'no-store' } });
  });
  const calls = await login(page, catalog);
  const hero = page.locator('.hero-media img');
  await expect(hero).toHaveAttribute('src', scene);
  await expect(hero).toHaveCSS('object-fit', 'contain');
  await expect(page.locator('.hero-title')).toHaveText(name);
  await expect(page.locator('.tile-card[data-key="vod:3"] .tile img')).toHaveAttribute('src', poster);
  await hero.evaluate(image => { window.scene = image; });
  await page.getByText('Mais informações').click();
  await expect(page.locator('.detail-plot')).toHaveText('Ficha completa.');
  await expect(page.locator('.detail-bg img')).toHaveAttribute('src', scene);
  expect(await page.locator('.detail-bg img').evaluate(i => i === window.scene)).toBe(true);
  await expect(page.locator('.detail-poster img')).toHaveAttribute('src', poster);
  await page.locator('.detail-close').click();
  await expect(page.locator('.hero-plot')).toHaveText('Ficha completa.');
  await expect(hero).toHaveAttribute('src', scene);
  expect(await hero.evaluate(i => i === window.scene)).toBe(true);
  expect(loads).toBe(1);
  expect(calls.filter(a => a === 'get_vod_info')).toHaveLength(1);
  expect(external).toEqual([]);
});

test('Hero: a arte final da ficha substitui a da lista mesmo com URL repetida em outro campo', async ({ page }) => {
  const catalog = data();
  const first = `${origin}/assets/img/hist-1.jpg`;
  const final = `${origin}/assets/img/hist-2.jpg`;
  catalog.get_vod_streams[0] = { stream_id: 3, name: 'A Minha História Já Fala Por Mim', backdrop_path: [first] };
  const gate = Promise.withResolvers();
  catalog.get_vod_info = gate.promise;
  const calls = await login(page, catalog);
  const hero = page.locator('.hero-media img');
  try { await expect(hero).toHaveAttribute('src', first); }
  finally { gate.resolve({ info: { backdrop_path: [final], movie_image: final, plot: 'Sinopse da ficha' } }); }
  await expect(hero).toHaveAttribute('src', final);
  await page.getByText('Mais informações').click();
  await expect(page.locator('.detail-bg img')).toHaveAttribute('src', final);
  await page.locator('.detail-close').click();
  await expect(page.locator('.hero-plot')).toHaveText('Sinopse da ficha');
  await expect(hero).toHaveAttribute('src', final);
  expect(calls.filter(a => a === 'get_vod_info')).toHaveLength(1);
  // Uma playlist renovada pode reutilizar o mesmo stream_id em outro filme.
  catalog.get_vod_streams[0] = { stream_id: 3, name: 'Outro título' };
  catalog.get_vod_info = { info: { backdrop_path: first, plot: 'Novo filme.' } };
  await page.locator('.header .avatar').click();
  await page.getByText('Atualizar playlist', { exact: true }).click();
  await expect(page.locator('.hero-title')).toHaveText('Outro título');
  await expect(hero).toHaveAttribute('src', first);
});

test('Hero na ponte Android: ignora falso backdrop vertical, busca pelo nome e ano sem dados Xtream e reaproveita o ID', async ({ page }) => {
  await page.addInitScript(() => { window.PrimeNative = { apiVersion: () => 2 }; });
  const catalog = data();
  catalog.get_vod_streams[0].name = 'Encanto da Manhã [Lançamento] (DUAL ÁUDIO) - 4K HDR';
  catalog.get_vod_streams[0].stream_icon = `${origin}/assets/img/poster-ultimo-suspiro.jpg`;
  catalog.get_vod_info.info.backdrop_path = [`${origin}/assets/img/poster-o-confronto.jpg`];
  const lookups = [];
  await page.route(`${origin}/wallpaper-api`, route => {
    const headers = route.request().headers();
    lookups.push([headers['x-prime-catalog'], headers['x-prime-endpoint'], headers.referer]);
    return route.fulfill({ json: { metas: [
      { name: 'Encanto da Manhã', id: 'tt1990001', year: 1990 },
      { name: 'Encanto da Manhã', id: 'tt2025001', year: 2025 },
    ] } });
  });
  const wallpaper = 'https://images.metahub.space/background/medium/tt2025001/img';
  await page.route(wallpaper, route => route.fulfill({ path: resolve(root, 'assets/img/hero.jpg') }));
  const calls = await login(page, catalog, true);
  const image = page.locator('.hero-media img');
  await expect(image).toHaveAttribute('src', wallpaper);
  await expect(image).toHaveCSS('object-fit', 'contain');
  await expect(page.locator('.hero-title')).toHaveText(catalog.get_vod_streams[0].name);
  await expect(page.locator('.tile-card[data-key="vod:3"] .tile img')).toHaveAttribute('src', catalog.get_vod_streams[0].stream_icon);
  await page.getByText('Mais informações').click();
  await expect(page.locator('.detail-bg img')).toHaveAttribute('src', wallpaper);
  await page.locator('.detail-close').click();
  await expect(image).toHaveAttribute('src', wallpaper);
  await page.reload();
  await expect(image).toHaveAttribute('src', wallpaper);
  expect(lookups).toEqual([['https://v3-cinemeta.strem.io/catalog/movie/top/search=Encanto%20da%20Manh%C3%A3.json', undefined, undefined]]);
  expect(calls.filter(c => c === 'get_vod_info')).toHaveLength(1);
});

test('Hero sem correspondência segura não usa a capa nem arte de outro filme; o catálogo continua acessível', async ({ page }) => {
  const catalog = data();
  const cover = `${origin}/assets/img/poster-o-confronto.jpg`;
  catalog.get_vod_streams[0].stream_icon = cover;
  catalog.get_vod_info.info.cover_big = cover;
  catalog.get_vod_info.info.backdrop_path = JSON.stringify([cover]);
  const hits = [];
  await page.route('https://v3-cinemeta.strem.io/**', route => {
    hits.push(route.request().url());
    return route.fulfill({ json: { metas: [
      { name: 'O Filme', year: 1988, id: 'tt1988001' }, { name: 'Outro filme', year: 2025, id: 'tt2025001' },
    ] }, headers: { 'access-control-allow-origin': '*' } });
  });
  await login(page, catalog);
  await expect.poll(() => hits.length).toBe(1);
  await expect(page.locator('.hero, .hero-wash, .hero-poster')).toHaveCount(0);
  const film = page.locator('.tile-card[data-key="vod:3"]');
  await expect(film).toBeFocused();
  const header = await page.locator('.header').boundingBox();
  expect((await page.locator('.section-title').first().boundingBox()).y).toBeGreaterThanOrEqual(header.height);
  await film.click();
  await expect(page.locator('.detail-plot')).toHaveText('Uma sinopse completa.');
  await expect(page.locator('.detail-poster img')).toHaveAttribute('src', cover);
  await expect(page.locator('.detail-bg img')).toHaveCount(0);
});

test('Hero não bloqueia em uma ficha lenta e dá prioridade ao wallpaper válido do próprio painel', async ({ page }) => {
  await page.clock.install();
  const catalog = data();
  const poster = `${origin}/assets/img/poster-o-confronto.jpg`;
  const backdrop = `${origin}/assets/img/hist-2.jpg`;
  const wallpaper = 'https://images.metahub.space/background/medium/tt1838299/img';
  const details = Promise.withResolvers();
  catalog.get_vod_streams[0].imdb_id = 'tt1838299';
  catalog.get_vod_streams[0].stream_icon = poster;
  catalog.get_vod_info = details.promise;
  await page.route(wallpaper, route => route.fulfill({ path: resolve(root, 'assets/img/hist-1.jpg') }));
  const calls = await login(page, catalog);
  await expect.poll(() => calls).toContain('get_vod_info');
  const img = page.locator('.hero-media img');
  await expect(img).toHaveCount(0);
  try {
    await page.clock.fastForward(2700);
    await expect(img).toHaveAttribute('src', wallpaper);
  } finally { details.resolve({ info: { wallpaper: backdrop, plot: 'Ficha completa' } }); }
  await expect(img).toHaveAttribute('src', backdrop);
  await expect(page.locator('.hero-plot')).toHaveText('Ficha completa');
});

test('Hero rejeita uma resposta vertical mesmo quando o catálogo a identifica como wallpaper', async ({ page }) => {
  const catalog = data();
  const wallpaper = 'https://images.metahub.space/background/medium/tt1113333/img';
  catalog.get_vod_info.info.imdb_id = 'tt1113333';
  await page.route(wallpaper, route => route.fulfill({ path: resolve(root, 'assets/img/poster-o-confronto.jpg') }));
  const loaded = page.waitForResponse(wallpaper);
  await login(page, catalog);
  await (await loaded).finished();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(page.locator('.hero, .hero-dots button')).toHaveCount(0);
  await expect(page.locator('.tile-card[data-key="vod:3"]')).toBeInViewport();
});

test('Info abre programação por dia além dos 12 primeiros itens, sem lotar o card ou exceder 72 horas', async ({ page }) => {
  const catalog = data();
  const now = Date.now();
  const oneHour = 3600000;
  catalog.get_short_epg.epg_listings[0].start_timestamp = now - oneHour;
  catalog.get_short_epg.epg_listings[0].stop_timestamp = now + oneHour;
  catalog.get_simple_data_table = { epg_listings: [
    { title: 'Quarto dia', start_timestamp: now + 73 * oneHour },
    ...Array.from({ length: 17 }, (_, n) => ({
      title: `Programa ${n + 1}`, start_timestamp: now + (1 + n * 4) * oneHour,
      stop_timestamp: n === 16 ? 0 : now + (5 + n * 4) * oneHour,
    })),
  ] };
  const calls = await login(page, catalog);
  await go(page, 'tv');
  const channel = page.locator('.ch-card').first();
  await expect(channel.locator('.ch-epg')).toHaveText('Jornal do dia');
  await expect(channel).not.toContainText('Programa 1');
  expect(calls).not.toContain('get_simple_data_table');
  await channel.focus();
  await page.keyboard.press('i');
  await expect(page.locator('.guide-now')).toHaveText('Jornal do dia');
  await expect(page.locator('.guide-title')).toHaveCount(18);
  await expect(page.locator('.guide-title').nth(1)).toHaveText('Programa 1');
  await expect(page.locator('.guide-title').last()).toHaveText('Programa 17');
  await expect(page.locator('.guide-time').nth(1)).toHaveText(/\d\d:\d\d – \d\d:\d\d/);
  await expect(page.locator('.guide-day').first()).toHaveText(/\d\d\/\d\d/);
  await expect(page.locator('.guide-note')).toContainText('Programação parcial');
  await expect(page.locator('.guide')).not.toContainText('Quarto dia');
  await expect(page.locator('.guide-channels')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.guide-screen')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.guide-program').first()).toBeFocused();
  for (let i = 0; i < 17; i++) await page.keyboard.press('ArrowDown');
  await expect(page.locator('.guide-program').last()).toBeFocused();
  await expect(page.locator('.guide-program').last()).toBeInViewport();
  catalog.get_short_epg = catalog.get_simple_data_table = { epg_listings: [] };
  await page.evaluate(() => { location.hash = '#/detalhe/live/140'; });
  await expect(page.locator('.guide-note')).toHaveText('Programação indisponível no momento.');
  await expect(page.locator('.guide-program')).toHaveCount(0);
});

test('segurar Enter alterna uma vez, mesmo com repetição, e o toque curto continua abrindo o item', async ({ page }) => {
  await page.clock.install();
  await page.goto(`${origin}/index.html?demo=1`);
  const hold = async target => {
    await target.focus();
    await page.keyboard.down('Enter');
    await page.keyboard.down('Enter');
    await page.clock.fastForward(750);
    await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
  };
  await expect(page.locator('.hero-actions .btn-primary')).toBeFocused();
  const movie = page.locator('.tile-card[data-key="vod:130"]');
  await hold(movie);
  await expect(movie.locator('.wl-btn')).toHaveAttribute('aria-pressed', 'true');
  await hold(movie);
  await expect(movie.locator('.wl-btn')).toHaveAttribute('aria-pressed', 'false');
  await go(page, 'series');
  const series = page.locator('.poster-card').first();
  await hold(series);
  await expect(series.locator('.wl-btn')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Enter');
  await expect(page.locator('.detail-title')).toHaveText('CIDADE ESCURA');
  await page.keyboard.press('Escape');
  await go(page, 'watchlist');
  await expect(page.locator('.poster-card')).toHaveCount(1);
  await hold(page.locator('.poster-card'));
  await expect(page.locator('.poster-card')).toHaveCount(0);
  await go(page, 'tv');
  const channel = page.locator('.ch-card').first();
  await hold(channel);
  await expect(channel.locator('.wl-btn')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.player')).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(page.locator('.player.is-preview:not(.is-fill)')).toBeVisible();
  await page.keyboard.press('Escape');
  await go(page, 'home');
  await expect(page.locator('.hero-actions .btn-primary')).toBeFocused();
  await hold(page.locator('.hist-card').first());
  await expect(page.locator('.toasts')).toContainText('Canal removido dos favoritos');
});

test.describe('Tela de toque', () => {
  test.use({ hasTouch: true });
  test('QR Code no celular: toque no PNG original abre o destino sem substituir o login', async ({ page, context }) => {
    // A página aberta pelo link também fica inteiramente local ao teste.
    await context.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '' }));
    await page.setViewportSize({ width: 838, height: 393 });
    await page.goto(`${origin}/index.html`);
    const qr = page.getByRole('link', { name: /QR Code/ });
    const image = qr.locator('img');
    await expect(image).toHaveAttribute('src', './assets/img/wa-link-dlcvup-qr.png');
    await expect(image).toHaveJSProperty('naturalWidth', 1024);
    const bytes = readFileSync(resolve(root, 'assets/img/wa-link-dlcvup-qr.png'));
    expect(createHash('sha256').update(bytes).digest('hex')).toBe('9e4ba7c0b6ed9a657401dcd2a406a789115c8a24ef480e301b50c1023077936e');
    await page.locator('.field input').first().fill('panel.test');
    const opened = page.waitForEvent('popup');
    await image.tap();
    const tab = await opened;
    await expect(tab).toHaveURL('https://wa.link/dlcvup');
    expect(await tab.evaluate(() => [window.opener, document.referrer])).toEqual([null, '']);
    await tab.close();
    await expect(page.locator('.field input').first()).toHaveValue('panel.test');
  });

  test('QR Code na TV: somente a imagem, sem link, foco ou ação por toque', async ({ page, context }) => {
    await page.addInitScript(() => { window.PrimeNative = { canOpenQuickAccess: () => false }; });
    await page.goto(`${origin}/index.html`);
    const qr = page.getByRole('img', { name: /QR Code/ });
    await expect(qr.locator('img')).toHaveJSProperty('naturalHeight', 1024);
    await expect(qr.locator('strong')).toHaveText('QR CODE');
    await expect(qr.locator('span')).toHaveText('ACESSO RÁPIDO');
    await expect(qr).toHaveJSProperty('tabIndex', -1);
    await expect(page.locator('a, .login-qr[data-focus], .login-qr button')).toHaveCount(0);
    const login = page.url();
    await qr.tap();
    await qr.click();
    await expect(page).toHaveURL(login);
    expect(context.pages()).toHaveLength(1);
    await page.locator('.login-btn').focus();
    await page.keyboard.press('ArrowRight');
    // O controle continua navegando pelos campos, sem parar no QR.
    await expect(page.locator('.field input').last()).toBeFocused();
  });

  test('toque longo não abre o item ao soltar; deslizar não adiciona', async ({ page }) => {
    await page.goto(`${origin}/index.html?demo=1`);
    await go(page, 'filmes');
    const client = await page.context().newCDPSession(page);
    const movie = page.locator('.poster-card').first();
    const bounds = await movie.boundingBox();
    const x = bounds.x + bounds.width / 2;
    const y = bounds.y + bounds.height / 2;
    const touch = (type, dx = 0) => client.send('Input.dispatchTouchEvent', {
      type, touchPoints: type === 'touchEnd' ? [] : [{ x: x + dx, y }],
    });
    await touch('touchStart');
    await expect(movie.locator('.wl-btn')).toHaveAttribute('aria-pressed', 'true');
    await touch('touchEnd');
    await expect(movie.locator('.wl-btn')).toHaveAttribute('aria-pressed', 'true');
    await touch('touchStart');
    await touch('touchMove', 36);
    await touch('touchEnd');
    await expect(movie.locator('.wl-btn')).toHaveAttribute('aria-pressed', 'true');
    await movie.tap();
    await expect(page.locator('.detail-title')).toHaveText('SOMBRA DA NOITE');
  });
});

// Medidas em px CSS da interface do celular na 1.1.6. Uma logo horizontal
// também tem de manter o tamanho, não basta a imagem ter sido baixada.
const phoneLayout = {
  640:  { edge: 17.84, brandGap: 13.13, columns: 4, card: 104.34, railGap: 11.02, gridGap: 10.5, logo: [72.25, 39.72] },
  1280: { edge: 40.94, brandGap: 33.48, columns: 5, card: 172.19, railGap: 15.63, gridGap: 18.61, logo: [105.59, 58.05] },
  1920: { edge: 61.41, brandGap: 50.23, columns: 5, card: 258.28, railGap: 23.44, gridGap: 27.91, logo: [158.41, 87.08] },
};

async function checkPhoneLayout(page, width) {
  const ref = phoneLayout[width];
  await page.evaluate(() => document.fonts.ready.then(() => {}));
  const menu = await page.locator('.brand, .nav a, .header-tools > button').evaluateAll(nodes =>
    nodes.map(el => el.getBoundingClientRect().toJSON()));
  expect(menu).toHaveLength(10);
  expect(menu[0].left).toBeCloseTo(ref.edge, 0);
  expect(width - menu.at(-1).right).toBeCloseTo(ref.edge, 0);
  expect(menu[1].left - menu[0].right).toBeCloseTo(ref.brandGap, 0);
  for (const [i, item] of menu.entries()) {
    expect(item.width).toBeGreaterThan(0);
    expect(item.top).toBeGreaterThan(0);
    if (i) expect(item.left).toBeGreaterThan(menu[i - 1].right);
  }

  for (const key of ['ArrowUp', 'ArrowRight', 'ArrowRight']) await page.keyboard.press(key);
  await expect(page.locator('[data-nav=tv]')).toBeFocused();
  await page.keyboard.press('Enter');
  const grid = page.locator('.ch-card');
  await expect(grid.first()).toBeFocused();
  const first = await grid.first().boundingBox();
  const second = await grid.nth(1).boundingBox();
  const below = grid.nth(ref.columns + 1);
  expect(first.width).toBeCloseTo(ref.card, 0);
  expect(second.x - first.x - first.width).toBeCloseTo(ref.gridGap, 0);
  expect((await below.boundingBox()).y - second.y - second.height).toBeCloseTo(ref.gridGap, 0);
  const logo = grid.first().locator('.ch-logo img');
  await expect.poll(() => logo.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  await logo.evaluate(img => img.decode());
  await expect(logo).toHaveCSS('object-fit', 'contain');
  const box = await logo.boundingBox();
  expect(box.width).toBeCloseTo(ref.logo[0], 0);
  expect(box.height).toBeCloseTo(ref.logo[1], 0);
  expect(box.x + box.width / 2).toBeCloseTo(first.x + first.width / 2, 0);

  await page.keyboard.press('ArrowRight');
  await expect(grid.nth(1)).toBeFocused();
  expect(await grid.first().boundingBox()).toEqual(first);
  await page.keyboard.press('ArrowDown');
  await expect(below).toBeFocused();
  await page.keyboard.press('ContextMenu');
  await expect(below.locator('.wl-btn')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowDown');
  // Não deixar o favorito roubar o foco do canal e consumir o próximo OK.
  await expect(below).toBeFocused();
  await expect(below).toHaveCSS('border-top-color', 'rgb(255, 255, 255)');
  await page.keyboard.press('Enter');
  await expect(page.locator('.guide-channels')).toBeFocused();
  await leavePlayer(page);
  await expect(below).toBeFocused();
  // Voltar pelas linhas que saíram da tela sem pular para o menu fixo.
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown');
  const last = grid.nth(5 * ref.columns + 1);
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport({ ratio: .98 });
  for (let i = 4; i >= 0; i--) {
    await page.keyboard.press('ArrowUp');
    await expect(grid.nth(i * ref.columns + 1)).toBeFocused();
  }
  await expect(grid.nth(1)).toBeInViewport({ ratio: .98 });
  await page.keyboard.press('Escape');
  await expect(page.locator('.hero-actions .btn-primary')).toBeFocused();
  await page.keyboard.press('ArrowDown'); // seletor do destaque
  for (const section of ['Filmes em alta', 'Séries em alta', 'Canais']) {
    await page.keyboard.press('ArrowDown');
    const cards = page.locator('.rail-section').filter({ hasText: section }).locator('.rail > button');
    await expect(cards.first()).toBeFocused();
    await expect(cards.first()).toBeInViewport({ ratio: .98 });
    expect((await page.locator('.header').boundingBox()).y).toBe(0);
    const image = cards.first().locator('img');
    await image.evaluate(img => img.decode());
    // Medir os dois vizinhos no mesmo quadro, mesmo durante o scroll-snap.
    const [card, next, art] = await cards.evaluateAll(([a, b]) =>
      [a, b, a.querySelector('img')].map(node => node.getBoundingClientRect().toJSON()));
    expect(card.width).toBeCloseTo(ref.card, 0);
    expect(card.height).toBeCloseTo(ref.card * 218 / 187, 0);
    expect(next.left - card.right).toBeCloseTo(ref.railGap, 0);
    expect(art.width).toBeCloseTo(card.width - 2, 0);
    expect(art.height).toBeGreaterThan(.65 * card.height);
    await expect(image).toHaveCSS('object-fit', 'contain');
  }
  for (const i of [1, 0]) {
    await page.keyboard.press('ArrowUp');
    const card = page.locator('.rail').nth(i).locator('button').first();
    await expect(card).toBeFocused();
    await expect(card).toBeInViewport({ ratio: .98 });
  }
}

// Saídas HDMI de 720p, 1080p e 4K. O WebView trabalha com pixels lógicos,
// não com a resolução física anunciada pelo aparelho.
for (const [device, model, width, height, scale] of [
  ['TV Box', 'Android 9', 640, 360, 2],
  ['Stick', 'Android 11; AFTMM', 1280, 720, 1.5],
  ['TV', 'Android 12; Android TV', 1920, 1080, 2],
]) test.describe(`Encaixe HDMI — ${device}`, () => {
  test.use({ viewport: { width, height }, deviceScaleFactor: scale, isMobile: true,
    userAgent: `Mozilla/5.0 (Linux; ${model}; wv) AppleWebKit/537.36` });
  test('login, QR, cabeçalho e grades com as medidas do celular e navegação por controle', async ({ page }, info) => {
    if (device === 'TV Box') {
      // Padrões do Chromium 83: botões sem stretch, sem inset nem gap em Flex.
      await page.route(`${origin}/css/*.css`, route => {
        const file = new URL(route.request().url()).pathname.split('/').pop();
        const css = readFileSync(resolve(root, 'css', file), 'utf8');
        const defaults = file === 'base.css' ? `button{align-items:flex-start}
          .header,.header-tools,.nav,.rail,.side-list{gap:0!important}` : '';
        return route.fulfill({ contentType: 'text/css', body: defaults + css.replace(/\binset:[^;{}]+;?/g, '') });
      });
    }
    // O Stick também precisa ser reconhecido quando o firmware anuncia toque.
    await page.addInitScript(touch => {
      window.PrimeNative = { canOpenQuickAccess: () => touch, readUsers: () => '' };
    }, device === 'Stick');
    await page.goto(`${origin}/index.html`);
    await expect(page.locator('#splash')).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready.then(() => {}));
    const code = page.locator('.login-qr');
    await expect(code).toHaveAttribute('role', 'img');
    await expect(code.locator('img')).toHaveJSProperty('naturalWidth', 1024);
    await expect(code).toHaveJSProperty('tabIndex', -1);
    const safe = async (selector, side = .05) => {
      const rect = await page.locator(selector).boundingBox();
      expect(rect, selector).not.toBeNull();
      expect(rect.x, selector).toBeGreaterThanOrEqual(side * width - 1);
      expect(rect.y, selector).toBeGreaterThanOrEqual(.05 * height - 1);
      expect(rect.x + rect.width, selector).toBeLessThanOrEqual((1 - side) * width + 1);
      expect(rect.y + rect.height, selector).toBeLessThanOrEqual(.95 * height + 1);
      return rect;
    };
    const card = await safe('.login-card');
    const users = await safe('.login-users');
    const enter = await safe('.login-btn');
    // A moldura original chega a 4,1% da borda. Todo o conteúdo do QR,
    // inclusive os dizeres, precisa ficar nos 90% centrais.
    const qr = await safe('.login-qr', .04);
    await safe('.login-qr strong');
    await safe('.login-qr span');
    const matrix = await safe('.login-qr-code');
    expect(card.x + card.width / 2).toBeCloseTo(width / 2, 0);
    expect(card.y + card.height / 2).toBeCloseTo(height / 2, 0);
    expect(users.y).toBeCloseTo(enter.y, 0);
    expect(users.x + users.width).toBeLessThan(card.x);
    expect(qr.x).toBeGreaterThan(card.x + card.width);
    expect(matrix.width).toBeCloseTo(matrix.height, 0);
    expect(matrix.width).toBeGreaterThan(.14 * width);
    // Gerar o PNG de 3840 × 2160 por software pode levar mais tempo que uma
    // ação de controle. Não alterar os prazos de navegação ou de foco.
    test.setTimeout(35000);
    await info.attach('login', { body: await page.screenshot({ timeout: 15000 }), contentType: 'image/png' });

    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('.login-users')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('.users-empty')).toBeVisible();
    await safe('.users-panel');
    await page.keyboard.press('Escape');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.field input').first()).toBeFocused();
    for (const target of ['input[autocomplete=username]', 'input[type=password]', '.login-btn', 'button.login-link']) {
      await page.keyboard.press('ArrowDown');
      await expect(page.locator(target)).toBeFocused();
    }
    await page.keyboard.press('Enter');
    await expect(page.locator('.hero-actions .btn-primary')).toBeFocused();
    await checkPhoneLayout(page, width);
  });
});

test('Usuários fica à esquerda e o teclado não desloca o formulário de login', async ({ page }) => {
  await page.goto(`${origin}/index.html`);
  await expect(page.locator('#splash')).toHaveCount(0);
  const userButton = page.getByRole('button', { name: 'USUÁRIOS' });
  const card = page.locator('.login-card');
  const qr = page.locator('.login-qr');
  const password = page.locator('.field input').last();
  for (const [width, height] of [[1376, 768], [800, 450], [640, 360], [720, 320], [568, 320], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(() => document.querySelector('.login').offsetHeight === innerHeight);
    const button = await userButton.boundingBox();
    const entry = await page.locator('.login-btn').boundingBox();
    expect(button.x).toBeGreaterThanOrEqual(0);
    expect(button.x + button.width).toBeLessThan(entry.x);
    expect(button.y).toBeCloseTo(entry.y, 0);
    expect(entry.y + entry.height).toBeLessThan(height);
    const initial = await card.boundingBox();
    const code = await qr.boundingBox();
    if (width === 1376) expect([code.x, code.y, code.width, code.height].map(Math.round)).toEqual([1053, 203, 266, 330]);
    if (width > height) expect(code.x).toBeGreaterThan(initial.x + initial.width);
    else expect(code.y).toBeGreaterThan(initial.y + initial.height);
    expect(code.x + code.width).toBeLessThan(width);
    expect(code.y + code.height).toBeLessThan(height);
    await password.focus();
    await page.setViewportSize({ width, height: Math.round(height * .52) });
    await page.keyboard.type('exemplo');
    expect(await card.boundingBox()).toEqual(initial);
    expect(await userButton.boundingBox()).toEqual(button);
    expect(await qr.boundingBox()).toEqual(code);
    await page.setViewportSize({ width, height });
  }
  await page.locator('.field input').first().focus();
  await page.keyboard.press('ArrowLeft');
  await expect(userButton).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.users-empty')).toContainText('Nenhum usuário salvo');
  await leavePlayer(page);
  await expect(userButton).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.field input').first()).toBeFocused();
});

test('Usuários: sair, reabrir, trocar e remover somente a conta selecionada', async ({ page }) => {
  test.setTimeout(30000);
  const catalog = data();
  catalog.get_vod_info.info.backdrop_path = `${origin}/assets/img/hist-1.jpg`;
  const calls = await login(page, catalog);
  const logout = async () => {
    await page.locator('.header .avatar').click();
    await page.getByText('Sair da conta').click();
    await expect(page.locator('.login-form')).toBeVisible();
  };
  const accounts = page.locator('.users-select');
  await logout();
  await page.reload();
  await page.locator('.login-users').click();
  await expect(accounts).toHaveCount(1);
  await expect(accounts).toHaveText('testehttps://panel.test');
  await expect(accounts).toBeFocused();
  await expect(page.locator('.users-layer')).not.toContainText('simulado');
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain('simulado');
  await page.keyboard.press('Enter');
  await expect(page.locator('.hero-title')).toBeVisible();
  expect(calls.filter(action => action === 'login')).toHaveLength(2);
  await logout();
  await page.locator('.field input').nth(0).fill('https://panel.test/');
  await page.locator('.field input').nth(1).fill('outra');
  await page.locator('.field input').nth(2).fill('dado-de-teste');
  await page.locator('.login-btn').click();
  await expect(page.locator('.header .avatar')).toHaveText('OU');
  await logout();
  await page.locator('.login-users').click();
  await expect(accounts).toHaveCount(2);
  await expect(accounts.first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(accounts.last()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.header .avatar')).toHaveText('TE');
  await logout();
  await page.locator('.login-users').click();
  await expect(accounts.first()).toBeFocused();
  await page.keyboard.press('ArrowRight');
  const remove = page.locator('.users-remove').first();
  await expect(remove).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(remove).toHaveText('Confirmar');
  await page.keyboard.press('Enter');
  await expect(accounts).toHaveCount(1);
  await expect(accounts).toContainText('outra');
  await page.reload();
  await page.locator('.login-users').click();
  await expect(accounts).toHaveCount(1);
  catalog.login = { user_info: { auth: 0 } };
  await accounts.click();
  await expect(page.locator('.login-msg')).toContainText('inválidos');
  await expect(page.locator('.field input').last()).toHaveValue('');
  await expect(page.locator('.field input').nth(1)).toHaveValue('outra');
});

test('guia por controle: categoria, EPG, mesma transmissão e retorno ao card e à Home', async ({ page }) => {
  await page.goto(`${origin}/index.html?demo=1`);
  const history = page.locator('.hist-card[data-key="live:1"]');
  await history.click();
  const guide = page.locator('.player.is-preview');
  await expect(guide.locator('button, [role=button], img[src*="prime-on-"]')).toHaveCount(0);
  await expect(guide.locator('.guide-name')).toHaveText('TV GLOBO HD');
  await expect(guide.locator('.guide-program')).toHaveCount(6);
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.guide-category')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.guide-category')).toHaveText('ESPORTES');
  await expect(guide.locator('.guide-category')).toBeFocused();
  await expect(guide.locator('.guide-channel.is-cursor b')).toHaveText('ESPN');
  await expect(guide.locator('.guide-channel[aria-selected=true]')).toHaveCount(0);
  await expect(guide.locator('.signal-name')).toHaveText('TV GLOBO HD');
  await page.keyboard.press('ArrowLeft');
  await expect(guide.locator('.guide-category')).toHaveText('TODOS OS CANAIS');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(guide.locator('.guide-channel.is-cursor b')).toHaveText('SPORTV');
  await expect(guide.locator('.guide-title').first()).toHaveText('Rodada ao Vivo');
  await expect(guide.locator('.guide-program')).toHaveCount(6);
  await expect(guide.locator('.guide-name')).toHaveText('TV GLOBO HD');
  await expect(guide.locator('.guide-now')).toHaveText('Jornal Nacional');
  await expect(guide.locator('.signal-name')).toHaveText('TV GLOBO HD');
  await page.keyboard.press('i');
  await expect(page.locator('.guide-program').first()).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  await expect(guide.locator('.signal-name')).toHaveText('SPORTV');
  await expect(guide.locator('.guide-channel[aria-selected=true] b')).toHaveText('SPORTV');
  await page.keyboard.press('Enter');
  await expect(page.locator('.player-title')).toHaveText('SPORTV');
  await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ChannelUp' })));
  await expect(page.locator('.player-title')).toHaveText('ESPN');
  await leavePlayer(page);
  await expect(guide.locator('.guide-name')).toHaveText('ESPN');
  await expect(guide.locator('.guide-channels')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(history).toBeFocused();
  await page.locator('.search-field').click();
  await page.locator('.search-input-wrap input').fill('Globo HD');
  await page.locator('.search-overlay .ch-card').first().click();
  await expect(guide.locator('.guide-name')).toHaveText('TV GLOBO HD');
  await expect(page.locator('.search-overlay')).toHaveCount(0);
  await leavePlayer(page);
  await go(page, 'tv');
  await page.locator('[data-cat="news"]').click();
  const selected = page.locator('.ch-card').nth(1);
  await selected.click();
  await expect(page.locator('.guide-category')).toHaveText('NOTÍCIAS');
  await leavePlayer(page);
  await expect(selected).toBeFocused();
});

test('EPG independe de vídeo com erro e descarta horários atrasados ao trocar de canal', async ({ page }) => {
  await page.addInitScript(() => {
    window.PrimeNative = {
      apiVersion: () => 2,
      mediaStart(id) { setTimeout(() => window.primeMediaEvent?.(id, 'error', 0, 0, 0, 'network'), 10); },
      mediaStop() {},
    };
  });
  const gate = Promise.withResolvers();
  const now = Date.now();
  const catalog = data();
  catalog.get_simple_data_table = gate.promise;
  catalog.get_short_epg = [{ title: 'Ainda no ar', start: now - 10000, stop: now + 60000, desc: 'Noticiário' }];
  const calls = await login(page, catalog, true);
  await go(page, 'tv');
  await page.locator('.ch-card').first().click();
  await expect.poll(() => calls).toContain('get_simple_data_table');
  await expect(page.locator('.guide-status')).toHaveText('Transmissão indisponível.');
  await expect(page.locator('.player button')).toHaveCount(0);
  await expect(page.locator('.guide-title').first()).toHaveText('Ainda no ar');
  await expect(page.locator('.guide-desc').first()).toHaveText('Noticiário');
  catalog.get_simple_data_table = { data: { programs: [{ title: 'Agenda do segundo', start: now + 60000, end: now + 120000 }] } };
  await page.locator('.guide-channel[data-index="1"]').click();
  await expect(page.locator('.guide-title').last()).toHaveText('Agenda do segundo');
  gate.resolve([{ title: 'Resposta antiga', start: now + 60000, stop: now + 180000 }]);
  await page.waitForTimeout(250);
  await expect(page.locator('.guide-epg')).not.toContainText('Resposta antiga');
  await expect(page.locator('.guide-name')).toHaveText('Canal 2');
  await page.evaluate(() => window.primeSuspend());
  await expect(page.locator('.player')).toHaveCount(0);
});

test.describe('Toque no guia de TV', () => {
  test.use({ hasTouch: true });
  test('toques no vídeo mostram o HUD sem pausar nem retomar a transmissão', async ({ page }) => {
    await page.clock.install();
    await page.goto(`${origin}/index.html?demo=1#/tv`);
    await page.locator('.ch-card').first().tap();
    await page.locator('.guide-screen').tap();
    const player = page.locator('.player');
    const button = player.locator('.pbtn.is-main');
    await expect(button).toHaveAttribute('aria-label', 'Pausar');
    await page.clock.fastForward(3500);
    await expect(player).toHaveClass(/is-idle/);
    await player.locator('.player-frame').tap({ position: { x: 250, y: 320 } });
    await expect(player).not.toHaveClass(/is-idle/);
    await player.locator('.player-frame').tap({ position: { x: 250, y: 320 } });
    await expect(player).toHaveClass(/is-idle/);
    await expect(button).toHaveAttribute('aria-label', 'Pausar');
    await player.locator('.player-frame').tap({ position: { x: 250, y: 320 } });
    await button.tap();
    await expect(button).toHaveAttribute('aria-label', 'Reproduzir');
    await player.locator('.player-frame').tap({ position: { x: 250, y: 320 } });
    await expect(player).toHaveClass(/is-idle/);
    await expect(button).toHaveAttribute('aria-label', 'Reproduzir');
    await player.locator('.player-frame').tap({ position: { x: 250, y: 320 } });
    await button.tap();
    await expect(button).toHaveAttribute('aria-label', 'Pausar');
  });

  test('prévia acima da programação, sem botões, e ida e volta ao vídeo por toque', async ({ page }) => {
    await page.goto(`${origin}/index.html?demo=1#/tv`);
    await page.locator('.ch-card').first().tap();
    const guide = page.locator('.player.is-preview');
    for (const [width, height] of [[1376, 768], [800, 450], [640, 360], [720, 320], [390, 844]]) {
      await page.setViewportSize({ width, height });
      const box = await guide.locator('.guide-screen').boundingBox();
      const epg = await guide.locator('.guide-epg').boundingBox();
      expect(box.width / box.height).toBeCloseTo(16 / 9, 2);
      expect(epg.y).toBeGreaterThanOrEqual(box.y + box.height);
      expect(epg.height).toBeGreaterThan(100);
      expect(epg.y + epg.height).toBeLessThanOrEqual(height);
      await expect(guide.locator('.is-current')).toBeInViewport();
      await expect(guide.locator('button, [role=button]')).toHaveCount(0);
    }
    const folder = guide.locator('.guide-category');
    const size = await folder.boundingBox();
    await folder.tap({ position: { x: size.width - 8, y: size.height / 2 } });
    await expect(folder).toHaveText('ESPORTES');
    await expect(guide.locator('.guide-program')).toHaveCount(6);
    await expect(guide.locator('.signal-name')).toHaveText('TV GLOBO HD');
    await folder.tap({ position: { x: 8, y: size.height / 2 } });
    await expect(folder).toHaveText('TODOS OS CANAIS');
    await page.locator('.guide-channel[data-index="1"]').tap();
    await expect(guide.locator('.signal-name')).toHaveText('ESPN');
    await guide.locator('.guide-screen').tap();
    await expect(page.locator('.player-title')).toHaveText('ESPN');
    await page.locator('.player-top-actions button').tap();
    await expect(guide.locator('.guide-title').first()).toHaveText('SportsCenter');
    await page.locator('.guide-channel[aria-selected=true]').tap();
    await expect(page.locator('.player-title')).toHaveText('ESPN');
    await page.locator('.player-top-actions button').tap();
    await guide.locator('.guide-brand').tap();
    await expect(page.locator('.player')).toHaveCount(0);
  });
});

test('filme HLS: seleciona uma variante real, troca de áudio e ativa/desativa WebVTT', async ({ page }) => {
  const supported = await page.evaluate(() => MediaSource.isTypeSupported('video/mp4; codecs="avc1.42E01E, mp4a.40.2"'));
  test.skip(!supported, 'Chromium sem suporte a H.264/AAC');
  const segment = (source, args) => execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', source, '-t', '24',
    ...args, '-muxdelay', '0', '-f', 'mpegts', 'pipe:1']);
  const video = size => segment(`color=c=gray:s=${size}:r=15`, ['-c:v', 'libx264', '-profile:v', 'baseline', '-preset', 'ultrafast', '-g', '15']);
  const audio = hz => segment(`sine=frequency=${hz}`, ['-c:a', 'aac', '-b:a', '64k', '-ac', '2']);
  const headers = { 'access-control-allow-origin': '*' };
  const media = {
    'a.ts': video('160x90'), 'b.ts': video('320x180'), 'pt.ts': audio(300), 'en.ts': audio(600),
    'frase.vtt': 'WEBVTT\n\n00:00:00.000 --> 00:00:23.000\nFrase local do filme.\n\n',
  };
  const manifest = [
    '#EXTM3U', '#EXT-X-VERSION:3',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="voz",NAME="Português",LANGUAGE="pt",DEFAULT=YES,AUTOSELECT=YES,URI="pt.m3u8"',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="voz",NAME="Inglês",LANGUAGE="en",DEFAULT=NO,AUTOSELECT=YES,URI="en.m3u8"',
    '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="texto",NAME="Português (CC)",LANGUAGE="pt",DEFAULT=NO,URI="frase.m3u8"',
    '#EXT-X-STREAM-INF:BANDWIDTH=150000,RESOLUTION=160x90,CODECS="avc1.42E01E,mp4a.40.2",AUDIO="voz",SUBTITLES="texto"', 'a.m3u8',
    '#EXT-X-STREAM-INF:BANDWIDTH=300000,RESOLUTION=320x180,CODECS="avc1.42E01E,mp4a.40.2",AUDIO="voz",SUBTITLES="texto"', 'b.m3u8',
  ].join('\n') + '\n';
  const requests = [];
  await page.route('https://panel.test/movie/**', route => {
    const file = new URL(route.request().url()).pathname.split('/').pop();
    requests.push(file);
    if (file in media) return route.fulfill({ headers, body: media[file], contentType: file.endsWith('.vtt') ? 'text/vtt' : 'video/mp2t' });
    const resource = file === 'frase.m3u8' ? 'frase.vtt' : file.replace('.m3u8', '.ts');
    const playlist = '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-PLAYLIST-TYPE:VOD\n#EXT-X-TARGETDURATION:24\n#EXTINF:24,\n' + resource + '\n#EXT-X-ENDLIST\n';
    return route.fulfill({ headers, contentType: 'application/vnd.apple.mpegurl', body: file === '3.m3u8' ? manifest : playlist });
  });
  const catalog = data();
  catalog.get_vod_streams[0].container_extension = 'm3u8';
  catalog.get_vod_info.info.backdrop_path = `${origin}/assets/img/hist-1.jpg`;
  await login(page, catalog);
  await page.locator('.hero-actions .btn-primary').click();
  const el = page.locator('.player-frame video');
  await expect.poll(() => el.evaluate(v => v.currentTime)).toBeGreaterThan(0);
  const change = await el.evaluate(v => v.videoHeight === 180 ? 90 : 180);
  await page.locator('.quality-button').click();
  await expect(page.locator('.pmenu [aria-pressed=true]')).toHaveText('Automática');
  await page.locator('.pmenu-option').filter({ hasText: `${change}p` }).click();
  await expect.poll(() => el.evaluate(v => v.videoHeight)).toBe(change);
  await expect(page.locator('.player-resolution')).toHaveText(`${change}p`);
  await page.locator('.tracks-button').click();
  await page.locator('.pmenu-option').filter({ hasText: 'Inglês' }).click();
  await expect.poll(() => requests).toContain('en.ts');
  await page.locator('.tracks-button').click();
  await expect(page.locator('.pmenu [data-value="audio:1"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.pmenu-option').filter({ hasText: 'Português (CC)' }).click();
  await expect.poll(() => requests).toContain('frase.vtt');
  await expect.poll(() => el.evaluate(v => Array.from(v.textTracks).some(t => t.mode === 'showing' && t.cues?.[0]?.text === 'Frase local do filme.'))).toBe(true);
  await page.locator('.tracks-button').click();
  await page.locator('.pmenu-option').filter({ hasText: 'Desativadas' }).click();
  await expect.poll(() => el.evaluate(v => Array.from(v.textTracks).every(t => t.mode !== 'showing'))).toBe(true);
  await page.locator('.quality-button').click();
  await page.locator('.pmenu-option').filter({ hasText: 'Automática' }).click();
  await leavePlayer(page);
  await expect(el).toHaveCount(0);
});

test('splash de TV só conta o tempo depois de decodificar a imagem inteira, com e sem sessão', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (Linux; Android 9; AFTMM; wv) Chrome/83 Mobile' });
    window.PrimeNative = { splashReady: () => { window.dismissedAt = performance.now(); } };
    const decode = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = async function() {
      if (this.id === 'splash') await new Promise(resolve => { window.finishImage = resolve; });
      return decode.call(this);
    };
  });
  const image = page.locator('#splash');
  const frame = data => execFileSync('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-vf', 'scale=64:36', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'], { input: data });
  const expected = frame(readFileSync('web/assets/img/prime-on-splash.png'));
  for (const route of ['', '?demo=1']) {
    await page.goto(`${origin}/index.html${route}`);
    await page.waitForFunction(() => !!window.finishImage);
    await expect(image).toHaveCSS('object-fit', 'contain');
    if (!route) await page.waitForTimeout(1200);
    await expect(image).not.toHaveClass(/is-ready/);
    const readyAt = await page.evaluate(() => { window.finishImage(); return performance.now(); });
    await expect(image).toHaveClass(/is-ready/);
    // A captura é da janela composta, incluindo o centro e as linhas de baixo.
    const pixels = frame(await page.screenshot());
    expect(pixels.length).toBe(expected.length);
    const delta = pixels.reduce((sum, v, i) => sum + Math.abs(v - expected[i]), 0) / pixels.length;
    expect(delta).toBeLessThan(3);
    await expect(image).toHaveCount(0);
    expect((await page.evaluate(() => window.dismissedAt)) - readyAt).toBeGreaterThanOrEqual(1750);
    await expect(page.locator(route ? '.hero-title' : '.login-card')).toBeVisible();
  }
});

test('série do painel: temporadas, próximo episódio, retomada independente e descarte de eventos antigos', async ({ page }) => {
  const catalog = data();
  catalog.get_vod_streams = [];
  catalog.get_series_info.episodes = {
    1: [{ id: 50, episode_num: 8, title: 'A saída' }],
    2: [{ id: 51, episode_num: 1, title: 'Chegada', container_extension: 'mkv' }, { id: 52, episode_num: 3, title: 'Viagem' }],
  };
  await page.addInitScript(() => {
    const log = window.log = [];
    window.PrimeNative = {
      apiVersion: () => 2, isPhone: () => false,
      mediaStart(id, url, pos) {
        log.push([id, new URL(url).pathname, pos]);
        window.primeMediaEvent(id, 'playing', pos, 600, 100, '');
        window.primeMediaEvent(id, 'features', pos, 600, 100, '', { height: 720, width: 1280, audio: [
          { id: 4, language: 'por', selected: true }, { id: 7, language: 'eng' },
        ], subtitles: [{ id: 8, language: 'por' }] });
      },
      mediaSelect(id, kind, index) {
        log.push([id, kind, index]);
        if (kind === 'subtitles') window.primeMediaEvent(id, 'caption', 0, 0, 0, '', { text: 'Legenda <b>original</b>' });
      },
      mediaSeek(id, pos) { log.push([id, 'seek', pos]); },
      mediaSpeed(id, rate) { log.push([id, 'speed', rate]); },
      mediaStop(id) { log.push([id, 'stop']); },
    };
  });
  await login(page, catalog, true);
  await page.locator('.hero-actions .btn-primary').click();
  const ep = page.locator('.player-sub');
  await expect(page.locator('.player-title')).toHaveText('A Série');
  await expect(ep).toHaveText('S01E08 • A saída');
  await page.locator('.seek-input').fill('77');
  await page.locator('.speed-button').click();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.locator('.speed-button')).toContainText('1.25x');
  await page.locator('.next-episode').click();
  await expect(ep).toHaveText('S02E01 • Chegada');
  expect(await page.evaluate(() => window.log)).toEqual([
    [1, '/series/teste/simulado/50.mp4', 0], [1, 'seek', 77], [1, 'speed', 1.25], [1, 'stop'],
    [2, '/series/teste/simulado/51.mkv', 0], [2, 'speed', 1.25],
  ]);
  await page.locator('.player [aria-label="Configurações"]').click();
  await page.locator('.pmenu-option').filter({ hasText: 'Áudio e legendas' }).click();
  await page.locator('[data-value="audio:7"]').click();
  await page.locator('.player [aria-label="Configurações"]').click();
  await page.locator('.pmenu-option').filter({ hasText: 'Áudio e legendas' }).click();
  await page.locator('[data-value="subtitles:8"]').click();
  await expect(page.locator('.player-caption')).toHaveText('Legenda <b>original</b>');
  await expect(page.locator('.player-caption b')).toHaveCount(0);
  expect(await page.evaluate(() => window.log.slice(-2))).toEqual([[2, 'audio', 7], [2, 'subtitles', 8]]);
  await page.locator('.seek-input').fill('33');
  await page.locator('.next-episode').click();
  await expect(ep).toHaveText('S02E03 • Viagem');
  await expect(page.locator('.player-caption')).toBeEmpty();
  await expect(page.locator('.next-episode')).toBeHidden();
  await page.evaluate(() => window.primeMediaEvent(2, 'error', 0, 0, 0, 'network'));
  await expect(page.locator('.player-error')).not.toBeVisible();
  await page.locator('.episodes-button').click();
  await expect(page.locator('.player-season')).toHaveText('Temporada 2');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.player-season')).toHaveText('Temporada 1');
  await page.keyboard.press('Enter');
  await expect(ep).toHaveText('S01E08 • A saída');
  await expect(page.locator('.seek-input')).toHaveValue('77');
  await page.locator('.episodes-button').click();
  await page.locator('[aria-label="Próxima temporada"]').click();
  await page.locator('.pmenu-option').first().click();
  await expect(page.locator('.seek-input')).toHaveValue('33');
  await page.locator('.player-back').click();
  await expect(page.locator('.hero-actions .btn-primary')).toBeFocused();
  await page.locator('.hero-actions .btn-primary').click();
  await expect(ep).toHaveText('S02E01 • Chegada');
  expect(await page.evaluate(() => window.log.filter(e => e[1].startsWith('/')).at(-1))).toEqual([6, '/series/teste/simulado/51.mkv', 33]);
  await page.evaluate(() => window.primeSuspend());
  await expect(page.locator('.player')).toHaveCount(0);
  expect(await page.evaluate(() => window.log.filter(e => e[1] === 'stop').map(e => e[0]))).toEqual([1, 2, 3, 4, 5, 6]);
});

test('EPG em tela cheia acompanha o canal no ar e rola sem sintonizar, mesmo com outro cursor', async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => {
    window.log = [];
    window.PrimeNative = {
      apiVersion: () => 2, isPhone: () => false,
      mediaStart(id, url) {
        window.log.push([id, new URL(url).pathname]);
        window.primeMediaEvent(id, 'playing', 0, 0, 0, '');
      },
      mediaStop(id) { window.log.push([id, 'stop']); },
      mediaPlay(id, on) { window.primeMediaEvent(id, on ? 'playing' : 'paused', 0, 0, 0, ''); },
    };
  });
  const catalog = data();
  catalog.get_series = catalog.get_vod_streams = [];
  const start = Date.now() - 30000;
  const programs = Array.from({ length: 24 }, (_, i) => ({
    title: `Programa ${i}`, desc: `Descrição ${i}`, start: start + 60000 * i, end: start + 60000 * (i + 1),
  }));
  catalog.get_simple_data_table = programs;
  catalog.get_short_epg = [programs[0]];
  await login(page, catalog, true);
  await page.locator('.hero-actions .btn-primary').click();
  await expect(page.locator('.guide-program')).toHaveCount(24);
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.guide-channel.is-cursor b')).toHaveText('Canal 2');
  await page.locator('.guide-screen').click();
  const panel = page.locator('.player-epg');
  const rows = panel.locator('.epg-program');
  await expect(rows).toHaveCount(24);
  await expect(page.locator('.player-number')).toHaveText('001');
  await expect(page.locator('.player-title')).toHaveText('Canal 1');
  await expect(page.locator('.player-sub')).toHaveText('Programa 0');
  await expect(rows.first()).toContainText('Agora:');
  await expect(rows.nth(1)).toContainText('A seguir:');
  expect(await page.locator('.epg-progress i').evaluate(el => el.clientWidth / el.parentNode.clientWidth)).toBeGreaterThan(.45);
  await panel.locator('[aria-label="Descer programação"]').click();
  await expect.poll(() => panel.locator('.epg-rows').evaluate(r => r.scrollTop)).toBeGreaterThan(0);
  await panel.locator('[aria-label="Subir programação"]').click();
  await page.locator('.player-frame').click({ position: { x: 280, y: 250 } });
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowDown');
  await expect(rows.nth(11)).toBeFocused();
  await expect(rows.nth(11)).toBeInViewport({ ratio: .97 });
  await page.keyboard.press('Enter');
  await expect(page.locator('.pmenu')).toContainText('Descrição 11');
  await leavePlayer(page);
  await expect(rows.nth(11)).toBeFocused();
  await page.locator('.epg-toggle').click();
  await expect(panel).toBeHidden();
  await page.locator('.epg-toggle').click();
  await page.clock.fastForward(40000);
  await page.keyboard.press('i');
  await expect(page.locator('.player-sub')).toHaveText('Programa 1');
  await expect(rows.first()).toContainText('Programa 1');
  await page.locator('.channel-button').click();
  await expect(page.locator('.guide-channels')).toBeFocused();
  await expect(page.locator('.guide-name')).toHaveText('Canal 1');
  expect(await page.evaluate(() => window.log)).toEqual([[1, '/live/teste/simulado/12.m3u8']]);
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => window.log.at(-1))).toEqual([1, 'stop']);
});

test.describe('Tipo de aparelho durante a reprodução', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 800, height: 360 } });

  test('TV, box, Fire Stick, tablet e desktop com toque não habilitam ajustes móveis nem por atalho', async ({ page }) => {
    await page.addInitScript(() => {
      window.adjustments = [];
      window.PrimeNative = {
        apiVersion: () => 2, isPhone: () => false,
        mediaStart(id) { window.primeMediaEvent(id, 'playing', 0, 300, 0, ''); },
        mediaStop() {}, mediaVolume() { window.adjustments.push('volume'); }, setBrightness() { window.adjustments.push('brilho'); },
      };
    });
    const catalog = data();
    catalog.get_vod_info.info.backdrop_path = `${origin}/assets/img/hist-1.jpg`;
    await login(page, catalog, true);
    for (const userAgent of ['Android; AFTMM Mobile', 'Android TV Mobile', 'Android; TV Box Mobile', 'Android; Tablet', 'Windows NT', 'Android Mobile']) {
      await page.evaluate(value => Object.defineProperty(navigator, 'userAgent', { value, configurable: true }), userAgent);
      await page.locator('.hero-actions .btn-primary').click();
      await expect(page.locator('.player-title')).toHaveText('O Filme');
      await expect(page.locator('.player-level, .player [aria-label="Volume"], .player [aria-label="Brilho"]')).toHaveCount(0);
      await page.keyboard.press('m');
      await leavePlayer(page);
    }
    expect(await page.evaluate(() => window.adjustments)).toEqual([]);
  });

  test('sem ponte: não há barras nem atalhos de volume ou brilho em qualquer aparelho', async ({ page }) => {
    await page.goto(`${origin}/index.html?demo=1`);
    for (const userAgent of ['Android; AFTMM Mobile', 'Android TV Mobile', 'Android; TV Box Mobile', 'Android; Tablet', 'Windows NT', 'Android Mobile']) {
      await page.evaluate(value => Object.defineProperty(navigator, 'userAgent', { value, configurable: true }), userAgent);
      await page.locator('.hero-actions .btn-primary').tap();
      await expect(page.locator('.player')).toBeVisible();
      await expect(page.locator('.player-level, .player [aria-label="Volume"], .player [aria-label="Brilho"]')).toHaveCount(0);
      await leavePlayer(page);
    }
  });
});

test('pastas de TV mudam sem esperar EPG e descartam consultas das pastas atravessadas', async ({ page }) => {
  const catalog = data();
  catalog.get_live_categories = [1, 2, 3].map(n => ({ category_id: n, category_name: `Pasta ${n}` }));
  catalog.get_live_streams = [1, 2, 3].flatMap(n => Array.from({ length: 8 }, (_, i) => ({
    stream_id: n * 100 + i, name: `Canal ${n}-${i}`, category_id: n,
  })));
  const calls = [];
  const gate = Promise.withResolvers();
  await page.route('https://panel.test/player_api.php*', async route => {
    const url = new URL(route.request().url());
    const action = url.searchParams.get('action') || 'login';
    if (action === 'get_short_epg') {
      calls.push(url.searchParams.get('stream_id'));
      await gate.promise;
    }
    const body = await catalog[action];
    if (!body) return route.abort();
    await route.fulfill({ json: body, headers: { 'access-control-allow-origin': '*' } }).catch(() => {});
  });
  try {
    await page.goto(`${origin}/index.html`);
    await page.locator('.field input').nth(0).fill('panel.test');
    await page.locator('.field input').nth(1).fill('teste');
    await page.locator('.field input').nth(2).fill('simulado');
    await page.locator('.login-btn').click();
    await expect(page.locator('[data-nav=home].is-active')).toBeVisible();
    await go(page, 'tv');
    // Uma única tarefa atravessa duas pastas sem esperar a rede nem o timer.
    await page.evaluate(() => {
      document.querySelector('[data-cat="1"]').click();
      document.querySelector('[data-cat="2"]').click();
      document.querySelector('[data-cat="3"]').click();
    });
    await expect(page.locator('.ch-card').first()).toContainText('Canal 3-0');
    await expect.poll(() => calls.length).toBeGreaterThan(0);
    expect(calls.every(id => Number(id) >= 300)).toBe(true);
    expect(calls.length).toBeLessThanOrEqual(3);
    gate.resolve();
    await expect(page.locator('.ch-card').first().locator('.ch-epg')).toHaveText('Jornal do dia');
    const firstCount = calls.filter(id => id === '300').length;
    await page.locator('[data-cat="2"]').click();
    await page.locator('[data-cat="3"]').click();
    await expect(page.locator('.ch-card').first().locator('.ch-epg')).toHaveText('Jornal do dia', { timeout: 1000 });
    await page.waitForTimeout(600);
    expect(calls.filter(id => id === '300')).toHaveLength(firstCount);
  } finally { gate.resolve(); }
});

for (const [width, height] of [[640, 360], [1280, 720], [1920, 1080]]) {
  test(`controle entra nos Favoritos e nas Watch Lists sem focar pesquisa (${width}x${height})`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(`${origin}/index.html?demo=1`);
    for (const [route, category, card] of [
      ['tv', 'fav', '.ch-card'], ['filmes', 'watchlist', '.poster-card'], ['series', 'watchlist', '.poster-card'],
    ]) {
      await go(page, route);
      const target = page.locator(card).first();
      await expect(target).toBeVisible();
      await target.focus();
      await page.keyboard.press('ContextMenu');
      await expect(target.locator('.wl-btn')).toHaveAttribute('aria-pressed', 'true');
      const folder = page.locator(`[data-cat="${category}"]`);
      await folder.focus();
      await page.keyboard.press('Enter');
      await expect(page.locator(card)).toHaveCount(1);
      await expect(folder).toBeFocused();
      await page.keyboard.press('ArrowRight');
      await expect(page.locator(card).first()).toBeFocused();
      await page.keyboard.press('ArrowLeft');
      await expect(folder).toBeFocused();
    }
    await go(page, 'watchlist');
    await expect(page.locator('.poster-card')).toHaveCount(2);
    await page.locator('.poster-card').first().focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('.poster-card').last()).toBeFocused();
  });
}

test('toques fora dos controles alternam HUD sem pausar e não interferem nos menus', async ({ page }) => {
  await page.goto(`${origin}/index.html?demo=1`);
  for (const mode of ['filme', 'série', 'canal']) {
    if (mode === 'filme') await page.locator('.hero-actions .btn-primary').click();
    if (mode === 'série') {
      await page.locator('.tile-card[data-key^="series:"]').first().click();
      await page.locator('.ep').first().click();
    }
    if (mode === 'canal') {
      await go(page, 'tv');
      await page.locator('.ch-card').first().click();
      await page.locator('.guide-screen').click();
    }
    const player = page.locator('.player');
    await expect(player).not.toHaveClass(/is-preview/);
    await expect(player.locator('.player-level')).toHaveCount(0);
    const label = await player.locator('.is-main').getAttribute('aria-label');
    const blank = { position: { x: 16, y: 150 }, force: true };
    await player.locator('.player-frame').click(blank);
    await expect(player).toHaveClass(/is-idle/);
    expect(await player.locator('.is-main').getAttribute('aria-label')).toBe(label);
    await player.locator('.player-frame').click(blank);
    await expect(player).not.toHaveClass(/is-idle/);
    await player.locator('.aspect-button').click();
    await expect(player.locator('.pmenu')).toBeVisible();
    await player.locator('.pmenu .mini').click();
    await expect(player).not.toHaveClass(/is-idle/);
    await leavePlayer(page);
    if (mode === 'série') await page.locator('.detail-close').click();
    if (mode === 'canal') await page.keyboard.press('Escape');
  }
});

test('Android 5 sem PlaybackParams não oferece velocidade', async ({ page }) => {
  await page.addInitScript(() => {
    window.PrimeNative = { apiVersion: () => 2, mediaSupportsSpeed: () => false,
      mediaSpeed() { throw Error('velocidade indisponível'); }, mediaStop() {},
      mediaStart(id) { window.primeMediaEvent(id, 'playing', 0, 100, 0, ''); } };
  });
  const catalog = data();
  catalog.get_vod_info.info.backdrop_path = `${origin}/assets/img/hist-1.jpg`;
  await login(page, catalog, true);
  await page.locator('.hero-actions .btn-primary').click();
  await expect(page.locator('.speed-button')).toBeHidden();
  await leavePlayer(page);
});

test('OK mostra controles sem pausar; Voltar esconde e só depois sai', async ({ page }) => {
  await page.goto(`${origin}/index.html?demo=1`);
  await page.locator('.hero-actions .btn-primary').click();
  const player = page.locator('.player');
  const play = player.locator('.is-main');
  await expect(play).toHaveAttribute('aria-label', 'Pausar');
  await page.keyboard.press('Escape');
  await expect(player).toHaveClass(/is-idle/);
  await expect(play).toHaveAttribute('aria-label', 'Pausar');
  await page.keyboard.press('Enter');
  await expect(player).not.toHaveClass(/is-idle/);
  await expect(play).toBeFocused();
  await expect(play).toHaveAttribute('aria-label', 'Pausar');
  await page.keyboard.press('Enter');
  await expect(play).toHaveAttribute('aria-label', 'Reproduzir');
  await page.keyboard.press('Escape');
  await expect(player).toHaveClass(/is-idle/);
  await expect(play).toHaveAttribute('aria-label', 'Reproduzir');
  await page.keyboard.press('Escape');
  await expect(player).toHaveCount(0);
});
