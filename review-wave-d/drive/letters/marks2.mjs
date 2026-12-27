// double, quick, triple and slow taps on Mark as read and on Undo
import { reader, check, note, done, sleep } from '../lib.mjs';
const [engine = 'chromium', build = 'd', W = '390', H = '780', scale = '1', path = '?p=letter:the-wide-path:1', key = 'v1:volume-two:the-wide-path'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +W, h: +H, scale: +scale });
await r.go(path, 2500);
note('---', r.name, await r.page.title());
const S = () => r.page.evaluate((key) => ({ read: (StateStore.get().readItems || {})[key] || 0, btn: !!document.querySelector('.pager-page.is-active .mark-read-btn'), undo: !!document.querySelector('.pager-page.is-active .mark-read-undo'), title: document.title }), key);
const at = (css) => r.page.evaluate((css) => { const e = document.querySelector('.pager-page.is-active ' + css); if (!e) return null; const b0 = e.getBoundingClientRect(); if (b0.top < 90 || b0.bottom > innerHeight - 90) e.scrollIntoView({ block: 'center', behavior: 'instant' }); const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, l: b.left, w: b.width, h: b.height }; }, css);
const under = (p) => r.page.evaluate(({ x, y }) => { const e = document.elementFromPoint(x, y); const b = e && e.closest('button,a'); return b ? (b.getAttribute('aria-label') || b.textContent).trim().slice(0, 40) : e ? e.className || e.tagName : null; }, p);
const tapN = async (p, gaps) => { const seen = [await under(p)]; await r.page.touchscreen.tap(p.x, p.y); for (const g of gaps) { await sleep(g); seen.push(await under(p)); await r.page.touchscreen.tap(p.x, p.y); } await sleep(900); return seen; };
const reset = async () => { const s = await S(); if (s.undo) { await sleep(800); const p = await at('.mark-read-undo'); await r.page.touchscreen.tap(p.x, p.y); await sleep(1100); } const t = await S(); if (!t.btn) note('could not reset', t); };
await reset();
const home = await r.page.title();
let p = await at('.mark-read-btn'); note('button', p, 'next', await at('.read-on-btn'));
await r.shot('letters-mark-before');
for (const gaps of [[], [80], [150], [300], [450], [600], [120, 120], [300, 300], [350, 400]]) {
  p = await at('.mark-read-btn'); const seen = await tapN(p, gaps); const s = await S();
  check(s.read === 1 && s.title === home, `Mark as read tapped ${gaps.length + 1}x gaps ${gaps}`, { seen, ...s, title: s.title === home ? undefined : s.title });
  if (gaps.length === 0) await r.shot('letters-mark-after');
  if (s.title !== home) { await r.go(path, 1500); }
  await reset();
}
// Undo
for (const gaps of [[], [80], [150], [300], [450], [600]]) {
  p = await at('.mark-read-btn'); await tapN(p, []); 
  const u = await at('.mark-read-undo'); const seen = await tapN(u, gaps); const s = await S();
  check(s.read === 0 && s.title === home, `Undo tapped ${gaps.length + 1}x gaps ${gaps}`, { seen, ...s, title: s.title === home ? undefined : s.title });
  if (s.title !== home) { await r.go(path, 1500); }
  await reset();
}
note('errors', r.errors.slice(0, 6));
await done();
