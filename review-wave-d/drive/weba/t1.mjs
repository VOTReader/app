/* the line that says to turn the phone */
import { reader, check, note, done, sleep, KEEP } from './w.mjs';
for (const a of process.argv.slice(2)) {
  const [engine, build, w, h, theme, scale] = a.split(':'); const r = await reader({ engine, build, w: +w, h: +h, theme, scale: +(scale || 1), settings: { swGuideSeen: true }, init: KEEP });
  await r.go('', 600); await r.press(/^(The )?Scripture Web/, { after: 0, wait: 15000, quiet: true });
  await r.page.waitForSelector('.sw-turn-line', { timeout: 30000 }).catch(() => {}); await sleep(900);
  const k = await r.page.evaluate(() => { const e = document.querySelector('.sw-turn-line'); if (!e) return null; const s = getComputedStyle(e), b = e.getBoundingClientRect(); const over = [...document.querySelectorAll('.sw-root button, .sw-credit, .sw-legend, .sw-area button')].filter((x) => { const q = x.getBoundingClientRect(); return q.width && q.left < b.right && q.right > b.left && q.top < b.bottom && q.bottom > b.top; }).map((x) => (x.getAttribute('aria-label') || x.textContent).trim().slice(0, 30)); return { t: e.textContent, bg: s.backgroundColor, ink: s.color, op: s.opacity, edge: s.borderTopColor, box: [b.left, b.top, b.right, b.bottom].map(Math.round), wide: innerWidth, over }; });
  note(a, k); await r.shot('weba-turn'); const t = Date.now(); await r.page.waitForFunction(() => { const e = document.querySelector('.sw-turn-line'); return !e || +getComputedStyle(e).opacity < 0.05; }, null, { timeout: 15000 }).catch(() => note('still there')); note('gone after', Date.now() - t, 'ms more'); await r.close();
}
await done();
