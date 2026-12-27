// A page of every kind, just read to its end (its History row says so): what do Home's Continue and the bar's button say, and where do they open it?
import { reader, check, note, done, sleep } from '../lib.mjs';
const [engine, build, ...only] = process.argv.slice(2);
const pages = [['a study without chapters', '?p=letter:odds-chart-ch1:0'], ['a study, a chapter in it', '?p=letter:purity-ch1:0'], ['a study, its last chapter', '?p=letter:trinity-exposed-ch6:0'], ['Revelation 22', '?p=bible:revelation:22:1'], ['Malachi 4', '?p=bible:malachi:4:1'], ['Matthew 28 of the study Bible', '?p=study:matthew-28:1'], ['a topic', '?p=wtlb:regarding-the-days-of-noah:1'], ['a letter', '?p=letter:the-wide-path:1']];
for (const [what, path] of pages) {
  if (only.length && !only.some((o) => what.includes(o))) continue;
  const r = await reader({ engine, build, w: 390, h: 780, settings: { showReadingDot: true } });
  const settle = () => r.page.waitForFunction(() => !document.getElementById('opening'), null, { timeout: 30000 }).catch(() => {});
  const title = async () => (await r.where()).title.replace(/ — VOTReader$/, '');
  const home = async () => { for (let i = 0; i < 4; i++) { const c = await r.page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /^Continue reading/.test(x.textContent.trim()) && x.getClientRects().length && !x.closest('.top-nav')); return b && b.textContent.trim().replace(/^Continue reading/, ''); }); if (c) return c; await r.press(/^(Home|Read|Back to Read|Back)$/, { soft: true, wait: 900, after: 800 }); } return null; };
  await r.go(path, 1500); await settle(); await sleep(500);
  const was = await title();
  const row = await r.page.evaluate(() => { const l = HistoryStore.list().map((v) => ({ ...v })); if (l[0]) { l[0].done = true; HistoryStore.setAll(l); } return l[0] && (l[0].letterTitle || [l[0].bookTitle || l[0].studyTitle, l[0].chapterNum || l[0].studyChapterId].join(' ')); });
  const c = await home();
  await r.press(/^Topics & Doctrines/, { soft: true, after: 700 });
  const b = await r.page.evaluate(() => { const x = [...document.querySelectorAll('.top-nav button')].find((e) => /^Continue reading/.test(e.getAttribute('aria-label') || '') && e.getClientRects().length); return x && x.getAttribute('aria-label').replace(/^Continue reading:?\s*/, ''); });
  await home();
  const got = await r.press(/^Continue reading/, { soft: true, after: 1700 });
  note(what, { was, row, home: c, bar: b, opened: got && (await title()), top: got && (await r.top()) });
  check(!!c && !!b && c.startsWith(b.slice(0, 12)), `${r.name}: ${what}: Home and the button say the same`, [c, b]);
  if (got) check((await r.top()) < 30, `${r.name}: ${what}: it opens at its top`);
  const e = [...new Set(r.errors)].filter((x) => !/404/.test(x)); if (e.length) note('errors', e);
  await r.close();
}
await done();
