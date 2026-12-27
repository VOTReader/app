// the key at the foot of the web with a filter on, on the phones' own screens: does it lie on the book names or on the pills?
import { reader, check, note, done, sleep, fromHome, webUp } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', sizes = '390x664', pick = 'Old to New', scale = '1', shot = ''] = process.argv;
for (const sz of sizes.split(',')) {
  const [w, h] = sz.split('x').map(Number);
  const r = await reader({ engine, build, w, h, scale: +scale });
  await fromHome(r);
  const look = (what) => r.page.evaluate(() => {
    const root = document.querySelector('.sw-root');
    const box = (e) => { const q = e.getBoundingClientRect(); return root.classList.contains('sw-rotated') ? { l: q.top, r: q.bottom, t: window.innerWidth - q.right, b: window.innerWidth - q.left } : { l: q.left, r: q.right, t: q.top, b: q.bottom }; };
    const vis = (e) => { const c = getComputedStyle(e); return e.getClientRects().length && c.visibility !== 'hidden' && c.display !== 'none' && +c.opacity > 0.05; };
    const bar = document.querySelector('.sw-wbot'); const R = Math.round;
    const out = { cls: root.className.replace(/sw-/g, ''), bar: bar && Object.values(box(bar)).map(R).join() };
    const texts = [...document.querySelectorAll('.sw-legend .sw-key, .sw-legend .sw-legend-sub, .sw-legend .sw-credit')].filter(vis).map((e) => ({ t: e.textContent.trim().slice(0, 40), ...box(e) }));
    out.key = texts.map((x) => x.t + ' ' + [x.l, x.t0 ?? x.t, x.r, x.b].map((v) => (typeof v === 'number' ? R(v) : v)).join());
    const pills = [...document.querySelectorAll('.sw-wpills button, .sw-wbot-end button')].filter(vis).map(box);
    out.legendTop = Math.min(...[...document.querySelectorAll('.sw-legend .sw-key, .sw-legend .sw-legend-sub')].filter(vis).map((e) => R(box(e).t)));
    out.onPill = texts.filter((x) => pills.some((p) => x.l < p.r - 1 && p.l < x.r - 1 && box && (() => { const e = x; return e.b > p.t + 1 && p.b > e.t + 1; })())).map((x) => x.t);
    out.H = root.classList.contains('sw-rotated') ? window.innerWidth : window.innerHeight;
    return out;
  });
  await sleep(1500); const a = await look(); await r.shot('e20-' + sz + '-a' + shot);
  await r.press(/^Filters/, { within: '.sw-root', after: 600 }); await r.press(new RegExp('^' + pick + '$'), { within: '.sw-filter-sheet', after: 500 }); await r.press('Close the filters', { after: 900 }); await sleep(2600);
  const b = await look(); await r.shot('e20-' + sz + '-b' + shot);
  note(build, engine, sz, scale, 'no filter:', a); note(build, engine, sz, scale, 'filter   :', b);
  await r.close();
}
await done();
