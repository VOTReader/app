import { reader, note, done, sleep } from '../lib.mjs';
const r = await reader({ engine: 'chromium', w: 360, h: 780 });
for (const p of ['?p=letter:it-is-time:1', '?p=wtlb:discernment:1', '?p=bible:matthew:5:44', '?p=study:matthew-5:b1', '?p=bible:psalms:119:105']) {
  await r.go(p, 1800);
  const k = await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); if (!c) return null; const ks = [...c.querySelectorAll('[data-hl-key]')].map((e) => e.getAttribute('data-hl-key')); return { n: ks.length, first: ks.slice(0, 3), last: ks.slice(-2), h: c.scrollHeight, top: c.scrollTop }; });
  note(p, await r.page.title(), k);
}
const ids = await r.page.evaluate(async () => {
  await window.__loadVotCorpus();
  if (window.loadBibleStudies) await window.loadBibleStudies();
  const out = {};
  const w = colLetterArr(COL_BY_KEY.get('wtlb1')) || []; out.wtlb = w.filter((e) => (e.paragraphs || []).length > 6).slice(0, 4).map((e) => [e.id, e.paragraphs.length]);
  const b = colLetterArr(COL_BY_KEY.get('blessed')) || []; out.blessed = b.map((e) => [e.id, (e.paragraphs || []).length]);
  const hd = colLetterArr(COL_BY_KEY.get('holydays')) || []; out.holy = hd.map((e) => [e.id, e.type, (e.paragraphs || []).length]);
  out.studies = typeof BIBLE_STUDIES !== 'undefined' ? BIBLE_STUDIES.map((s) => [s.id, (s.chapters || []).slice(0, 3).map((c) => c.id)]) : Object.keys(window).filter((k) => /stud/i.test(k));
  return out;
});
note(ids);
await done();
