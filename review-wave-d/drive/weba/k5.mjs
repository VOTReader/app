/* WebKit: which openings push the whole web off the glass (root.scrollLeft)? */
import { reader, check, note, done, sleep, P, goTo, jclick } from './w.mjs';
const runs = process.argv.slice(2).map((x) => x.split(':'));   // engine:build:w:h
const scr = (page) => page.evaluate(() => { const e = document.querySelector('.sw-root'); if (!e) return 'no root'; const b = document.querySelector('[data-sw-goto-back]').getBoundingClientRect(); return e.scrollLeft + ',' + e.scrollTop + ' back@' + [b.left, b.top].map(Math.round).join(','); });
for (const [engine, build, w, h] of runs) {
  const tag = engine + ' ' + build + ' ' + w + 'x' + h;
  const r = await reader({ engine, build, w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true } });
  const A = P(r.page, 'A'); await A.web(); const log = {};
  await A.goTo('John 3:16'); log.verse = await scr(r.page);
  await jclick(r, '.sw-sheet-close'); await sleep(600); log.closed = await scr(r.page);
  await A.click(/^Filters/, 700); log.filters = await scr(r.page);
  await jclick(r, '.sw-filter-close'); await sleep(600); log.filtersClosed = await scr(r.page);
  await A.click(/^List$/, 700); log.list = await scr(r.page);
  await jclick(r, '.sw-sheet-close'); await sleep(600);
  await A.goTo('Romans 5:8'); await A.goTo('Genesis 1:1'); await jclick(r, '.sw-sheet-close'); await sleep(600); log.before = await scr(r.page);
  await A.click(/^Your path/, 500); await A.still(); await sleep(300); log.path = await scr(r.page);
  await r.shot('weba-pathopen');
  await jclick(r, '.sw-sheet-close'); await sleep(800); log.pathClosed = await scr(r.page);
  await r.shot('weba-pathclosed');
  note(tag, log); note('errors', r.errors);
  await r.close();
}
await done();
