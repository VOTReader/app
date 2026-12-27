/* text at 180 % at 360 wide (and sideways 740): the card's head, the filters, the key, the box, the list */
import { reader, check, note, done, sleep, openWeb, goReal, goRow, state, slid, settled, KEEP, filtersOn } from './w.mjs';
/** words cut or on one another inside a box: every text line's rect against its clipping parents and its neighbours */
const faults = (r, sel) => r.page.evaluate((sel) => {
  const root = document.querySelector('.sw-root'), rot = root.classList.contains('sw-rotated'); const L = (q) => rot ? { l: q.top, r: q.bottom, t: innerWidth - q.right, b: innerWidth - q.left } : { l: q.left, r: q.right, t: q.top, b: q.bottom };
  const out = []; const host = document.querySelector(sel); if (!host) return ['no ' + sel];
  const items = []; const walk = document.createTreeWalker(host, NodeFilter.SHOW_TEXT); let n;
  while ((n = walk.nextNode())) { if (!n.data.trim()) continue; const p = n.parentElement; const s = getComputedStyle(p); if (s.visibility === 'hidden' || s.display === 'none' || p.closest('.sr-only, .sw-live, .visually-hidden')) continue; const g = document.createRange(); g.selectNodeContents(n); for (const c of g.getClientRects()) if (c.width > 1 && c.height > 1) items.push({ q: L(c), t: n.data.trim().slice(0, 26), p }); }
  const W = rot ? innerHeight : innerWidth, H = rot ? innerWidth : innerHeight; const hb = L(host.getBoundingClientRect());
  for (const i of items) { if (i.q.r > Math.min(hb.r, W) + 1 || i.q.l < Math.max(hb.l, 0) - 1) out.push('outside sideways: ' + i.t); const e = i.p; if (getComputedStyle(e).textOverflow !== 'ellipsis' && (e.scrollWidth > e.clientWidth + 2) && getComputedStyle(e).overflowX !== 'visible' && e.clientWidth) out.push('cut: ' + i.t); }
  for (let a = 0; a < items.length; a++) for (let b = a + 1; b < items.length; b++) { const x = items[a], y = items[b]; if (x.p === y.p) continue; const w = Math.min(x.q.r, y.q.r) - Math.max(x.q.l, y.q.l), h = Math.min(x.q.b, y.q.b) - Math.max(x.q.t, y.q.t); if (w > 2 && h > 5) out.push('on one another: ' + x.t + ' × ' + y.t + ' ' + Math.round(w) + 'x' + Math.round(h)); }
  return [...new Set(out)].slice(0, 12);
}, sel);
for (const a of process.argv.slice(2)) {
  const [engine, w, h] = a.split(':'); const r = await reader({ engine, w: +w, h: +h, scale: 1.8, settings: { swGuideSeen: true, swTurnSeen: true }, init: KEEP });
  await openWeb(r); note(a, 'the web', await faults(r, '.sw-area')); 
  await goReal(r, 'John 3:16'); await goRow(r, 0); await slid(r); note(a, 'card on a path', await faults(r, '.sw-panel')); await r.shot('weba-big-card');
  await r.press(/^Filters/, { after: 500, quiet: true }); await slid(r); note(a, 'filters', await faults(r, '.sw-filter-sheet')); await r.shot('weba-big-filters');
  await r.press(/^Nearby$/, { within: '.sw-filter-sheet', after: 300, quiet: true }); await r.press(/^Old to New$/, { within: '.sw-filter-sheet', after: 300, quiet: true }); note(a, 'filters, two on', await faults(r, '.sw-filter-sheet')); await r.shot('weba-big-filters2');
  await r.press(/^Close the filters/, { after: 500, quiet: true }); await slid(r); note(a, 'card filtered', await faults(r, '.sw-panel'), (await state(r)).vlist); await r.page.evaluate(() => { const e = document.querySelector('.sw-vlist-title'); if (e) e.scrollIntoView({ block: 'start' }); }); await sleep(300); await r.shot('weba-big-list');
  await r.press(/^Your path/, { after: 600, quiet: true }); await slid(r); note(a, 'path card', await faults(r, '.sw-panel')); await r.shot('weba-big-path');
  await r.press(/^Close$/, { within: '.sw-panel', after: 500, quiet: true, soft: true }); await slid(r); note(a, 'the web filtered, with a path', await faults(r, '.sw-area')); await r.shot('weba-big-web');
  await r.press(/^Go to a book/, { after: 500, quiet: true }); note(a, 'the box', await faults(r, '.sw-goto')); await r.shot('weba-big-goto');
  note(r.errors); await r.close();
}
await done();
