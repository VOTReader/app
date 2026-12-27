// all cards folded; a passage in one opened from Search, then its pill stepped on
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd', q = 'lineage of David seed'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 });
const p = r.page;
const cards = () => p.evaluate(() => [...document.querySelectorAll('.pager-page.is-active .prophecy-card-header')].map((e) => e.getAttribute('aria-expanded') === 'true' ? 'O' : '-').join(''));
await r.go('?p=letter:more-than-a-man-ch3:0', 1500);
if (!process.env.OPEN) await r.press(/^Collapse all/, { after: 700 }); note('folded as he left them', await cards());
await r.press(/^Search/, { after: 1000 });
await p.locator('input[type=search], input').first().fill(q); await p.keyboard.press('Enter'); await sleep(3500);
const rows = await p.evaluate(() => [...document.querySelectorAll('button, a')].filter((e) => e.getClientRects().length && !e.closest('[inert]')).map((e) => e.innerText.replace(/\s+/g, ' ').slice(0, 130)).filter(Boolean));
note(rows.slice(0, 40));
await r.shot('studies-15-results');
const at = () => p.evaluate(() => {
  const c = document.querySelector('.pager-page.is-active .screen-scroll'); if (!c) return document.title; const cr = c.getBoundingClientRect();
  let box = null, words = '';
  if (window.CSS && CSS.highlights) for (const [n, h] of CSS.highlights) if (/current|landing/i.test(n)) for (const g of h) { const b = g.getBoundingClientRect(); box = [n, Math.round(b.top), Math.round(b.height)]; words = g.toString().slice(0, 60); }
  return { title: document.title, top: Math.round(c.scrollTop), box, words, count: document.querySelector('.find-pill-count')?.textContent, led: [...document.querySelectorAll('.pager-page.is-active [data-led-to]')].map((e) => e.getAttribute('data-hl-key') + ' ' + Math.round(e.getBoundingClientRect().top)) };
});
if (process.argv[6]) { await r.press(/^All \d+/, { nth: 1, after: 1200 }); note((await r.names()).slice(0, 30)); }
await r.press(new RegExp(process.argv[5] || 'Lineage of YahuShua'), { after: 2500 });
note('landed', await at(), await cards());
await r.shot('studies-15-landed');
for (let i = 0; i < 4; i++) { if (!await r.press(/^Next place/, { soft: true, after: 800 })) break; note('next', await at(), await cards()); }
await r.shot('studies-15-stepped');
await r.press(/^(Done|Close)/, { within: '.find-pill', soft: true, after: 600 }); note('done', await at(), await cards());
note('errors', r.errors);
await done();
