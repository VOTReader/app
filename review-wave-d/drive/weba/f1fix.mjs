/* Show all, then "Show n more" of the citations, then a row (real taps) */
import { reader, check, note, done, sleep, openWeb, goReal, filtersOn, state, rowsOf, slid } from './w.mjs';
const runs = process.argv.slice(2).map((x) => x.split(':'));
for (const [engine, w, h] of runs) {
  const r = await reader({ engine, build: 'fix', w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true } }); const tag = engine + ' ' + w + 'x' + h;
  await openWeb(r); await filtersOn(r, [/^Nearby$/]); await goReal(r, 'John 3:16');
  let st = await state(r); note(tag, st.title, '|', st.vlist, '|', st.more, '| rows', st.rows, '|', st.live, '|', st.filterPill, '| focus', st.focus);
  note(await rowsOf(r));
  await r.shot('weba-kept5');
  await r.press(/^Show all$/, { after: 500 }); st = await state(r); check(st.rows === 48, tag + ' Show all lists 48', [st.vlist, st.more, st.rows]);
  await r.press(/^(Cited )?[Ii]n the Volumes/, { after: 500 }); await r.press(/^Show \d+ more$/, { after: 500 }); st = await state(r); note(tag, 'citations opened and all shown:', st.vlist, st.rows, await r.page.evaluate(() => document.querySelectorAll('.sw-cite').length));
  // a row the filter hides
  const i = await r.page.evaluate(() => [...document.querySelectorAll('.sw-vrs > .sw-vr .sw-vr-ref')].findIndex((e) => e.textContent === 'Genesis 22:12'));
  await r.shot('weba-before-row');
  await r.tapEl('.sw-vrs > .sw-vr .sw-vr-head', { nth: i, into: 'center', after: 900 }); st = await state(r);
  check(st.rows === 48 && st.open === 'Genesis 22:12', tag + ' a row tapped (Genesis 22:12) opens and the list stays 48', [st.vlist, st.more, 'rows', st.rows, 'open', st.open]);
  await r.shot('weba-after-row');
  note('errors', r.errors);
  await r.close();
}
await done();
