// what does the second tap of a double tap on a number low on the page press?
import { reader, check, note, done, sleep } from '../lib.mjs';
const [engine = 'chromium', build = 'd', gaps = '200', ys = '300,505,525,725,745', W = '390', H = '780', N = '5', scale = '1', id = 'remember-the-sabbath-and-your-god-and-he-shall-remember-you'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +W, h: +H, scale: +scale });
await r.go('?p=letter:' + id + ':1', 2500);
const home = await r.page.title();
note('---', r.name, home);
const hear = () => r.page.evaluate(() => { window.__clicks = []; document.addEventListener('click', (e) => { const t = e.target; const b = t.closest('button,a,[role=button]'); window.__clicks.push((t.closest('.note-card') ? 'CARD ' : 'page ') + (b ? '[' + (b.getAttribute('aria-label') || b.textContent).trim().slice(0, 30) + ']' : 'words')); }, true); });
const place = (n, y) => r.page.evaluate(({ n, y }) => {
  const c = document.querySelector('.pager-page.is-active .screen-scroll'); const e = [...c.querySelectorAll('.fn-ref')][n];
  c.scrollTop += e.getBoundingClientRect().top - y;
  const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, num: e.textContent.trim(), top: Math.round(c.scrollTop) };
}, { n, y });
let k = 0;
for (const gap of gaps.split(',').map(Number)) for (const y of ys.split(',').map(Number)) {
  await place(+N, y); await sleep(400); const at = await place(+N, y); await sleep(100); await hear();
  const t0 = Date.now(); await r.page.touchscreen.tap(at.x, at.y); await sleep(Math.max(0, gap - (Date.now() - t0))); const real = Date.now() - t0;
  await r.page.touchscreen.tap(at.x, at.y); await sleep(1800);
  const s = await r.page.evaluate(() => ({ clicks: window.__clicks || [], card: (document.querySelector('.note-card.open') || { getAttribute: () => null }).getAttribute('aria-label'), sheets: [...document.querySelectorAll('[role=dialog]')].filter((d) => d.getClientRects().length).map((d) => (d.getAttribute('aria-label') || d.textContent.slice(0, 40))), title: document.title }));
  const ok = s.card && s.title === home && s.sheets.length === 1;
  check(ok, `y ${Math.round(at.y)} x ${Math.round(at.x)} gap ${real} #${at.num}`, s.clicks.join('  ->  ') + ' | card ' + s.card + ' | open: ' + s.sheets.join(', ') + (s.title === home ? '' : ' | NOW ON ' + s.title));
  if (!ok && k++ < 4) await r.shot('letters-low-' + Math.round(at.y));
  await r.go('?p=letter:' + id + ':1', 1300);
}
note('errors', r.errors.filter((e) => !/404|ResizeObserver/.test(e)).slice(0, 5));
await done();
