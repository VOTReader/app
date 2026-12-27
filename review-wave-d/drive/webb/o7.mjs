// "Open in reader" from a row far down the card, and "Open letter" from its cited letters: does Back give the same card at the same place?
import { reader, check, note, done, sleep, fromHome, goTo, card, line, rows, openRow, rowAct, cardUp, webUp, allRows } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', q = 'John 3:16-18', nth = '24'] = process.argv;
const r = await reader({ engine, build });
await fromHome(r); await goTo(r, q); await cardUp(r, 500);
const place = (i) => r.page.evaluate((i) => { const b = document.querySelector('.sw-panel-body'); const e = document.querySelectorAll('.sw-panel .sw-vr')[i]; const R = document.querySelector('.sw-rotated'); if (!e) return { y: Math.round(b.scrollTop), row: null }; const p = b.getBoundingClientRect(), k = e.getBoundingClientRect(); return { y: Math.round(b.scrollTop), at: Math.round(R ? p.right - k.right : k.top - p.top), open: e.classList.contains('is-open') }; }, i);
await openRow(r, +nth); const n0 = (await rows(r)).length; const a = await place(+nth); const name = (await rows(r))[+nth];
await r.shot('webb-o7-before');
await r.press(/^Open in reader/, { within: '.sw-panel .sw-vr.is-open', after: 1800 }); note('reader', (await r.where()).title);
await r.press(/^Back to The Scripture Web/, { after: 900 }); await webUp(r, 200); await cardUp(r, 900);
const b = await place(+nth); note(build, engine, 'row', name, 'rows', n0, '→', (await rows(r)).length, '| before', a, '| after', b, '|', line(await card(r))); await r.shot('webb-o7-after');
check(b.open === a.open && Math.abs((b.at ?? 9999) - a.at) < 40, 'the same row, open, at the same place', '');
// the cited letters
await goTo(r, 'Isaiah 53:5'); await cardUp(r, 500); await r.tapEl('.sw-sec-cited .sw-sec-toggle', { after: 600 });
await r.press(/^Show \d+ more/, { within: '.sw-sec-cited', soft: true, wait: 500, after: 400 });
const cite = (i) => r.page.evaluate((i) => { const p = document.querySelector('.sw-panel-body'); const e = document.querySelectorAll('.sw-cite')[i]; const R = document.querySelector('.sw-rotated'); const n = document.querySelectorAll('.sw-cite').length; const t = document.querySelector('.sw-sec-cited .sw-sec-toggle'); if (!e) return { y: Math.round(p.scrollTop), n, open: t && t.getAttribute('aria-expanded') }; const a = p.getBoundingClientRect(), k = e.getBoundingClientRect(); return { y: Math.round(p.scrollTop), n, at: Math.round(R ? a.right - k.right : k.top - a.top), open: t && t.getAttribute('aria-expanded') }; }, i);
const last = (await cite(0)).n - 1; await r.page.evaluate((i) => document.querySelectorAll('.sw-cite')[i].scrollIntoView({ block: 'center' }), last); await sleep(400); const c = await cite(last);
await r.tapEl('.sw-cite button[aria-label^="Open "]', { nth: last, after: 1800 }).catch((e) => note('tap', e.message.slice(0, 80))); note('letter', (await r.where()).title);
await r.press(/^Back to The Scripture Web/, { after: 900 }); await webUp(r, 200); await cardUp(r, 900); const d = await cite(last); note(build, engine, 'cite', last, 'before', c, 'after', d, line(await card(r))); await r.shot('webb-o7-cite');
check(d.open === c.open && d.at !== undefined && Math.abs(d.at - c.at) < 40, 'the cited letters open, at the same place', '');
if (r.errors.length) note('errors', r.errors.slice(0, 3));
await done();
