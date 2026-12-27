// double taps on a footnote number at several heights of the screen: is the card open after it, and is the reader still on the page?
import { reader, check, note, done, sleep } from '../lib.mjs';
const [engine = 'chromium', build = 'd', gaps = '120,250,400', W = '390', H = '780', id = 'remember-the-sabbath-and-your-god-and-he-shall-remember-you', scale = '1', N = '5'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +W, h: +H, scale: +scale });
await r.go('?p=letter:' + id + ':1', 2500);
const home = await r.page.title();
note('---', r.name, home);
const place = (n, y) => r.page.evaluate(({ n, y }) => {
  const c = document.querySelector('.pager-page.is-active .screen-scroll'); if (!c) return null;
  const e = [...c.querySelectorAll('.fn-ref')][n]; if (!e) return null;
  c.scrollTop += e.getBoundingClientRect().top - y;
  const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, num: e.textContent.trim(), top: Math.round(c.scrollTop) };
}, { n, y });
const state = () => r.page.evaluate(() => {
  const card = document.querySelector('.note-card.open');
  const c = document.querySelector('.pager-page.is-active .screen-scroll');
  return { open: card ? card.getAttribute('aria-label') : null, title: document.title, top: Math.round(c ? c.scrollTop : -1), lit: (document.querySelector('[data-note-open]') || { textContent: null }).textContent };
});
const H1 = +H; const rows = [];
for (const gap of gaps.split(',').map(Number)) {
  for (const f of [0.2, 0.4, 0.55, 0.62, 0.7, 0.75, 0.8, 0.85, 0.9, 0.94]) {
    const y = Math.round(H1 * f);
    let at = await place(+N, y);
    if (!at) { await r.go('?p=letter:' + id + ':1', 1800); at = await place(+N, y); }
    await sleep(350);
    const at2 = await place(+N, y); await sleep(150);
    const t0 = Date.now();
    await r.page.touchscreen.tap(at2.x, at2.y);
    await sleep(Math.max(0, gap - (Date.now() - t0)));
    const under = await r.page.evaluate(({ x, y }) => { const e = document.elementFromPoint(x, y); if (!e) return null; const b = e.closest('button,a,[role=button]'); const inCard = !!e.closest('.note-card'); return (inCard ? 'CARD ' : 'page ') + (b ? '[' + (b.getAttribute('aria-label') || b.textContent).trim().slice(0, 24) + ']' : (e.tagName + '.' + String(e.className && e.className.baseVal != null ? '' : e.className).slice(0, 24) + ' "' + (e.textContent || '').trim().slice(0, 20) + '"')); }, at2);
    const t1 = Date.now();
    await r.page.touchscreen.tap(at2.x, at2.y);
    await sleep(1300);
    const s = await state();
    const left = s.title !== home;
    rows.push({ gap, y, open: s.open, left });
    note(left ? 'LEFT  ' : s.open ? 'open  ' : 'SHUT  ', `gap ${gap} (${t1 - t0}) y ${y} #${at2.num} 2nd on ${under} -> ${s.open} top ${at2.top}->${s.top}${left ? ' now: ' + s.title : ''}`);
    if (left) { await r.shot('letters-dbl-left-' + y); await r.page.goBack().catch(() => {}); await sleep(900); if ((await r.page.title()) !== home) await r.go('?p=letter:' + id + ':1', 1800); }
    for (let i = 0; i < 3 && (await state()).open; i++) { await r.page.keyboard.press('Escape'); await sleep(450); }
  }
}
note('shut', rows.filter((x) => !x.open && !x.left).length, 'left', rows.filter((x) => x.left).length, 'of', rows.length, 'errors', r.errors.slice(0, 5));
await done();
