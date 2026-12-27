// The Odds Chart's figures: how wide is each in letters' sizes, and how wide the row, at several widths and text sizes
import { reader, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'fix', shots = ''] = process.argv.slice(2);
await Promise.all([[320, 1], [320, 1.6], [360, 1.8], [360, 2.4], [360, 3], [390, 1.8], [390, 3], [780, 3], [1280, 1.8]].map(async ([w, sc]) => {
  const r = await reader({ engine, build, w, h: w === 780 ? 360 : 780, scale: sc });
  await r.go('?p=letter:odds-chart-ch1:0', 900);
  await r.page.waitForSelector('.pager-page.is-active .is-figure-row', { state: 'attached', timeout: 20000 }); await sleep(300);
  const got = await r.page.evaluate(() => { const rows = [...document.querySelectorAll('.pager-page.is-active .letter-para.is-figure-row')]; let most = 0, cut = 0, two = 0, size = 0, rowW = 0; for (const row of rows) { const f = row.querySelector('.bold-italic'); const g = document.createRange(); g.selectNodeContents(f); const b = g.getBoundingClientRect(), c = row.getBoundingClientRect(); size = parseFloat(getComputedStyle(f).fontSize); rowW = c.width; most = Math.max(most, b.width / size); if (b.left < c.left - 0.5) cut++; if (b.height > size * 1.45 * 1.6) two++; } return { rows: rows.length, size, rowW, widestInEm: +most.toFixed(2), cut, onTwoLines: two, words: parseFloat(getComputedStyle(rows[0]).fontSize) }; });
  note(w, sc, got);
  if (shots) { await r.page.evaluate(() => { const l = [...document.querySelectorAll('.is-figure-row')]; l[l.length - 1].scrollIntoView({ block: 'center' }); }); await sleep(300); await r.shot('studies-65-' + build + '-' + sc); }
  await r.close();
}));
await done();
