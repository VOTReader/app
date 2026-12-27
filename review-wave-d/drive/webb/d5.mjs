// the way back into the chapter: opened by the contents or by a link; the other screen the web, or Search
import { reader, check, note, done, sleep, card, line, toolbar, webUp, cardUp, leaveWeb, topOf, pickHere } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', how = 'home', other = 'web'] = process.argv;
const r = await reader({ engine, build });
if (how === 'link') await r.go('?p=bible:john:3:16', 1300);
else {
  await r.go('', 1500);
  await r.press(/The Bible/, { after: 900 }); await r.press(/^New Testament/, { soft: true, wait: 1200, after: 700 }); await r.press(/^John\b/, { after: 900 }); await r.press(/^Chapter 3Nico/, { after: 1500 });
}
note(await r.where());
for (let i = 0; i < 3; i++) { await r.page.evaluate(() => 0); if (engine === 'chromium') await r.drag(200, 600, 200, 250, { ms: 260, hold: 120 }); else await r.scroll((await r.top()) + 400); await sleep(500); }
await sleep(1500);
const at = async () => r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active') || document; for (const e of c.querySelectorAll('[data-hl-key]')) { const b = e.getBoundingClientRect(); if (b.bottom > 125 && b.height) return e.getAttribute('data-hl-key') + ' @' + Math.round(b.top); } });
const a = await at(), ta = await r.top(); await r.shot('webb-d5-a');
if (other === 'search') { await r.press('Search', { after: 1200 }); note((await r.names()).slice(0, 5)); await r.press(/^(Back|Close|Cancel)/, { after: 1200 }); }
else if (other === 'settings') { await r.press('More', { after: 700 }); note((await r.names()).slice(-16)); await r.press(/^(All s|S)ettings/, { after: 1200 }); note(await r.where()); await r.press(/^Back/, { after: 1200 }); }
else {
  note('chosen', await pickHere(r, 'bible:john:3:22')); await toolbar(r); await sleep(500);
  if (other === 'webslow') await sleep(2500);
  await r.press(/^Related verses/, { after: 900 }); await r.press(/See it in the Scripture Web/, { after: 300 }); await webUp(r, 200); await cardUp(r, 400);
  note(line(await card(r))); note('left after', await leaveWeb(r));
}
await sleep(900);
note(build, engine, how, other, 'before', a, ta, '| after', await at(), await r.top()); await r.shot('webb-d5-b');
await done();
