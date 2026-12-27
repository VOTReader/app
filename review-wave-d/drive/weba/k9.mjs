/* clearing the path, starting a new one, putting the pill away: is it so the next time? */
import { reader, check, note, done, sleep, openWeb, goReal, goRow, state, slid, spot, webUp } from './w.mjs';
const away = (r) => r.page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
const left = (r) => r.page.evaluate(() => (document.querySelector('.sw-left-off') || {}).textContent || null);
for (const a of process.argv.slice(2)) { const [engine, build] = a.split(':'); const r = await reader({ engine, build, settings: { swGuideSeen: true, swTurnSeen: true } });
  await openWeb(r); await goReal(r, 'John 3:16'); await goRow(r, 0); await slid(r); await away(r); note(a, 'walked two:', (await spot(r)).trail);
  await openWeb(r); note(a, 'next time:', await left(r)); await r.press(/^Where you left off/, { after: 700, quiet: true }); await slid(r); await r.press(/^Your path/, { after: 600, quiet: true, soft: true }); await slid(r); note(a, 'title', (await state(r)).title);
  await r.press(/^Clear this path/, { after: 700, quiet: true }); await r.press(/^Tap again/, { after: 500, quiet: true, soft: true, wait: 700 }); await away(r); let s = await spot(r); note(a, 'cleared:', s && s.trail);
  await openWeb(r); check(!(await left(r)), a + ' cleared: nothing left off the next time', await left(r));
  // a new path
  await goReal(r, 'Psalm 23:1'); await goRow(r, 0); await slid(r); await r.press(/^Your path/, { after: 600, quiet: true, soft: true }); await slid(r); await r.press(/^Start a new path/, { after: 800, quiet: true }); await slid(r); await away(r); s = await spot(r); note(a, 'started anew:', s && s.trail, (await state(r)).title); await openWeb(r); note(a, 'next time:', await left(r));
  // the pill put away
  await r.press(/^Put this away/, { after: 600, quiet: true, soft: true, wait: 900 }); await away(r); s = await spot(r); note(a, 'put away:', s && s.trail); await openWeb(r); note(a, 'next time:', await left(r)); note(r.errors); await r.close(); }
await done();
