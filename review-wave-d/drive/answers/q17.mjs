// Saved answers: whole marks. args engine build w scale
import { reader, check, note, done, sleep, para, open, settle, choose, colour, toAnswers } from './kit.mjs';
const [engine = 'chromium', build = 'd', w = '390', scale = '1', T = 'regarding-what-is-an-abomination-to-the-lord'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +w, scale: +scale });
const cases = JSON.parse(process.env.CASES || 'null') || [[66, 0, 99999, null, 'a whole long paragraph'], [13, 0, 600, null, 'a mark of six hundred letters'], [229, 900, 960, null, 'words near the end of a long one']];
let i = 0;
for (const [n, a, b, n2, what] of cases) {
  await open(r, T, n, 900); await settle(r);
  const got = await choose(r, 'wtlb:' + T + ':' + n, a, b, n2 ? 'wtlb:' + T + ':' + n2 : undefined); await colour(r); await sleep(300);
  await r.page.keyboard.press('Escape'); await sleep(200);
  const g = await r.page.evaluate(() => { const A = AnnotationStore.all(); let last = null; for (const k in A) for (const h of A[k]) if (!last || h.created >= last.created) last = h; return last && { g: last.groupId, text: last.text.slice(0, 40), n: Object.values(A).flat().filter((x) => x.groupId === last.groupId).length }; });
  await toAnswers(r, /^Saved answers/); await sleep(300); if (!i++) await r.shot('answers-q17-list'); if (process.env.TRACE) await r.page.evaluate(() => { window.__tr = []; const t0 = performance.now(); const tick = () => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length); const y = c && Math.round(c.scrollTop), L = window.__tr[window.__tr.length - 1]; if (c && (!L || L[1] !== y)) window.__tr.push([Math.round(performance.now() - t0), y, !!document.querySelector('.ans-topic')]); if (window.__tr.length < 400) requestAnimationFrame(tick); }; tick(); });
  const row = await r.press(/./, { after: +(process.env.AFTER || 2500), within: '.ans-saved-row' }); await settle(r); await sleep(500); if (process.env.TRACE) note(JSON.stringify((await r.page.evaluate(() => window.__tr || [])).filter((_, i, a) => i % Math.ceil(a.length / 20) === 0 || i === a.length - 1)));
  const m = await r.page.evaluate((g) => { const ms = [...document.querySelectorAll('.ans-topic mark[data-group-id="' + g + '"]')]; const h = document.querySelector('.ans-runhead'); if (!ms.length) return null; const f = ms[0].getClientRects()[0], l = [...ms[ms.length - 1].getClientRects()].pop(); return { first: Math.round(f.top), last: Math.round(l.bottom), head: h && !h.classList.contains('is-hidden') ? Math.round(h.getBoundingClientRect().bottom) : 66 }; }, g.g);
  check(m && m.first >= m.head - 1 && m.first < 740, what + ' (' + n + (n2 ? '-' + n2 : '') + ')', JSON.stringify(m) + ' kept ' + JSON.stringify(g)); await r.shot('answers-q17-' + n);
  await r.page.evaluate((g) => AnnotationStore.removeGroup ? AnnotationStore.removeGroup(g) : null, g.g);
}
note(r.errors.filter((e) => !/404/.test(e))); await r.close(); await done();
