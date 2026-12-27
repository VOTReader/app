// the List's number against the card's, plain and with filters
import { reader, check, note, done, sleep, fromHome, goTo, card, line, rows, cardUp, allRows } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', w = '390', h = '780'] = process.argv;
const r = await reader({ engine, build, w: +w, h: +h });
await fromHome(r);
const list = async () => { await r.press(/^List/, { within: '.sw-wbot', after: 900 }); const l = await r.page.evaluate(() => { const p = document.querySelector('.sw-panel'); return { title: (p.querySelector('.sw-panel-title') || {}).textContent, heads: [...p.querySelectorAll('.sw-sec-title, .sw-list-head, h3, .sw-sec-head')].slice(0, 4).map((e) => e.textContent.trim().replace(/\s+/g, ' ')), rows: p.querySelectorAll('.sw-vr, .sw-lrow, li').length, text: p.innerText.replace(/\s+/g, ' ').slice(0, 220) }; }); return l; };
const shut = async () => { await r.press('Close', { within: '.sw-panel', soft: true, wait: 500, after: 700 }); };
for (const q of ['Numbers 24', 'Genesis 3', 'Matthew 21:6-11']) {
  await goTo(r, q); await cardUp(r, 500); const c = await card(r); await shut(); const l = await list(); note(q, '| card', c.title, c.v, '| list:', l.title, l.heads, l.text); await r.shot('webb-i1-' + q.replace(/\W+/g, '-')); await shut();
}
await r.press(/^Filters/, { after: 500 }); await r.press('Prophecy fulfilled', { after: 300 }); await r.press('Close the filters', { after: 900 });
for (const q of ['Numbers 24', 'Genesis 3', 'Matthew 21:6-11']) {
  await goTo(r, q); await cardUp(r, 500); const c = await card(r); await shut(); const l = await list(); note('prophecies only:', q, '| card', c.title, c.v, '| list:', l.title, l.heads, l.text); await shut();
}
note('errors', r.errors);
await done();
