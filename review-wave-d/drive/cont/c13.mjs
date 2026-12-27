import { reader, note, done, sleep } from '../lib.mjs';
const [engine] = process.argv.slice(2);
const r = await reader({ engine, w: 390, h: 780 });
await r.go('?p=letter:the-wide-path:1', 1500);
await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || document.querySelector('.screen-scroll'); c.scrollTop = c.scrollHeight; }); await sleep(700);
note(r.name, JSON.stringify(await r.page.evaluate(() => [...document.querySelectorAll('.mark-read-btn')].map((b) => { const q = b.getBoundingClientRect(); return { x: Math.round(q.left), y: Math.round(q.top), inert: !!b.closest('[inert]'), page: b.closest('.pager-page') && b.closest('.pager-page').className, title: (b.closest('.screen-scroll').querySelector('h1,.letter-title') || {}).textContent }; }))));
const got = await r.page.evaluate(() => { const hits = [...document.querySelectorAll('button')].filter((b) => /^Mark as read/.test(b.textContent.trim()) && b.getBoundingClientRect().width > 0 && !b.closest('[inert]')); const b = hits[0]; const c = b.closest('.screen-scroll'); const s0 = c.scrollTop; b.scrollIntoView({ block: 'nearest', behavior: 'instant' }); const s1 = c.scrollTop; b.scrollIntoView({ block: 'center', behavior: 'instant' }); return { hits: hits.length, s0, s1, s2: c.scrollTop }; });
note(got); await sleep(400); note('later', await r.top());
await done();
