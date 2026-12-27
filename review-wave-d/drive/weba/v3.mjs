/* Back after Show all; a filter that hides the open row; the same verse again; the chip at 1280 */
import { reader, check, note, done, sleep, openWeb, goReal, state, slid, filtersOn, goRow, rowsOf } from './w.mjs';
for (const a of process.argv.slice(2)) { const [engine, build, w, h] = a.split(':'); const r = await reader({ engine, build, w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true } });
  const S = async (what) => { const s = await state(r); note(a, what + ':', s.title, '|', s.vlist, '|', s.more.join(), '| rows', s.rows, '| open', s.open, '| pill', s.filterPill, '| path', s.pathPill, '| web', !!s.cls); return s; };
  await openWeb(r); await filtersOn(r, [/^Nearby$/]); await goReal(r, 'John 3:16'); await r.press(/^Show all$/, { after: 500, quiet: true }); await S('Show all');
  await r.press(/^Back$/, { after: 700, quiet: true }); await slid(r); await S('Back once'); 
  if (!(await state(r)).cls) await openWeb(r);
  await goReal(r, 'John 3:16'); await S('the same verse again'); await r.press(/^Clear the filters/, { after: 500, quiet: true }); await slid(r);
  // open a row, then a filter that hides it, then one that keeps it
  const i = (await rowsOf(r)).findIndex((x) => /^Romans 5:8/.test(x)); await r.tapEl('.sw-vrs > .sw-vr .sw-vr-head', { nth: i, into: 'center', after: 600 }); await S('Romans 5:8 open'); await filtersOn(r, [/^Nearby$/]); await S('Nearby hides it'); await filtersOn(r, [/^Middle$/]); await S('Middle');
  await goRow(r, 0); await slid(r); await S('on to the first'); await r.press(/^Back$/, { after: 800, quiet: true }); await slid(r); await S('Back along the path');
  note(r.errors); await r.close(); }
await done();
