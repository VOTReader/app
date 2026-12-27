/* mine: a pill that goes as it opens its panel (Filters on; Your path; Where you left off), by keyboard, then Escape: where is the focus, do the web's keys answer */
import { reader, check, note, done, sleep, openWeb, goReal, state, slid, cam, settled } from './w.mjs';
const runs = process.argv.slice(2).map((x) => x.split(':'));
const F = (r) => r.page.evaluate(() => { const a = document.activeElement; return !a || a === document.body ? 'BODY' : a.classList.contains('sw-root') ? 'root' : (a.getAttribute('aria-label') || a.textContent.trim()).slice(0, 44) + ' .' + a.className.toString().split(' ').slice(-1); });
for (const [engine, build] of runs) {
  const r = await reader({ engine, build, w: 1280, h: 800, settings: { swGuideSeen: true, swTurnSeen: true } }); const tag = engine + ' ' + build;
  await openWeb(r);
  // a path of two
  await goReal(r, 'John 3:16'); await goReal(r, 'Romans 5:8'); await r.page.keyboard.press('Escape'); await sleep(700); await slid(r);
  const to = async (re) => { await r.page.evaluate(() => document.querySelector('.sw-root').focus()); for (let n = 0; n < 40; n++) { await r.page.keyboard.press(engine === 'webkit' ? 'Alt+Tab' : 'Tab'); if (re.test(await r.page.evaluate(() => { const a = document.activeElement; return (a.getAttribute('aria-label') || a.textContent || '').trim(); }))) return true; } return false; };
  const found = await to(/^Your path/); note(tag, 'path pill reached', found, await F(r));
  if (found) { await r.page.keyboard.press('Enter'); await sleep(700); await slid(r); const open = await F(r); await r.page.keyboard.press('Escape'); await sleep(900); await slid(r); const after = await F(r); check(after !== 'BODY', `${tag}: the path's pill: opened ${open}, after Escape ${after}`); }
  // filters
  await r.page.click('.sw-wfilters'); await slid(r); await r.press(/^Far$/, { within: '.sw-filter-sheet', after: 300, quiet: true }); await r.press(/^Close the filters/, { after: 500, quiet: true }); await slid(r);
  const f2 = await to(/^Filters: Far/); note(tag, 'filter pill reached', f2, await F(r));
  if (f2) { await r.page.keyboard.press('Enter'); await sleep(700); await slid(r); const open = await F(r); await r.page.keyboard.press('Escape'); await sleep(900); await slid(r); const after = await F(r); check(after !== 'BODY', `${tag}: the filters' pill: opened ${open}, after Escape ${after}`);
    // opened again, cleared in the sheet, closed: the pill is no more
    if (await to(/^Filters: Far/)) { await r.page.keyboard.press('Enter'); await sleep(700); await slid(r); await r.press(/^Clear all/, { within: '.sw-filter-sheet', after: 300, quiet: true }); await r.page.keyboard.press('Escape'); await sleep(900); await slid(r); check((await F(r)) !== 'BODY', `${tag}: cleared in the sheet, closed: ${await F(r)}`); } }
  note('errors', r.errors); await r.close();
}
await done();
