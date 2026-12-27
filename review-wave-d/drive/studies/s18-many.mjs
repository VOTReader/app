// several study results from Search, each chapter left below its top first: does the page go to the words found?
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 });
const p = r.page;
const at = () => p.evaluate(() => {
  const c = document.querySelector('.pager-page.is-active .screen-scroll'); if (!c) return document.title;
  let box = null, words = '';
  if (window.CSS && CSS.highlights) for (const [n, h] of CSS.highlights) if (/current|landing/i.test(n)) for (const g of h) { const b = g.getBoundingClientRect(); box = [Math.round(b.top), Math.round(b.height)]; words = g.toString().slice(0, 40); }
  return { title: document.title.slice(0, 40), top: Math.round(c.scrollTop), box, words, count: document.querySelector('.find-pill-count')?.textContent };
});
await r.go('?p=letter:more-than-a-man-ch3:0', 1500);
for (const q of ['virgin shall conceive Immanuel', 'born in Bethlehem Ephrathah', 'pierced My hands and My feet', 'Messiah would be a descendant of Judah', 'thirty pieces of silver', 'Star shall come out of Jacob', 'Messiah would heal the blind', 'buried with the rich']) {
  await r.go('?p=letter:more-than-a-man-ch3:0', 700);
  await r.press(/^Search/, { after: 900 });
  await p.locator('input[type=search], input').first().fill(q); await p.keyboard.press('Enter'); await sleep(2200);
  await r.press(/^All \d+/, { nth: 1, soft: true, after: 900 });
  await r.press(/^Studies ?\d+/, { soft: true, after: 900 });
  const rows = (await r.names()).filter((n) => /Study ?YAHUSHUA/.test(n));
  if (!rows.length) { note(q, 'no study row', (await r.names()).slice(0, 14)); continue; }
  const row = new RegExp('^' + rows[0].slice(0, 30).replace(/[^\w ]/g, '.'));
  await r.press(row, { after: 2600 });
  const first = await at();
  // left below its top, then the same result again
  await p.evaluate(() => document.querySelector('.find-pill-done')?.click());
  await r.scroll(600); await sleep(1300);
  await r.press(/^(Back|Search)/, { after: 1200 });
  const again = await r.press(row, { soft: true, after: 2600 });
  note(q, '|', rows[0].slice(0, 40), '| from the top', first, '| left at 600', again ? await at() : 'not found: ' + (await r.names()).slice(0, 5));
}
await done();
