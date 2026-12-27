/* the Go to box closed by a press outside: on a line, a button, the card, Escape; finger and mouse, both engines */
import { reader, check, note, done, sleep, openWeb, goReal, state, slid, cam, toGlass } from './w.mjs';
const runs = process.argv.slice(2).map((x) => x.split(':'));
for (const [engine, build, w, h] of runs) {
  const r = await reader({ engine, build, w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true } }); const tag = engine + ' ' + build + ' ' + w + 'x' + h;
  const tap = async (x, y, ms = 700) => { const p = await toGlass(r, x, y); if (+w < 1000) await r.page.touchscreen.tap(p.x, p.y); else await r.page.mouse.click(p.x, p.y); await sleep(ms); };
  const S = async () => { const s = await state(r); return { goto: s.goto, title: s.title, open: s.open, sheet: s.sheet, list: s.list, focus: s.focus }; };
  const box = async () => { await r.press(/^Go to a book/, { after: 450, quiet: true }); };
  await openWeb(r);
  // a place where a tap does open a thread, with no box
  const L = +w < 1000 ? [250, 230] : [500, 450];
  await tap(...L); let s = await S(); note(tag, 'a tap there, no box, opens:', s.title); 
  await r.page.keyboard.press('Escape'); await sleep(700); if ((await S()).title) { await r.press(/^Close$/, { within: '.sw-panel', after: 700, quiet: true }); } await slid(r);
  await box(); await r.shot('weba-goto-open'); const c0 = await cam(r); await tap(...L); s = await S(); const c1 = await cam(r);
  check(!s.goto && !s.title, tag + ' a tap on a line closes the box and opens nothing', s); check(c0.x === c1.x && c0.ppv === c1.ppv, tag + ' and the web did not move');
  await sleep(400); await tap(...L); s = await S(); check(!!s.title, tag + ' the next tap there works again', s.title);
  // with a card open: a tap on the card's words, on a row, on Close
  await r.press(/^Close$/, { within: '.sw-panel', after: 700, quiet: true, soft: true, wait: 800 }); await slid(r);
  await goReal(r, 'John 3:16');
  await box(); await r.shot('weba-goto-card'); await r.tapEl('.sw-panel .sw-verse-text', { nth: 0, after: 600 }); note(tag, 'box open over John 3:16, tap on its words:', await S());
  await box(); await r.tapEl('.sw-panel .sw-vr-head', { nth: 0, after: 700 }); note(tag, 'box open, tap on its first row:', await S());
  await box(); await r.press(/^List$/, { after: 700, quiet: true }); note(tag, 'box open, tap on List:', await S()); await slid(r);
  await box(); await r.press(/^Filters/, { after: 700, quiet: true }); note(tag, 'box open, tap on Filters:', await S());
  await r.press(/^Close the filters/, { after: 600, quiet: true, soft: true, wait: 800 }); await slid(r);
  await box(); await r.press(/^Zoom in/, { after: 700, quiet: true }); note(tag, 'box open, tap on +:', await S(), (await cam(r)).ppv / c1.ppv);
  await box(); await r.press(/^Back$/, { after: 700, quiet: true }); note(tag, 'box open, tap on Back:', await S());
  await box(); await r.press(/^Go to a book/, { after: 700, quiet: true, soft: true, wait: 600 }); note(tag, 'box open, its own button:', await S());
  if (!(await S()).goto) await box(); await r.page.keyboard.press('Escape'); await sleep(600); note(tag, 'Escape:', await S());
  note('errors', r.errors);
  await r.close();
}
await done();
