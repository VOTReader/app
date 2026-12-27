// phone sideways: a footnote low on the page in an Answers topic (running head) and in a letter / WTLB (title band): where is the lit number once its card stands?
import { reader, check, note, done, sleep } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', path = '?p=wtlb:regarding-pride:20', W = '780', H = '360', scale = '1', count = '8', theme = 'dark'] = process.argv;
const r = await reader({ engine, build, w: +W, h: +H, touch: true, scale: +scale, theme });
await r.go(path, 2600);
const n = await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const all = [...c.querySelectorAll('.fn-ref, .inline-scrip-ref, .wtlb-cite, .scripture-ref')].filter((e) => e.getClientRects().length); window.__ops = all; return all.length; });
note(build, engine, W + 'x' + H, 'openers', n);
const step = Math.max(1, Math.floor(n / +count));
let bad = 0, seen = 0;
for (let i = 2; i < n && seen < +count; i += step) {
  const p = await r.page.evaluate(async (i) => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); let all = [...c.querySelectorAll('.fn-ref, .inline-scrip-ref, .wtlb-cite, .scripture-ref')].filter((e) => e.getClientRects().length); const e = all[i]; if (!e) return null;
    c.scrollTop += e.getBoundingClientRect().top - (innerHeight - 70); await new Promise((q) => setTimeout(q, 700)); const b = e.getClientRects()[0]; window.__e = e; return { x: b.left + Math.min(b.width / 2, 12), y: b.top + b.height / 2, t: e.textContent.slice(0, 30) }; }, i);
  if (!p) continue;
  await r.page.touchscreen.tap(p.x, p.y); await sleep(1300);
  const m = await r.page.evaluate(() => { const e = document.querySelector('[data-note-open]'); const card = document.querySelector('.note-card'); if (!e || !card) return null; const c = document.querySelector('.pager-page.is-active .screen-scroll');
    const b = e.getClientRects()[0], k = card.getBoundingClientRect(); const hs = [...document.querySelectorAll('.ans-runhead, .mini-title, .back-hint-row')].filter((h) => h.getClientRects().length && getComputedStyle(h).visibility !== 'hidden' && +getComputedStyle(h).opacity > 0.3).map((h) => { const q = h.getBoundingClientRect(); return h.className.slice(0, 40) + ' ' + Math.round(q.top) + '-' + Math.round(q.bottom); });
    const mid = document.elementFromPoint(b.left + Math.min(b.width / 2, 10), b.top + b.height / 2);
    return { num: [Math.round(b.top), Math.round(b.bottom)], card: Math.round(k.top), page: Math.round(c.getBoundingClientRect().top), heads: hs, onTop: mid && (e === mid || e.contains(mid) || mid.contains(e)) ? 'number shows' : 'COVERED by ' + (mid && mid.className) }; });
  if (!m) { note(p.t, 'no card'); } else { seen++; const cov = /COVERED/.test(m.onTop); if (cov) bad++; note(p.t, JSON.stringify(m)); if (cov && bad === 1) await r.shot('d8-cov-' + path.replace(/\W+/g, '_')); }
  await r.page.keyboard.press('Escape'); await sleep(450);
}
note(build, engine, path, 'covered', bad, 'of', seen);
await done();
