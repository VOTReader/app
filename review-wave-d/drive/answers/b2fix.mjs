// A search hit in a long topic, its details held back and let go at a chosen time after the tap. args engine build "600,800,1000,1300" [touch]
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'fix', times = '600,900,1300', touch = ''] = process.argv.slice(2);
for (const ms of times.split(',').map(Number)) {
  const r = await reader({ engine, build });
  let go = () => {}; const gate = new Promise((ok) => { go = ok; });
  await r.page.route('**/answers-meta*.js*', async (route) => { await gate; await route.continue(); });
  await r.go('', 400); await r.press('Search'); await sleep(300);
  await r.page.fill('input[type=search], .search-input, input[type=text]', 'pride goes before a fall'); await r.page.keyboard.press('Enter');
  for (let i = 0; i < 60; i++) { await sleep(300); if ((await r.names()).some((x) => /Regarding Pride/.test(x))) break; }
  await sleep(400);
  await r.page.evaluate(() => { window.__tr = []; const t0 = performance.now(); const tick = () => { const c = document.querySelector('.ans-topic') && document.querySelector('.ans-topic').closest('.screen-scroll'); const y = c ? Math.round(c.scrollTop) : -1, L = window.__tr[window.__tr.length - 1]; if (!L || L[1] !== y) window.__tr.push([Math.round(performance.now() - t0), y, !!window.ANSWERS_META]); if (performance.now() - t0 < 6000) requestAnimationFrame(tick); }; tick(); });
  await r.press(/Regarding Pride/, { after: 0 });
  await sleep(ms); go();
  await r.page.waitForFunction(() => window.ANSWERS_META, null, { timeout: 20000 });
  let mid = null;
  if (touch) { await r.page.evaluate(() => document.querySelector('.ans-topic').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))); mid = await r.top(); }
  await sleep(3000);
  const at = await r.page.evaluate(() => { const b = document.querySelector('.ans-topic [data-hl-key="wtlb:regarding-pride:131"]').getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom)]; });
  const tr = await r.page.evaluate(() => window.__tr); const metaAt = (tr.find((x) => x[2]) || [])[0];
  if (touch) check(Math.abs((await r.top()) - mid) < 400, engine + ' ' + build + ' his touch at ' + ms + ' ms: the page is his', mid + ' then ' + await r.top());
  else check(at[0] > 100 && at[0] < 700, engine + ' ' + build + ' details let go at ' + ms + ' ms', at + ' page at ' + await r.top() + ', details seen in the page at ' + metaAt + ' ms; way ' + tr.filter((_, i) => i % Math.ceil(tr.length / 8) === 0).map((x) => x[0] + ':' + x[1]).join(' '));
  await r.close();
}
await done();
