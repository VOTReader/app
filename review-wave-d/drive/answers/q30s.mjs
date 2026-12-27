// a link to a section of another topic: does it open at the section's name, uncovered, and open where the topic is folded?
import { reader, check, note, done, sleep, open, settle, folds } from './kit.mjs';
import { META } from './data.mjs';
const [engine, build, w = '390', scale = '1', fold = '1'] = process.argv.slice(2); const F = 'false-doctrines-within-the-churches-of-men-regarding';
const L = [[2, 1], [12, 0], [14, 3], [51, 1], [64, 3], [70, 1], [177, 0], [73, 0]];
const r = await reader({ engine, build, w: +w, scale: +scale });
if (+fold) await r.ctx.addInitScript(() => { try { if (!sessionStorage.getItem('fold-set')) { sessionStorage.setItem('fold-set', '1'); localStorage.setItem('vot-answers-fold', JSON.stringify({ 'regarding-what-is-an-abomination-to-the-lord': [], 'regarding-the-holidays-of-men': [], 'regarding-the-holy-days-of-god': [], 'regarding-spiritual-gifts': [] })); } } catch (_e) { /* none */ } });
await open(r, F, 1, 1200);
for (const [p, li] of L) {
  const X = META[F].links[p][li]; const s = META[X.id].sections.findIndex((z) => z.anchor === X.anchor);
  const el = r.page.locator('.ans-topic [data-p="' + p + '"][data-ans]').filter({ hasText: X.text.replace(/["“”]/g, '').slice(0, 30) }).first(); await el.waitFor({ timeout: 15000 });
  await el.evaluate((e) => e.scrollIntoView({ block: 'center' })); await sleep(300); const y0 = await r.top(); const b = await el.evaluate((e) => { const q = e.getClientRects()[0]; return { x: q.left + Math.min(q.width / 2, 60), y: q.top + q.height / 2 }; }); await (+w > 900 ? r.page.mouse.click(b.x, b.y) : r.page.touchscreen.tap(b.x, b.y));
  await r.page.waitForFunction((id) => document.querySelector('.pager-page.is-active .ans-topic [data-hl-key^="wtlb:' + id + ':"]'), X.id, { timeout: 9000 }).catch(() => {}); await sleep(2600);
  const m = await r.page.evaluate(({ s }) => { const pg = document.querySelector('.pager-page.is-active'); const h = pg.querySelector('[data-ans-sec="' + s + '"]'); const rh = document.querySelector('.ans-runhead'); const q = h && h.getBoundingClientRect(), c = pg.querySelector('.screen-scroll').getBoundingClientRect(); const fold = h && h.nextElementSibling; const f = [...pg.querySelectorAll('.ans-fold')]; return { title: h && h.textContent.slice(0, 44), top: q && Math.round(q.top), h: q && Math.round(q.height), head: rh && rh.classList.contains('is-under') && !rh.classList.contains('is-hidden') ? Math.round(rh.getBoundingClientRect().bottom) : null, col: Math.round(c.top), open: f.map((e, i) => (e.hasAttribute('hidden') ? null : i)).filter((x) => x != null), folds: f.length, st: Math.round(pg.querySelector('.screen-scroll').scrollTop) }; }, { s });
  const under = m.head || m.col; check(m.top != null && m.top >= under - 1 && m.top < 400 && (!m.folds || m.open.includes(s)), build + ' ' + X.id.slice(0, 30) + ' §' + s, JSON.stringify(m));
  if (p === 51 || p === 70) await r.shot('answers-q30s-' + p + '-f' + fold);
  await r.page.goBack().catch(() => {}); await r.page.waitForFunction((id) => document.querySelector('.pager-page.is-active .ans-topic [data-hl-key^="wtlb:' + id + ':"]'), F, { timeout: 9000 }).catch(() => {}); await sleep(900); const y2 = await r.top(); if (Math.abs(y2 - y0) > 3) check(false, 'Back', y0 + ' -> ' + y2);
}
note([...new Set(r.errors)].filter((e) => !/404/.test(e))); await done();
