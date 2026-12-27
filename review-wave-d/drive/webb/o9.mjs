// "Open in reader" for a passage with Hebrew and Greek, restored names, or another version chosen
import { reader, check, note, done, sleep, card, line, cardUp, webUp, fromHome, goTo, lit } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', trs = 'orig,rnkjv', q = 'Isaiah 53:4-6'] = process.argv;
for (const tr of trs.split(',')) {
  const r = await reader({ engine, build, settings: { translation: tr } });
  await fromHome(r); await goTo(r, q); await cardUp(r, 900); note(tr, line(await card(r)), '|', await r.page.evaluate(() => (document.querySelector('.sw-panel .sw-verse-text') || { textContent: '' }).textContent.slice(0, 90)));
  await r.press(/^Open in reader/, { within: '.sw-panel', after: 2500 }); const l = await lit(r); note(tr, 'reader', l.title, l.marked); await r.shot('webb-o9-' + tr);
  await r.press(/^Back to The Scripture Web/, { after: 900 }); await webUp(r, 200); await cardUp(r, 500); note(tr, 'back', line(await card(r)));
  if (r.errors.length) note('errors', r.errors.slice(0, 3));
  await r.close();
}
await done();
