// a chart: open, zoom, drag to every edge, turn the phone, close three ways. args engine build w h scale theme n
import { reader, check, note, done, sleep, open, settle } from './kit.mjs';
const [engine = 'chromium', build = 'd', w = '390', h = '780', scale = '1', theme = 'dark', T = 'regarding-the-holy-days-of-god', n = '198', nth = '0'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +w, h: +h, scale: +scale, theme }); const tag = 'answers-q19-' + n + '-';
await open(r, T, +n, 1200); await settle(r); await sleep(700); await r.press('Home'); await sleep(500); await r.press(/^Continue reading/); await sleep(1500); await settle(r);
const st = () => r.page.evaluate(() => { const s = document.querySelector('.ans-zoom'); if (!s) return null; const i = s.querySelector('img'); const a = s.getBoundingClientRect(), b = i.getBoundingClientRect(); const d = s.closest('[role=dialog]').getBoundingClientRect(); const o = (x) => [Math.round(x.left), Math.round(x.top), Math.round(x.right), Math.round(x.bottom)]; const x = s.closest('[role=dialog]').querySelector('button[aria-label^="Close"]') || [...s.closest('[role=dialog]').querySelectorAll('button')].find((q) => q.getClientRects().length); return { stage: o(a), img: o(b), scale: +(b.width / i.offsetWidth).toFixed(2), off: [i.offsetLeft, i.offsetTop, i.offsetParent && (i.offsetParent.className || i.offsetParent.tagName)], sheet: o(d), hint: (s.closest('[role=dialog]').querySelector('.ans-meta') || {}).textContent, active: document.activeElement.className || document.activeElement.tagName, x: x && o(x.getBoundingClientRect()) }; });
const inside = (s) => { const [sl, stp, sr, sb] = s.stage, [il, it, ir, ib] = s.img; const wide = ir - il > sr - sl + 1, high = ib - it > sb - stp + 1; return (!wide || (il <= sl + 1 && ir >= sr - 1)) && (!high || (it <= stp + 1 && ib >= sb - 1)) && (wide || (il >= sl - 1 && ir <= sr + 1)) && (high || (it >= stp - 1 && ib <= sb + 1)); };
const cdp = engine === 'chromium' ? await r.ctx.newCDPSession(r.page) : null;
const touch = async (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i })) });
await r.shot(tag + 'fig');
const opened = await r.tapEl('.ans-topic .ans-fig[data-ans=fig]', { nth: +nth, into: 'center', after: 900 }); let s = await st(); note('open', JSON.stringify(s)); check(s && inside(s) && s.scale === 1, 'opens whole on the stage'); await r.shot(tag + 'open');
const [L, Tt, R, B] = s.stage, cx = (L + R) / 2, cy = (Tt + B) / 2;
if (cdp && +w < 1000) {
  // double tap at a corner of the picture
  const px = s.img[0] + 30, py = s.img[1] + 30;
  await r.page.touchscreen.tap(px, py); await sleep(90); await r.page.touchscreen.tap(px, py); await sleep(300); s = await st(); check(s.scale === 2.5 && inside(s), 'double tap zooms to 2.5 at the finger', JSON.stringify(s)); await r.shot(tag + 'zoomed');
  // drag to every edge
  for (const [name, dx, dy] of [['left', 1, 0], ['right', -1, 0], ['top', 0, 1], ['bottom', 0, -1]]) {
    for (let k = 0; k < 6; k++) { await r.drag(cx - dx * 120, cy - dy * 100, cx + dx * 120, cy + dy * 100, { steps: 6, ms: 80 }); await sleep(30); }
    s = await st(); const [sl, stp, sr, sb] = s.stage, [il, it, ir, ib] = s.img; const at = name === 'left' ? il - sl : name === 'right' ? ir - sr : name === 'top' ? it - stp : ib - sb;
    check(s.scale === 2.5 && inside(s) && Math.abs(at) <= Math.max(2, name === 'top' || name === 'bottom' ? 2 : 2), 'dragged to the ' + name + ' edge, still 2.5', JSON.stringify([s.img, s.stage, s.scale]));
  }
  // pinch out, then one finger lifted and the other goes on
  await r.page.touchscreen.tap(cx, cy); await sleep(80); await r.page.touchscreen.tap(cx, cy); await sleep(400); s = await st(); check(s.scale === 1 && inside(s), 'double tap back out', JSON.stringify(s.img));
  await touch('touchStart', [[cx - 40, cy], [cx + 40, cy]]); for (let k = 1; k <= 10; k++) { await touch('touchMove', [[cx - 40 - 8 * k, cy], [cx + 40 + 8 * k, cy]]); await sleep(16); }
  s = await st(); check(s.scale > 2.5 && s.scale < 3.5 && inside(s), 'pinch to ' + s.scale, JSON.stringify(s.img)); const b4 = s.img;
  await touch('touchEnd', [[cx + 120, cy]]); await sleep(40); for (let k = 1; k <= 6; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx + 120 - 10 * k, y: cy, id: 1 }] }); await sleep(16); } s = await st(); note('after one finger lifted and the other moved 60', JSON.stringify([b4, s.img])); await touch('touchEnd', []); await sleep(100);
  // pinch far in, then far out
  await touch('touchStart', [[cx - 20, cy], [cx + 20, cy]]); for (let k = 1; k <= 12; k++) { await touch('touchMove', [[cx - 20 - 13 * k, cy], [cx + 20 + 13 * k, cy]]); await sleep(12); } await touch('touchEnd', []); s = await st(); check(s.scale === 5 && inside(s), 'pinched to the most', JSON.stringify([s.scale, s.img]));
} else if (+w >= 1000) {
  await r.page.mouse.move(cx, cy); await r.page.mouse.wheel(0, -400); await sleep(200); s = await st(); check(s.scale > 2 && inside(s), 'wheel zooms', JSON.stringify([s.scale, s.img]));
  for (const [name, dx, dy] of [['left', 1, 0], ['right', -1, 0], ['top', 0, 1], ['bottom', 0, -1]]) { for (let k = 0; k < 6; k++) { await r.page.mouse.move(cx - dx * 250, cy - dy * 200); await r.page.mouse.down(); await r.page.mouse.move(cx, cy, { steps: 4 }); await r.page.mouse.move(cx + dx * 250, cy + dy * 200, { steps: 4 }); await r.page.mouse.up(); } s = await st(); const [sl, stp, sr, sb] = s.stage, [il, it, ir, ib] = s.img; const at = name === 'left' ? il - sl : name === 'right' ? ir - sr : name === 'top' ? it - stp : ib - sb; check(inside(s) && Math.abs(at) <= 2, 'dragged to the ' + name + ' edge with a mouse', JSON.stringify([s.scale, s.img, s.stage])); }
  await r.page.mouse.dblclick(cx, cy); await sleep(300); s = await st(); note('double click', s.scale); await r.shot(tag + 'mouse');
}
if (+w < 1000) { // turned
  if (engine === 'webkit') { await r.page.evaluate(() => document.querySelector('.ans-zoom').focus()); for (let k = 0; k < 4; k++) await r.page.keyboard.press('+'); await sleep(200); s = await st(); note('keys', s.scale, inside(s)); }
  await r.page.setViewportSize({ width: +h, height: +w }); await sleep(700); s = await st(); check(s && inside(s), 'turned sideways, over the stage', JSON.stringify(s)); await r.shot(tag + 'turned');
  await r.page.setViewportSize({ width: +w, height: +h }); await sleep(700); s = await st(); check(s && inside(s), 'and back', JSON.stringify(s && s.img));
}
const act = () => r.page.evaluate(() => { const a = document.activeElement; return { cls: a.className || a.tagName, src: a.getAttribute('data-src'), top: Math.round(a.getBoundingClientRect().top), dialog: !!document.querySelector('.ans-zoom') }; });
const y = await r.top();
await r.page.keyboard.press('Escape'); await sleep(700); note('Escape', await act(), 'page moved', (await r.top()) - y);
await r.page.keyboard.press('Enter'); await sleep(800); check(!!(await st()), 'Enter on the figure opens it'); await r.page.goBack(); await sleep(800); note('Back', await act(), 'page moved', (await r.top()) - y);
await r.page.keyboard.press(' '); await sleep(800); check(!!(await st()), 'Space opens it'); await r.press(/^Close/, { within: '[role=dialog]' }); await sleep(600); note('x', await act(), 'page moved', (await r.top()) - y);
note(r.errors.filter((e) => !/404/.test(e))); await done();
