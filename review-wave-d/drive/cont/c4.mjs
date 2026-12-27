// The Continue button: switched on by hand, on which pages it stands, the room beside it, where it leads, the line, Back.
import { reader, check, note, done, sleep } from '../lib.mjs';
const [engine, build, W = '390', H = '780', scale = '1', theme = 'dark'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +W, h: +H, scale: +scale, theme });
const btn = () => r.page.evaluate(() => { const b = [...document.querySelectorAll('.reading-dot-nav')].filter((x) => x.getClientRects().length && !x.closest('[inert]') && getComputedStyle(x).visibility !== 'hidden'); return b.map((x) => { const q = x.getBoundingClientRect(); const nav = x.closest('.top-nav'); const n = nav.getBoundingClientRect(); const all = [...nav.querySelectorAll('button,a,h1,h2,.top-nav-title,[class*=title]')].filter((o) => o.getClientRects().length).map((o) => { const c = o.getBoundingClientRect(); return [(o.getAttribute('aria-label') || o.textContent.trim()).slice(0, 26), Math.round(c.left), Math.round(c.right), o.scrollWidth > o.clientWidth + 1 ? 'CUT' : '']; }); return { name: x.getAttribute('aria-label'), box: [q.left, q.top, q.width, q.height].map(Math.round), nav: [n.width, nav.scrollWidth].map(Math.round), all }; }); });
const line = () => r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length); const b = c.getBoundingClientRect(); for (let y = b.top + 200; y < b.bottom; y += 12) { const e = document.elementFromPoint(b.left + b.width / 2, y); const p = e && e.closest('[data-hl-key]'); if (p) return p.getAttribute('data-hl-key'); } return null; });
await r.go('', 700);
await r.press('Quick settings'); await r.press(/^Settings$/); await sleep(400);
await r.press(/^ReadingNKJV/); await sleep(400);
const at = await r.page.evaluate(() => { const i = [...document.querySelectorAll('label')].find((e) => /^Continue button/.test(e.textContent.trim())); i.scrollIntoView({ block: 'center', behavior: 'instant' }); const q = i.getBoundingClientRect(); return { x: q.right - 30, y: q.top + q.height / 2 }; });
await sleep(250); await (r.w < 1000 ? r.page.touchscreen.tap(at.x, at.y) : r.page.mouse.click(at.x, at.y)); await sleep(500);
note('switch', await r.page.evaluate(() => { const i = [...document.querySelectorAll('label')].find((e) => /^Continue button/.test(e.textContent.trim())); const c = i.querySelector('input,[role=switch]'); return c && (c.checked ?? c.getAttribute('aria-checked')); }));
await r.shot('cont-setting');
await r.go('?p=letter:the-wide-path:1', 1800);
await r.scroll(+(process.argv[8] || 700)); await sleep(1200);
note('the page', await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || document.querySelector('.screen-scroll'); const e = c.querySelector('.reading-end'); return { top: Math.round(c.scrollTop), tall: c.scrollHeight, view: c.clientHeight, end: e && Math.round(e.getBoundingClientRect().top) }; }));
const at1 = await line(), top1 = await r.top();
const from = [];
for (const [name, steps] of [['Volume One', [/^Prophetic Letters/, /Volume One/]], ['Bible', [/^Holy Scripture/]], ['Studies', [/^Study Editions/]]]) {
  await r.press('Home', { soft: true, wait: 1500 }) || await r.press(/^Read$/);
  await sleep(300);
  for (const s of steps) { await r.press(s); await sleep(500); }
  const b = await btn(); from.push([name, (await r.where()).title, b.length ? b[0].name : 'NONE', b.length ? JSON.stringify(b[0].box) + ' nav ' + b[0].nav + ' ' + b[0].all.map((x) => x.join(':')).join(' | ') : '']);
  await r.shot('cont-on-' + name.replace(' ', ''));
  if (!b.length) { check(false, 'button on ' + name); continue; }
  await r.press(/^Continue reading/, { within: '.top-nav' }); await sleep(1100);
  const l = await line(), t = await r.top();
  check(l === at1 && Math.abs(t - top1) < 40, name + ': the line he left', [at1, l, top1, t]);
  await r.press(/^Back/); await sleep(500);
  check((await r.where()).title === from.at(-1)[1], name + ': Back is the page it was pressed on', [(await r.where()).title, from.at(-1)[1]]);
}
for (const f of from) note(...f);
note('errors', [...new Set(r.errors)]);
await done();
