/* the phone: a tap on the dimmed web beside the box; then a drag there */
import { reader, check, note, done, sleep, openWeb, goReal, state, slid, cam, toGlass, settled, finger } from './w.mjs';
const runs = process.argv.slice(2).map((x) => x.split(':'));
for (const [engine, build, w, h] of runs) {
  const r = await reader({ engine, build, w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true } }); const tag = engine + ' ' + build + ' ' + w + 'x' + h;
  const tap = async (x, y, ms = 800) => { const p = await toGlass(r, x, y); await r.page.touchscreen.tap(p.x, p.y); await sleep(ms); };
  const S = async () => { const s = await state(r); return { goto: s.goto, title: s.title, open: s.open, focus: s.focus }; };
  const what = (x, y) => toGlass(r, x, y).then((p) => r.page.evaluate((p) => { const e = document.elementFromPoint(p.x, p.y); return e ? (e.className || e.tagName).toString().slice(0, 50) : null; }, p));
  await openWeb(r);
  const L = [742, 200];
  await r.press(/^Go to a book/, { after: 450, quiet: true }); note(tag, 'under the finger:', await what(...L));
  const c0 = await cam(r); await tap(...L); let s = await S(); check(!s.goto && !s.title, tag + ' a tap beside the box closes it and opens nothing', s); const c1 = await cam(r); check(c0.x === c1.x && c0.ppv === c1.ppv, tag + ' the web did not move');
  await tap(...L); s = await S(); note(tag, 'the same tap with no box:', s.title);
  await slid(r); await r.press(/^Close$/, { within: '.sw-panel', after: 700, quiet: true, soft: true, wait: 900 }); await slid(r);
  // a drag that begins on the dimmed web
  await r.press(/^Go to a book/, { after: 450, quiet: true }); const a = await toGlass(r, 742, 120), b = await toGlass(r, 742, 240); const d0 = await cam(r); await finger(r, a.x, a.y, b.x, b.y, { steps: 8, ms: 200 }); await sleep(600); s = await S(); const d1 = await cam(r); note(tag, 'a drag beside the box:', s, d0.x === d1.x && d0.ppv === d1.ppv && d0.y === d1.y ? 'the web stood still' : 'the web moved');
  if (s.goto) await r.page.keyboard.press('Escape'); if (s.title) await r.press(/^Close$/, { within: '.sw-panel', after: 700, quiet: true, soft: true });
  // the same with the card open, tap between box and card
  await goReal(r, 'John 3:16'); await r.press(/^Go to a book/, { after: 450, quiet: true }); note(tag, 'under the finger, card open:', await what(410, 240)); await tap(410, 240); s = await S(); check(!s.goto && s.title === 'John 3:16' && !s.open, tag + ' with a card open the card stays as it was', s);
  // text typed, the keyboard "up": a tap on the ruler's book name
  await r.press(/^Go to a book/, { after: 450, quiet: true }); await r.page.keyboard.type('Rom'); await sleep(300); await tap(24, 335); s = await S(); note(tag, 'typed Rom, tap on the name GEN under the shade:', s);
  note('errors', r.errors); await r.close();
}
await done();
