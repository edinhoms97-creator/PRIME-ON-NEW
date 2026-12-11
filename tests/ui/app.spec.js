import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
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
    if (url.origin !== origin) return route.abort();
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

async function login(page, catalog, native = false) {
  const calls = [];
  const endpoint = native ? `${origin}/xtream-api` : 'https://panel.test/player_api.php*';
  await page.route(endpoint, async route => {
    const req = route.request();
    const url = new URL(native ? req.headers()['x-prime-endpoint'] : req.url());
    const action = url.searchParams.get('action') || 'login';
    calls.push(action);
    const body = catalog[action];
    if (!body) return route.abort();
    return route.fulfill({ json: body, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.goto(`${origin}/index.html`);
  await page.locator('.field input').nth(0).fill('panel.test');
  await page.locator('.field input').nth(1).fill('teste');
  await page.locator('.field input').nth(2).fill('simulado');
  await page.locator('.login-btn').click();
  await expect(page.locator('.hero-title')).toBeVisible();
  return calls;
}

test('preserva a grade da TV e a hierarquia do Hero em tamanhos distintos', async ({ page }) => {
  await page.goto(`${origin}/index.html?demo=1`);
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

test('rotação, seleção por controle, detalhes e reprodução de demonstração', async ({ page }) => {
  await page.clock.install();
  await page.goto(`${origin}/index.html?demo=1`);
  await expect(page.locator('.hero-title')).toHaveText('O ÚLTIMO IMPÉRIO');
  await page.clock.fastForward(9100);
  await expect(page.locator('.hero-title')).toHaveText('SOMBRA DA NOITE');
  await page.locator('.hero-dots button').nth(1).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.hero-title')).toHaveText('CIDADE ESCURA');
  await page.getByText('Mais informações').click();
  await expect(page.locator('.detail-title')).toHaveText('CIDADE ESCURA');
  await page.getByText('Temporada 2').click();
  await page.locator('.ep').first().click();
  await expect(page.locator('.player-sub')).toContainText('T2 • E1');
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.seek-times span').first()).toHaveText('0:20');
  await page.keyboard.press('Escape');
  await expect(page.locator('.player')).toHaveCount(0);
  await page.locator('.detail-close').click();
  await expect(page.locator('.hist-card').first()).toHaveAttribute('data-key', 'series:201');
});

test('EPG, paginação, cache ao reabrir, atualização manual e fallback em falha', async ({ page }) => {
  const catalog = data();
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
  await expect(page.locator('.detail-title')).toHaveText('Canal 71');
  await expect(page.locator('.ep-title').first()).toHaveText('Jornal do dia');
  await page.locator('.detail-close').click();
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
    window.PrimeNative = {
      apiVersion: () => 2,
      mediaStart(id, url, startAt, live, volume, cover) {
        window.mediaLog.push({ id, path: new URL(url).pathname, startAt, live, volume, cover });
        window.primeMediaEvent(id, 'playing', startAt, live ? 0 : 600, 60, '');
      },
      mediaVolume() {}, mediaPlay() {}, mediaCover() {}, mediaSeek() {}, setFullscreen() {},
      mediaStop(id) { window.mediaLog.push({ stop: id }); },
    };
  });
  const log = () => page.evaluate(() => window.mediaLog);
  await login(page, data(), true);
  await page.locator('.hero-dots button').nth(1).click();
  await expect(page.locator('.hero-plot')).toHaveText('Outro resumo');
  await expect(page.locator('.hero-media img')).toHaveAttribute('src', './assets/img/hero.jpg');
  await page.locator('.hero-actions .btn-primary').click();
  expect((await log())[0].path).toBe('/series/teste/simulado/50.mp4');
  await page.evaluate(() => window.primeBack());
  await page.getByText('Mais informações').click();
  await page.getByText('Temporada 2').click();
  await page.locator('.ep').first().click();
  expect((await log()).at(-1).path).toBe('/series/teste/simulado/51.mkv');
  await page.evaluate(() => window.primeSuspend());
  await expect(page.locator('html')).not.toHaveClass(/native-player/);
  await page.locator('.detail-close').click();
  await go(page, 'tv');
  await page.locator('.ch-card').nth(7).click();
  await expect(page.locator('.player-title')).toHaveText('Canal 8');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.player-title')).toHaveText('Canal 9');
  expect((await log()).at(-1).path).toBe('/live/teste/simulado/20.m3u8');
  await page.keyboard.press('ArrowUp');
  expect((await log()).at(-1).path).toBe('/live/teste/simulado/19.m3u8');
  const emitError = () => page.evaluate(() => window.primeMediaEvent(window.mediaLog.at(-1).id, 'error', 0, 0, 0, 'network'));
  await emitError();
  expect((await log()).at(-1).path).toBe('/live/teste/simulado/19.ts');
  await emitError();
  await expect(page.locator('.err-text')).toBeVisible();
  await page.getByText('Tentar novamente').click();
  await page.evaluate(() => window.primeBack());
  await expect(page.locator('.player')).toHaveCount(0);
  const events = await log();
  expect(events.filter(e => e.id).map(e => e.id)).toEqual(events.filter(e => e.stop).map(e => e.stop));
});

// Arquivo local de teste com índice de busca e áudio, sem mídia do usuário.
function movie(path) {
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=gray:s=160x120:r=5', '-f', 'lavfi', '-i', 'sine=frequency=200', '-t', '25', '-c:v', 'libvpx', '-g', '5', '-c:a', 'libvorbis', path]);
  return readFileSync(path);
}

test('vídeo real da Home: proporção, play, pause, volume, aspecto e liberação de áudio', async ({ page }) => {
  const video = movie(test.info().outputPath('teste.webm'));
  await page.route('https://panel.test/movie/**', route => {
    const range = route.request().headers().range;
    const offset = Number(range?.match(/bytes=(\d+)-/)?.[1]) || 0;
    const headers = { 'accept-ranges': 'bytes' };
    if (range) headers['content-range'] = `bytes ${offset}-${video.length - 1}/${video.length}`;
    return route.fulfill({ body: video.subarray(offset), status: range ? 206 : 200, headers, contentType: 'video/webm' });
  });
  await login(page, data());
  await page.locator('.hero-actions .btn-primary').click();
  const player = page.locator('.player');
  const media = player.locator('video');
  await expect(media).toHaveCSS('object-fit', 'contain');
  await expect.poll(() => media.evaluate(v => v.videoWidth)).toBe(160);
  await expect.poll(() => media.evaluate(v => v.currentTime)).toBeGreaterThan(0);
  await player.locator('.is-main').click();
  expect(await media.evaluate(v => v.paused)).toBe(true);
  await player.locator('[title="Avançar 10s"]').click();
  await expect.poll(() => media.evaluate(v => v.currentTime)).toBeGreaterThanOrEqual(10);
  await player.locator('.seek-input').fill('4');
  await expect.poll(() => media.evaluate(v => v.currentTime)).toBeCloseTo(4, 0);
  await page.keyboard.press('m');
  expect(await media.evaluate(v => v.muted)).toBe(true);
  await player.locator('.vol input').fill('0.4');
  expect(await media.evaluate(v => [v.volume, v.muted])).toEqual([.4, false]);
  await page.keyboard.press('a');
  await expect(media).toHaveCSS('object-fit', 'cover');
  await page.keyboard.press('a');
  await expect(media).toHaveCSS('object-fit', 'contain');
  await page.keyboard.press('Space');
  await expect.poll(() => media.evaluate(v => v.paused)).toBe(false);
  await media.evaluate(v => { window.lastVideo = v; });
  await page.evaluate(() => window.primeBack());
  await expect(player).toHaveCount(0);
  expect(await page.evaluate(() => [window.lastVideo.paused, window.lastVideo.hasAttribute('src')])).toEqual([true, false]);
});

for (const format of ['m3u8', 'ts']) {
  test(`TV real em ${format} usando o transporte empacotado`, async ({ page }) => {
    const supported = await page.evaluate(() => MediaSource.isTypeSupported('video/mp4; codecs="avc1.42E01E, mp4a.40.2"'));
    test.skip(!supported, 'Chromium sem suporte a H.264/AAC');
    const segment = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=gray:s=160x120:r=15', '-f', 'lavfi', '-i', 'sine=frequency=300', '-t', '10', '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '15', '-c:a', 'aac', '-f', 'mpegts', 'pipe:1']);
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
    await expect.poll(() => page.locator('video').evaluate(v => v.currentTime)).toBeGreaterThan(0);
    expect(requested).toContain(`12.${format}`);
    expect(requested).not.toContain(format === 'ts' ? '12.m3u8' : '12.ts');
    await page.keyboard.press('Escape');
    await expect(page.locator('video')).toHaveCount(0);
  });
}

test('Assistir direto na série em destaque, histórico e favoritos com controle remoto', async ({ page }) => {
  await page.goto(`${origin}/index.html?demo=1`);
  await page.locator('.hero-dots button').nth(2).click();
  await page.locator('.hero-actions .btn-primary').click();
  await expect(page.locator('.player-title')).toHaveText('CIDADE ESCURA');
  await expect(page.locator('.player-sub')).toContainText('T1 • E1');
  await page.keyboard.press('Escape');
  await page.getByText('Ver tudo').last().click();
  await expect(page.locator('.catalog-title')).toHaveText('HISTÓRICO');
  await expect(page.locator('.grid .hist-card').first()).toHaveAttribute('data-key', 'series:201');
  await page.evaluate(() => window.primeBack());
  await page.getByText('Ver tudo').first().click();
  await expect(page.locator('.catalog-title')).toHaveText('EM ALTA');
  await go(page, 'tv');
  const channel = page.locator('.ch-card').first();
  await channel.focus();
  await page.keyboard.press('ContextMenu');
  await expect(channel.locator('.wl-btn')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-cat="fav"]').click();
  await expect(page.locator('.ch-card')).toHaveCount(1);
});
