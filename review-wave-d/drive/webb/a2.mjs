// a prophecy pair's own card (a line clicked, 1280 with a mouse): its name, what Share sends, its two "Open in reader", and Back
import { reader, check, note, done, sleep, openWeb, card, line, cardUp, share, webUp, lit, goTo } from './kit.mjs';
const [, , engine = 'chromium', build = 'd'] = process.argv;
const r = await reader({ engine, build, w: 1280, h: 800 });
await openWeb(r, '?p=bible:isaiah:7:14&web=verse', { ms: 900 });
await r.press(/^Filters/, { within: '.sw-wbot', soft: true, wait: 600, after: 500 }); await r.press(/^(Show only p|P)rophecy fulfilled/, { soft: true, wait: 1500, after: 500 }); await r.press('Close the filters', { soft: true, wait: 600, after: 700 });
note('pill', (await card(r)).filt, line(await card(r)));
await r.press('Close', { within: '.sw-panel', after: 700 });
const box = await r.page.evaluate(() => { const c = [...document.querySelectorAll('.sw-root canvas')].map((e) => e.getBoundingClientRect()).sort((a, b) => b.width * b.height - a.width * a.height)[0]; return [c.left, c.top, c.width, c.height].map(Math.round); });
note('canvas', box);
let hit = null;
const t0 = Date.now();
for (let fx = 0.62; fx < 0.8 && !hit; fx += 0.045) for (let fy = 0.3; fy < 0.72 && !hit && Date.now() - t0 < 80000; fy += 0.015) {
  const x = box[0] + box[2] * fx, y = box[1] + box[3] * fy;
  await r.page.mouse.move(x, y); await sleep(25);
  const t = await r.page.evaluate(() => { const e = document.querySelector('.sw-tip, .sw-hover, [class*=sw-tip]'); return e && e.getClientRects().length ? e.textContent.trim().replace(/\s+/g, ' ') : ''; });
  if (t && !globalThis.saw) { globalThis.saw = t; note('first seen', t, Math.round(x), Math.round(y)); }
  if (/Matthew 1:22|Matthew 21:6|Matthew 2:1/.test(t)) hit = [x, y, t];
}
note('found', hit);
if (hit) {
  await r.page.mouse.click(hit[0], hit[1]); await sleep(1200); await cardUp(r, 400);
  const c = await card(r); note('card', JSON.stringify([c.title, c.over, c.meta]), await r.page.evaluate(() => document.querySelector('.sw-panel').innerText.replace(/\s+/g, ' ').slice(0, 500))); await r.shot('webb-a2-pair');
  note('share', await share(r));
  note('buttons', await r.page.evaluate(() => [...document.querySelectorAll('.sw-panel button')].filter((e) => e.getClientRects().length).map((e) => (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 60))));
  await r.press(/^Open in reader: Matthew/, { within: '.sw-panel', after: 2000, soft: true, wait: 1500 }); const l = await lit(r); note('reader', l.title, l.marked);
  await r.press(/^Back to The Scripture Web/, { soft: true, after: 900, wait: 1500 }); await webUp(r, 200); await sleep(700); { const c2 = await card(r); note('back', JSON.stringify([c2.title, c2.over, c2.meta]), 'pill', c2.filt); }
}
if (r.errors.length) note('errors', r.errors.slice(0, 3));
await done();
