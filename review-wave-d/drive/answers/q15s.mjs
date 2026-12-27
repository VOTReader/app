// Saved answers row into a folded topic: the page's place over time
import { reader, check, note, done, sleep, open, folds, plant, toAnswers, setFold } from './kit.mjs';
const [engine = 'webkit', build = 'd', times = '3', w = '390', scale = '1'] = process.argv.slice(2);
const T = 'regarding-what-is-an-abomination-to-the-lord', N = 229;
const r = await reader({ engine, build, w: +w, scale: +scale }); await setFold(r, T, []); await open(r, T, 1, 1200);
await r.page.evaluate(([k, words]) => { const t = 'x'; AnnotationStore.add(k, { id: 'hl_1', groupId: 'hlg_1', kind: 'highlight', color: 'yellow', start: 39, end: 39 + words.length, text: words, created: Date.now() }); return t; }, ['wtlb:' + T + ':' + N, 'sending them strong delusions']);
const mark = () => r.page.evaluate(() => { const m = document.querySelector('.pager-page.is-active .ans-topic mark[data-group-id]'); const b = m && m.getBoundingClientRect(); const h = document.querySelector('.ans-runhead'); return b && { top: Math.round(b.top), h: Math.round(b.height), hid: !!m.closest('[hidden]'), head: h && !h.classList.contains('is-hidden') && h.classList.contains('is-under') ? Math.round(h.getBoundingClientRect().bottom) : null }; });
for (let i = 0; i < +times; i++) {
  await toAnswers(r, /^Saved answers/); await sleep(500); const t0 = Date.now(); await r.press(/sending them strong/, { after: 0 }); const seen = [];
  let last = null; while (Date.now() - t0 < 7000) { const y = await r.top().catch(() => null); if (y !== last) { seen.push([Date.now() - t0, y]); last = y; } await sleep(80); }
  const m = await mark(); check(m && !m.hid && m.h > 0 && m.top >= (m.head || 66) - 1 && m.top < 720, build + ' ' + engine + ' saved row ' + i, JSON.stringify(m)); note('  ', JSON.stringify(seen.slice(0, 3)), '…', JSON.stringify(seen.slice(-4)), JSON.stringify((await folds(r, T)).open));
  await r.shot('answers-q15s-' + i);
  await r.page.evaluate((T) => { const f = {}; f[T] = []; localStorage.setItem('vot-answers-fold', JSON.stringify(f)); }, T);
}
await done();
