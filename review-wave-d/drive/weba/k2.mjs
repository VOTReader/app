/* leaving the web by Back with a path's card open: which stop is "where you left off"? and My Web, >160 stops, reload/close */
import { reader, check, note, done, sleep, P } from './w.mjs';
const engines = process.argv[2] && process.argv[2] !== 'both' ? [process.argv[2]] : ['chromium', 'webkit']; const builds = (process.argv[3] || 'd,main').split(',');
const s = (x) => x && x.trail ? (x.trail.n > 8 ? '..(' + x.trail.n + ') ' : '') + x.trail.stops.join(' > ') + ' @' + x.trail.at : String(x && x.trail);
for (const engine of engines) for (const build of builds) {
  const r = await reader({ engine, build, w: 390, h: 780, settings: { swGuideSeen: true, swTurnSeen: true } });
  const A = P(r.page, 'A'); const tag = engine + ' ' + build;
  await A.web(); await A.goTo('John 3:16'); await A.goTo('Romans 5:8'); await A.goTo('Genesis 1:1');
  // Back with the card of the 3rd stop open
  const seen = [];
  for (let i = 0; i < 8; i++) { if (!(await r.page.evaluate(() => !!document.querySelector('.sw-root')))) break; const st = await A.state(); seen.push(st.title || st.pathPill || '(web)'); await r.page.evaluate(() => document.querySelector('[data-sw-goto-back]').click()); await sleep(350); await A.still(); await sleep(250); }
  note(tag, 'Back, Back...:', seen.join(' | '), ' kept:', s(await A.spot()));
  await A.web(); note(tag, 'next visit:', (await A.state()).pathPill);
  // walk, then leave from My Web
  await A.goTo('Psalm 23:1'); await A.goTo('Isaiah 53:5');
  await A.click(/^My Web$/, 900); const mw = await A.state(); const n = await A.leave();
  note(tag, 'left from My Web after', n, 'title', mw.title, ' kept:', s(await A.spot()));
  await r.close();
}
await done();
