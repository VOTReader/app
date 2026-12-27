/* + and -: does what you read stay where it is? */
import { reader, check, note, done, sleep, openWeb, goReal, state, slid, cam, settled } from './w.mjs';
const runs = process.argv.slice(2).map((x) => x.split(':'));
const X = (c, v) => Math.round(((v - c.x) * c.ppv + c.W / 2) * 10) / 10;
for (const [engine, build, w, h] of runs) {
  const r = await reader({ engine, build, w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true } }); const tag = engine + ' ' + build + ' ' + w + 'x' + h;
  const z = async (n) => { await r.page.evaluate((n) => [...document.querySelectorAll('.sw-wzoom button')].find((b) => b.getAttribute('aria-label') === n).click(), n); await sleep(140); return settled(r); };
  const run = async (what, v, ups, downs) => { let c = await settled(r); const xs = [X(c, v)], pp = [c.ppv]; for (let i = 0; i < ups; i++) { c = await z('Zoom in'); xs.push(X(c, v)); pp.push(c.ppv); } const up = xs.slice(); for (let i = 0; i < downs; i++) { c = await z('Zoom out'); xs.push(X(c, v)); pp.push(c.ppv); } note(tag, what, 'W', c.W, 'x of what is read, in:', up, 'then out:', xs.slice(up.length), 'ppv', pp[0].toFixed(3), '→', Math.max(...pp).toFixed(1), '→', pp[pp.length - 1].toFixed(3)); return { up, xs }; };
  await openWeb(r); await goReal(r, 'John 3:16');
  let a = await run('verse card', 26137.5, 18, 20); check(Math.max(...a.up) - Math.min(...a.up) < 1.5, tag + ' the verse stands still while zooming in', [Math.min(...a.up), Math.max(...a.up)]);
  await goReal(r, 'Psalm 119:97-104'); await run('a passage', 15998 + 4, 5, 3);
  await goReal(r, 'Genesis 1:1'); a = await run('the first verse', 0.5, 6, 7);
  await goReal(r, 'Revelation 22:21'); a = await run('the last verse', 31101.5, 6, 7);
  note('errors', r.errors); await r.close();
}
await done();
