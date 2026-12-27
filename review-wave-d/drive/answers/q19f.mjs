// does the place under the finger stay there when a double tap or a pinch zooms? args engine build w h
import { reader, check, note, done, sleep, open, settle } from './kit.mjs';
const [engine = 'chromium', build = 'd', w = '390', h = '780', T = 'regarding-the-holy-days-of-god', n = '198'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +w, h: +h }); await open(r, T, +n, 1200); await settle(r); await sleep(500);
for (const [fx, fy] of [[0.86, 0.82], [0.2, 0.3], [0.5, 0.65]]) {
  await r.tapEl('.ans-topic .ans-fig[data-ans=fig]', { into: 'center', after: 900 });
  const at = await r.page.evaluate(([fx, fy]) => { const i = document.querySelector('.ans-zoom img').getBoundingClientRect(); return [i.left + i.width * fx, i.top + i.height * fy]; }, [fx, fy]);
  if (engine === 'chromium' && +w < 1000) { await r.page.touchscreen.tap(...at); await sleep(90); await r.page.touchscreen.tap(...at); }
  else if (+w >= 1000) { await r.page.mouse.dblclick(...at); }
  else await r.page.evaluate(([x, y]) => { const s = document.querySelector('.ans-zoom'); for (let k = 0; k < 2; k++) for (const t of ['pointerdown', 'pointerup']) s.dispatchEvent(new PointerEvent(t, { bubbles: true, clientX: x, clientY: y, pointerId: 5, pointerType: 'touch', isPrimary: true })); }, at);
  await sleep(400);
  const now = await r.page.evaluate(([fx, fy]) => { const e = document.querySelector('.ans-zoom img'), i = e.getBoundingClientRect(), s = document.querySelector('.ans-zoom').getBoundingClientRect(); return { at: [Math.round(i.left + i.width * fx), Math.round(i.top + i.height * fy)], stage: [Math.round(s.top), Math.round(s.bottom)], img: [Math.round(i.top), Math.round(i.bottom)], scale: +(i.width / e.offsetWidth).toFixed(2) }; }, [fx, fy]);
  note(engine, build, w, 'tapped', at.map(Math.round), 'that place is now', now.at, 'moved down', now.at[1] - Math.round(at[1]), JSON.stringify(now)); if (fx === 0.86) await r.shot('answers-q19f');
  await r.page.keyboard.press('Escape'); await sleep(500);
}
await done();
