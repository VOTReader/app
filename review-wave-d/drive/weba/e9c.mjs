/* a long path opened from its pill: the stop he is at stands in the panel, and the web stays */
import { reader, check, note, done, sleep, slid, settled } from './w.mjs';
for (const a of process.argv.slice(2)) {
  const [engine, build, w, h] = a.split(':');
  const stops = Array.from({ length: 60 }, (_, i) => ({ id: i, verse: 26136 + i, label: 'V' + i, parent: i - 1, last: i < 59 ? i + 1 : -1, open: { mode: 'verse', verse: 26136 + i } }));
  const r = await reader({ engine, build, w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true } });
  await r.go('', 700); await r.page.evaluate((t) => localStorage.setItem('vot-sw-spot', JSON.stringify({ filters: null, trail: t })), { v: 1, at: 40, stops }); await r.press(/^(The )?Scripture Web/, { after: 200, wait: 15000, quiet: true }); await r.page.waitForFunction(() => document.querySelector('.sw-wfilters') && !document.querySelector('.sw-loading'), null, { timeout: 60000 }); await sleep(900);
  await r.press(/^Where you left off/, { after: 1500, quiet: true, soft: true }); await slid(r); await r.press(/^Close$/, { after: 900, within: '.sw-panel', quiet: true, soft: true }); await settled(r);
  await r.press(/^Your path/, { after: 1500, quiet: true }); await slid(r);
  const o = await r.page.evaluate(() => { const h = document.querySelector('.sw-panel .sw-vr.is-here'), root = document.querySelector('.sw-root'); if (!h) return 'no stop marked'; let b = h.parentElement; while (b && !b.scrollTop) b = b.parentElement; if (!b) return 'not scrolled'; const rot = root.classList.contains('sw-rotated'); const B = b.getBoundingClientRect(), H = h.getBoundingClientRect(); const lo = rot ? innerWidth - H.right : H.top, hi = rot ? innerWidth - H.left : H.bottom, bl = rot ? innerWidth - B.right : B.top, bh = rot ? innerWidth - B.left : B.bottom; return { stop: h.innerText.slice(0, 30), within: lo >= bl - 1 && hi <= bh + 1, scrolled: b.scrollTop, root: root.scrollLeft, all: document.querySelectorAll('.sw-panel .sw-vr').length }; });
  check(o.within === true && o.root === 0 && o.scrolled > 0, a, JSON.stringify(o)); await r.shot('e9c'); await r.close();
}
await done();
