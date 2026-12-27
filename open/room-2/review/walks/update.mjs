/* the update itself: a reader has BASE with a library, installed by its service worker; then the next version comes on the
   same address. The control's next version is BASE again with a new number, the lane's is LANE. What the reader finds after it,
   what the storage holds, what the kept files are, and that all of it opens with no signal, must be the same in both.
   back: from the next version back to BASE (an update taken back). */
import http from 'node:http';
import { resolve, normalize, extname } from 'node:path';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { both, sleep } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
import { sayStored } from '../stored.mjs';
const S = '/tmp/claude-0/s/624242455109/scratchpad/', dir = (c) => S + (c === 'wt-now' ? 'review/' : '') + c + '/app/src/main/assets';
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json' };
const serve = async () => {
  let at = 'wt-base', bump = '';
  const server = http.createServer((q, r) => {
    let u = decodeURIComponent((q.url || '/').split('?')[0]); if (u === '/') u = '/index.html';
    const root = dir(at), f = normalize(resolve(root, '.' + u));
    if (!f.startsWith(root) || !existsSync(f) || !statSync(f).isFile()) { r.writeHead(404); r.end('not found'); return; }
    let b = readFileSync(f); if (u === '/service-worker.js' && bump) b = Buffer.from(b.toString('utf8').replace(/CACHE_VERSION = '([^']+)'/, (_m, v) => `CACHE_VERSION = '${v}${bump}'`));
    r.writeHead(200, { 'Content-Type': MIME[extname(f).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' }); r.end(b);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(0)));
  server.next = (c, n) => { at = c; bump = n; }; const base = 'http://127.0.0.1:' + server.address().port;
  return { server, base, url: base + '/index.html' };
};
const W = {
  // reading a letter when the update comes
  letter: async (ctx, say, k) => { await k.letter(/^Volume Two/, /The Seventh Day/); await k.ev(() => { const s = [...document.querySelectorAll('.pager-page.is-active .screen-scroll, .screen-scroll')].filter((x) => x.getClientRects().length && !x.closest('[inert]') && x.scrollHeight > x.clientHeight + 400).pop(); s.scrollTop = 700; }); await sleep(1500); },
  // a note half written when it comes
  note: async (ctx, say, k) => { await k.letter(/^Volume Two/, /The Seventh Day/); say(await k.select(3, 0, 40)); await sleep(600); await ctx.press(/^(add (a )?)?note/i); await sleep(900); await k.type('textarea', 'half a thought'); await sleep(900); },
  // a journal entry half written
  entry: async (ctx, say, k) => { await k.tab('Yours'); await ctx.press(/^Journal/); await sleep(900); await ctx.press(/new entry|write/i); await sleep(1500); await ctx.page.keyboard.type('words of an entry'); await sleep(900); },
  // the player playing
  sound: async (ctx, say, k) => { await k.letter(/^Volume Two/, /The Seventh Day/); await ctx.press(/^Listen/i); await sleep(4000); },
};
const back = process.argv.includes('--back');
for (const w of (process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : Object.keys(W).join(',')).split(',')) await both('the update comes: ' + w + (back ? ' and is taken back' : ''), async (ctx, say) => {
  const { page } = ctx, k = kit(ctx, say); await page.setRequestInterception(false).catch(() => {});
  await openWith(ctx); await page.evaluate(() => navigator.serviceWorker.ready.then(() => 0)); await sleep(6000);
  await ctx.go(); await sleep(3000); say('controlled', await page.evaluate(() => !!navigator.serviceWorker.controller));
  await W[w](ctx, say, k); await ctx.snap('before'); await sayStored(ctx, say, 'before');
  const go = async (to, bump, label) => {
    let loads = 0; const count = () => { loads++; }; page.on('domcontentloaded', count);
    ctx.server.next(to, bump); await page.evaluate(() => { navigator.serviceWorker.getRegistration().then((r) => r && r.update()); }).catch(() => {});
    const t0 = Date.now(); while (!loads && Date.now() - t0 < 60000) await sleep(200); say(label, 'loads', loads);
    await sleep(1200); say(label + ' toast', await k.toasts().catch((e) => e.message)); await sleep(5500); await ctx.wait(() => !!document.querySelector('#root button')); await sleep(1500); page.off('domcontentloaded', count); say(label, 'loads', loads);
    await ctx.snap(label); say(label, await ctx.controls()); say(label + ' scroll', await k.ev(() => [...document.querySelectorAll('.screen-scroll')].filter((x) => x.getClientRects().length && !x.closest('[inert]')).map((x) => Math.round(x.scrollTop)))); await sayStored(ctx, say, label);
    say(label + ' runs', await k.ev((n) => fetch('dist/bundle-d.js').then((r) => r.arrayBuffer()).then((b) => b.byteLength === n), statSync(dir(to) + '/dist/bundle-d.js').size).catch((e) => e.message));
    say(label + ' kept', await k.ev(async () => { const o = {}; for (const n of await caches.keys()) o[n.replace(/\d+\.\d+\.\d+-[0-9a-f]+(-new)?/, 'V')] = (await (await caches.open(n)).keys()).length; return o; }));
  };
  await go(ctx.copy, ctx.copy === 'wt-base' ? '-new' : '', 'after');
  if (back) await go('wt-base', ctx.copy === 'wt-base' ? '' : '', 'taken back');
  await page.setOfflineMode(true); await ctx.go().catch((e) => say('go: ' + e.message.slice(0, 100))); await sleep(4000); await ctx.snap('no signal'); say('no signal', await ctx.controls());
  for (const t of ['Yours', 'Listen', 'Read']) { await k.tab(t).catch((e) => say(e.message.slice(0, 200))); await sleep(700); await ctx.snap('no signal ' + t); }
  await sayStored(ctx, say, 'at the end');
}, { max: 14, lines: 10, start: { sw: true, serve, sound: 60 } });
process.exit(0);
