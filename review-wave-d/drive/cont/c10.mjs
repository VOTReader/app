// What "Mark as read" does right after opening a letter by its address, step by step.
import { reader, check, note, done, sleep } from '../lib.mjs';
const [engine, wait = '700', build = 'd'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780, settings: { showReadingDot: true } });
const look = () => r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || document.querySelector('.screen-scroll'); const e = c.querySelector('.reading-end'); const hist = typeof HistoryStore !== 'undefined' ? HistoryStore.list().slice(0, 3).map((v) => ({ t: v.letterTitle || v.bookTitle, done: v.done, aside: v.aside })) : null; const read = typeof ReadItemsStore !== 'undefined' && ReadItemsStore.getAll ? Object.keys(ReadItemsStore.getAll() || {}).slice(0, 4) : (typeof StateStore !== 'undefined' ? Object.keys((StateStore.get() || {}).readItems || {}).slice(0, 4) : null); return { end: e ? e.innerText.replace(/\n/g, ' | ').slice(0, 160) : null, hist, read, toast: [...document.querySelectorAll('[role=status],.toast,.app-toast')].map((t) => t.textContent.trim()).filter(Boolean).slice(0, 3) }; });
await r.go('?p=letter:the-wide-path:1', 1500);
await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || document.querySelector('.screen-scroll'); c.scrollTop = c.scrollHeight; });
await sleep(+wait);
note(r.name, 'at the end', JSON.stringify(await look()));
note('pressed', await r.press(/^Mark as read/, { soft: true, after: 300 }));
note('after 300 ms', JSON.stringify(await look()));
await sleep(1200); note('after 1500 ms', JSON.stringify(await look()));
await r.press('Home', { after: 700 });
note('home', JSON.stringify(await look()), await r.page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /^Continue reading/.test(x.textContent.trim()) && x.getClientRects().length); return b && b.textContent.trim(); }));
await done();
