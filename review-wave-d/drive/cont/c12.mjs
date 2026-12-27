// Chrome: why a finger on "Mark as read" right after a jump to the page's foot does nothing.
import { reader, note, done, sleep } from '../lib.mjs';
const [engine, build = 'd', how = 'jump'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 });
await r.go('?p=letter:the-wide-path:1', 1500);
await r.page.evaluate(() => { window.__ev = []; for (const t of ['touchstart', 'touchend', 'pointerdown', 'pointerup', 'pointercancel', 'click', 'mousedown']) document.addEventListener(t, (e) => window.__ev.push([Math.round(performance.now()), t, String(e.target.className && e.target.className.baseVal === undefined ? e.target.className : 'svg').slice(0, 24), Math.round((e.clientY ?? (e.changedTouches && e.changedTouches[0].clientY)) || 0), e.defaultPrevented]), true); });
if (how === 'jump') { await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || document.querySelector('.screen-scroll'); c.scrollTop = c.scrollHeight; }); await sleep(700); }
const at = await r.page.evaluate(() => { const b = [...document.querySelectorAll('.mark-read-btn')].find((x) => x.getClientRects().length && !x.closest('[inert]')); b.scrollIntoView({ block: 'nearest', behavior: 'instant' }); const q = b.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2, n: document.querySelectorAll('.mark-read-btn').length, st: b.closest('.screen-scroll').scrollTop }; });
note(at);
await r.shot('mark-near-' + how);
const now = await r.page.evaluate(() => { const b = [...document.querySelectorAll('.mark-read-btn')].find((x) => x.getClientRects().length && !x.closest('[inert]')); const q = b.getBoundingClientRect(); const e = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return { y: q.top + q.height / 2, st: b.closest('.screen-scroll').scrollTop, hit: e && (e.className.baseVal ?? e.className), stack: document.elementsFromPoint(q.left + q.width / 2, q.top + q.height / 2).slice(0, 5).map((x) => String(x.className.baseVal ?? x.className).slice(0, 30)) }; });
note('a moment later', now);
await r.page.touchscreen.tap(at.x, now.y); await sleep(900);
note(JSON.stringify(await r.page.evaluate(() => window.__ev)));
note(await r.page.evaluate(() => { const e = [...document.querySelectorAll('.mark-read-row')].find((x) => x.getClientRects().length && !x.closest('[inert]')); return e && e.innerText.replace(/\n/g, ' | '); }), await r.top());
await done();
