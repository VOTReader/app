// for each height of the screen: what lies under the finger 120 / 200 / 300 / 400 ms after a tap on a footnote number
import { reader, note, done, sleep } from '../lib.mjs';
const [engine = 'chromium', build = 'd', gaps = '120,200,300,400', W = '390', H = '780', N = '5', scale = '1', id = 'remember-the-sabbath-and-your-god-and-he-shall-remember-you', from = '440', step = '16'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +W, h: +H, scale: +scale });
await r.go('?p=letter:' + id + ':1', 2500);
note('---', r.name, await r.page.title());
const place = (n, y) => r.page.evaluate(({ n, y }) => {
  const c = document.querySelector('.pager-page.is-active .screen-scroll'); const e = [...c.querySelectorAll('.fn-ref')][n];
  c.scrollTop += e.getBoundingClientRect().top - y;
  const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, num: e.textContent.trim(), top: Math.round(c.scrollTop) };
}, { n, y });
const G = gaps.split(',').map(Number);
for (let y = +from; y < +H - 20; y += +step) {
  await place(+N, y); await sleep(300); const at = await place(+N, y); await sleep(80);
  await r.page.evaluate(({ x, y, G }) => {
    window.__seen = [];
    const see = () => { const e = document.elementFromPoint(x, y); if (!e) return 'nothing'; const b = e.closest('button,a,[role=button]'); return (e.closest('.note-card') ? 'card ' : 'page ') + (b ? '[' + (b.getAttribute('aria-label') || b.textContent).trim().slice(0, 20) + ']' : 'words'); };
    document.addEventListener('click', () => { const t0 = performance.now(); const tick = () => { const t = performance.now() - t0; while (window.__seen.length < G.length && t >= G[window.__seen.length]) window.__seen.push(see()); if (window.__seen.length < G.length) requestAnimationFrame(tick); }; requestAnimationFrame(tick); }, { capture: true, once: true });
  }, { x: at.x, y: at.y, G });
  await r.page.touchscreen.tap(at.x, at.y); await sleep(G[G.length - 1] + 250);
  const s = await r.page.evaluate(() => ({ seen: window.__seen, top: Math.round(document.querySelector('.pager-page.is-active .screen-scroll').scrollTop), card: (() => { const c = document.querySelector('.note-card.open'); return c ? Math.round(c.getBoundingClientRect().top) : null; })() }));
  note(`y ${Math.round(at.y)} #${at.num}`, s.seen.map((v, i) => G[i] + ':' + v).join('  '), `| card top ${s.card} | moved ${s.top - at.top}`);
  for (let i = 0; i < 3 && await r.page.evaluate(() => !!document.querySelector('.note-card.open')); i++) { await r.page.keyboard.press('Escape'); await sleep(380); }
}
await done();
