/* prophecy fulfilled alone: the List, its rows, Enter; hover on a row */
import { reader, check, note, done, sleep, openWeb, goReal, filtersOn, state, slid, KEEP, settled } from './w.mjs';
for (const a of process.argv.slice(2)) { const [engine, build, w, h] = a.split(':'); const big = +w > 1000;
  const r = await reader({ engine, build, w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true }, init: KEEP });
  const S = async (what) => { const s = await state(r); note(a, what + ':', s.title, '|', s.vlist, '| rows', s.rows, '| pill', s.filterPill, '| live', s.live, '| focus', s.focus); return s; };
  await openWeb(r); await filtersOn(r, [/^Prophecy fulfilled$/]); await r.press(/^List$/, { after: 700, quiet: true }); await slid(r);
  const rows = await r.page.evaluate(() => [...document.querySelectorAll('.sw-choice-row')].map((e) => e.textContent.trim().slice(0, 70))); note(a, 'List', await r.text('.sw-panel-meta'), await r.text('.sw-inview-chapter'), await r.text('.sw-sec-split'), rows.length, rows.slice(0, 5)); await r.shot('weba-proph-list');
  if (big) { const b = await r.page.evaluate(() => { const e = document.querySelectorAll('.sw-choice-row')[2].getBoundingClientRect(); return { x: e.left + 60, y: e.top + 20 }; }); await r.page.mouse.move(b.x, b.y); await sleep(500); await r.shot('weba-proph-hover'); }
  await r.tapEl('.sw-choice-row', { nth: 1, after: 700 }); await slid(r); await S('second row pressed'); note(a, await r.page.evaluate(() => [...document.querySelectorAll('.sw-panel .sw-verse-ref, .sw-panel .sw-sec-plain, .sw-panel .sw-overline, .sw-panel-meta')].map((e) => e.textContent.trim().slice(0, 60)).slice(0, 6))); await r.shot('weba-proph-pair');
  await r.press(/^Close$/, { within: '.sw-panel', after: 600, quiet: true, soft: true }); await slid(r); await S('closed');
  if (big) { await r.page.evaluate(() => document.querySelector('.sw-root').focus({ preventScroll: true })); for (let i = 0; i < 3; i++) { await r.page.keyboard.press('Enter'); await sleep(800); await slid(r); const s = await S('Enter ' + i); note(a, await r.page.evaluate(() => [...document.querySelectorAll('.sw-panel .sw-verse-ref')].map((e) => e.textContent.trim()))); await r.page.keyboard.press('ArrowRight'); await sleep(200); await r.page.keyboard.press('ArrowRight'); await settled(r); } }
  note(r.errors); await r.close(); }
await done();
