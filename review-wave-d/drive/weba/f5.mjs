/* a chapter's card and the List at a chapter, with filters; "on your path"; a filter changed while all are shown */
import { reader, check, note, done, sleep, openWeb, goReal, filtersOn, state, rowsOf, slid, cam, goRow } from './w.mjs';
const runs = process.argv.slice(2).map((x) => x.split(':'));
for (const [engine, build, w, h] of runs) {
  const r = await reader({ engine, build, w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true } }); const tag = engine + ' ' + build + ' ' + w + 'x' + h;
  const S = async (what) => { const st = await state(r); note(what + ':', st.title, '|', st.bar, '|', st.vlist, '|', st.more.join(), '| rows', st.rows, '| open', st.open, '| pill', st.filterPill, '| live', st.live, '| focus', st.focus); return st; };
  await openWeb(r); await goReal(r, 'Psalm 22'); let st = await S(tag + ' Psalm 22'); const whole = st.vlist;
  await filtersOn(r, [/^Prophecy fulfilled$/]); st = await S('prophecy alone'); note(await rowsOf(r)); await r.shot('weba-ps22');
  await r.press(/^Show all$/, { after: 500, quiet: true }); st = await S('Show all'); note((await rowsOf(r)).slice(0, 6));
  // a filter changed while all are shown
  await filtersOn(r, [/^Far$/]); st = await S('prophecy + Far, changed while all were shown'); check(/ of /.test(st.vlist || ''), tag + ' a filter changed: the list is what the filters leave again', st.vlist);
  await r.press(/^Clear the filters/, { after: 600, quiet: true }); st = await S('cleared'); check(st.vlist === whole && !st.more.some((m) => /all|fewer/.test(m)), tag + ' cleared: whole', [st.vlist, whole, st.more]);
  // the List here
  await r.press(/^Close$/, { within: '.sw-panel', after: 600, quiet: true }); await slid(r);
  await r.press(/^List$/, { after: 600, quiet: true }); await slid(r);
  const list = async () => note('  List:', await r.text('.sw-panel-meta'), '|', await r.text('.sw-inview-chapter'), '|', await r.text('.sw-sec-split'), await r.page.evaluate(() => [...document.querySelectorAll('.sw-choice-row .sw-row-ref')].map((e) => e.textContent).slice(0, 5)), await r.text('.sw-list-empty'));
  await list(); await r.shot('weba-listch');
  await filtersOn(r, [/^Prophecy fulfilled$/]); await sleep(500); await list();
  await r.shot('weba-listch-proph');
  await r.press(/^List$/, { after: 600, quiet: true, soft: true, wait: 800 }); await slid(r); await list();
  await r.press(/^Clear the filters/, { after: 600, quiet: true }); await list();
  await r.press(/, all it is connected to$/, { soft: true, wait: 1500, after: 700, quiet: true }); await slid(r); await S('the chapter from the List');
  await goReal(r, 'Matthew 27:46'); await goReal(r, 'Psalm 22:1'); st = await S('Psalm 22:1'); note((await rowsOf(r)).filter((x) => /path|came/.test(x)));
  note('errors', r.errors);
  await r.close();
}
await done();
