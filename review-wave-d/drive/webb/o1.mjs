// "Open in reader" from a passage's card, and Back to the web
import { reader, check, note, done, sleep, card, line, openWeb, webUp, cardUp, lit } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', which = 'a,b,c'] = process.argv;
const cases = {
  a: ['?p=bible:john:3:16&web=verses:3', 'John 3:16-18'], b: ['?p=bible:john:3:35&web=verses:4', 'John 3:35-4:2'], c: ['?p=bible:psalms:3:1&web=verses:2', 'Psalm 3:1-2'],
  d: ['?p=bible:matthew:1:22&web=verses:2', 'Matthew 1:22-23'], e: ['?p=bible:psalms:119:1&web=verses:176', 'Psalm 119'], f: ['?p=bible:malachi:4:5&web=verses:4', 'Malachi 4:5-Matthew 1:2'], g: ['?p=bible:genesis:1:31&web=verses:4', 'Genesis 1:31-2:3'],
};
for (const c of which.split(',')) {
  const [q, want] = cases[c];
  const r = await reader({ engine, build, h: 780 });
  await openWeb(r, q);
  const a = await card(r); note(c, a.title);
  const y = await r.page.evaluate(() => { const b = document.querySelector('.sw-panel-body'); b.scrollTop = 160; return b.scrollTop; }); await sleep(250);
  await r.page.evaluate(() => { document.querySelector('.sw-panel-body').scrollTop = 0; }); await sleep(150);
  const said = await r.press(/^Open in reader/, { within: '.sw-panel', after: 1500 });
  await sleep(900);
  const l = await lit(r); note('  ', said, '→', l.title, l.marked, l.pill); await r.shot('webb-o1-' + c);
  await r.press(/^Back/, { after: 600 }); await webUp(r, 300); await cardUp(r, 600);
  const b = await card(r); check(b.title === a.title && b.v === a.v, `${build} ${engine} ${want}: Back shows the same card`, line(b));
  if (r.errors.length) note('errors', r.errors);
  await r.close();
}
await done();
