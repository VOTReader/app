// real ways back at large text: from the web, from a letter's footnote (a pair: volume and letter), from Answers; is the name whole, how high is the row?
import { reader, note, done, sleep } from '../lib.mjs';
const [, , engine = 'chromium', build = 'd', w = '360', scale = '1.8'] = process.argv;
const r = await reader({ engine, build, w: +w, h: 740, scale: +scale, settings: { swGuideSeen: true, swTurnSeen: true } });
const look = async (what) => { const o = await r.page.evaluate(() => { const p = document.querySelector('.back-hint-pill'); if (!p) return null; const t = p.querySelector('.back-hint-title'), L = p.querySelector('.back-hint-lead').getBoundingClientRect(), T = t && t.getBoundingClientRect(); const last = t && t.lastElementChild; return { says: p.getAttribute('aria-label'), own: t ? T.top > L.top + L.height * 0.6 : null, cut: t ? (last ? last.scrollWidth > last.clientWidth + 1 : t.scrollWidth > t.clientWidth + 1) : null, w: T && Math.round(T.width), row: Math.round(p.closest('.back-hint-row').getBoundingClientRect().height), wide: Math.round(p.parentElement.clientWidth) }; }); note(build, engine, w, scale, what, o); };
await r.go('?p=bible:john:3:16&web=verse'); await r.up(); await sleep(2500);
await r.press(/^Open in reader/, { soft: true, wait: 6000, after: 1500 }); await look('from the web'); await r.shot('e21-web');
for (const [n, q] of [['letter', '?p=letter:the-wide-path:1'], ['letter2', '?p=letter:a-just-god-and-a-savior:1']]) {
  await r.go(q); await r.up(); await sleep(900);
  const f = await r.page.$('.footnote-ref, .fn-ref, sup button, .fn-bubble, [data-fn]');
  if (f) { await f.scrollIntoViewIfNeeded(); await f.click(); await sleep(700); await r.press(/^Read chapter|^Read |^Open chapter/, { soft: true, wait: 1500, after: 1500 }); }
  await look('from ' + n); await r.shot('e21-' + n);
}
await done();
