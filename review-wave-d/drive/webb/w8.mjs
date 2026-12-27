// a verse, then a passage that begins with it (and the other way): one stop or two, and what does Back say?
import { reader, check, note, done, sleep, fromHome, goTo, card, line, rows, openRow, rowAct, cardUp, goRows } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', seq = 'John 3:16;John 3:16-18;Romans 5:8;John 3:16'] = process.argv;
const r = await reader({ engine, build });
await fromHome(r);
const stops = async () => { const c = await card(r); if (!c.path) return 'no path'; await r.tapEl('.sw-pbar-path', { after: 700 }); const s = await r.page.evaluate(() => [...document.querySelectorAll('.sw-stops .sw-vr')].map((e) => { const n = e.querySelector('.sw-vr-note'); return e.querySelector('.sw-vr-ref').textContent.trim() + (n ? ' [' + n.textContent.trim() + ']' : ''); })); await r.press(/^Back/, { within: '.sw-pbar', soft: true, wait: 600, after: 500 }); return s; };
for (const q of seq.split(';')) { await goTo(r, q); await cardUp(r, 500); note(q.padEnd(16), '→', line(await card(r))); }
note('the path', await stops());
await r.press(/^Go to/, { within: '.sw-wbot', after: 500 }); await sleep(300); note('Go to, before a word is typed', (await goRows(r)).rows); await r.page.keyboard.press('Escape'); await sleep(500);
for (let i = 0; i < 7; i++) { const was = line(await card(r)); const on = await r.page.evaluate(() => { const s = document.querySelector('.sw-root'); return !!s && !!s.getClientRects().length && !s.closest('[inert]'); }); if (!on) { note('out of the web:', await r.page.title()); break; } await r.press('Back', { within: '.sw-topbar', after: 0 }); const t = Date.now(); while (Date.now() - t < 3500 && line(await card(r)) === was) await sleep(60); await sleep(700); note('Back', i + 1, '→', line(await card(r))); }
if (r.errors.length) note('errors', r.errors.slice(0, 3));
await done();
