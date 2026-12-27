/* + and - with a pair's card, with what is chosen out of view, a chapter, a row open under a verse */
import { reader, check, note, done, sleep, openWeb, goReal, state, slid, cam, settled, toGlass, finger } from './w.mjs';
const runs = process.argv.slice(2).map((x) => x.split(':'));
const X = (c, v) => Math.round(((v - c.x) * c.ppv + c.W / 2) * 10) / 10;
for (const [engine, build, w, h] of runs) {
  const r = await reader({ engine, build, w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true } }); const tag = engine + ' ' + build + ' ' + w + 'x' + h;
  const z = async (n) => { await r.page.evaluate((n) => [...document.querySelectorAll('.sw-wzoom button')].find((b) => b.getAttribute('aria-label') === n).click(), n); await sleep(140); return settled(r); };
  const run = async (what, vs, ups, downs) => { let c = await settled(r); const xs = vs.map((v) => [X(c, v)]), pp = [c.ppv]; for (let i = 0; i < ups + downs; i++) { c = await z(i < ups ? 'Zoom in' : 'Zoom out'); vs.forEach((v, k) => xs[k].push(X(c, v))); pp.push(c.ppv); } note(tag, what, 'W', Math.round(c.W), vs.map((v, k) => v + ' at ' + xs[k].join(' ')).join(' || '), '| ppv', pp[0].toFixed(3), pp[pp.length - 1].toFixed(3)); return xs; };
  await openWeb(r);
  // a pair: tapped on the whole web
  const L = +w > 1000 ? [500, 450] : [250, 230]; const p = await toGlass(r, ...L); if (+w > 1000) await r.page.mouse.click(p.x, p.y); else await r.page.touchscreen.tap(p.x, p.y); await sleep(500); await slid(r);
  const s = await state(r); const ends = await r.page.evaluate(() => [...document.querySelectorAll('.sw-panel .sw-end-ref, .sw-panel .sw-endpoint, .sw-panel h3, .sw-panel .sw-verse-ref')].map((e) => e.textContent.trim()).slice(0, 6)); note(tag, 'pair', s.title, ends);
  await r.shot('weba-pair0'); let c = await settled(r); note(tag, c.x.toFixed(1), c.ppv.toFixed(3));
  for (let i = 0; i < 4; i++) await z('Zoom in'); await r.shot('weba-pair4'); c = await settled(r); note(tag, 'after 4 +', c.x.toFixed(1), c.ppv.toFixed(3));
  await r.press(/^Close$/, { within: '.sw-panel', after: 500, quiet: true, soft: true }); await slid(r); await r.press(/^Whole web/, { after: 700, quiet: true, soft: true, wait: 700 }); await settled(r);
  // chapter
  await goReal(r, 'Psalm 119'); note(tag, (await state(r)).title); await run('Psalm 119', [15976.5], 5, 2);
  // out of view: go to John 3:16, zoom in 8, drag it far off, +
  await goReal(r, 'John 3:16'); for (let i = 0; i < 9; i++) await z('Zoom in'); c = await settled(r); note(tag, 'near', c.ppv.toFixed(2), 'x', X(c, 26136.5));
  for (let i = 0; i < 3; i++) { const a = await toGlass(r, c.W - 60, 150), b = await toGlass(r, 30, 150); if (+w > 1000) { await r.page.mouse.move(a.x, a.y); await r.page.mouse.down(); await r.page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 5 }); await r.page.mouse.move(b.x, b.y, { steps: 5 }); await sleep(120); await r.page.mouse.up(); } else await finger(r, a.x, a.y, b.x, b.y, { steps: 8, ms: 220, hold: 150 }); await sleep(300); }
  c = await settled(r); note(tag, 'dragged off, x', X(c, 26136.5)); const m = c.x; const u = await run('the middle, chosen out of view', [m], 3, 0); check(Math.max(...u[0]) - Math.min(...u[0]) < 2, tag + ' out of view: about the middle');
  note('errors', r.errors); await r.close();
}
await done();
