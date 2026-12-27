/* Safari's engine: a tap 14 px above the Go to button, no box and with it, on both builds */
import { reader, note, done, sleep, openWeb, state, toGlass } from './w.mjs';
for (const build of ['main', 'd']) {
  const r = await reader({ engine: 'webkit', build, w: 390, h: 780, settings: { swGuideSeen: true, swTurnSeen: true } }); await openWeb(r);
  await r.page.evaluate(() => { window.__ev = []; for (const t of ['pointerdown', 'pointerup', 'click']) window.addEventListener(t, (e) => window.__ev.push(t + '>' + (e.target.className || e.target.tagName).toString().slice(0, 24)), true); });
  for (const open of [false, true, true]) { const s = await state(r); if (s.goto) { await r.page.keyboard.press('Escape'); await sleep(400); } if (s.title) { await r.press(/^Close$/, { within: '.sw-panel', after: 700, quiet: true, soft: true }); }
    if (open) await r.press(/^Go to a book/, { after: 450, quiet: true }); await r.page.evaluate(() => { window.__ev = []; }); const p = await toGlass(r, 24, 335); await r.page.touchscreen.tap(p.x, p.y); await sleep(700); const k = await state(r); note(build, open ? 'box open' : 'no box', '→', k.goto ? 'box open' : 'no box', k.title, await r.page.evaluate(() => window.__ev)); }
  await r.close();
}
await done();
