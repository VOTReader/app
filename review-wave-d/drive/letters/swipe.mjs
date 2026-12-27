// the page turned by a swipe and back, Next and Previous at the foot, a swipe given up, a swipe begun on a card or in a poem: the place on every page
import { reader, check, note, done, sleep, drag } from './kit.mjs';
const [engine = 'chromium', build = 'd', W = '390', scale = '1', kind = 'letter'] = process.argv.slice(2);
const w = +W, h = 780;
const r = await reader({ engine, build, w, h, scale: +scale });
const P = () => r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const e = c && [...c.querySelectorAll('[data-hl-key]')].find((x) => x.getBoundingClientRect().bottom > c.getBoundingClientRect().top + 30 && x.getClientRects().length); return { t: document.title.replace(' — VOTReader', '').slice(0, 34), top: c ? Math.round(c.scrollTop) : null, at: e ? e.getAttribute('data-hl-key').slice(-24) + ' ' + Math.round(e.getBoundingClientRect().top) : null, card: !!document.querySelector('.note-card.open') }; });
const settle = async (t0) => { await r.page.waitForFunction((t) => t == null || !document.title.startsWith(t), t0, { timeout: 5000 }).catch(() => {}); await sleep(900); };
const L = async () => { await drag(r, w * 0.8, 400, w * 0.12, 404, { ms: 140 }); await sleep(1300); return P(); };
const R = async () => { await drag(r, w * 0.2, 400, w * 0.88, 404, { ms: 140 }); await sleep(1300); return P(); };
await r.go(kind === 'letter' ? '?p=letter:the-wide-path:0' : kind === 'bible' ? '?p=bible:john:3:1' : '?p=letter:purity-ch2:0', 1800);
await r.scroll(900); await sleep(700);
const a = await P(); note('reading', a);
const b = await L(); check(b.t !== a.t && b.top === 0, 'swipe to the next page: opens at its top', b);
await r.scroll(500); await sleep(500); const b2 = await P();
const a2 = await R(); check(a2.t === a.t && Math.abs(a2.top - a.top) <= 2, 'swipe back: as it was left', a2);
const b3 = await L(); check(b3.t === b.t && Math.abs(b3.top - b2.top) <= 2, 'forward again: as it was left', b3);
const a3 = await R(); check(a3.t === a.t && Math.abs(a3.top - a.top) <= 2, 'and back', a3);
// given up half-way: slow, a third of the width, then back a little
await drag(r, w * 0.7, 400, w * 0.45, 402, { ms: 700, hold: 250 }); await sleep(1200); const g = await P(); check(g.t === a.t && Math.abs(g.top - a.top) <= 2, 'a slow swipe of a quarter: stays', g);
await drag(r, w * 0.7, 400, w * 0.42, 460, { ms: 500, hold: 300 }); await sleep(1200); const g2 = await P(); check(g2.t === a.t, 'a slanted one: stays', g2);
// begun on a card
const n = await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const e = [...c.querySelectorAll('.fn-ref, .inline-scrip-ref')].find((x) => x.getBoundingClientRect().top > 100) || c.querySelector('.fn-ref, .inline-scrip-ref'); if (!e) return null; c.scrollTop += e.getBoundingClientRect().top - 200; const q = e.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; });
if (n) { await sleep(500); await r.page.touchscreen.tap(n.x, n.y); await sleep(1500); const c0 = await P(); const box = await r.page.evaluate(() => { const k = document.querySelector('.note-card.open'); if (!k) return null; const q = k.getBoundingClientRect(); return { top: q.top, bottom: q.bottom }; });
  if (box) { const y = (box.top + box.bottom) / 2; await drag(r, w * 0.8, y, w * 0.15, y + 3, { ms: 140 }); await sleep(1300); const c1 = await P(); check(c1.t === c0.t && Math.abs(c1.top - c0.top) <= 2, 'a swipe across the card: the page stays', { before: c0, after: c1 }); await r.shot('letters-swipe-card');
    await r.page.keyboard.press('Escape'); await sleep(600);
    // a swipe on the page's words while the card is open
    await r.page.touchscreen.tap(n.x, n.y); await sleep(1500); await drag(r, w * 0.8, 150, w * 0.12, 152, { ms: 140 }); await sleep(1500); note('a swipe on the words over an open card', await P()); const now = await P(); if (now.t !== a.t) { await R(); note('and back', await P()); } if ((await P()).card) { await r.page.keyboard.press('Escape'); await sleep(500); } }
  else note('no card', c0); }
// Next at the foot, then Previous at the foot
const here = await P();
await r.press(/^Next( letter| chapter|:| ·|$)/, { nth: 0 }).then((x) => note('pressed', x)); await sleep(1300); const nx = await P(); note('Next at the foot', nx);
await r.press(/^Previous/, { nth: 0 }).then((x) => note('pressed', x)); await sleep(1300); note('Previous at the foot', await P(), 'left from', here);
note('errors', r.errors.filter((e) => !/404|ResizeObserver/.test(e)));
await done();
