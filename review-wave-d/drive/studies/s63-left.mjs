// A study found by a card's words, opened when the chapter was last left further down: does the page go to a card of the words?
import { reader, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'fix', q = 'Both Mary and Joseph were descendants of David', leftAt = '900', fold = ''] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 }); const p = r.page;
await r.go('?p=letter:more-than-a-man-ch3:0', 1500);
if (fold) await r.press(/^Collapse all/, { after: 600 });
await r.scroll(+leftAt); await sleep(900);
await r.press(/^Search/, { after: 1000 });
await p.locator('input[type=search], input').first().fill(q); await p.keyboard.press('Enter');
await p.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => /^Volumes ?[\d,+]+/.test(b.textContent.trim())), null, { timeout: 15000 }).catch(() => {}); await sleep(700);
await r.press(/^Volumes ?[\d,+]+/, { soft: true, after: 900 }); await r.press(/^Studies ?\d+/, { soft: true, after: 900 });
await r.press(/^The Lineage of YahuShua/, { after: 3000 });
note(build, engine, 'left at', leftAt, fold ? 'cards folded' : 'cards open', '->', await p.evaluate(() => {
  const pg = document.querySelector('.pager-page.is-active'), c = pg.querySelector('.screen-scroll');
  const hl = [...(CSS.highlights || new Map())].map(([k, h]) => [k, [...h].map((g) => [Math.round(g.getBoundingClientRect().top), g.toString().slice(0, 40)]).slice(0, 3), h.size]);
  return { top: Math.round(c.scrollTop), pill: (document.querySelector('.find-pill') || {}).innerText, hl };
}));
await r.shot('studies-63-' + build + '-' + engine + '-' + leftAt + fold);
await done();
