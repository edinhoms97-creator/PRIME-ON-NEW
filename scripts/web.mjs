import { build, context } from 'esbuild';
import { cp, mkdir, rm } from 'node:fs/promises';

const root = 'build/assets/www';
await rm(root, { force: true, recursive: true });
await mkdir(`${root}/vendor`, { recursive: true });
for (const path of ['assets', 'css', 'index.html']) {
  await cp(`web/${path}`, `${root}/${path}`, { recursive: true });
}
await cp('node_modules/hls.js/dist/hls.light.min.js', `${root}/vendor/hls.light.min.js`);
await cp('node_modules/hls.js/LICENSE', `${root}/vendor/hls.LICENSE.txt`);
await cp('node_modules/mpegts.js/dist/mpegts.js', `${root}/vendor/mpegts.js`);
await cp('node_modules/mpegts.js/dist/mpegts.js.LICENSE.txt', `${root}/vendor/mpegts.js.LICENSE.txt`);
await cp('node_modules/mpegts.js/LICENSE', `${root}/vendor/mpegts.LICENSE.txt`);

const config = {
  entryPoints: ['web/js/main.js'],
  bundle: true,
  target: 'chrome80',
  charset: 'utf8',
  outfile: `${root}/js/bundle.js`,
};
if (process.argv.includes('--serve')) {
  const ctx = await context(config);
  await ctx.watch();
  const { port } = await ctx.serve({ servedir: root, host: '0.0.0.0', port: Number(process.env.PORT || 4173) });
  console.log(`PRIME ON · porta ${port}`);
} else {
  await build(config);
}
