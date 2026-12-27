// the app opens on a list with marks made in studies: their names before and after the studies' file is in
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 });
const p = r.page;
const TB = { within: '[aria-label$="Text selection actions"]' };
let wait = 0;
await r.ctx.route(/bible-studies\.js/, async (route) => { if (wait) await sleep(wait); return route.continue().catch(() => {}); });
await r.go('?p=letter:purity-ch1:0', 1800);
const w1 = await p.evaluate(() => { const e = document.querySelector('.pager-page.is-active [data-hl-key="letter:purity-ch1:0"]'); return e.textContent.trim().split(/\s+/).slice(0, 3).join(' '); });
await r.choose('letter:purity-ch1:0', w1); await r.press(/^yellow highlight/, TB);
await r.go('?p=letter:more-than-a-man-ch2:0', 1800);
await r.choose('letter:more-than-a-man-ch2:0:nt:0', 'My beloved Son'); await r.press(/^Note$/, { ...TB, after: 900 }); await p.keyboard.type('His beloved'); await r.press(/^Save/, { within: '[role=dialog]', after: 900 });
await p.evaluate(() => { BookmarkStore.add({ id: 'bkm_1', hlKey: 'letter:odds-chart-ch1', label: 'Odds Chart - YahuShua Fulfills Over 200 Messianic Prophecies', created: Date.now(), updated: Date.now() }); BookmarkStore.add({ id: 'bkm_2', hlKey: 'letter:grace-and-the-law-ch4', label: '', created: Date.now(), updated: Date.now() }); LinkStore.add({ id: 'lnk_1', source: { type: 'letter', key: 'letter:trinity-exposed-ch3:0', letterId: 'trinity-exposed-ch3', label: 'The Holy Spirit - Not Separate, but One' }, target: { type: 'bible', key: 'bible:john:3:16', bookId: 'john', chapter: 3, verse: 16, label: 'John 3:16' }, created: Date.now() }); });
const rows = async () => (await r.names()).filter((n) => /^(Highlighter|Open note|JOdds|Odds|Section|Bookmark options|Note options|Notes,|Highlights|Bookmarks|From:|Newest|The Fourth|Links|Journal|Grace)/.test(n));
await r.press(/^Home/); await r.press(/^Yours/, { after: 800 });
await sleep(1200);
wait = 2500;
await p.reload(); await r.up(); await sleep(500); note('YOURS at once', await rows()); await sleep(3800); note('YOURS later', await rows()); await r.shot('studies-25-yours');
for (const l of ['Highlights', 'Notes', 'Bookmarks', 'Links']) {
  await r.press(new RegExp('^' + l), { after: 700 }); await sleep(900);
  await p.reload(); await r.up(); await sleep(500); note(l + ' at once', await p.title(), await rows()); await sleep(3800); note(l + ' later', await rows()); await r.shot('studies-25-' + l);
  await r.press(/^(Back|Back to Yours)$/, { after: 700, soft: true });
}
note('errors', r.errors.filter((e) => !/404/.test(e)));
await done();
