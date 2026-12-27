// a study result whose excerpt the page cannot place; the chapter was left lower down before. cpu: slowed processor (Chromium)
import { reader, check, note, done, sleep, at, search, back } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', cpu = '1', left = '9000', q = 'Both Mary and Joseph were descendants of David'] = process.argv;
const r = await reader({ engine, build });
if (+cpu > 1) { const c = await r.ctx.newCDPSession(r.page); await c.send('Emulation.setCPUThrottlingRate', { rate: +cpu }); }
const seen = () => r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const cr = c.getBoundingClientRect(); const out = []; if (CSS.highlights) for (const [k, h] of CSS.highlights) for (const g of h) { const b = g.getBoundingClientRect(); if (b.width) out.push(k + ':' + String(g).slice(0, 14) + '@' + Math.round(b.top - cr.top)); } return out.slice(0, 8); });
await r.go('', 1200);
const open = async () => { const rows = await search(r, q); const i = rows.findIndex((t) => /Study/.test(t) && /Section Three|Lineage/.test(t)); note('study row', i, rows[i] || rows.slice(0, 3)); await r.tapEl('.srch-card', { nth: Math.max(i, 0), soft: true, after: 3500 * Math.max(1, +cpu / 2) }); };
await open(); note('1st: from the top   ', JSON.stringify(await at(r)), JSON.stringify(await seen()));
await r.scroll(+left); await sleep(900); note('left at', (await at(r)).top);
await back(r, 1500); await r.go('', 1500);
await open(); note('2nd: left lower down', JSON.stringify(await at(r)), JSON.stringify(await seen()));
await r.go('', 1500); await open(); note('3rd: again          ', JSON.stringify(await at(r)), JSON.stringify(await seen()));
await done();
