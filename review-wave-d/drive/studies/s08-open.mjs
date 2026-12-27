// open a link's end on a study note from the Links list, and an address naming a note, with each layout on
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const seen = (p) => p.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); if (!c) return document.title; const cr = c.getBoundingClientRect(); return { title: document.title, top: Math.round(c.scrollTop), note: [...document.querySelectorAll('.pager-page.is-active [data-hl-key$="-s0"][data-hl-dom]')].map((m) => { const b = m.getBoundingClientRect(); return m.getAttribute('data-hl-key').replace('study:matthew-16:', '') + ' y ' + Math.round(b.top) + (b.top > cr.top + 50 && b.top < cr.bottom - 40 ? ' in view' : ' OUT'); }), v18: Math.round(document.querySelector('.pager-page.is-active #v-18')?.getBoundingClientRect().top ?? -9999), led: [...document.querySelectorAll('.pager-page.is-active [data-led-to]')].map((e) => (e.id || e.getAttribute('data-hl-key')) + ' y ' + Math.round(e.getBoundingClientRect().top)), flash: [...document.querySelectorAll('.pager-page.is-active .landing-mark, .pager-page.is-active .is-landed, .pager-page.is-active [class*=flash]')].map((e) => e.className) }; });
for (const [key, layout] of [['study:matthew-16:panel-s0', 'In the text'], ['study:matthew-16:18-s0', 'At the end'], ['study:matthew-16:18-s0', 'Off'], ['study:matthew-16:panel-s0', 'Off']]) {
  const r = await reader({ engine, build, w: 390, h: 780 });
  const p = r.page;
  await r.go('?p=study:matthew-16:1', 1300);
  await p.evaluate((k) => LinkStore.add({ id: 'lnk_1', source: { type: 'study', key: k, bookId: 'matthew', chapter: 16, verse: /panel/.test(k) ? null : 18, screen: 'matthew-ch', label: 'Matthew 16', start: 59, end: 67, text: 'ekklesia' }, target: { type: 'bible', key: 'bible:john:3:16', bookId: 'john', chapter: 3, verse: 16, label: 'John 3:16' }, created: 1790000000000 }), key);
  await r.layout(layout);
  await r.press(/^Home/); await r.press(/^Yours/); await r.press(/^Links/, { after: 700 });
  await r.press(/^From: /, { after: 1800 });
  note(build, 'LINKS', key.slice(17), layout, await seen(p));
  await r.go('?p=' + key, 1800);
  note(build, 'ADDRESS', key.slice(17), layout, await seen(p));
  if (r.errors.length > 3) note(r.errors);
  await r.close();
}
await done();
