// the web's very first opening with no signal, by a door: what is said, Back, and "Try again" once the signal is back: does it open at the door's place?
import { reader, check, note, done, sleep, card, line, cardUp, webUp } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', door = 'verse'] = process.argv;
const r = await reader({ engine, build });
await r.go('?p=bible:john:3:16', 1500); note(await r.page.title());
await r.ctx.setOffline(true);
const start = door === 'verse' ? { verse: { bookId: 'john', chapter: 3, verse: 16, verseEnd: 18 } } : { letterKey: 'two/the-wide-path' };
note('door opens', await r.page.evaluate((s) => window.__openScriptureWeb(s), start));
await r.page.waitForFunction(() => { const e = document.querySelector('.sw-root, .sw-error, [class*=sw-]'); return e && !document.querySelector('.sw-loading'); }, null, { timeout: 40000 }).catch(() => note('still loading after 40 s')); await sleep(1200);
note('said', await r.page.evaluate(() => { const m = [...document.querySelectorAll('.sw-error, .sw-load-error, .ui-empty, [class*=error], main, #root')].find((e) => e.getClientRects().length && e.innerText.trim()); return m ? m.innerText.trim().replace(/\s+/g, ' ').slice(0, 300) : ''; })); note('buttons', (await r.names()).slice(0, 10)); await r.shot('webb-o10-' + door);
await r.press(/^Try again/, { soft: true, wait: 1500, after: 2500 }); note('Try again without a signal:', (await r.names()).slice(0, 8));
await r.ctx.setOffline(false); await sleep(300);
const t = await r.press(/^Try again/, { soft: true, wait: 1500, after: 500 }); note('Try again with a signal', t); await webUp(r, 500).catch(() => note('no web')); await sleep(2500); note(line(await card(r))); await r.shot('webb-o10-again');
for (let i = 0; i < 3; i++) { await r.press(/^(Back|Go back)/, { soft: true, wait: 900, after: 1500 }); const c = await card(r); note('Back', i + 1, c.screen === 'web' ? line(c) : c.screen); if (c.screen !== 'web') break; }
if (r.errors.length) note('errors', r.errors.length, [...new Set(r.errors)].slice(0, 3));
await done();
