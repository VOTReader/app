// a pinch that loses one finger and goes on as a drag; a second finger that lands in a drag
import { readFileSync } from 'node:fs';
import { reader, check, note, done, sleep } from './kit.mjs';
const [build = 'd'] = process.argv.slice(2);
const r = await reader({ engine: 'chromium', build, w: 390, h: 780 }); const p = r.page;
const png = readFileSync(new URL('./grid.png', import.meta.url));
await r.ctx.route(/garden/i, (route) => (route.request().resourceType() === 'image' ? route.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: png }) : route.continue()));
await r.go('', 1000); await r.press(/The Garden/, { after: 2500 });
const st = () => p.evaluate(() => { const i = [...document.querySelectorAll('.garden-image-area img')].map((e) => [e, e.getBoundingClientRect()]).filter(([, b]) => b.left < 385 && b.right > 5)[0]; return [i[1].left, i[1].top, i[1].width].map((n) => +n.toFixed(1)); });
const cdp = await r.ctx.newCDPSession(p); const send = async (type, pts) => { await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) }); await sleep(20); };
await send('touchStart', [[150, 380, 1], [240, 380, 2]]); for (let i = 1; i <= 10; i++) await send('touchMove', [[150 - 6 * i, 380, 1], [240 + 6 * i, 380, 2]]); const a = await st();
await send('touchMove', [[90, 380, 1]]); const b = await st(); await send('touchMove', [[110, 400, 1]]); const c = await st(); await send('touchMove', [[130, 420, 1]]); const d = await st(); await send('touchEnd', []); await sleep(400); const e = await st();
note('pinched', a, 'one lifted', b, 'moved 20,20', c, 'moved 40,40', d, 'lifted', e, 'bars', (await r.names()).slice(0, 4));
check(Math.abs(d[0] - b[0] - 40) < 1 && Math.abs(d[1] - b[1] - 40) < 1, 'the picture goes with the finger that stayed');
await send('touchStart', [[200, 400, 1]]); await send('touchMove', [[210, 410, 1]]); const f = await st(); await send('touchStart', [[210, 410, 1], [290, 410, 2]]); const g = await st(); await send('touchMove', [[205, 410, 1], [295, 410, 2]]); const h = await st(); await send('touchEnd', []); note('dragged', f, 'second finger', g, 'spread a little', h, 'end', await st());
check(Math.abs(g[0] - f[0]) < 1 && Math.abs(g[1] - f[1]) < 1, 'nothing jumps when the second finger lands');
await done();
