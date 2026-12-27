/* WebKit: is the whole web pushed off when a long path opens on its last stop? */
import { reader, check, note, done, sleep, P } from './w.mjs';
const runs = process.argv.slice(2).map((x) => x.split(':'));   // engine:build:stops
const scr = (page) => page.evaluate(() => { const out = {}; for (const s of ['html', 'body', '#root', '.sw-root', '.sw-area', '.sw-panel', '.sw-panel-body', '.sw-panel-content']) { const e = document.querySelector(s); if (e) out[s] = [e.scrollLeft, e.scrollTop].map(Math.round).join(','); } const b = document.querySelector('[data-sw-goto-back]').getBoundingClientRect(); out.back = [b.left, b.top].map(Math.round).join(','); const p = document.querySelector('.sw-panel'); if (p) { const r = p.getBoundingClientRect(); out.panel = [r.left, r.top, r.width, r.height].map(Math.round).join(','); } return out; });
for (const [engine, build, n] of runs) {
  const tag = engine + ' ' + build + ' ' + n;
  const r = await reader({ engine, build, w: 390, h: 780, settings: { swGuideSeen: true, swTurnSeen: true } });
  await r.go('', 200);
  await r.page.evaluate((n) => { const stops = []; for (let i = 0; i < n; i++) stops.push({ id: i, verse: i * 100, label: 'V' + i, parent: i - 1, last: i < n - 1 ? i + 1 : -1, open: { mode: 'verse', verse: i * 100 } }); localStorage.setItem('vot-sw-spot', JSON.stringify({ filters: null, trail: { v: 1, at: n - 1, stops } })); }, +n);
  const A = P(r.page, 'A');
  await A.web(); note(tag, 'before', await scr(r.page));
  await r.page.evaluate(() => document.querySelector('.sw-path-pill button, button.sw-path-pill').click()); await sleep(300); await A.still(); await sleep(700);
  note(tag, 'after ', await scr(r.page));
  await r.shot('weba-path' + n);
  await r.close();
}
await done();
