// the Odds Chart's bookmark, highlight and note rows: the whole words of the row, and a picture
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'fix', path = '?p=letter:odds-chart-ch1:0', w = '390', scale = '1'] = process.argv.slice(2);
const r = await reader({ engine, build, w: Number(w), h: 780, scale: Number(scale) }); const p = r.page;
await r.go(path, 1300);
await r.press(/^Bookmark/, { after: 700 }); await r.press(/^(Save|Done)$/, { after: 500, soft: true, wait: 700 });
await r.press(/^Home$/, { after: 900, soft: true });
await r.press(/^Yours$/, { after: 900 });
await r.press(/^Bookmarks/, { after: 1000 });
const rows = await p.evaluate(() => [...document.querySelectorAll('.ui-row, .list-row, [class*="row"]')].filter((e) => /Odds|Purity|Matthew/.test(e.textContent) && e.getClientRects().length).slice(0, 3).map((e) => ({ cls: e.className, parts: [...e.querySelectorAll('*')].filter((x) => !x.children.length && x.textContent.trim()).map((x) => String(x.className) + ': ' + x.textContent) })));
for (const x of rows) note(x.cls, x.parts);
await r.shot('c8-bookmark');
await done();
