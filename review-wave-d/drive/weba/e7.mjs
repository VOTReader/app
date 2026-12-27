/* My Web: a link of one's own chosen, three times "+": where its two feet stand */
import { reader, note, done, sleep, myWeb, cam, slid, KEEP } from './w.mjs';
for (const a of process.argv.slice(2)) {
  const [engine, build, w, h] = a.split(':');
  const r = await reader({ engine, build, w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true }, init: KEEP });
  await myWeb(r); await r.press(/^List$/, { after: 700, quiet: true }); await slid(r);
  await r.press(/Psalm 23:1/, { after: 900, soft: true, quiet: true }); await slid(r); await r.shot('e7-0');
  note(a, 'card', await r.page.evaluate(() => (document.querySelector('.sw-panel') || {}).innerText?.slice(0, 200)));
  for (let i = 1; i <= 3; i++) { await r.press('Zoom in', { within: '.sw-root', after: 700, quiet: true, soft: true }); note(a, '+' + i, await cam(r)); }
  await r.shot('e7-3'); await r.close();
}
await done();
