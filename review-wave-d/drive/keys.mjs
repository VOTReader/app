import { reader, note, done, sleep } from './lib.mjs';
const r = await reader({ engine: 'chromium', build: 'd', settings: { showStudyNotes: true } });
await r.go('?p=study:matthew-5:1', 2500);
note(await r.page.evaluate(() => { const k = [...document.querySelectorAll('.pager-page.is-active [data-hl-key], .screen-scroll [data-hl-key]')].map((e) => e.getAttribute('data-hl-key')); const kinds = {}; k.forEach((x) => { const t = x.replace(/\d+/g, '#'); (kinds[t] ||= []).push(x); }); return Object.entries(kinds).map(([t, l]) => [t, l.length, l[0], l[l.length - 1]]); }));
await done();
