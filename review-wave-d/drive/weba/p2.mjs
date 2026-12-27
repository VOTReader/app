/* the credit against the ruler: a card open and the web zoomed in, on small phones */
import { reader, note, done, sleep, openWeb, goReal, goRow, slid, settled, KEEP } from './w.mjs';
for (const a of process.argv.slice(2)) {
  const [engine, build, w, h, scale] = a.split(':'); const r = await reader({ engine, build, w: +w, h: +h, scale: +(scale || 1), settings: { swGuideSeen: true, swTurnSeen: true }, init: KEEP });
  await openWeb(r); await goReal(r, 'John 3:16'); await goRow(r, 0); await slid(r); await r.press(/^Your path/, { after: 600, quiet: true, soft: true }); await slid(r); await settled(r); await sleep(400);
  note(a, await r.page.evaluate(() => { const root = document.querySelector('.sw-root'), rot = root.classList.contains('sw-rotated'); const L = (q) => (rot ? [q.top, innerWidth - q.right, q.bottom, innerWidth - q.left] : [q.left, q.top, q.right, q.bottom]).map(Math.round); const g = (s) => { const e = [...document.querySelectorAll(s)].find((x) => x.getClientRects().length); return e ? L(e.getBoundingClientRect()) : null; }; return { credit: g('.sw-credit'), whole: g('.sw-whole'), list: g('.sw-wlist'), bar: g('.sw-wbot'), cls: root.className }; }));
  await r.shot('weba-credit-ruler'); await r.close();
}
await done();
