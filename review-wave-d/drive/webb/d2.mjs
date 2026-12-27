// from a selection to the web and back: one verse, several, over two chapters' ends, the Matthew edition, Hebrew
import { reader, check, note, done, sleep, card, line, choose, toolbar, keysOn, webUp, cardUp } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', which = 'a,b,c,d'] = process.argv;
const cases = {
  a: ['?p=bible:john:3:16', 'bible:john:3:16', '', 'John 3:16'],
  b: ['?p=bible:john:3:16', 'bible:john:3:16', 'bible:john:3:18', 'John 3:16-18'],
  c: ['?p=bible:john:3:16', 'bible:john:3:14', 'bible:john:3:21', 'John 3:14-21'],
  d: ['?p=study:matthew-5:b1', 'study:matthew-5:3', 'study:matthew-5:5', 'Matthew 5:3-5'],
  e: ['?p=bible:matthew-plain:5:3', 'bible:matthew-plain:5:3', 'bible:matthew-plain:5:5', 'Matthew 5:3-5'],
  f: ['?p=bible:psalms:3:1', 'bible:psalms:3:1', 'bible:psalms:3:2', 'Psalm 3:1-2'],
};
for (const c of which.split(',')) {
  const [q, k1, k2, want] = cases[c];
  const r = await reader({ engine, build });
  await r.go(q, 1300);
  const said = await choose(r, k1, 0, 0, k2 || undefined); await toolbar(r); await sleep(400);
  const y0 = await r.top();
  await r.press(/^Related verses/, { after: 900 });
  const sheet = await r.names(); const door = sheet.filter((x) => /Scripture Web/.test(x));
  await r.shot('webb-d2-sheet-' + c);
  if (!door.length) { note(c, want, 'NO DOOR; the sheet has', sheet.slice(-14)); await r.close(); continue; }
  await r.press(/Scripture Web/, { after: 300 }); await webUp(r, 200); await cardUp(r, 500);
  const w = await card(r); check(w.title === want, `${build} ${engine} ${c}: the web opens on ${want}`, w.title);
  await r.press('Back', { within: '.sw-topbar', after: 1000 });
  let b = await card(r); let n = 1;
  while (b.screen === 'web' && n < 4) { await r.press('Back', { within: '.sw-topbar', after: 1000 }); b = await card(r); n++; }
  await sleep(500);
  note('  back after', n, 'presses:', await r.page.evaluate(() => document.title), 'page at', await r.top(), 'was', y0, 'on show:', (await r.names()).slice(-8));
  await r.shot('webb-d2-back-' + c);
  if (r.errors.length) note('errors', r.errors);
  await r.close();
}
await done();
