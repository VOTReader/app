// The Odds Chart's figures at large text: which lose digits at the left edge
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
for (const [w, sc] of [[360, 1.6], [360, 1.7], [360, 1.8], [360, 2], [390, 1.8], [390, 2], [390, 2.4], [390, 3], [320, 1.6]]) {
  const r = await reader({ engine, build, w, h: 780, scale: sc });
  await r.go('?p=letter:odds-chart-ch1:0', 900);
  const cut = await r.page.evaluate(() => [...document.querySelectorAll('.pager-page.is-active .letter-para.is-figure-row')].map((row) => { const f = row.querySelector('.bold-italic'); const g = document.createRange(); g.selectNodeContents(f); const b = g.getBoundingClientRect(), c = row.getBoundingClientRect(); return { t: f.textContent.trim(), out: Math.round(c.left - b.left) }; }).filter((x) => x.out > 0));
  note(w, sc, cut.length + ' figures cut', cut.slice(-2));
  if (w === 390 && sc === 2.4) { await r.page.evaluate(() => { const l = [...document.querySelectorAll('.is-figure-row')]; l[l.length - 1].scrollIntoView({ block: 'center' }); }); await sleep(300); await r.shot('studies-33-odds'); }
  await r.close();
}
await done();
