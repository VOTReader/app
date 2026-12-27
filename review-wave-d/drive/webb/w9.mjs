// My Web and back in the middle of a walk: what do Back and Forward give then?
import { reader, check, note, done, sleep, fromHome, goTo, card, line, rows, openRow, rowAct, cardUp } from './kit.mjs';
const [, , engine = 'chromium', build = 'd'] = process.argv;
const r = await reader({ engine, build });
await fromHome(r);
const say = (c) => c.title || (c.screen === 'web' ? '(web, no card)' : '(page) ' + c.screen);
for (const q of ['John 3:16', 'Romans 5:8', 'Isaiah 53:5']) { await goTo(r, q); await cardUp(r, 400); }
note('walked to', line(await card(r)));
await r.press('My Web', { within: '.sw-topbar', after: 1300 }); note('My Web', line(await card(r)));
await r.press('Scripture Web', { within: '.sw-topbar', after: 1300 }); note('Scripture Web', line(await card(r)));
await r.shot('webb-w9-again');
const pill = await r.page.evaluate(() => [...document.querySelectorAll('.sw-root button')].filter((e) => e.getClientRects().length).map((e) => (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 40)));
note('buttons', pill);
for (let i = 0; i < 6; i++) { const was = line(await card(r)); const on = await r.page.evaluate(() => { const s = document.querySelector('.sw-root'); return !!s && !!s.getClientRects().length && !s.closest('[inert]'); }); if (!on) { note('out:', await r.page.title()); break; } await r.press('Back', { within: '.sw-topbar', after: 0 }); const t = Date.now(); while (Date.now() - t < 3500 && line(await card(r)) === was) await sleep(60); await sleep(700); note('Back', i + 1, '→', say(await card(r)), '|', line(await card(r))); }
if (r.errors.length) note('errors', r.errors.slice(0, 3));
await done();
