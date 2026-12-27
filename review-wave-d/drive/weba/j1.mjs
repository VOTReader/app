/* My Web: what a tap between threads lists */
import { reader, check, note, done, sleep, state, slid, cam, settled, toGlass, myWeb } from './w.mjs';
const runs = process.argv.slice(2).map((x) => x.split(':'));
const card = (r) => r.page.evaluate(() => { const p = document.querySelector('.sw-panel'); if (!p) return null; const rows = [...p.querySelectorAll('.sw-sec-plain .sw-choice-row')].map((b) => [...b.querySelectorAll('.sw-row-title, .sw-row-text, .sw-row-quote')].map((e) => e.textContent.trim().slice(0, 60)).join(' / ') || b.textContent.trim().slice(0, 90)); return { t: (p.querySelector('.sw-panel-title') || {}).textContent, sec: [...p.querySelectorAll('.sw-sec-plain h3, .sw-sec-plain .sw-sec-title, .sw-sec-title')].map((e) => e.textContent.trim()), rows }; });
for (const [engine, build, w, h] of runs) {
  const r = await reader({ engine, build, w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true } }); const tag = engine + ' ' + build + ' ' + w + 'x' + h;
  note('links', await myWeb(r)); await r.shot('weba-my0'); const c = await cam(r); const big = +w > 1000; const H = big ? +h : +w;
  let shots = 0;
  for (const [fx, fy] of [[0.5, 0.5], [0.3, 0.45], [0.72, 0.5], [0.84, 0.6], [0.6, 0.35], [0.45, 0.6]]) {
    const p = await toGlass(r, c.W * fx, H * fy); if (big) await r.page.mouse.click(p.x, p.y); else await r.page.touchscreen.tap(p.x, p.y); await sleep(600); await slid(r); const k = await card(r); note(tag, 'tap', fx, fy, k);
    if (k && k.rows.length && shots < 1) { shots++; await r.page.evaluate(() => { const e = document.querySelector('.sw-panel .sw-sec-plain'); if (e) e.scrollIntoView({ block: 'start' }); }); await sleep(300); await r.shot('weba-my-also'); }
    if (k) { await r.press(/^Close$/, { within: '.sw-panel', after: 500, quiet: true, soft: true }); await slid(r); }
  }
  // the List says the same words
  await r.press(/^List$/, { after: 700, quiet: true }); await slid(r); note(tag, 'List', (await r.page.evaluate(() => [...document.querySelectorAll('.sw-list .sw-choice-row')].slice(0, 6).map((b) => b.textContent.trim().slice(0, 90)))));
  await r.shot('weba-my-list');
  note('errors', r.errors); await r.close();
}
await done();
