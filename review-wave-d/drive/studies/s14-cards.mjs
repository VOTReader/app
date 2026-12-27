// folded prophecy cards: Find goes through them, which stand open after each step, after Done, after a reload, on the next chapter
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 });
const p = r.page;
const cards = () => p.evaluate(() => [...document.querySelectorAll('.pager-page.is-active .prophecy-card-header')].map((e) => e.getAttribute('aria-expanded') === 'true' ? 'O' : '-').join(''));
const at = () => p.evaluate(() => {
  const c = document.querySelector('.pager-page.is-active .screen-scroll'), cr = c.getBoundingClientRect();
  let box = null, words = '';
  if (window.CSS && CSS.highlights) for (const [n, h] of CSS.highlights) if (/cur|now|active/i.test(n)) for (const g of h) { const b = g.getBoundingClientRect(); box = [Math.round(b.top), Math.round(b.height)]; words = g.toString(); }
  const m = document.querySelector('.pager-page.is-active .find-hit-current, .pager-page.is-active mark.find-current'); if (m) { const b = m.getBoundingClientRect(); box = [Math.round(b.top), Math.round(b.height)]; words = m.textContent; }
  return { top: Math.round(c.scrollTop), box, words, view: [Math.round(cr.top), Math.round(cr.bottom)], names: window.CSS && CSS.highlights ? [...CSS.highlights.keys()] : null, count: document.querySelector('.find-pill-count')?.textContent };
});
await r.go('?p=letter:more-than-a-man-ch3:0', 1800);
note(await r.where(), 'cards', await cards());
await r.shot('studies-14-start');
await r.press(/^Collapse all/, { after: 700 }); note('collapsed', await cards());
await r.press(/^More/, { after: 500 }); await r.press(/^Find in this/, { after: 700 });
await p.locator('.find-pill-input').fill('seed'); await sleep(900);
note('typed seed', await at(), await cards());
await r.shot('studies-14-typed');
for (let i = 0; i < 6; i++) { await r.press(/^Next place/, { after: 700 }); note('next', await at(), await cards()); }
await r.shot('studies-14-next');
await r.press(/^Previous place/, { after: 700 }); note('previous', await at(), await cards());
await p.locator('.find-pill-done').click(); await sleep(700); note('done', await at(), await cards());
await r.shot('studies-14-done');
await p.reload(); await r.up(); await sleep(1800); note('reloaded', await cards(), await r.top());
note('errors', r.errors);
await done();
