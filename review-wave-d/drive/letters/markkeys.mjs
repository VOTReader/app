// Mark as read and Undo by keyboard and mouse: where does the focus go, what does a held or doubled key do
import { reader, check, note, done, sleep } from '../lib.mjs';
const [engine = 'chromium', build = 'd', path = '?p=letter:the-wide-path:1', key = 'v1:volume-two:the-wide-path'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 1280, h: 800, touch: false });
await r.go(path, 1800);
const S = () => r.page.evaluate((key) => ({ read: (StateStore.get().readItems || {})[key] || 0, focus: (() => { const a = document.activeElement; return a === document.body ? 'body' : (a.getAttribute('aria-label') || a.textContent || a.tagName).trim().slice(0, 40); })(), row: (document.querySelector('.pager-page.is-active .mark-read-row') || { textContent: '' }).textContent, title: document.title.slice(0, 30) }), key);
const foc = (css) => r.page.evaluate((css) => { const e = document.querySelector('.pager-page.is-active ' + css); e.scrollIntoView({ block: 'center', behavior: 'instant' }); e.focus(); }, css);
await foc('.mark-read-btn'); note('focus', await S());
await r.page.keyboard.press('Enter'); await sleep(900); note('Enter on Mark as read', await S());
await r.page.keyboard.press('Tab'); note('then Tab', await S()); await r.shot('letters-markkeys');
await foc('.mark-read-undo'); await r.page.keyboard.press('Enter'); await sleep(900); note('Enter on Undo', await S());
await r.page.keyboard.press('Tab'); note('then Tab', await S());
await foc('.mark-read-btn'); await r.page.keyboard.press('Space'); await sleep(100); await r.page.keyboard.press('Space'); await sleep(900); note('Space twice on Mark as read', await S(), 'top', await r.top());
await foc('.mark-read-undo'); await r.page.keyboard.press('Space'); await sleep(900); note('Space on Undo', await S());
const p = await r.page.evaluate(() => { const b = document.querySelector('.pager-page.is-active .mark-read-btn').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
await r.page.mouse.dblclick(p.x, p.y); await sleep(900); note('mouse double click on Mark as read', await S());
const u = await r.page.evaluate(() => { const b = document.querySelector('.pager-page.is-active .mark-read-undo'); if (!b) return null; const q = b.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; });
if (u) { await r.page.mouse.dblclick(u.x, u.y); await sleep(900); note('mouse double click on Undo', await S()); }
note('errors', r.errors.filter((e) => !/404|ResizeObserver/.test(e)));
await done();
