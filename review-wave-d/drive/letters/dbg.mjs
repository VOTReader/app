import { reader, note, done, sleep } from './kit.mjs';
import { firstWords, serveFirst } from './first.mjs';
const F = await firstWords('chromium', 'd', 'bible:psalms:117:1'); note(F.url, F.body.length);
const r = await reader({}); await serveFirst(r, F); r.page.on('request', (q) => { if (/first/.test(q.url())) note('asked', q.url()); });
await r.page.goto('/index.html?p=bible:psalms:117:1', { waitUntil: 'commit' });
for (let i = 0; i < 12; i++) { await sleep(150); note(i, await r.page.evaluate(() => { const o = window.__votOpening; return o ? { el: !!o.el, words: !!o.words, landed: !!o.landed, first: !!window.__votFirst } : null; })); }
await done();
