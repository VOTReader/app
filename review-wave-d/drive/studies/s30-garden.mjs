// the Garden's picture: double tap, wheel, pinch and the buttons; the point under the finger; dragging to and past the edges
import { readFileSync } from 'node:fs';
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd', w = '390', h = '780'] = process.argv.slice(2);
const wide = Number(w) > 1000;
const r = await reader({ engine, build, w: Number(w), h: Number(h) });
const p = r.page;
const png = readFileSync(new URL('./grid.png', import.meta.url));
const asked = [];
await r.ctx.route(/garden/i, (route) => { const u = route.request().url(); if (route.request().resourceType() === 'image' || /\.(webp|jpe?g|png|avif)/.test(u)) { asked.push(u); return route.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: png }); } return route.continue(); });
await r.go('', 1000);
await r.press(/The Garden/, { after: 2500 });
note(await r.where(), asked.length, asked.slice(0, 2));
await p.waitForFunction(() => { const i = document.querySelector('.garden-image-area img'); return i && i.complete && i.naturalWidth; }, null, { timeout: 15000 }).catch(() => note('no picture'));
await r.shot('studies-30-a');
const st = () => p.evaluate(() => { const area = document.querySelector('.garden-image-area').getBoundingClientRect(); const i = [...document.querySelectorAll('.garden-image-area img')].map((e) => ({ e, b: e.getBoundingClientRect() })).filter((x) => x.b.left < area.right - 5 && x.b.right > area.left + 5)[0]; const b = i.b; return { area: [area.left, area.top, area.width, area.height].map((n) => +n.toFixed(1)), img: [b.left, b.top, b.width, b.height].map((n) => +n.toFixed(2)), tr: i.e.style.transform }; });
const under = (s, x, y) => [+((x - s.img[0]) / s.img[2]).toFixed(4), +((y - s.img[1]) / s.img[3]).toFixed(4)];
const base = await st(); note('base', base);
const [ax, ay, aw, ah] = base.area;
// a point of the picture right of and below the middle
const X = Math.round(ax + aw * 0.66), Y = Math.round(ay + ah * 0.42);
const tap2 = async (x, y) => { if (r.ctx && !wide) { await p.touchscreen.tap(x, y); await sleep(90); await p.touchscreen.tap(x, y); } else { await p.mouse.dblclick(x, y); } await sleep(700); };
if (!wide) {
  const before = await st(); await tap2(X, Y); const after = await st();
  note('double tap', under(before, X, Y), '->', under(after, X, Y), after.tr); await r.shot('studies-30-b');
  // drag a little, then far past every edge
  const drag = async (dx, dy) => { await r.drag(ax + aw / 2, ay + ah / 2, ax + aw / 2 + dx, ay + ah / 2 + dy, { ms: 220 }); await sleep(350); return st(); };
  let s = await drag(30, 20); note('drag 30,20', s.tr);
  for (const [dx, dy, side] of [[170, 0, 'left'], [170, 0, 'left'], [-170, 0, 'right'], [-170, 0, 'right'], [-170, 0, 'right'], [-170, 0, 'right'], [0, 300, 'top'], [0, 300, 'top'], [0, 300, 'top'], [0, -300, 'bottom'], [0, -300, 'bottom'], [0, -300, 'bottom'], [0, -300, 'bottom']]) { s = await drag(dx, dy); note('to the ' + side, 'gap L', +(s.img[0] - ax).toFixed(1), 'R', +(ax + aw - s.img[0] - s.img[2]).toFixed(1), 'T', +(s.img[1] - ay).toFixed(1), 'B', +(ay + ah - s.img[1] - s.img[3]).toFixed(1)); }
  await r.shot('studies-30-c');
  await tap2(X, Y); s = await st(); note('double tap again: back to whole', s.tr || 'none', s.img);
  // a pinch about a point, by hand
  const pinch = async (cx, cy, d0, d1, mx = 0, my = 0) => { if (engine === 'chromium') { const cdp = await r.ctx.newCDPSession(p); const pts = (d, k) => [{ x: cx - d / 2 + mx * k, y: cy + my * k, id: 1 }, { x: cx + d / 2 + mx * k, y: cy + my * k, id: 2 }]; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(d0, 0) }); for (let i = 1; i <= 12; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(d0 + (d1 - d0) * i / 12, i / 12) }); await sleep(16); } await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach(); } else await p.evaluate(async ({ cx, cy, d0, d1, mx, my }) => { const el = document.elementFromPoint(cx, cy); const mk = (type, d, k, n) => { const t = [document.createTouch(window, el, 1, cx - d / 2 + mx * k, cy + my * k, 0, 0), document.createTouch(window, el, 2, cx + d / 2 + mx * k, cy + my * k, 0, 0)]; const L = (...a) => document.createTouchList(...a); const live = n ? L(...t) : L(); el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: live, targetTouches: live, changedTouches: L(...t) })); }; mk('touchstart', d0, 0, 2); for (let i = 1; i <= 12; i++) { await new Promise((q) => setTimeout(q, 16)); mk('touchmove', d0 + (d1 - d0) * i / 12, i / 12, 2); } mk('touchend', d1, 1, 0); }, { cx, cy, d0, d1, mx, my }); await sleep(400); };
  const b1 = await st(); await pinch(X, Y, 80, 200); const a1 = await st(); note('pinch out', under(b1, X, Y), '->', under(a1, X, Y), a1.tr);
  await pinch(X, Y, 200, 120); const a2 = await st(); note('pinch in part way', under(a1, X, Y), '->', under(a2, X, Y), a2.tr);
  await pinch(X, Y, 200, 40); const a3 = await st(); note('pinch in whole', a3.tr || 'none', a3.img);
}
if (wide || engine === 'chromium') { const b1 = await st(); await p.mouse.move(X, Y); for (let i = 0; i < 6; i++) { await p.mouse.wheel(0, -100); await sleep(60); } const a1 = await st(); note('wheel in 6', under(b1, X, Y), '->', under(a1, X, Y), a1.tr); for (let i = 0; i < 9; i++) { await p.mouse.wheel(0, 100); await sleep(60); } const a2 = await st(); note('wheel out 9', a2.tr || 'none', a2.img); }
{ const mx = ax + aw / 2, my = ay + ah / 2; const b1 = await st(); await r.press(/^Zoom in/); await r.press(/^Zoom in/); const a1 = await st(); note('buttons + +', under(b1, mx, my), '->', under(a1, mx, my), a1.tr); await r.press(/^Zoom out/); await r.press(/^Zoom out/); const a2 = await st(); note('- -', a2.tr || 'none', a2.img); await r.press(/^Zoom out/); note('- once more', (await st()).tr || 'none'); for (let i = 0; i < 9; i++) await r.press(/^Zoom in/, { after: 60 }); note('+ nine times', (await st()).tr); }
await r.press(/^Next page/, { after: 900 }); note('next page', (await st()).tr || 'none');
note('errors', r.errors.filter((e) => !/404/.test(e)));
await done();
