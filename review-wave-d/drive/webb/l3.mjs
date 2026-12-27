// the heaviest address there can be, and its sharing back
import { reader, check, note, done, sleep, card, line, share, webUp, cardUp, rows } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', q = '?p=bible:genesis:1:1&web=verses:99999999999'] = process.argv;
const r = await reader({ engine, build });
const t = Date.now(); await r.page.goto('/index.html' + q, { waitUntil: 'load' }); await webUp(r, 0); await cardUp(r, 0); note('up in', Date.now() - t, 'ms', line(await card(r)));
note('rows drawn', (await rows(r)).length, '| words', await r.page.evaluate(() => (document.querySelector('.sw-verse-text') || { textContent: '' }).textContent.length), '| elements', await r.page.evaluate(() => document.querySelectorAll('*').length));
const t2 = Date.now(); await r.page.evaluate(() => new Promise((q) => requestAnimationFrame(() => requestAnimationFrame(q)))); note('two frames', Date.now() - t2, 'ms');
note('share', await share(r)); await r.shot('webb-l3');
note('errors', r.errors);
await done();
