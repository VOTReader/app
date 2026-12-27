// the filters' pill
import { reader, check, note, done, sleep, fromHome, card, goTo, line, cardUp } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', w = '390', h = '780', scale = '1'] = process.argv;
const r = await reader({ engine, build, w: +w, h: +h, scale: +scale });
await fromHome(r);
const pill = () => r.page.evaluate(() => { const p = document.querySelector('.sw-filter-pill'); return p && p.getClientRects().length ? { t: p.textContent.trim().replace(/\s+/g, ' '), name: p.getAttribute('aria-label') || (p.querySelector('button') || p).getAttribute('aria-label'), w: Math.round(p.getBoundingClientRect().width), h: Math.round(p.getBoundingClientRect().height), cut: [...p.querySelectorAll('*'), p].some((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible') } : null; });
await r.press(/^Filters/, { after: 600 });
const sel = await r.page.evaluate(() => [...document.querySelectorAll('select')].map((s) => [s.getAttribute('aria-label') || (s.labels && s.labels[0] && s.labels[0].textContent), s.options.length, [...s.options].slice(0, 5).map((o) => o.textContent)])); note(sel);
const set = async (label, value) => { await r.page.locator(`select[aria-label="${label}"]`).selectOption({ label: value }).catch(async () => { await r.page.getByLabel(label).selectOption({ label: value }); }); await sleep(250); };
const names = sel.map((s) => s[0]);
for (const [a, b] of (process.argv[7] ? [['Song of Solomon', '1 Thessalonians']] : [['Genesis', 'Genesis'], ['Genesis', null], ['Genesis', 'Exodus'], [null, 'Exodus'], ['Matthew', 'Matthew'], ['Song of Solomon', '1 Thessalonians'], ['Psalms', 'Psalms']])) {
  const any = sel[0][2][0];
  if (!(await r.page.evaluate(() => { const s = document.querySelector('select'); return !!s && !!s.getClientRects().length; }))) await r.press(/^(Filters|Change the filters)/, { after: 600 });
  if (!(await r.page.evaluate(() => !!document.querySelector('select')))) { note((await r.names())); break; }
  await set(names[0], a || any); await set(names[1], b || any);
  await r.press('Close the filters', { after: 700 });
  note(a, '·', b, '→', await pill()); if (a === 'Genesis' && b === 'Genesis') await r.shot('webb-h1-within');
}
await r.shot('webb-h1-last');
note('errors', r.errors);
await done();
