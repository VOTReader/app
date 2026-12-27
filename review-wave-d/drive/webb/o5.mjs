// the study notes on in this tab, then the web's "Open in reader" for a passage of Matthew, and back
import { reader, check, note, done, sleep, goTo, card, line, cardUp, webUp, lit } from './kit.mjs';
const [, , engine = 'chromium', build = 'd'] = process.argv;
const r = await reader({ engine, build });
await r.go('?p=bible:matthew:5:3', 1500);
await r.press('Read with study notes', { after: 1500 }); note(await r.page.title(), await r.page.evaluate(() => [...document.querySelectorAll('.pager-page.is-active [data-hl-key], [data-hl-key]')].slice(0, 2).map((e) => e.getAttribute('data-hl-key')))); await r.shot('webb-o5-study');
await r.press('Home', { after: 900 }); await r.press(/^(The )?Scripture Web/, { after: 100, wait: 15000 }); await webUp(r, 300);
for (const q of ['Matthew 5:3-5', 'Matthew 28:19-20']) {
  await goTo(r, q); await cardUp(r, 400); note(line(await card(r)));
  await r.press(/^Open in reader/, { within: '.sw-panel', after: 2200 }); const l = await lit(r); note('reader', l.title, l.marked, l.pill.slice(0, 2)); await r.shot('webb-o5-reader');
  await r.press(/^Back to The Scripture Web/, { after: 900 }); await webUp(r, 200); await cardUp(r, 500); note('back', line(await card(r)));
}
if (r.errors.length) note('errors', r.errors.slice(0, 3));
await done();
