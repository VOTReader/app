import { reader, check, note, done, sleep, card, line, webUp, cardUp, leaveWeb, choose, toolbar } from './kit.mjs';
const [, , engine = 'chromium', build = 'd'] = process.argv;
const r = await reader({ engine, build, settings: { translation: 'orig' } });
await r.go('?p=bible:john:3:16', 2500);
for (const [dx, dy] of [[120, 12], [200, 45], [80, 80]]) {
  const at = await r.page.evaluate(([dx, dy]) => { const e = document.querySelector('.pager-page.is-active [data-hl-key="bible:john:3:16"]'); const b = e.getBoundingClientRect(); return { x: b.left + dx, y: b.top + dy, el: (document.elementFromPoint(b.left + dx, b.top + dy) || {}).outerHTML?.slice(0, 140) }; }, [dx, dy]);
  await r.page.touchscreen.tap(at.x, at.y); await sleep(1500);
  note(at, (await r.names()).slice(-9));
}
await r.shot('webb-d12');
note('chosen', await choose(r, 'bible:john:3:16', 0, 20)); note((await toolbar(r) || []).slice(-9));
const p = await r.press(/^Related verses/, { after: 900, soft: true, wait: 1500 }); note(p, (await r.names()).slice(-3)); await r.shot('webb-d12-b');
if (p) { await r.press(/See it in the Scripture Web/, { after: 300 }); await webUp(r, 200); await cardUp(r, 500); note(line(await card(r))); note(await leaveWeb(r), (await r.where()).title); }
await done();
