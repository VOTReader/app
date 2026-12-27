// no signal after the first opening: another version chosen in the reader, then the web again; and the web first opened with that version already chosen
import { reader, check, note, done, sleep, fromHome, goTo, card, line, rows, openRow, rowAct, cardUp, webUp, share } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', tr = 'kjv', way = 'chosen'] = process.argv;
const r = await reader({ engine, build, settings: way === 'chosen' ? { translation: tr, shareScripture: 'translation' } : { shareScripture: 'translation' } });
const told = () => r.page.evaluate(() => [...document.querySelectorAll('.vot-toast, [id^="vot-toast"], [role=status], [role=alert]')].filter((e) => e.getClientRects().length && e.textContent.trim()).map((e) => e.textContent.trim().slice(0, 140)));
const words = () => r.page.evaluate(() => (document.querySelector('.sw-panel .sw-verse-text') || { textContent: '' }).textContent.slice(0, 110));
if (way === 'chosen') {
  // the file for the chosen version never came: no signal from before it was wanted
  await r.page.route('**/bible-' + tr + '*', (x) => x.abort());
  await fromHome(r); await r.ctx.setOffline(true);
} else { await fromHome(r); await r.ctx.setOffline(true); }
await goTo(r, 'John 3:16-18'); await cardUp(r, 900); note(line(await card(r)), '|', await words(), '| said:', await told()); await r.shot('webb-o3-web');
await r.press(/^Open in reader/, { within: '.sw-panel', after: 2200 }); note('reader', (await r.where()).title, '| said:', await told(), '|', await r.page.evaluate(() => (document.querySelector('.pager-page.is-active') || document.body).innerText.replace(/\s+/g, ' ').slice(0, 300))); await r.shot('webb-o3-reader');
note('names', (await r.names()).slice(0, 40));
if (r.errors.length) note('errors', [...new Set(r.errors)].slice(0, 3));
await done();
