// at which heights does the key stand on the book names with a filter on? (360 and 390 wide)
import { reader, note, done, sleep, fromHome, card } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', sizes = '360x660,360x700,360x720,390x660,390x700'] = process.argv;
for (const s of sizes.split(',')) {
  const [w, h] = s.split('x').map(Number); const r = await reader({ engine, build, w, h });
  await fromHome(r, 800);
  await r.press(/^Filters/, { within: '.sw-wbot', after: 500 }); await r.press('Old to New', { soft: true, wait: 1200, after: 300 }); await r.press('Close the filters', { soft: true, wait: 800, after: 1300 });
  const o = await r.page.evaluate(() => { const l = document.querySelector('.sw-legend'), k = document.querySelector('.sw-legend-line'); const b = l && l.getBoundingClientRect(); const chips = [...document.querySelectorAll('.sw-legend *')].filter((e) => e.getClientRects().length && !e.children.length && e.textContent.trim()).map((e) => { const q = e.getBoundingClientRect(); return [e.textContent.trim().slice(0, 18), [q.left, q.top, q.right, q.bottom].map(Math.round).join()]; }); return { legend: b && [b.left, b.top, b.right, b.bottom].map(Math.round).join(), line: k && k.getClientRects().length ? (() => { const q = k.getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom].map(Math.round).join(); })() : null, chips }; });
  note(build, engine, s, (await card(r)).filt, JSON.stringify(o)); await r.shot('webb-h4-' + s); await r.close();
}
await done();
