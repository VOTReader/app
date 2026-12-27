// what the drawing would read: the key's top by offsets (as chromeBoxes does), before and after the filter, and the canvas's own size
import { reader, note, done, sleep, fromHome } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', w = '390', h = '664'] = process.argv;
const r = await reader({ engine, build, w: +w, h: +h });
await fromHome(r);
const st = () => r.page.evaluate(() => { const root = document.querySelector('.sw-root'); const at = (el) => { let x = 0, y = 0, n = el; while (n && n !== root) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; } return n === root ? [x, y, el.offsetWidth, el.offsetHeight] : null; };
  const o = {}; for (const s of ['canvas', '.sw-legend', '.sw-hide-all', '.sw-wbot-end', '.sw-controls', '.sw-wpills', '.sw-wbot']) { const e = root.querySelector(s); o[s] = e && at(e); } o.cls = root.className; return o; });
await sleep(1500); note('no filter', await st());
await r.press(/^Filters/, { within: '.sw-root', after: 600 }); await r.press(/^Old to New$/, { within: '.sw-filter-sheet', after: 500 }); note('sheet', await st()); await r.press('Close the filters', { after: 3500 });
note('filter', await st());
await done();
