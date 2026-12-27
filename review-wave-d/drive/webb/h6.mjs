// Safari's engine: after the Filters sheet closes, when is the web drawn whole again? (the canvas's own size and what is painted in its far half)
import { reader, note, done, sleep, fromHome, card } from './kit.mjs';
const [, , engine = 'webkit', build = 'd', size = '390x664'] = process.argv;
const [w, h] = size.split('x').map(Number); const r = await reader({ engine, build, w, h });
await fromHome(r, 2500);
const c = () => r.page.evaluate(() => [...document.querySelectorAll('.sw-root canvas')].map((e) => { const b = e.getBoundingClientRect(); return [e.className.slice(0, 16), e.width + 'x' + e.height, [b.left, b.top, b.right, b.bottom].map(Math.round).join()].join(' '); }).join(' ; '));
note('before', await c());
await r.press(/^Filters/, { within: '.sw-wbot', after: 900 }); note('sheet up', await c());
await r.press('Old to New', { soft: true, wait: 1200, after: 600 }); await r.press('Close the filters', { soft: true, wait: 800, after: 0 });
const t = Date.now(); let was = ''; let n = 0;
while (Date.now() - t < 16000) { const k = await c(); if (k !== was) { note(Date.now() - t, 'ms', k); was = k; } if ([1500, 5000, 10000, 15000][n] < Date.now() - t) { await r.page.screenshot({ path: '/tmp/claude-0/s/119878012434/scratchpad/shots/webb-h6-' + build + '-' + n + '.png' }); note('picture', n, Date.now() - t, 'ms'); n++; } await sleep(120); }
await done();
