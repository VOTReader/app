// Contents sheet: a jump to a section, with the topic folded or not; and Fold / Unfold sections from it
import { reader, check, note, done, sleep, open, settle, folds, setFold } from './kit.mjs';
const [engine, build, w = '390', scale = '1', fold = '1'] = process.argv.slice(2); const T = 'regarding-what-is-an-abomination-to-the-lord';
const r = await reader({ engine, build, w: +w, scale: +scale }); if (+fold) await setFold(r, T, []); await open(r, T, 1, 1500); await settle(r);
const measure = (s) => r.page.evaluate((s) => { const pg = document.querySelector('.pager-page.is-active') || document; const h = pg.querySelector('[data-ans-sec="' + s + '"]'); const rh = document.querySelector('.ans-runhead'); const q = h.getBoundingClientRect(); const f = [...pg.querySelectorAll('.ans-fold')]; return { title: h.textContent.slice(0, 40), top: Math.round(q.top), head: rh && rh.classList.contains('is-under') && !rh.classList.contains('is-hidden') ? Math.round(rh.getBoundingClientRect().bottom) : null, open: f.map((e, i) => (e.hasAttribute('hidden') ? null : i)).filter((x) => x != null), folds: f.length }; }, s);
const openSheet = async () => { await r.press(/^Contents|Contents$/, { soft: true, wait: 4000, after: 900 }); };
note((await r.names()).filter((x) => /ontents|Fold|Part/.test(x)).slice(0, 10));
for (const [s, name] of [[6, /The Doctrine of Hell and Eternal/], [12, /^.{0,6}Murder Is an/], [2, null]]) {
  await openSheet(); const names = await r.names(); if (s === 6) { note(names.slice(0, 12)); await r.shot('answers-contjump-sheet'); }
  if (!name) break; await r.press(name, { within: '[role=dialog]', after: 2600 }); const m = await measure(s); check(m.top >= (m.head || 66) - 1 && m.top < 420 && (!m.folds || m.open.includes(s)), build + ' contents §' + s, JSON.stringify(m));
}
note(JSON.stringify(await folds(r, T))); await r.press(/Fold sections|Unfold sections|Show all/, { soft: true, after: 1500 }); note(JSON.stringify(await folds(r, T))); await r.shot('answers-contjump-after'); note([...new Set(r.errors)].filter((e) => !/404/.test(e))); await done();
