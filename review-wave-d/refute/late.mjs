// Continue tapped before the letters' file is in: where the letter opens, by how long the file still takes after the tap
import { reader, check, note, done, sleep, at } from './kit.mjs';
const [, , engine = 'chromium', build = 'fix', waits = '200,800,1500,3000', q = '?p=letter:the-wide-path:1', cpu = '1'] = process.argv;
for (const w of waits.split(',').map(Number)) {
  const r = await reader({ engine, build });
  await r.go(q, 2500); await sleep(3000); await r.scroll(900); await sleep(2500); const l = await at(r); await r.press(/^(Home|Read)$/, { soft: true, wait: 1500, after: 1500, quiet: true });
  let let_go; const gate = new Promise((k) => { let_go = k; }); let held = 0;
  await r.page.route(/bundle-a-vot|bible-studies/i, async (x) => { held++; await gate; await x.continue().catch(() => {}); });
  await r.go('', 1200); await r.page.waitForSelector('.home-half.home-now', { timeout: 15000 });
  const b = await r.page.locator('.home-half.home-now').boundingBox(); await r.page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await sleep(w); const t0 = await at(r); let_go(); await sleep(4000); const t1 = await at(r);
  check(Math.abs(t1.top - l.top) < 40, `${build} ${engine} the file came ${w} ms after the tap`, JSON.stringify({ left: [l.title, l.top], held: [held, t0.title, t0.top], opened: [t1.title, t1.top] }));
  if (Math.abs(t1.top - l.top) >= 40) { await r.press(/^(Home|Read)$/, { soft: true, wait: 1500, after: 1200, quiet: true }); await r.press(/^Back|^Go back/, { soft: true, wait: 300, after: 800, quiet: true }); const h = await r.page.evaluate(() => (document.querySelector('.home-half.home-now') || {}).textContent); await r.tapEl('.home-half.home-now', { soft: true, after: 1800 }); const t2 = await at(r); note('   Home says', h, '; Continue once more opens at', t2.title, t2.top); }
  await r.close();
}
await done();
