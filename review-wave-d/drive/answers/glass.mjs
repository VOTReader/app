// The voice's place on coming Back into a topic read part way: Fold off, and Fold on with one section open. args engine build
import { reader, check, note, done, sleep, setFold, settle, lineAt } from './kit.mjs';
const [engine = 'chromium', build = 'next', scale = '1'] = process.argv.slice(2);
const T = 'regarding-what-is-an-abomination-to-the-lord';
for (const fold of [null, [4], [8], [11]]) {
  const r = await reader({ engine, build, scale: +scale }); if (fold) await setFold(r, T, fold); await r.go('?p=wtlb:' + T + ':0', 1700);
  await r.page.evaluate(({ k }) => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const h = document.querySelector('.pager-page.is-active [data-ans-sec="' + k + '"]'); c.scrollTop += h.getBoundingClientRect().top + 250; }, { k: fold ? fold[0] : 4 }); await sleep(900);
  const was = await lineAt(r, 300);
  // the first source chip on the glass, by its own link
  const chip = await r.page.evaluate(() => { const a = [...document.querySelectorAll('.pager-page.is-active [data-ans="src"]')].filter((x) => !x.closest('[hidden]')).find((x) => { const b = x.getBoundingClientRect(); return b.top > 120; }); if (!a) return null; a.setAttribute('data-try', '1'); return a.textContent.trim().slice(0, 40); });
  if (!chip) { note('no chip'); await r.close(); continue; }
  await r.page.evaluate(() => document.querySelector('[data-try]').click()); await sleep(1500);
  const there = await r.page.evaluate(() => document.title); await r.page.goBack(); await sleep(1500); await settle(r);
  const on = await r.page.evaluate(() => { const a = document.activeElement; const k = a && a.closest && a.closest('[data-hl-key]'); const b = a && a.getBoundingClientRect(); return { tag: a && a.tagName, key: k && k.getAttribute('data-hl-key').split(':').pop(), top: b && Math.round(b.top), folded: !!(a && a.closest && a.closest('[hidden]')), words: a && a.textContent.trim().slice(0, 40) }; });
  const now = await lineAt(r, 300); note(engine, build, 'fold', JSON.stringify(fold), 'chip', chip, '->', there, '| his line', was && was.key.split(':').pop(), '@' + (was && was.y), 'now', now && now.key.split(':').pop(), '@' + (now && now.y), '| focus', JSON.stringify(on)); await r.close();
}
await done();
