/* the card's order, back from the reader: is it as it was left? */
import { reader, note, done, openWeb, goReal, state, slid, rowsOf, webUp, sleep } from './w.mjs';
for (const a of process.argv.slice(2)) { const [engine, build] = a.split(':'); const r = await reader({ engine, build, settings: { swGuideSeen: true, swTurnSeen: true } });
  const o = () => r.page.evaluate(() => { const b = [...document.querySelectorAll('.sw-panel button')].find((e) => /first|order/i.test(e.textContent) && /Strongest|Bible/i.test(e.textContent)); return b ? b.textContent.trim() : null; });
  await openWeb(r); await goReal(r, 'John 3:16'); note(a, 'order', await o(), (await rowsOf(r)).slice(0, 3)); await r.press(/^(Strongest first|Sort)/, { within: '.sw-panel', after: 600, quiet: true, soft: true }); note(a, 'after a tap', await o(), (await rowsOf(r)).slice(0, 3));
  await r.press(/^Open in reader/, { within: '.sw-panel', after: 1200, quiet: true }); await r.page.waitForFunction(() => !document.querySelector('.sw-root'), null, { timeout: 15000 }); await r.press(/^Back/, { after: 800, quiet: true }); await webUp(r, 700); await slid(r); note(a, 'back from the reader', (await state(r)).title, await o(), (await rowsOf(r)).slice(0, 3)); await r.close(); }
await done();
