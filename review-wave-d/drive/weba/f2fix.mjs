/* Back after Show all; the reader and back; a filter changed while all are shown */
import { reader, check, note, done, sleep, openWeb, goReal, filtersOn, state, rowsOf, slid } from './w.mjs';
const runs = process.argv.slice(2).map((x) => x.split(':'));
for (const [engine, build, w, h] of runs) {
  const r = await reader({ engine, build, w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true } }); const tag = engine + ' ' + build + ' ' + w + 'x' + h;
  const S = async (what) => { const st = await state(r); note(tag, what + ':', st.title, '|', st.bar, '|', st.vlist, '|', st.more.join(), '| rows', st.rows, '| open', st.open, '| pill', st.filterPill, '| focus', st.focus); return st; };
  const row = async (name) => { const i = await r.page.evaluate((n) => [...document.querySelectorAll('.sw-vrs > .sw-vr .sw-vr-ref')].findIndex((e) => e.textContent === n), name); if (i < 0) return note('no row', name); await r.tapEl('.sw-vrs > .sw-vr .sw-vr-head', { nth: i, into: 'center', after: 800 }); };
  await openWeb(r); await filtersOn(r, [/^Nearby$/]); await goReal(r, 'John 3:16');
  if (build !== 'main') await r.press(/^Show all$/, { after: 500 });
  await row('Romans 5:8'); await S('Romans 5:8 opened in the full list');
  // go to it and Back
  await r.press(/^Go to this verse: Romans 5:8/, { after: 500 }); await slid(r); await S('went to it'); note(await rowsOf(r));
  await r.page.evaluate(() => document.querySelector('.sw-pbar-back').click()); await sleep(2500); await slid(r); await S('Back');
  // the reader and back
  if (!(await state(r)).open) await row('Romans 5:8');
  await r.press(/^Open (Romans 5:8 )?in (the )?reader(: Romans 5:8)?/, { within: '.sw-vr.is-open', after: 2500 }); note(tag, 'reader:', await r.where());
  await r.shot('weba-reader');
  const nm = (await r.names()).filter((x) => /back|scripture web/i.test(x)); note('ways back', nm);
  await r.press(/^Back/, { after: 800, quiet: true }); await r.page.waitForFunction(() => document.querySelector('.sw-panel') && !document.querySelector('.sw-loading'), null, { timeout: 30000 }).catch(() => {}); await slid(r); await sleep(500);
  const st = await S('back from the reader'); if (build !== 'main') check(st.open === 'Romans 5:8', tag + ' back from the reader the row he left is open', st.open);
  await r.shot('weba-backfromreader');
  note('errors', r.errors);
  await r.close();
}
await done();
