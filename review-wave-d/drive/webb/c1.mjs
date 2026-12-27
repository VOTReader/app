// 71: on a passage's card, what each letter says it cites; by Go to, by a link, by a prophecy, after Back
import { reader, check, note, done, sleep, openWeb, goTo, card, line, rows, openRow, rowAct, cardUp } from './kit.mjs';
const [, , engine = 'chromium', build = 'd'] = process.argv;
const r = await reader({ engine, build });
const cited = async () => { const o = await r.page.evaluate(() => { const b = document.querySelector('.sw-sec-cited .sw-sec-toggle'); return b ? [b.textContent.trim().replace(/\s+/g, ' '), b.getAttribute('aria-expanded')] : null; }); if (!o) return 'none'; if (o[1] !== 'true') await r.tapEl('.sw-sec-cited .sw-sec-toggle', { after: 500 }); await r.press(/^(More|Show)/, { within: '.sw-sec-cited', soft: true, wait: 400, after: 400 }); return [o[0], ...(await r.page.evaluate(() => [...document.querySelectorAll('.sw-cite-source')].map((e) => e.textContent.trim().replace(/\s+/g, ' '))))]; };
await openWeb(r, '?p=bible:john:3:16&web=verses:3', { ms: 600 }); note('by a link', (await card(r)).title, await cited());
await goTo(r, 'John 3:16'); await cardUp(r, 400); note('John 3:16', await cited());
await goTo(r, 'Isaiah 53:4-6'); await cardUp(r, 400); note((await card(r)).title, await cited());
await goTo(r, 'Isaiah 7:14'); await cardUp(r, 400); { const all = await rows(r); await openRow(r, all.findIndex((x) => /^Matthew 1:22.*prophecy/.test(x))); await rowAct(r); } note((await card(r)).title, await cited());
await goTo(r, 'Romans 5:8'); await cardUp(r, 400); await r.press('Back', { within: '.sw-topbar', after: 1500 }); note('after Back', (await card(r)).title, await cited());
await goTo(r, 'Isaiah 53'); await cardUp(r, 400); note('a chapter:', (await card(r)).title, await cited());
if (r.errors.length) note('errors', r.errors.slice(0, 3));
await done();
