// old bookmarks made on a study note (before 12-26), opened from Bookmarks with each layout on; links made on notes
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const seen = (p) => p.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); if (!c) return document.title; const cr = c.getBoundingClientRect(); return { title: document.title, top: Math.round(c.scrollTop), max: c.scrollHeight - c.clientHeight, note: [...document.querySelectorAll('.pager-page.is-active [data-hl-key$="-s0"][data-hl-dom]')].map((m) => { const b = m.getBoundingClientRect(); return m.getAttribute('data-hl-key') + ' y ' + Math.round(b.top) + '..' + Math.round(b.bottom) + (b.top > cr.top + 50 && b.top < cr.bottom - 40 ? ' in view' : ' OUT'); }), v18: Math.round(document.querySelector('.pager-page.is-active #v-18')?.getBoundingClientRect().top ?? -9999), led: [...document.querySelectorAll('.pager-page.is-active [data-led-to]')].map((e) => (e.id || e.getAttribute('data-hl-key')) + ' y ' + Math.round(e.getBoundingClientRect().top)) }; });
for (const [key, layout] of [['study:matthew-16:panel-s0', 'In the text'], ['study:matthew-16:18-s0', 'At the end'], ['study:matthew-16:panel-s0', 'Off'], ['study:matthew-16:18-s0', 'Off'], ['study:matthew-16:panel-s0', 'At the end']]) {
  const r = await reader({ engine, build, w: 390, h: 780 });
  const p = r.page;
  await r.go('?p=study:matthew-16:1', 1300);
  await p.evaluate((k) => BookmarkStore.add({ id: 'bkm_1', hlKey: k, label: 'Matthew 16', text: 'The word "church" is a translation', created: 1790000000000, updated: 1790000000000 }), key);
  await r.layout(layout);
  await r.press(/^Home/); await r.press(/^Yours/); await r.press(/^Bookmarks/, { after: 700 });
  const names = (await r.names()).slice(3, 9);
  await r.press(/Matthew 16/, { after: 1800 });
  note(build, key, 'layout', layout, names, await seen(p));
  await r.shot('studies-05-' + key.split(':')[2] + '-' + layout.replace(/ /g, ''));
  if (r.errors.length > 1) note(r.errors);
  await r.close();
}
await done();
