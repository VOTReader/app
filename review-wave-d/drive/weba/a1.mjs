import { reader, check, note, done, sleep, fromHome, state, cam, spot, goTo, settled } from './w.mjs';
for (const engine of ['chromium', 'webkit']) {
  const r = await reader({ engine, w: 390, h: 780 });
  await fromHome(r, 1200);
  await r.page.evaluate(() => { window.__ev = []; for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'click', 'touchstart', 'touchend', 'mousemove', 'mousedown']) document.addEventListener(t, (e) => window.__ev.push(t + ':' + (e.pointerType || '') + '@' + Math.round(e.clientX || (e.changedTouches && e.changedTouches[0] && e.changedTouches[0].clientX) || 0) + ',' + Math.round(e.clientY || 0)), true); });
  await r.page.touchscreen.tap(200, 300); await sleep(900);
  note(engine, await r.page.evaluate(() => window.__ev), await state(r));
  await r.shot('weba-tap');
  await r.close();
}
await done();
