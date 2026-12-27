// The Continue button: switched on by hand, on which pages, where it leads, at which line, and Back.
import { reader, check, note, done, sleep } from '../lib.mjs';
const [engine, build, W = '390', H = '780', scale = '1', theme = 'dark'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +W, h: +H, scale: +scale, theme });
const btn = () => r.page.evaluate(() => { const b = [...document.querySelectorAll('.reading-dot-nav')].filter((x) => x.getClientRects().length && !x.closest('[inert]') && getComputedStyle(x).visibility !== 'hidden'); return b.map((x) => { const q = x.getBoundingClientRect(); const nav = x.closest('.top-nav'); const n = nav.getBoundingClientRect(); const others = [...nav.querySelectorAll('button,a')].filter((o) => o !== x && o.getClientRects().length).map((o) => [o.getAttribute('aria-label') || o.textContent.trim().slice(0, 20), Math.round(o.getBoundingClientRect().left), Math.round(o.getBoundingClientRect().right)]); return { name: x.getAttribute('aria-label'), box: [q.left, q.top, q.width, q.height].map(Math.round), nav: [n.left, n.width, nav.scrollWidth].map(Math.round), others }; }); });
const line = () => r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length); const b = c.getBoundingClientRect(); for (let y = b.top + 200; y < b.bottom; y += 12) { const e = document.elementFromPoint(b.left + b.width / 2, y); const p = e && e.closest('[data-hl-key]'); if (p) return p.getAttribute('data-hl-key'); } return null; });
await r.go('', 700);
note(r.name, 'home, off:', await btn());
// switched on in Settings
await r.press('Quick settings'); await r.press(/^Settings$/); await sleep(500);
const got = await r.press(/^ReadingNKJV/, { soft: true }); note('settings row', got);
await sleep(500);
const sw = await r.page.evaluate(() => { const row = [...document.querySelectorAll('*')].filter((e) => e.children.length < 6 && /^Continue button/.test((e.textContent || '').trim()) && e.getClientRects().length).pop(); if (!row) return null; row.scrollIntoView({ block: 'center' }); const s = row.closest('label,.ui-row,.settings-row,button') || row; const q = s.getBoundingClientRect(); return { t: s.textContent.trim().slice(0, 60), tag: s.tagName, x: q.right - 30, y: q.top + q.height / 2 }; });
note('switch', sw);
if (sw) { await sleep(300); await (r.page.touchscreen.tap(sw.x, sw.y)); await sleep(400); await r.shot('cont-setting'); }
await r.press(/^Read$/); await sleep(700);
note('home, on, nothing read:', await btn());
// read a letter: scroll a way into it
await r.go('?p=letter:the-wide-path:1', 1800);
await r.scroll(1400); await sleep(1500);
const at1 = await line(), top1 = await r.top();
note('letter', at1, top1);
await r.press('Home'); await sleep(900);
const h = await btn(); note('home after a letter', h); await r.shot('cont-home');
const homeSays = await r.page.evaluate(() => { const e = [...document.querySelectorAll('button,a')].find((b) => /Continue/.test(b.textContent) && !b.closest('.top-nav') && b.getClientRects().length); return e ? e.textContent.trim().slice(0, 80) : null; });
note('Home card says', homeSays);
check(h.length === 1, 'button on Home');
await r.press(/^Continue reading/, { within: '.top-nav' }); await sleep(1800);
note('pressed →', await r.where(), await line(), await r.top());
check((await line()) === at1, 'the line he left', [at1, await line(), top1, await r.top()]);
await r.press(/^Back/); await sleep(700);
note('Back →', (await r.where()).title, (await r.names()).slice(0, 6));
note('errors', [...new Set(r.errors)]);
await done();
