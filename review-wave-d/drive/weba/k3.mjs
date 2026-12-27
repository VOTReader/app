/* more than 160 stops; "Where you left off" tapped in the older window; a reload */
import { reader, check, note, done, sleep, P } from './w.mjs';
const engines = process.argv[2] && process.argv[2] !== 'both' ? [process.argv[2]] : ['chromium', 'webkit']; const builds = (process.argv[3] || 'd').split(',');
const s = (x) => x && x.trail ? '(' + x.trail.n + ') ' + x.trail.stops.slice(-3).join(' > ') + ' @' + x.trail.at : String(x && x.trail);
for (const engine of engines) for (const build of builds) {
  const tag = engine + ' ' + build;
  const r = await reader({ engine, build, w: 390, h: 780, settings: { swGuideSeen: true, swTurnSeen: true } });
  await r.go('', 200);
  await r.page.evaluate(() => { const stops = []; for (let i = 0; i < 200; i++) stops.push({ id: i, verse: i * 100, label: 'V' + i, parent: i - 1, last: i < 199 ? i + 1 : -1, open: { mode: 'verse', verse: i * 100 } }); localStorage.setItem('vot-sw-spot', JSON.stringify({ filters: null, trail: { v: 1, at: 199, stops } })); });
  const A = P(r.page, 'A');
  await A.web(); note(tag, '200 stops:', (await A.state()).pathPill);
  let t = Date.now(); await r.page.evaluate(() => document.querySelector('.sw-path-pill button, button.sw-path-pill').click()); await sleep(300); await A.still(); await r.page.waitForFunction(() => document.querySelectorAll('.sw-stops > .sw-vr').length > 0, null, { timeout: 9000 });
  note(tag, 'list of', await r.page.evaluate(() => document.querySelectorAll('.sw-stops > .sw-vr').length), 'stops after', Date.now() - t, (await A.state()).bar);
  await r.shot('weba-200stops');
  await A.goTo('John 3:16'); note(tag, 'one more, title', (await A.state()).title, (await A.state()).bar);
  await A.away(); check((await A.spot()).trail.n === (build === 'main' ? 161 : 201), tag + ' kept', s(await A.spot())); await A.back();
  await r.page.reload(); await sleep(600); note(tag, 'after a reload the app stands at', await r.page.evaluate(() => !!document.querySelector('.sw-root')), s(await A.spot()));
  // reload with no visibility event of mine: does a walk survive it?
  await A.web(); await A.goTo('Ruth 1:16'); await r.page.reload(); await sleep(500); check((await A.spot()).trail.stops.join().includes('Ruth 1:16'), tag + ' a reload keeps the walk', s(await A.spot()));
  await r.close();
}
for (const engine of engines) for (const build of builds) {
  const tag = engine + ' ' + build;
  const r = await reader({ engine, build, w: 390, h: 780, settings: { swGuideSeen: true, swTurnSeen: true } });
  const A = P(r.page, 'A'); await A.web(); await A.goTo('John 3:16'); await A.goTo('Romans 5:8'); await A.away(); await A.back();
  const B = P(await r.ctx.newPage(), 'B'); await B.web();
  await B.click(/^Where you left off/, 300); await B.still(); note(tag, 'B took the old path up:', (await B.state()).bar);
  await A.goTo('Genesis 1:1'); await A.away(); note(tag, 'A walked on:', s(await A.spot()));
  await B.away(); check((await B.spot()).trail.stops.join().includes('Genesis 1:1'), tag + ' B, which only took up the old path, put away after A', s(await B.spot()));
  await r.close();
}
await done();
