/* filters one by one and two at once on a verse's card, the List, a chapter's card, a verse with no connections */
import { reader, check, note, done, sleep, openWeb, goReal, filtersOn, state, rowsOf, slid } from './w.mjs';
const runs = process.argv.slice(2).map((x) => x.split(':'));
for (const [engine, build, w, h] of runs) {
  const r = await reader({ engine, build, w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true } }); const tag = engine + ' ' + build + ' ' + w + 'x' + h;
  const S = async (what) => { const st = await state(r); note(what + ':', st.title, '|', st.vlist, '|', st.more.join(), '| rows', st.rows, '| pill', st.filterPill, '| live', st.live); return st; };
  await openWeb(r); await goReal(r, 'Isaiah 53:5'); await S(tag + ' no filter');
  for (const [what, on] of [['Nearby', [/^Nearby$/]], ['Middle', [/^Middle$/]], ['Far', [/^Far$/]], ['Far + Prophecy', [/^Prophecy fulfilled$/]], ['Prophecy alone', [/^All$/]], ['Prophecy + Cited', [/^Cited in the Volumes$/]], ['Cited alone', [/^Prophecy fulfilled$/]], ['Cited + Old to New', [/^Old to New$/]], ['+ Strongest', [/^Strongest$/]]]) {
    await filtersOn(r, on); await slid(r); await S(what);
  }
  await r.press(/^Clear the filters/, { after: 500, quiet: true }); await slid(r); await S('cleared by the pill');
  await filtersOn(r, [/^Clear all$/].filter(() => false)); const st = await S('all off'); check(st.rows > 0 && !st.more.length, tag + ' all off: the whole list, no Show all', [st.vlist, st.more]);
  // zero left
  await filtersOn(r, [/^New to New$/]); await S('New to New on Isaiah 53:5'); await r.shot('weba-none-left');
  await r.press(/^Show all$/, { after: 500, soft: true, wait: 800 }); await S('Show all');
  await r.press(/^Clear the filters/, { after: 500, quiet: true }); await slid(r);
  await goReal(r, '1 Chronicles 1:22'); await S('no connections, no filter'); note(await r.text('.sw-panel-empty'));
  await filtersOn(r, [/^Far$/]); await S('no connections, Far'); note(await r.text('.sw-panel-empty'));
  await r.shot('weba-noconn');
  note('errors', r.errors);
  await r.close();
}
await done();
