// the second time the last row is opened after coming back: does "Go to this verse" answer?
import { reader, check, note, done, sleep, fromHome, goTo, card, line, rows, row, cardUp } from './kit.mjs';
const [, , engine = 'chromium', build = 'd'] = process.argv;
const r = await reader({ engine, build });
await fromHome(r); await goTo(r, 'Isaiah 7:14'); await cardUp(r);
await row(r, build === 'main' ? 'Matthew 1:22' : 'Matthew 1:22-23');
note(line(await card(r)));
const n = (await rows(r)).length;
for (let k = 0; k < 4; k++) {
  await r.page.evaluate((i) => { const e = document.querySelectorAll('.sw-panel .sw-vr .sw-vr-head')[i]; e.scrollIntoView({ block: 'center' }); }, n - 1);
  await sleep(150);
  await r.tapEl('.sw-panel .sw-vr .sw-vr-head', { nth: n - 1, after: 500 });
  await r.shot('webb-p1b-' + k);
  const at = await r.page.evaluate(() => { const b = document.querySelector('.sw-panel .sw-vr.is-open .sw-vr-go'); b.scrollIntoView({ block: 'nearest', behavior: 'instant' }); const q = b.getBoundingClientRect(); const x = q.left + q.width / 2, y = q.top + q.height / 2; const t = document.elementFromPoint(x, y); return { x, y, w: q.width, h: q.height, top: t && t.className, s: document.querySelector('.sw-panel-body, .sw-panel').scrollTop }; });
  note(k, 'before the tap', at);
  await r.page.touchscreen.tap(at.x, at.y);
  await sleep(120);
  note('   120 ms on', line(await card(r)));
  await sleep(1000);
  const c = await card(r); note('   then', line(c));
  if (c.title.startsWith('Matthew')) { await r.shot('webb-p1b-stuck-' + k); note('   stuck', await r.page.evaluate(() => { const b = document.querySelector('.sw-panel .sw-vr.is-open .sw-vr-go'); const q = b.getBoundingClientRect(); return { x: q.left, y: q.top, w: q.width, h: q.height }; })); break; }
  await r.press(/^Back to/, { within: '.sw-panel', after: 1000 });
  note('   back', line(await card(r)));
}
await done();
