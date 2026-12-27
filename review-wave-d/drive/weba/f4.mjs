/* Enter, [ and ], the List, a chapter's card with filters on; keyboard and mouse at 1280, both engines */
import { reader, check, note, done, sleep, openWeb, goReal, filtersOn, state, rowsOf, slid, cam } from './w.mjs';
const runs = process.argv.slice(2).map((x) => x.split(':'));
for (const [engine, build, w, h] of runs) {
  const r = await reader({ engine, build, w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true } }); const tag = engine + ' ' + build + ' ' + w + 'x' + h;
  const S = async (what) => { const st = await state(r); note(what + ':', st.title, '|', st.bar, '|', st.vlist, '|', st.more.join(), '| rows', st.rows, '| open', st.open, '| live', st.live, '| focus', st.focus); return st; };
  const key = async (k, ms = 500) => { await r.page.keyboard.press(k); await sleep(ms); };
  await openWeb(r); await filtersOn(r, [/^Far$/, /^Old to New$/]); note(tag, 'after closing Filters', (await state(r)).focus);
  await r.page.evaluate(() => document.querySelector('.sw-root').focus({ preventScroll: true }));
  for (let i = 0; i < 3; i++) { await key('Enter', 900); const st = await S('Enter ' + i); const ends = await r.page.evaluate(() => [...document.querySelectorAll('.sw-verse-ref')].map((e) => e.textContent)); note('  ends', ends); await key('ArrowRight', 300); }
  await key('Escape', 700); await S('Escape');
  await goReal(r, 'Isaiah 53:5'); let st = await S('Isaiah 53:5');
  const seen = []; for (let i = 0; i < st.rows + 1; i++) { await key(']', 350); seen.push((await state(r)).open); } note(tag, '] steps', seen); await S('after ]');
  check(new Set(seen).size === st.rows, tag + ' ] goes round the kept ones', [new Set(seen).size, st.rows]);
  await r.press(/^Show all$/, { after: 500, quiet: true }); st = await S('Show all');
  await r.page.evaluate(() => document.querySelector('.sw-panel').focus({ preventScroll: true }));
  const all = []; for (let i = 0; i < 6; i++) { await key(']', 350); all.push((await state(r)).open); } note(tag, '] after Show all', all);
  await key('[', 350); await S('[');
  // the List
  await r.press(/^List$/, { after: 600, quiet: true }); await slid(r);
  note(tag, 'List:', await r.text('.sw-panel-meta'), '|', await r.text('.sw-inview-chapter'), '|', await r.text('.sw-sec-split'), await r.page.evaluate(() => [...document.querySelectorAll('.sw-choice-row .sw-row-ref')].map((e) => e.textContent).slice(0, 14)));
  await r.shot('weba-list');
  if (await r.press(/, all it is connected to$/, { soft: true, wait: 1000, after: 700, quiet: true })) { await slid(r); st = await S('the chapter'); note(await rowsOf(r)); await r.shot('weba-chapter'); }
  note('errors', r.errors);
  await r.close();
}
await done();
