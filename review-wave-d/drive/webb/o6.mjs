// where a passage of Matthew stands when the web opens it in the reader: over time, first visit of the chapter and after
import { reader, check, note, done, sleep, goTo, card, line, cardUp, webUp, lit, fromHome } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', from = 'home', q = 'Matthew 5:3-5'] = process.argv;
const r = await reader({ engine, build });
if (from === 'home') await fromHome(r);
else { await r.go('?p=bible:matthew:5:3', 1500); if (from === 'study') await r.press('Read with study notes', { after: 1500 }); await r.press('Home', { after: 900 }); await r.press(/^(The )?Scripture Web/, { after: 100, wait: 15000 }); await webUp(r, 300); }
await goTo(r, q); await cardUp(r, 400);
for (let turn = 1; turn <= 2; turn++) {
  await r.press(/^Open in reader/, { within: '.sw-panel', after: 0 }); const t = Date.now(); let was = '';
  while (Date.now() - t < 6000) { const l = await lit(r).catch(() => null); const k = l ? JSON.stringify([l.title.slice(0, 12), l.marked]) : ''; if (k !== was) { note(from, build, 'turn', turn, Date.now() - t, 'ms', k, 'scroll', await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); return c ? [Math.round(c.scrollTop), c.scrollHeight - c.clientHeight] : null; })); was = k; } await sleep(120); }
  if (turn === 1) await r.shot('webb-o6-' + from);
  await r.press(/^Back to The Scripture Web/, { after: 900 }); await webUp(r, 200); await cardUp(r, 500);
}
if (r.errors.length) note('errors', r.errors.slice(0, 3));
await done();
