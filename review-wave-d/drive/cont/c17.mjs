// As c16, each page opened from Home (no link from the middle of another), nine History rows between. Home's Continue, and "Next" at the page's end for comparison.
import { reader, check, note, done, sleep } from '../lib.mjs';
const [engine, build, kind = 'letter'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780, settings: { showReadingDot: true } });
const bottom = () => r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || document.querySelector('.screen-scroll'); c.scrollTop = c.scrollHeight; });
const end = async (path) => {
  await r.go(path, 1300); await bottom(); await sleep(600);
  const m = await r.press(/^Mark as read/, { soft: true, wait: 600, after: 600 });
  const t = await r.top();
  const d = await r.page.evaluate(() => HistoryStore.list().slice(0, 2).map((v) => [v.letterTitle || v.bookTitle + ' ' + v.chapterNum, 'done', v.done, 'aside', v.aside]));
  return [m, t, d];
};
const W = { letter: ['?p=letter:the-seventh-day:1', '?p=letter:the-wide-path:1'], bible: ['?p=bible:genesis:2:1', '?p=bible:genesis:1:1'] }[kind];
await r.go('', 600);
note(kind, 'read before', await end(W[0]));
await r.press('Home', { after: 500 });
await r.page.evaluate(() => { for (const [b, t, c] of [['john', 'John', 3], ['john', 'John', 4], ['john', 'John', 5], ['mark', 'Mark', 1], ['mark', 'Mark', 2], ['mark', 'Mark', 3], ['luke', 'Luke', 1], ['luke', 'Luke', 2], ['luke', 'Luke', 3]]) HistoryStore.add({ type: 'chapter', bookId: b, bookTitle: t, chapterNum: c }); });
await sleep(300);
note(kind, 'read now', await end(W[1]));
await r.press('Home', { after: 600 });
const got = await r.press(/^Continue reading/, { soft: true, after: 1500 });
let t = await r.top();
check(t < 40, `${r.name} ${kind}: Home's Continue (${got}) opens the page after it at its top`, t);
await r.shot('cont-next-' + kind);
await r.press('Home', { after: 500 });
await r.go(W[1], 1200); await bottom(); await sleep(600);
const nx = await r.press(/^Next/, { soft: true, after: 1600 });
note('"Next" at the end of the page (' + nx + ') opens it at', await r.top(), (await r.where()).title);
await done();
