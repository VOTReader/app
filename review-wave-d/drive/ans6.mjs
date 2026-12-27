// As ans5, but where does each place come to rest? (measured once the page is still)
import { reader, check, note, done, sleep } from './lib.mjs';
const [engine, build, id = 'regarding-what-is-an-abomination-to-the-lord', word = 'abomination', back = ''] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 });
const open = () => r.page.evaluate(() => { const p = document.querySelector('.pager-page.is-active') || document; return [...p.querySelectorAll('.ans-fold')].flatMap((f, k) => (f.hasAttribute('hidden') ? [] : [k])); });
const rest = async () => { let last = null, same = 0; for (let i = 0; i < 40 && same < 3; i++) { const t = await r.top(); same = t === last ? same + 1 : 0; last = t; await sleep(80); } return last; };
const cur = () => r.page.evaluate(() => { const h = CSS.highlights && CSS.highlights.get('vot-find-current'); const g = h && [...h][0]; const b = g && g.getBoundingClientRect(); return { y: b ? Math.round(b.top) : null, n: (document.querySelector('.find-pill-count') || {}).textContent }; });
await r.go('?p=wtlb:' + id + ':1', 2500);
await r.page.evaluate(() => { const s = [...document.querySelectorAll('input[role="switch"], [role="switch"]')].find((x) => /fold/i.test((x.closest('label') || x).textContent || x.getAttribute('aria-label') || '')); if (s) s.click(); });
await sleep(700);
if (!(await r.page.evaluate(() => document.querySelectorAll('.ans-fold').length))) { await r.press(/Contents/, { after: 900, soft: true }); await r.press(/^Fold/, { soft: true, after: 900 }); await r.press(/^(Close|Done)/, { soft: true, wait: 700, after: 600 }); }
await r.press(/^(More|Menu|Quick settings)/, { after: 600 }); await r.press(/^Find in this topic/, { after: 600 });
await r.page.locator('.find-pill-input').fill(word); await sleep(900);
const rows = [];
let was = String(await open());
for (let i = 0; i < 40 && rows.length < 9; i++) {
  await r.press(back ? /^Previous place/ : /^Next place/, { after: 250 }); const top = await rest(), c = await cur(), now = String(await open());
  if (now !== was) rows.push({ n: c.n, y: c.y, top, open: now }); was = now;
  if (c.y == null || c.y < 60 || c.y > 640) { rows.push({ LOST: c, top, open: now }); }
}
for (const x of rows) note(JSON.stringify(x));
check(!rows.some((x) => x.LOST), `${r.name}${back ? ' backwards' : ''}: every place comes to rest in view`);
await r.shot('ans6');
await done();
