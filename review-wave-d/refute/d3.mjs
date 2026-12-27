// double taps on Mark as read / Undo; then: Undo at the end, go through it again from the top: does it mark itself; a page that fits the screen after Undo; reading on after Undo
import { reader, check, note, done, sleep, at } from './kit.mjs';
import { st, readDown, readCount, contents, goHome } from './letters/kit.mjs';
const [, , engine = 'chromium', build = 'd', parts = 'double,again,on,short'] = process.argv;
const K = 'v1:volume-two:three-aspects';
const spot = (r, css) => r.page.evaluate((css) => { const e = document.querySelector('.pager-page.is-active ' + css); if (!e) return null; e.scrollIntoView({ block: 'center', behavior: 'instant' }); const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, css);
const two = async (r, css, gap) => { const p = await spot(r, css); await sleep(300); const t = Date.now(); await r.page.touchscreen.tap(p.x, p.y); await sleep(Math.max(0, gap - (Date.now() - t))); await r.page.touchscreen.tap(p.x, p.y); await sleep(1100); };
const one = async (r, css) => { const p = await spot(r, css); await sleep(200); await r.page.touchscreen.tap(p.x, p.y); await sleep(1100); };
if (parts.includes('double')) {
  const r = await reader({ engine, build }); await r.go('?p=letter:three-aspects:0', 1800); await r.scroll(1e6); await sleep(500);
  await two(r, '.mark-read-btn', 220); note('double tap on Mark as read →', await readCount(r, K));
  if (!await readCount(r, K)) await one(r, '.mark-read-btn');
  await two(r, '.mark-read-undo', 220); check(!(await readCount(r, K)), `${build} ${engine} double tap on Undo leaves it not read`, await readCount(r, K));
  await r.close();
}
if (parts.includes('again')) {
  const r = await reader({ engine, build }); await r.go('?p=letter:three-aspects:0', 1800); await readDown(r, { ms: 1500 }); await sleep(300);
  if (!await readCount(r, K)) await one(r, '.mark-read-btn');
  note('read', await readCount(r, K)); await one(r, '.mark-read-undo'); note('undone', await readCount(r, K));
  await sleep(6000); note('6 s at its end', await readCount(r, K), JSON.stringify((await st(r, K)).part));
  await r.scroll(0); await sleep(2500); await readDown(r, { ms: 3000 }); let k = 0; for (; k < 40 && !await readCount(r, K); k++) await sleep(500);
  check(await readCount(r, K), `${build} ${engine} gone through again it marks itself`, k * 500 + ' ms at the end, ' + JSON.stringify(await st(r, K))); await r.close();
}
if (parts.includes('short')) {
  // Psalm 117 stands whole on the screen
  const r = await reader({ engine, build, h: 900 }); await r.go('?p=bible:psalms:117:1', 1500); const KK = 'v1:psalms:117';
  let k = 0; for (; k < 40 && !await readCount(r, KK); k++) await sleep(500); note('Psalm 117 marked itself after', k * 500, 'ms', JSON.stringify(await at(r)));
  if (!await readCount(r, KK)) await one(r, '.mark-read-btn');
  await one(r, '.mark-read-undo'); note('undone', await readCount(r, KK)); await sleep(12000); note('12 s on', await readCount(r, KK), JSON.stringify((await st(r, KK)).part));
  await goHome(r).then((h) => note('home', h)); await r.close();
}
await done();
