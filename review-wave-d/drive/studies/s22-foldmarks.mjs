// a highlight, a note, a link and an old bookmark in folded cards, opened from Yours and by address
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 });
const p = r.page;
const TB = { within: '[aria-label$="Text selection actions"]' };
const K = 'letter:more-than-a-man-ch3:';
const cards = () => p.evaluate(() => document.title.slice(0, 14) + ' ' + [...document.querySelectorAll('.pager-page.is-active .prophecy-card-header')].map((e) => e.getAttribute('aria-expanded') === 'true' ? 'O' : '-').join(''));
const where = (key) => p.evaluate((key) => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); if (!c) return document.title; const cr = c.getBoundingClientRect(); const e = document.querySelector('.pager-page.is-active [data-hl-key="' + key + '"]'); const b = e && e.getBoundingClientRect(); const band = document.querySelector('.pager-page.is-active .mini-title'); return { top: Math.round(c.scrollTop), y: b && [Math.round(b.top), Math.round(b.bottom)], seen: !!b && b.height > 0 && b.top >= cr.top + 40 && b.top < cr.bottom - 60, line: !!e && !!e.closest('[data-led-to]') }; }, key);
await r.go('?p=letter:more-than-a-man-ch3:0', 1500);
await r.choose(K + '6:nt:8', 'Nathan'); await r.press(/^yellow highlight/, TB);
await r.choose(K + '3:ot:1', 'Shiloh'); await r.press(/^Note$/, { ...TB, after: 900 }); await p.keyboard.type('On Shiloh'); await r.press(/^Save/, { within: '[role=dialog]', after: 900 });
await p.evaluate((K) => { BookmarkStore.add({ id: 'bkm_1', hlKey: K + '4:nt:0', label: 'Jesse', text: 'Obed begot Jesse', created: 1790000000000, updated: 1790000000000 }); LinkStore.add({ id: 'lnk_1', source: { type: 'bible', key: 'bible:john:3:16', bookId: 'john', chapter: 3, verse: 16, label: 'John 3:16' }, target: { type: 'study-letter', key: K + '5:ot:0', label: 'The Lineage of YahuShua The Messiah', letterId: 'more-than-a-man-ch3', studyId: 'more-than-a-man', studyChapterId: 'more-than-a-man-ch3', screen: 'bible-study-chapter' }, created: 1790000000000 }); }, K);
note('kept', (await r.kept()).marks.map((m) => m.k));
await r.scroll(0); await sleep(300);
await r.press(/^Collapse all/, { after: 600 }); note('folded', await cards());
for (const [list, row, key] of [['Highlights', /Nathan/, '6:nt:8'], ['Notes', /^Section Three: The Lineage/, '3:ot:1'], ['Bookmarks', /^(Jesse|Section Three)/, '4:nt:0'], ['Links', /^To: /, '5:ot:0']]) {
  await r.press(/^Home/); await r.press(/^Yours/, { after: 500 }); await r.press(new RegExp('^' + list), { after: 700 });
  const names = (await r.names()).slice(2, 7);
  await r.press(row, { after: 1800 });
  note(list, names, '->', await cards(), await where(K + key));
  await r.shot('studies-22-' + list);
  await r.tapEl('.note-sheet-scrim, [role=dialog] [aria-label="Close"]', { soft: true }).catch(() => {});
}
await r.scroll(0); await sleep(1000);
await r.press(/^Collapse all/, { soft: true, after: 600 }); await r.press(/^Expand all/, { soft: true, after: 600 }); await r.press(/^Collapse all/, { soft: true, after: 600 }); note('folded again', await cards());
await r.go('?p=' + K + '6:nt:8', 2200); note('by address', await cards(), await where(K + '6:nt:8'));
await r.shot('studies-22-address');
note('errors', r.errors);
await done();
