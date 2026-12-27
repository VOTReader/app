/* WebKit: does a tap outside always close the Go to box? several places, with and without words typed */
import { reader, check, note, done, sleep, openWeb, goReal, state, slid, cam, toGlass, settled } from './w.mjs';
const runs = process.argv.slice(2).map((x) => x.split(':'));
for (const [engine, build, w, h] of runs) {
  const r = await reader({ engine, build, w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true } }); const tag = engine + ' ' + build + ' ' + w + 'x' + h;
  await openWeb(r);
  await r.page.evaluate(() => { window.__ev = []; for (const t of ['pointerdown', 'pointerup', 'click']) window.addEventListener(t, (e) => window.__ev.push(t + '>' + (e.target.className || e.target.tagName).toString().slice(0, 24)), true); });
  for (const [card, typed, x, y] of [[0, 'Rom', 24, 335], [0, 'Rom', 24, 335], [0, '', 24, 335], [0, 'Rom', 742, 200], [1, 'Rom', 24, 335], [1, 'Rom', 24, 335], [1, '', 24, 335], [1, 'Rom', 410, 240]]) {
    if (card && !(await state(r)).title) await goReal(r, 'John 3:16');
    await r.press(/^Go to a book/, { after: 450, quiet: true }); const was = (await state(r)).goto; if (typed) { await r.page.keyboard.type(typed); await sleep(300); }
    const p = await toGlass(r, x, y); const under = await r.page.evaluate((p) => { const e = document.elementFromPoint(p.x, p.y); return (e.className || e.tagName).toString().slice(0, 40); }, p);
    await r.page.evaluate(() => { window.__ev = []; }); await r.page.touchscreen.tap(p.x, p.y); await sleep(700); const s = await state(r);
    check(!s.goto, `${tag} card ${card} typed "${typed}" tap ${x},${y}`, [was, under, await r.page.evaluate(() => window.__ev), s.title, s.focus]);
    if (s.goto) { await r.page.keyboard.press('Escape'); await sleep(400); }
  }
  await r.close();
}
await done();
