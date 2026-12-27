/* + and - with a verse's card, a path, a pair's card, nothing chosen: does what you read stay where it is? */
import { reader, check, note, done, sleep, openWeb, goReal, state, slid, cam, settled, goRow, toGlass } from './w.mjs';
const runs = process.argv.slice(2).map((x) => x.split(':'));
const X = (c, v) => Math.round(((v - c.x) * c.ppv + c.W / 2) * 10) / 10;
for (const [engine, build, w, h] of runs) {
  const r = await reader({ engine, build, w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true } }); const tag = engine + ' ' + build + ' ' + w + 'x' + h;
  const z = async (n) => { await r.page.evaluate((n) => [...document.querySelectorAll('.sw-wzoom button')].find((b) => b.getAttribute('aria-label') === n).click(), n); await sleep(140); return settled(r); };
  const run = async (what, v, ups, downs) => { let c = await settled(r); const xs = [X(c, v)], pp = [c.ppv]; for (let i = 0; i < ups; i++) { c = await z('Zoom in'); xs.push(X(c, v)); pp.push(c.ppv); } const up = xs.slice(); for (let i = 0; i < downs; i++) { c = await z('Zoom out'); xs.push(X(c, v)); pp.push(c.ppv); } note(tag, what, 'W', Math.round(c.W), 'x in:', up.join(' '), '| out:', xs.slice(up.length).join(' '), '| ppv', pp[0].toFixed(3), Math.max(...pp).toFixed(1), pp[pp.length - 1].toFixed(3)); return up; };
  await openWeb(r);
  // nothing chosen: the middle
  let c = await settled(r); const mid = c.x; let u = await run('nothing chosen, the middle', mid, 4, 5); check(Math.max(...u) - Math.min(...u) < 2, tag + ' nothing chosen: the middle stands');
  await goReal(r, 'John 3:16'); u = await run('John 3:16', 26136.5, 17, 18); check(Math.max(...u) - Math.min(...u) < 2, tag + ' the verse stands');
  // on to Romans 5:8 (row 0): a path of two
  await goRow(r, 0); await slid(r); note(tag, 'on the path', (await state(r)).title, (await state(r)).pathPill);
  c = await settled(r); note(tag, 'camera', c.x.toFixed(1), c.ppv.toFixed(3), Math.round(c.W));
  u = await run('Romans 5:8 on a path', 28056.5, 6, 7); check(Math.max(...u) - Math.min(...u) < 2, tag + ' the second verse stands');
  await r.shot('weba-zoom-path');
  note('errors', r.errors); await r.close();
}
await done();
