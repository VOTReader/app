// 360×640 upright, no filter, then one: does the key stand on the book names?
import { reader, check, note, done, sleep, fromHome, card, line } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', w = '360', h = '640'] = process.argv;
const r = await reader({ engine, build, w: +w, h: +h });
await fromHome(r, 1500);
const at = () => r.page.evaluate(() => { const v = (s) => [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length).map((e) => { const b = e.getBoundingClientRect(); return [s, e.textContent.trim().replace(/\s+/g, ' ').slice(0, 40), [b.left, b.top, b.right, b.bottom].map(Math.round).join()]; }); return [...v('.sw-legend, .sw-legend-line'), ...v('.sw-wbot')]; });
note(build, engine, w + '×' + h, 'no filter', await at()); await r.shot('webb-h3-none');
await r.press(/^Filters/, { within: '.sw-wbot', after: 600 }); await r.press('Old to New', { soft: true, wait: 1200, after: 400 }); await r.press('Close the filters', { soft: true, wait: 800, after: 1200 });
note('a filter', (await card(r)).filt, await at()); await r.shot('webb-h3-filter');
await done();
