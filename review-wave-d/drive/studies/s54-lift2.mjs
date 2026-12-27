// a pinch that loses one finger and goes on as a drag: the events made by hand
import { readFileSync } from 'node:fs';
import { reader, check, note, done, sleep } from './kit.mjs';
const [build = 'd'] = process.argv.slice(2);
const r = await reader({ engine: 'chromium', build, w: 390, h: 780 }); const p = r.page;
const png = readFileSync(new URL('./grid.png', import.meta.url));
await r.ctx.route(/garden/i, (route) => (route.request().resourceType() === 'image' ? route.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: png }) : route.continue()));
await r.go('', 1000); await r.press(/The Garden/, { after: 2500 });
const out = await p.evaluate(async () => {
  const st = () => { const i = [...document.querySelectorAll('.garden-image-area img')].map((e) => [e, e.getBoundingClientRect()]).filter(([, b]) => b.left < 385 && b.right > 5)[0]; return [i[1].left, i[1].top, i[1].width].map((n) => +n.toFixed(1)); };
  const el = document.elementFromPoint(195, 380); const T = (id, x, y) => new Touch({ identifier: id, target: el, clientX: x, clientY: y });
  const fire = async (type, live, changed) => { el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, composed: true, touches: live, targetTouches: live, changedTouches: changed })); await new Promise((q) => setTimeout(q, 20)); };
  const log = []; let a = T(1, 150, 380), b = T(2, 240, 380); await fire('touchstart', [a, b], [a, b]);
  for (let i = 1; i <= 10; i++) { a = T(1, 150 - 6 * i, 380); b = T(2, 240 + 6 * i, 380); await fire('touchmove', [a, b], [a, b]); } log.push(['pinched', st()]);
  await fire('touchend', [a], [b]); log.push(['one lifted', st()]);
  a = T(1, 110, 400); await fire('touchmove', [a], [a]); log.push(['moved 20,20', st()]); a = T(1, 130, 420); await fire('touchmove', [a], [a]); log.push(['moved 40,40', st()]);
  await fire('touchend', [], [a]); await new Promise((q) => setTimeout(q, 500)); log.push(['lifted', st()]); return log;
});
note(build, ...out); await sleep(300); note('bars still there', (await r.names()).length);
await done();
