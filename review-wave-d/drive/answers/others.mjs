// every kind of door that is not a letter's source, by the finger, then Back: args engine build w scale fold(0/1) topic max kinds(comma, or all)
import { reader, check, note, done, sleep, open, settle, folds, setFold } from './kit.mjs';
import { META } from './data.mjs';
const [engine, build, w, scale, fold, T, max = '40', only = 'all', how = 'tap'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +w, scale: +scale, ...(process.env.TOUCH === '0' ? { touch: false, h: 800 } : {}) });
if (+fold) { await setFold(r, T, [0, 1, 2]); }
await open(r, T, 1, 1200); await settle(r);
// by way of the app, so that Back has a page to go to
const kinds = await r.page.evaluate((T) => [...document.querySelectorAll('.pager-page.is-active .ans-topic [data-ans]')].map((e, n) => ({ n, k: e.getAttribute('data-ans'), p: +e.getAttribute('data-p'), l: e.getAttribute('data-l'), b: e.getAttribute('data-b'), t: (e.getAttribute('aria-label') || e.textContent).replace(/\s+/g, ' ').slice(0, 50), hid: !!e.closest('[hidden]') })).filter((x) => x.k !== 'src' && x.k !== 'fig'), T);
const m = META[T] || {}; const seen = {}; const pick = [];
for (const d of kinds) { if (d.hid) continue; const L = d.k === 'link' ? (m.links || {})[d.p] && m.links[d.p][+d.l] : d.k === 'bare' ? ((m.bare || {})[d.p] || [])[+d.b] : null; d.kind = d.k + (L ? ':' + L.kind + (L.anchor ? '#' : '') + (L.id === T ? ' own' : '') + (/:~:text=/.test(L.url || '') ? ' text=' : '') : ''); if (only !== 'all' && !only.split(',').some((o) => d.kind.startsWith(o))) continue; seen[d.kind] = (seen[d.kind] || 0) + 1; if (seen[d.kind] <= 2) pick.push(d); }
note(r.name, T, JSON.stringify(seen));
const state = () => r.page.evaluate(() => { const pg = document.querySelector('.pager-page.is-active'); const c = pg && pg.querySelector('.screen-scroll'); const h = c && (c.querySelector('h1') || {}).innerText; return { h: h && h.replace(/\s+/g, ' ').slice(0, 50), top: c ? Math.round(c.scrollTop) : null, ans: !!(pg && pg.querySelector('.ans-topic')), open: pg ? [...pg.querySelectorAll('.ans-topic .ans-fold')].map((f, i) => (f.hasAttribute('hidden') ? null : i)).filter((x) => x != null).join() : '', sheet: [...document.querySelectorAll('[role=dialog]')].filter((d) => d.getClientRects().length).map((d) => (d.getAttribute('aria-label') || d.innerText || '').replace(/\s+/g, ' ').slice(0, 60)) }; });
for (const d of pick.slice(0, +max)) {
  const el = r.page.locator('.pager-page.is-active .ans-topic [data-ans]').nth(d.n); await el.evaluate((e) => e.scrollIntoView({ block: 'center' })); await sleep(250);
  const s0 = await state();
  if (how === 'tap') { const b = await el.evaluate((e) => { const x = e.getClientRects()[0]; return { x: x.left + Math.min(x.width / 2, 60), y: x.top + x.height / 2 }; }); if (process.env.TOUCH === '0') await r.page.mouse.click(b.x, b.y); else await r.page.touchscreen.tap(b.x, b.y); }
  else { await el.focus(); await r.page.keyboard.press(how); }
  await r.page.waitForFunction((s0) => { const pg = document.querySelector('.pager-page.is-active'); const h = pg && (pg.querySelector('h1') || {}).innerText; const c = pg && pg.querySelector('.screen-scroll'); return (h && h.replace(/\s+/g, ' ').slice(0, 50) !== s0.h) || [...document.querySelectorAll('[role=dialog]')].some((x) => x.getClientRects().length) || (c && Math.abs(c.scrollTop - s0.top) > 30); }, s0, { timeout: 7000 }).catch(() => {});
  await sleep(1700); const s1 = await state();
  const opened = s1.sheet.length ? 'sheet ' + s1.sheet[0] : s1.h !== s0.h ? 'page ' + s1.h + ' at ' + s1.top : Math.abs(s1.top - s0.top) > 5 ? 'moved to ' + s1.top : 'NOTHING';
  if (opened === 'NOTHING') { check(false, d.kind, JSON.stringify([d.p, d.t, 'nothing opened'])); continue; }
  if (s1.sheet.length) await r.page.keyboard.press('Escape'); else if (s1.h !== s0.h || !s1.ans) await r.page.goBack().catch(() => {}); 
  await r.page.waitForFunction((h) => { const pg = document.querySelector('.pager-page.is-active'); const x = pg && (pg.querySelector('h1') || {}).innerText; return x && x.replace(/\s+/g, ' ').slice(0, 50) === h && ![...document.querySelectorAll('[role=dialog]')].some((x) => x.getClientRects().length); }, s0.h, { timeout: 7000 }).catch(() => {});
  await sleep(1200); const s2 = await state(); const same = opened.startsWith('moved') || (s2.h === s0.h && Math.abs(s2.top - s0.top) <= 3 && s2.open === s0.open && !s2.sheet.length);
  check(same, d.kind, JSON.stringify([d.p, d.t, opened, 'back', s2.top - s0.top, s2.open === s0.open ? '' : [s0.open, s2.open], s2.h === s0.h ? '' : s2.h, s2.sheet]));
  if (!same && s2.h !== s0.h) { await open(r, T, 1, 1200); await settle(r); }
}
note([...new Set(r.errors)].filter((e) => !/404/.test(e))); await done();
