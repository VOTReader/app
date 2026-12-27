// the Odds Chart (the study without chapters) in Yours: bookmark, highlight, note; and in History, tabs, Continue
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 }); const p = r.page;
await r.go('?p=letter:odds-chart-ch1:0', 1300);
await r.press(/^Bookmark/, { after: 700 }); await r.press(/^(Save|Done)$/, { after: 500, soft: true, wait: 700 });
await r.choose('letter:odds-chart-ch1:0', 'calculates the odds'); await r.press(/yellow highlight/i, { after: 600 });
await r.choose('letter:odds-chart-ch1:0', 'being fulfilled'); await r.press(/^Note$/, { after: 800 }); await p.keyboard.type('mine'); await r.press(/^Save/, { after: 700 });
await r.press(/^Open tabs/, { after: 800 }); note('tabs', (await r.names()).filter((n) => /Odds|YahuShua Fulfills/.test(n))); await r.shot('studies-46-tabs'); await p.keyboard.press('Escape'); await sleep(500);
await r.press(/^Home$/, { after: 900, soft: true }); note('home', (await r.names()).filter((n) => /Continue|Odds/.test(n)));
await r.press(/^Yours$/, { after: 900 });
for (const n of ['Bookmarks', 'Highlights', 'Notes', 'History']) { if (!await r.press(new RegExp('^' + n), { after: 1000, soft: true })) { note('no ' + n); continue; } note(n, (await r.names()).filter((x) => /Odds|Fulfills|calculates/.test(x))); await r.shot('studies-46-' + n); await r.press(/^Back/, { after: 700 }); }
await done();
