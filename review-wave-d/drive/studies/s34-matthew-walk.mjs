// the Matthew edition from chapter 1 to 28 by "Next": first line, last line, what stands under it, the buttons, in a layout
import { readFileSync } from 'node:fs';
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd', layout = 'end', from = '1', to = '28', w = '360', sc = '1'] = process.argv.slice(2);
const A = '/home/user/app/app/src/main/assets/src/data/';
const r = await reader({ engine, build, w: Number(w), h: 780, scale: Number(sc) });
const p = r.page;
await r.go('?p=study:matthew-' + from + ':1', 1500);
if (layout !== 'end') await r.layout(layout === 'text' ? /In the text/ : /^Off/);
const M = await p.evaluate(() => { const m = window.MATTHEW_DATA || (typeof MATTHEW_DATA !== 'undefined' ? MATTHEW_DATA : null); return m ? Object.keys(m).slice(0, 10) : null; });
note('data', M);
const look = () => p.evaluate(async () => {
  const pg = document.querySelector('.pager-page.is-active'), c = pg.querySelector('.screen-scroll'); const top = Math.round(c.scrollTop);
  const h = pg.querySelector('h1'); const vs = [...pg.querySelectorAll('[data-hl-key]')].filter((e) => /^study:matthew-\d+:\d+$/.test(e.dataset.hlKey) && e.getClientRects().length); const nums = vs.map((e) => Number(e.dataset.hlKey.split(':')[2]));
  const first = vs[0], last = vs[vs.length - 1];
  for (let i = 0; i < 6; i++) { c.scrollTop = 1e7; await new Promise((q) => setTimeout(q, 50)); }
  const nav = [...pg.querySelectorAll('button, a')].filter((b) => /^(Next|Previous)/.test((b.getAttribute('aria-label') || b.textContent || '').trim()) && b.getClientRects().length);
  let gaps = 0; const uniq = [...new Set(nums)]; for (let i = 1; i < uniq.length; i++) if (uniq[i] !== uniq[i - 1] + 1) gaps++;
  const notes = pg.querySelectorAll('.study-panel, [class*="study-notes"]').length;
  return { doc: document.title.replace(' — VOTReader', ''), h1: h && h.textContent.trim().slice(0, 40), top, n: uniq.length, from: uniq[0], to: uniq[uniq.length - 1], gaps, firstWords: first && first.textContent.trim().slice(0, 26), lastWords: last && last.textContent.trim().slice(-26), nav: nav.map((b) => (b.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 70)), notes, wide: pg.scrollWidth > innerWidth + 1 };
});
for (let ch = Number(from); ch <= Number(to); ch++) {
  const s = await look(); console.log(ch, JSON.stringify(s));
  if (ch === Number(from) || ch === Number(to)) await r.shot('studies-34-' + layout + '-' + ch);
  if (ch < Number(to) && !await r.press(/^Next/, { within: '.pager-page.is-active', soft: true, after: 800 })) { console.log('no Next at', ch); break; }
}
note('errors', r.errors.filter((e) => !/404/.test(e)));
await done();
