// Search: words of the Matthew edition's verses and of its study notes, opened in each layout
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd', layout = 'end', q = 'second harvest only', w = '390'] = process.argv.slice(2);
const r = await reader({ engine, build, w: Number(w), h: 780, settings: layout === 'end' ? {} : { studyNotes: layout } }); const p = r.page;
await r.go('?p=study:matthew-3:1', 1300);
if (layout !== 'end') { await r.layout(layout === 'text' ? /In the text/ : /^Off/); await sleep(500); }
await r.press(/^Search/, { after: 1200 });
await p.evaluate(() => { const i = document.querySelector('input[type=search], input'); i.focus(); });
await p.keyboard.type(q, { delay: 15 }); await p.keyboard.press('Enter'); await sleep(2600);
note((await r.names()).filter((n) => !/^(Back|Search|Clear)/.test(n)).slice(0, 14)); await r.shot('studies-40-results-' + layout);
await p.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => /^Matthew ?[\d,]+/.test(b.textContent.trim())), null, { timeout: 15000 }).catch(() => note('no count')); await r.press(/^Matthew ?[\d,]+\+?$/, { soft: true, after: 1200 });
note((await r.names()).filter((n) => /atthew|Study Bible/.test(n)).slice(0, 8)); await r.shot('studies-40-tab-' + layout);
const got = await r.press(new RegExp(process.argv[7] || '^Matthew \\d+:'), { soft: true, after: 2600 }); note('opened', got);
const st = await p.evaluate(() => { const pg = document.querySelector('.pager-page.is-active'); if (!pg) return document.title; const c = pg.querySelector('.screen-scroll'); const names = [...(CSS.highlights || new Map())].map(([k, v]) => k + ':' + [...v].length); const m = [...pg.querySelectorAll('mark, .find-hit, [class*=landing]')].filter((e) => e.getClientRects().length).slice(0, 5).map((e) => e.className + ' "' + e.textContent.trim().slice(0, 40) + '" y' + Math.round(e.getBoundingClientRect().top)); return { doc: document.title, top: Math.round(c.scrollTop), names, m, pill: (document.querySelector('.find-pill') || {}).innerText }; });
note(st); await r.shot('studies-40-open-' + layout);
note('errors', r.errors.filter((x) => !/404/.test(x)));
await done();
