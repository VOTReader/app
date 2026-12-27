/* the same, waiting for the slide's own end */
import { reader, check, note, done, sleep, jclick, settled } from './w.mjs';
const runs = process.argv.slice(2).map((x) => x.split(':'));
for (const [engine, build, w, h] of runs) {
  const tag = engine + ' ' + build + ' ' + w + 'x' + h;
  const r = await reader({ engine, build, w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true } });
  await r.go('', 700); await r.press(/^(The )?Scripture Web/, { after: 200, wait: 15000 });
  await r.page.waitForFunction(() => document.querySelector('.sw-wfilters') && !document.querySelector('.sw-loading'), null, { timeout: 60000 }); await sleep(700);
  const slid = async () => { const t = Date.now(); await r.page.waitForFunction(() => { const p = document.querySelector('.sw-panel, .sw-filter-sheet'); return p && !p.style.transform; }, null, { timeout: 20000 }); return Date.now() - t; };
  const at = () => r.page.evaluate(() => document.querySelector('.sw-root').scrollLeft);
  for (const q of ['John 3:16', 'Romans 5:8', 'Genesis 1:1']) { await r.press(/^Go to a book/, { after: 300, quiet: true }); await r.page.keyboard.type(q); await sleep(300); await r.page.keyboard.press('Enter'); await sleep(200); await slid(); }
  for (let i = 0; i < 3; i++) {
    await r.press(/^Close$/, { after: 900, within: '.sw-panel', quiet: true }); await settled(r);
    await r.press(/^Your path/, { after: 100, quiet: true }); const ms = await slid(); const x = await at(); await sleep(500); check(await at() === 0, tag + ' path opened, slide done, the web in its place', [ms, x, await at()]);
  }
  await r.close();
}
await done();
