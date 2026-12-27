// the same with nothing held: an ordinary slow line (DevTools "Slow 4G": 1.6 Mbit/s, 562 ms), the file as the site sends it (66 KB)
import { reader, check, note, done, sleep } from './kit.mjs';
const [build = 'd', times = '2', latency = '562'] = process.argv.slice(2);
for (let k = 0; k < +times; k++) {
  const r = await reader({ engine: 'chromium', build });
  await r.go('', 400); await r.press('Search'); await sleep(300);
  await r.page.fill('input[type=search], .search-input, input[type=text]', 'pride goes before a fall'); await r.page.keyboard.press('Enter');
  for (let i = 0; i < 60; i++) { await sleep(300); if ((await r.names()).some((x) => /Regarding Pride/.test(x))) break; }
  await sleep(400);
  const cdp = await r.ctx.newCDPSession(r.page); await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: +latency, downloadThroughput: 1.6e6 / 8 * 5.6, uploadThroughput: 1e5 });
  await r.page.evaluate(() => { const t0 = performance.now(); let M; Object.defineProperty(window, 'ANSWERS_META', { configurable: true, get: () => M, set: (v) => { M = v; window.__metaAt = Math.round(performance.now() - t0); } }); });
  await r.press(/Regarding Pride/, { after: 0 });
  await r.page.waitForFunction(() => window.__metaAt > 0, null, { timeout: 20000 }); await sleep(3000);
  const at = await r.page.evaluate(() => { const b = document.querySelector('.ans-topic [data-hl-key="wtlb:regarding-pride:131"]').getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom)]; });
  check(at[0] > 100 && at[0] < 700, build + ' on a slow line, the passage found', at + ' details in ' + await r.page.evaluate(() => window.__metaAt) + ' ms after the tap; page at ' + await r.top()); await r.shot('answers-q14h-' + k); await r.close();
}
await done();
