/* the canon's two ends after six presses of + */
import { reader, note, done, sleep, openWeb, goReal, slid, cam, settled, KEEP } from './w.mjs';
for (const a of process.argv.slice(2)) { const [engine, build, w, h] = a.split(':'); const r = await reader({ engine, build, w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true }, init: KEEP });
  const z = async (n) => { await r.page.evaluate((n) => [...document.querySelectorAll('.sw-wzoom button')].find((b) => b.getAttribute('aria-label') === n).click(), n); await sleep(140); return settled(r); };
  await openWeb(r); for (const q of ['Revelation 22:21', 'Genesis 1:1']) { await goReal(r, q); for (let i = 0; i < 8; i++) await z('Zoom in'); await sleep(500); const c = await cam(r); note(a, q, 'ppv', c.ppv.toFixed(2)); await r.shot('weba-end-' + q.slice(0, 3)); for (let i = 0; i < 9; i++) await z('Zoom out'); } await r.close(); }
await done();
