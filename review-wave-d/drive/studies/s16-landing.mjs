// a search result that stands in a study's card: where the page lands, by where the chapter was left and whether its cards are folded
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd', q = 'Both Mary and Joseph were descendants of David', name = '^The Lineage of YahuShua', id = 'more-than-a-man-ch3'] = process.argv.slice(2);
for (const [fold, left] of [[false, 0], [false, 900], [true, 0], [true, 700]]) {
  const r = await reader({ engine, build, w: 390, h: 780 });
  const p = r.page;
  const cards = () => p.evaluate(() => [...document.querySelectorAll('.pager-page.is-active .prophecy-card-header')].map((e) => e.getAttribute('aria-expanded') === 'true' ? 'O' : '-').join(''));
  const at = () => p.evaluate(() => {
    const c = document.querySelector('.pager-page.is-active .screen-scroll'); if (!c) return document.title;
    let box = null, words = '';
    if (window.CSS && CSS.highlights) for (const [n, h] of CSS.highlights) if (/current|landing/i.test(n)) for (const g of h) { const b = g.getBoundingClientRect(); box = [n, Math.round(b.top), Math.round(b.height)]; words = g.toString().slice(0, 60); }
    return { top: Math.round(c.scrollTop), box, words, count: document.querySelector('.find-pill-count')?.textContent };
  });
  await r.go('?p=letter:' + id + ':0', 1500);
  if (fold) await r.press(/^Collapse all/, { after: 600 });
  await r.scroll(left); await sleep(900);
  await r.press(/^Search/, { after: 1000 });
  await p.locator('input[type=search], input').first().fill(q); await p.keyboard.press('Enter'); await sleep(2500);
  await r.press(/^Volumes ?[\d,+]+/, { after: 1200 }); await r.press(/^Studies ?\d+/, { soft: true, after: 1000 });
  await r.press(new RegExp(name), { after: 3000 });
  note(build, engine, fold ? 'cards folded' : 'cards open', 'left at', left, '->', await at(), await cards());
  if (r.errors.length > 1) note(r.errors);
  await r.shot('studies-16-' + (fold ? 'folded' : 'open') + '-' + left);
  await r.close();
}
await done();
