// Production build with esbuild (Vite/Dexie were unavailable offline; see README).
import * as esbuild from 'esbuild';
import { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

const watch = process.argv.includes('--watch');
const out = 'dist';
const demo = process.env.PUBLIC_DEMO === '1';
const demoPlugin = { name: 'demo-seed', setup(b) { if (demo) b.onResolve({ filter: /\/profile-seed$/ }, (a) => ({ path: new URL(`../src/lib/profile-seed.demo.ts`, import.meta.url).pathname })); } };
const opts = {
  entryPoints: ['src/main.tsx'], bundle: true, outfile: `${out}/app.js`, format: 'iife', target: ['es2020', 'safari15'],
  jsx: 'automatic', minify: !watch, sourcemap: watch, define: { 'process.env.NODE_ENV': watch ? '"development"' : '"production"' },
  logLevel: 'info', legalComments: 'none', plugins: [demoPlugin],
};
function finish() {
  const js = readFileSync(`${out}/app.js`); const css = readFileSync(`${out}/app.css`);
  const v = createHash('sha256').update(js).update(css).digest('hex').slice(0, 10);
  for (const f of readdirSync('public')) {
    if (f === 'index.html' || f === 'sw.js') writeFileSync(`${out}/${f}`, readFileSync(`public/${f}`, 'utf8').replaceAll('__V__', v));
    else cpSync(`public/${f}`, `${out}/${f}`);
  }
  writeFileSync(`${out}/version.json`, JSON.stringify({ v }));
  console.log(`build ${v}: app.js ${(js.length / 1024).toFixed(0)} KB, app.css ${(css.length / 1024).toFixed(0)} KB`);
}
rmSync(out, { recursive: true, force: true }); mkdirSync(out);
if (watch) {
  const ctx = await esbuild.context({ ...opts, plugins: [demoPlugin, { name: 'post', setup(b) { b.onEnd(() => finish()); } }] });
  await ctx.watch();
} else {
  await esbuild.build(opts); finish();
}
