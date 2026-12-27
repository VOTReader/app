// A number at the foot of a phone held sideways: where are the page, the bar, the title's band, the card and the number?
import { reader, note, done, sleep } from '../lib.mjs';
const [engine = 'chromium', build = 'd', id = 'fear-god-and-put-all-your-trust-in-the-holy-one', W = '780', H = '360', nth = '0', scale = '1'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +W, h: +H, scale: +scale });
await r.go('?p=letter:' + id + ':0', 1700);
const at = await r.page.evaluate((nth) => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const all = [...c.querySelectorAll('.fn-ref, .inline-scrip-ref')]; const e = nth < 0 ? all[all.length + nth] : all[nth]; window.__e = e; c.scrollTop += e.getClientRects()[0].bottom - (innerHeight - 24); const b = e.getClientRects()[0]; return { x: b.left + b.width / 2, y: b.top + b.height / 2, t: e.textContent.trim() }; }, +nth);
await sleep(500);
await r.page.touchscreen.tap(at.x, at.y); await sleep(3500);
note(engine, build, W + 'x' + H, await r.page.evaluate(() => {
  const c = document.querySelector('.pager-page.is-active .screen-scroll'), k = document.querySelector('.note-card.open'), e = window.__e;
  const box = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom)]; };
  const bars = [...document.querySelectorAll('header, nav, .topbar, .nav, [class*=mini-title], [class*=mini-band]')].filter((x) => x.getClientRects().length && x.getBoundingClientRect().top < 120 && x.getBoundingClientRect().height < 140).map((x) => x.tagName + '.' + String(x.className).slice(0, 40) + ' ' + box(x));
  return { scroller: box(c), offsetTop: k && k.offsetTop, card: box(k), number: box(e), bars: [...new Set(bars)].slice(0, 8), rail: !!document.querySelector('.note-card.rail') };
}));
await r.shot('letters-bar-' + build + '-' + W);
await done();
