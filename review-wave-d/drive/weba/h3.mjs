/* the keyboard alone at 1280: Tab to the filters' pill, Enter, Escape: are the web's keys still answered? */
import { reader, check, note, done, sleep, openWeb, goReal, state, slid, cam, settled } from './w.mjs';
const runs = process.argv.slice(2).map((x) => x.split(':'));
const F = (r) => r.page.evaluate(() => { const a = document.activeElement; return !a || a === document.body ? 'BODY' : a.classList.contains('sw-root') ? 'root' : (a.getAttribute('aria-label') || a.textContent.trim()).slice(0, 34) + ' .' + a.className.toString().split(' ').slice(-1); });
for (const [engine, build, card] of runs) {
  const r = await reader({ engine, build, w: 1280, h: 800, settings: { swGuideSeen: true, swTurnSeen: true } }); const tag = engine + ' ' + build + (card ? ' card' : '');
  await openWeb(r); await r.page.click('.sw-wfilters'); await slid(r); await r.press(/^Far$/, { within: '.sw-filter-sheet', after: 300, quiet: true }); await r.press(/^Close the filters/, { after: 500, quiet: true }); await slid(r);
  if (card) await goReal(r, 'John 3:16');
  await r.page.evaluate(() => document.querySelector('.sw-root').focus());
  let n = 0; for (; n < 40; n++) { await r.page.keyboard.press(engine === 'webkit' ? 'Alt+Tab' : 'Tab'); if (/filter-pill-body/.test(await r.page.evaluate(() => document.activeElement.className || ''))) break; }
  note(tag, 'tabs to the pill', n + 1, await F(r));
  await r.page.keyboard.press('Enter'); await sleep(600); await slid(r); const open = await F(r); const sheet = (await state(r)).sheet;
  await r.page.keyboard.press('Escape'); await sleep(600); await slid(r); const after = await F(r); const still = (await state(r)).sheet;
  const c0 = await cam(r); await r.page.keyboard.press('+'); await sleep(300); const c1 = await settled(r); await r.page.keyboard.press('ArrowRight'); await sleep(300); const c2 = await settled(r);
  check(c1.ppv > c0.ppv * 1.2, `${tag}: opened ${sheet} (${open}); after Escape ${after}, open still ${still}; "+" ${c1.ppv > c0.ppv * 1.2 ? 'zooms' : 'does nothing'}, arrow ${c2.x !== c1.x ? 'pans' : 'does nothing'}`);
  await r.page.keyboard.press('Escape'); await sleep(900); note(tag, 'Escape again:', await r.page.evaluate(() => ({ web: !!document.querySelector('.sw-root'), card: (document.querySelector('.sw-panel-title') || {}).textContent })), await F(r)); await r.close();
}
await done();
