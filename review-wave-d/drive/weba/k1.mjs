/* the kept path with two windows */
import { reader, check, note, done, sleep, P } from './w.mjs';
const engines = process.argv[2] ? [process.argv[2]] : ['chromium', 'webkit']; const build = process.argv[3] || 'd';
const s = (x) => x && x.trail ? x.trail.stops.join(' > ') + ' @' + x.trail.at : String(x && x.trail);
for (const engine of engines) {
  const r = await reader({ engine, build, w: 390, h: 780, settings: { swGuideSeen: true, swTurnSeen: true } });
  const A = P(r.page, 'A');
  await A.web(); await A.goTo('John 3:16'); await A.goTo('Romans 5:8');
  await A.away(); note(engine, 'A walked two and was put away:', s(await A.spot())); await A.back();
  const B = P(await r.ctx.newPage(), 'B');
  await B.web(); note('B opens:', (await B.state()).pathPill);
  // A walks on, B only looks
  await A.goTo('Genesis 1:1'); await A.away(); const a1 = s(await A.spot()); note('A walked on and was put away:', a1);
  await B.away(); check(s(await B.spot()) === a1, engine + ' 1 B (only looked) put away after A leaves the newer path', s(await B.spot())); await B.back();
  // B put away BEFORE A
  await A.back(); await A.goTo('Psalm 23:1'); await B.away(); const b0 = s(await B.spot()); await A.away(); const a2 = s(await A.spot());
  note('B put away first:', b0); check(a2.includes('Psalm 23'), engine + ' 2 A put away after B keeps its newer path', a2);
  // B leaves for Home (unmount)
  const n = await B.leave(); check(s(await B.spot()) === a2, engine + ' 3 B left to Home after A', s(await B.spot())); note('left in', n);
  // A put away again with nothing new, after C walked on
  const C = P(await r.ctx.newPage(), 'C'); await C.web(); await C.goTo('Isaiah 53:5'); await C.away(); const c1 = s(await C.spot()); note('C walked:', c1);
  await A.back(); await A.away(); check(s(await A.spot()) === c1, engine + ' 4 A put away again, nothing new', s(await A.spot()));
  await A.back(); await A.leave(); check(s(await A.spot()) === c1, engine + ' 5 A left to Home, nothing new', s(await A.spot()));
  note('errors', r.errors);
  await r.close();
}
await done();
