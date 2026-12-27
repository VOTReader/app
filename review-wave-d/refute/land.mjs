// many searches, the first result that is no passage card opened: do the words found stand on the screen, uncovered? prints one line each
import { reader, check, note, done, sleep, at, search } from './kit.mjs';
const [, , engine = 'chromium', build = 'fix', part = '0', nth = '0'] = process.argv;
const all = ['cup of My indignation', 'refiner fire', 'broken and contrite heart', 'strong delusions', 'abomination of desolation', 'remember the Sabbath day', 'harlot', 'gather My little ones', 'watchman upon the wall', 'thousand years as one day', 'bitter herbs', 'mark of the beast'];
const r = await reader({ engine, build }); await r.go('', 1200);
for (const q of all.slice(+part * 6, +part * 6 + 6)) {
  const rows = await search(r, q); const cards = await r.page.evaluate(() => [...document.querySelectorAll('.srch-card')].map((e) => e.textContent.trim().replace(/\s+/g, ' ').slice(0, 60)));
  const i = cards.map((t, k) => [t, k]).filter(([t]) => !/^Passage|^Collection|^Topic/.test(t))[+nth]?.[1] ?? 0;
  await r.tapEl('.srch-card', { nth: i, soft: true, after: 3800 });
  const s = await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.clientHeight > 200); const cr = c.getBoundingClientRect(); const o = []; if (CSS.highlights) for (const [k, h] of CSS.highlights) for (const g of h) { const b = g.getBoundingClientRect(); if (b.width) o.push([k, String(g).slice(0, 24), Math.round(b.top), Math.round(b.bottom)]); } for (const m of c.querySelectorAll('mark')) { const b = m.getBoundingClientRect(); if (b.width) o.push(['mark', m.textContent.slice(0, 24), Math.round(b.top), Math.round(b.bottom)]); } const on = o.filter((x) => x[2] > 100 && x[3] < 740); return { n: o.length, on: on.length, first: on[0] || o[0], bottom: Math.round(cr.bottom) }; });
  const p = await at(r); check(s.on > 0, build + ' ' + engine + ' "' + q + '" → ' + p.title, JSON.stringify([p.top, s, p.pill])); await r.go('', 900);
}
await done();
