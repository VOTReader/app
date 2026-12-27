// Section Four, all cards folded, Find "Bethlehem": why is its first place not on show?
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd', swipe = ''] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 });
const p = r.page;
const cards = () => p.evaluate(() => document.title.slice(0, 16) + ' ' + [...document.querySelectorAll('.pager-page.is-active .prophecy-card-header')].map((e) => e.getAttribute('aria-expanded') === 'true' ? 'O' : '-').join('') + ' body ' + [...document.querySelectorAll('.pager-page.is-active .prophecy-card-body')].map((e) => e.classList.contains('collapsed') ? '-' : 'O').join(''));
const at = () => p.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const out = { top: Math.round(c.scrollTop), count: document.querySelector('.find-pill-count')?.textContent }; for (const [n, h] of CSS.highlights) if (/current/i.test(n)) for (const g of h) { const b = g.getBoundingClientRect(); out.box = [Math.round(b.top), Math.round(b.height)]; const ch = []; for (let e = g.startContainer.parentElement; e && !e.matches('.screen-scroll'); e = e.parentElement) ch.push(e.tagName + '.' + e.className); out.in = ch.slice(0, 7); } return out; });
const find = async (q) => { await r.press(/^More/, { after: 500 }); await r.press(/^Find in this/, { after: 700 }); await p.locator('.find-pill-input').fill(q); };
if (swipe) { await r.go('?p=letter:more-than-a-man-ch3:0', 1500); await r.drag(340, 300, 40, 305, { ms: 180 }); await sleep(1500); }
else await r.go('?p=letter:more-than-a-man-ch4:0', 1500);
await r.press(/^Collapse all/, { after: 600 }); note('collapsed', await cards());
await p.evaluate(() => { window.__log = []; const t0 = performance.now(); const page = document.querySelector('.pager-page.is-active'); new MutationObserver((ms) => { for (const m of ms) if (m.target.matches('.prophecy-card-body')) window.__log.push(Math.round(performance.now() - t0) + ' ' + [...page.querySelectorAll('.prophecy-card-body')].indexOf(m.target) + ' ' + m.target.className); }).observe(page, { subtree: true, attributes: true, attributeFilter: ['class'] }); page.addEventListener('click', (e) => { window.__log.push(Math.round(performance.now() - t0) + ' click ' + e.target.className + ' trusted ' + e.isTrusted); }, true); });
await find('Bethlehem'); await sleep(200); note('200 ms', await at(), await cards()); await sleep(1200); note('later', await at(), await cards());
note(await p.evaluate(() => window.__log));
await r.press(/^Next place/, { soft: true, after: 700 }); note('next', await at(), await cards());
await r.press(/^Previous place/, { soft: true, after: 700 }); note('previous', await at(), await cards());
await r.shot('studies-21');
await done();
