/* the pill's x after Strongest: is the web whole again? d and main */
import { reader, note, done, openWeb, goReal, filtersOn, state, slid, sleep } from './w.mjs';
for (const build of ['main', 'd']) {
  const r = await reader({ build, w: 390, h: 780, settings: { swGuideSeen: true, swTurnSeen: true } });
  const S = async (what) => { const s = await state(r); note(build, what + ':', s.title, '|', s.vlist, '|', s.more.join(), '| pill', s.filterPill, '| live', s.live, '| credit', await r.text('.sw-legend-sub')); return s; };
  await openWeb(r); await S('at first'); await filtersOn(r, [/^Strongest$/]); await S('Strongest'); await r.shot('weba-strongest'); await r.press(/^Clear the filters/, { after: 700, quiet: true }); await S('x on the pill'); await r.shot('weba-strong-left');
  await goReal(r, 'Isaiah 53:5'); await S('Isaiah 53:5'); await r.shot('weba-strong-card'); await r.close();
}
await done();
