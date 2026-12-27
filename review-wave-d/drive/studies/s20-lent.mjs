// the lent card: the chapter turned, "Collapse all" and a card tapped by hand while Find stands on it; Find again on the next chapter
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 });
const p = r.page;
const cards = () => p.evaluate(() => document.title.slice(0, 16) + ' ' + [...document.querySelectorAll('.pager-page.is-active .prophecy-card-header')].map((e) => e.getAttribute('aria-expanded') === 'true' ? 'O' : '-').join('') + ' shown ' + [...document.querySelectorAll('.pager-page.is-active .prophecy-card-body')].filter((e) => e.getClientRects().length).length);
const at = () => p.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); let box = null, words = ''; if (window.CSS && CSS.highlights) for (const [n, h] of CSS.highlights) if (/current/i.test(n)) for (const g of h) { const b = g.getBoundingClientRect(); box = [Math.round(b.top), Math.round(b.height)]; words = g.toString().slice(0, 40); } return { top: Math.round(c.scrollTop), box, words, count: document.querySelector('.find-pill-count')?.textContent }; });
const find = async (q) => { await r.press(/^More/, { after: 500 }); await r.press(/^Find in this/, { after: 700 }); await p.locator('.find-pill-input').fill(q); await sleep(900); };
await r.go('?p=letter:more-than-a-man-ch3:0', 1500);
await r.press(/^Collapse all/, { after: 700 }); note('collapsed', await cards());
await find('Shiloh'); note('Shiloh', await at(), await cards());
await r.press(/^Next place/, { soft: true, after: 700 }); note('next', await at(), await cards());
// the reader folds the lent card by hand, then steps
await p.evaluate(() => [...document.querySelectorAll('.pager-page.is-active .prophecy-card-header')].find((e) => e.getAttribute('aria-expanded') === 'true').click()); await sleep(500);
note('folded by hand', await cards()); await r.press(/^Next place/, { soft: true, after: 700 }); note('next', await at(), await cards());
// Expand all while lent, then step: is a card he opened folded?
await p.evaluate(() => document.querySelector('.pager-page.is-active .prophecy-expand-btn').click()); await sleep(600); note('expand all', await cards());
await r.press(/^Next place/, { soft: true, after: 700 }); note('next after expand all', await at(), await cards());
await p.evaluate(() => document.querySelector('.pager-page.is-active .prophecy-expand-btn').click()); await sleep(600); note('collapse all', await cards());
await r.press(/^Next place/, { soft: true, after: 700 }); note('next after collapse all', await at(), await cards());
// the chapter is turned while the pill is open
await r.press(/^Done$/, { within: '.find-pill', after: 500 });
await find('Shiloh'); note('Shiloh again', await cards());
await r.drag(340, 300, 40, 305, { ms: 180 }); await sleep(1500);
note('turned', await cards(), 'pill', await p.evaluate(() => !!document.querySelector('.find-pill')));
await r.press(/^Collapse all/, { soft: true, after: 600 }); note('4 collapsed', await cards());
await find('Bethlehem'); note('Bethlehem', await at(), await cards());
await r.press(/^Next place/, { soft: true, after: 700 }); note('next', await at(), await cards());
await r.press(/^Done$/, { within: '.find-pill', after: 500 });
await r.drag(40, 300, 340, 305, { ms: 180 }); await sleep(1500); note('back on 3', await cards(), await r.top());
note('errors', r.errors);
await done();
