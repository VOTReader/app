// A letter read to its end, then "Scriptures it quotes" → the web → Back: at the same row, still read, Undo still there; what Continue offers then.
import { reader, check, note, done, sleep } from '../lib.mjs';
const [engine, build] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780, settings: { showReadingDot: true } });
const title = async () => (await r.where()).title.replace(/ — VOTReader$/, '');
const end = () => r.page.evaluate(() => { const e = document.querySelector('.pager-page.is-active .reading-end, .pager-page.is-active .mark-read, .pager-page.is-active [class*=reading-end]'); const b = [...document.querySelectorAll('.pager-page.is-active button')].filter((x) => /read|Undo/i.test(x.textContent) && x.getClientRects().length).map((x) => x.textContent.trim().slice(0, 40)); return { end: e && e.innerText.replace(/\s+/g, ' ').slice(0, 90), b }; });
await r.go('', 500); await r.press(/^Prophetic Letters/, { after: 700 }); await r.press(/^Volume Two/, { after: 700 }); await r.press(/The Wide Path/, { after: 1300 });
const H = await r.page.evaluate(() => { const c = [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length); return c.scrollHeight - c.clientHeight; });
for (let y = 0; y < H; y += 500) { await r.scroll(y); await sleep(160); }
await r.scroll(H); await sleep(600);
note('at its end', await end());
await r.press(/^Mark as read/, { soft: true, wait: 800, after: 700 }); note('marked', await end());
const at0 = await r.top();
const web = await r.press(/Scriptures it quotes/, { soft: true, after: 3500 }); const t1 = await r.top();
note('door', web, await title());
await r.press(/^Back/, { after: 1500 }); const t2 = await r.top();
note('back', await title(), 'line', at0, '→', t2, await end());
check(Math.abs(t2 - at0) <= 60, `${r.name}: Back from the web stands at the row it was opened from`, { at0, t2 });
await r.shot('j6-back');
await r.press(/^Back/, { after: 900 }); note('at', await title(), (await r.names()).filter((n) => /Continue|Wide Path|Seventh/.test(n)));
await done();
