// web → "Open in reader" → read on → a selection's door into the web → Back: the line he left?
import { reader, check, note, done, sleep, card, line, toolbar, webUp, cardUp, leaveWeb, topOf, pickHere, fromHome, goTo } from './kit.mjs';
const [, , engine = 'chromium', build = 'd'] = process.argv;
const r = await reader({ engine, build });
await r.go('', 1000); await r.press('Search', { after: 900 }); await r.page.waitForSelector('input', { timeout: 8000 }); await r.page.fill('input', 'John 3:16'); await sleep(2500);
await r.press(/^Open John 3/, { after: 2200 }); note(await r.page.title(), 'top', await r.top(), '3:16 stands at', await topOf(r, 'bible:john:3:16'));
for (let i = 0; i < 12 && (await topOf(r, 'bible:john:3:30')) > 420; i++) { await r.scroll((await r.top()) + 400); await sleep(250); }
await sleep(1600);
const a = await topOf(r, 'bible:john:3:30'), ta = await r.top(); await r.shot('webb-w16-a');
note('chosen', await pickHere(r, 'bible:john:3:30')); const tb = await toolbar(r); note('sheet', tb && tb.slice(0, 8)); await sleep(400);
await r.press(/^Related verses/, { soft: true, wait: 1500, after: 900 }); await r.press(/^See it in the Scripture Web/, { after: 300 }); await webUp(r, 200); await cardUp(r, 500);
note(line(await card(r)));
note('left the web after', await leaveWeb(r), 'Backs →', await r.page.title(), '| John 3:30 stands at', await topOf(r, 'bible:john:3:30'), 'was', a, '| scroll', ta, '→', await r.top()); await r.shot('webb-w16-b');
check(Math.abs((await topOf(r, 'bible:john:3:30')) - a) < 60, build + ' ' + engine + ' the line he left', '');
for (let i = 0; i < 3; i++) { const p = await r.press(/^Back/, { soft: true, wait: 800, after: 1500 }); note('Back', p, '→', await r.page.title(), line(await card(r))); if ((await r.page.title()) === 'VOTReader') break; }
if (r.errors.length) note('errors', r.errors.slice(0, 3));
await done();
