import { build, context } from 'esbuild';
import { cp, mkdir, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname } from 'node:path';

const root = 'build/assets/www';
await rm(root, { force: true, recursive: true });
await mkdir(`${root}/vendor`, { recursive: true });
for (const path of ['assets', 'css', 'index.html']) {
  await cp(`web/${path}`, `${root}/${path}`, { recursive: true });
}
await cp('node_modules/xmlchars/LICENSE', `${root}/vendor/xmlchars.LICENSE.txt`);
// O pacote light não contém os controladores de áudio alternativo e legendas.
await cp('node_modules/hls.js/dist/hls.min.js', `${root}/vendor/hls.min.js`);
await cp('node_modules/hls.js/LICENSE', `${root}/vendor/hls.LICENSE.txt`);
await cp('node_modules/mpegts.js/dist/mpegts.js', `${root}/vendor/mpegts.js`);
await cp('node_modules/mpegts.js/dist/mpegts.js.LICENSE.txt', `${root}/vendor/mpegts.js.LICENSE.txt`);
await cp('node_modules/mpegts.js/LICENSE', `${root}/vendor/mpegts.LICENSE.txt`);

const config = {
  entryPoints: ['web/js/main.js'],
  bundle: true,
  // Boxes e sticks com WebView anterior à sintaxe ?. e ??.
  target: 'chrome76',
  charset: 'utf8',
  outfile: `${root}/js/bundle.js`,
};
if (process.argv.includes('--serve')) {
  const ctx = await context(config);
  await ctx.rebuild();
  await ctx.watch();
  // O servidor do esbuild rejeita prévias com Host de proxy. Só servir a
  // interface pública, nunca o repositório, as chaves ou um proxy Xtream.
  const types = new Map(Object.entries({
    '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
    '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2',
  }));
  const port = Number(process.env.PORT || 4173);
  createServer(async (req, res) => {
    if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405).end();
    const path = req.url.split('?')[0];
    const file = path === '/' ? '/index.html' : path;
    const type = types.get(extname(file));
    const built = /^\/(?:js\/bundle\.js|vendor\/[\w.-]+)$/.test(file);
    const source = /^\/(?:index\.html|(?:css|assets\/(?:img|fonts))\/[\w.-]+)$/.test(file);
    if (!type || (!built && !source)) return res.writeHead(404).end();
    try {
      const data = await readFile((built ? root : 'web') + file);
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
      res.end(data);
    } catch { res.writeHead(404).end(); }
  }).listen(port, '0.0.0.0', () => console.log(`PRIME ON · porta ${port}`));
} else {
  await build(config);
}
