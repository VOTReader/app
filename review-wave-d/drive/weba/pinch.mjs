/* two fingers on the web while the Go to box is open, with and without words typed; then with a verse's card open: does the web still zoom, does the box stay whole, does the page itself zoom? */
import { reader, check, note, done, sleep, fromHome, state, cam, settled, KEEP } from './w.mjs';
const [build = 'next', W = '390', H = '780'] = process.argv.slice(2);
const r = await reader({ engine: 'chromium', build, w: +W, h: +H, settings: { swGuideSeen: true, swTurnSeen: true }, init: KEEP });
const cdp = await r.ctx.newCDPSession(r.page);
async function pinch(cx, cy, from, to, steps = 12) {
  const pts = (d) => [{ x: cx, y: cy - d, id: 1 }, { x: cx, y: cy + d, id: 2 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(from) });
  for (let i = 1; i <= steps; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(from + (to - from) * i / steps) }); await sleep(16); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(300);
}
const vv = () => r.page.evaluate(() => [visualViewport.scale, document.querySelector('.sw-goto') ? Math.round(document.querySelector('.sw-goto').getBoundingClientRect().width) + 'x' + Math.round(document.querySelector('.sw-goto').getBoundingClientRect().height) : null, (document.querySelector('.sw-goto-input') || {}).value]);
const z = async () => { const c = await settled(r); return c && +c.ppv.toFixed(4); };
await fromHome(r);
note('camera', await z());
await pinch(+W / 2, +H / 2, 40, 140); note('a pinch with nothing open', await z(), await vv());
await r.press(/^Go to a book/, { after: 400 }); note('the box is open', (await state(r)).goto, await vv());
await pinch(+W / 2, +H * 0.7, 40, 140); note('a pinch behind the open box', await z(), await vv(), 'open', (await state(r)).goto); await r.shot('weba-pinch-goto');
if (!(await state(r)).goto) await r.press(/^Go to a book/, { after: 400 });
await r.page.fill('.sw-goto-input', 'John 3:16'); await sleep(500);
await pinch(+W / 2, +H * 0.7, 40, 140); note('with words typed', await z(), await vv(), 'open', (await state(r)).goto); await r.shot('weba-pinch-goto-typed');
if (!(await state(r)).goto) { await r.press(/^Go to a book/, { after: 400 }); await r.page.fill('.sw-goto-input', 'John 3:16'); await sleep(400); }
await r.page.keyboard.press('Enter'); await sleep(1500); await settled(r);
note('gone to', (await state(r)).title, await z());
await pinch(+W / 2, +H * 0.25, 30, 90); note('a pinch over the card', await z(), (await state(r)).title); await r.shot('weba-pinch-card');
check(r.errors.length === 0, 'no errors', r.errors.slice(0, 3));
await done();
