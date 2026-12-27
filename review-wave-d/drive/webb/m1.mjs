import { g, pick, ds, pm, wl, rp, places, filters, fs, vid, ref, readLink, parseReference } from './model.mjs';
console.log('verses', g.total, 'arcs', g.count, 'prophecies', g.prophecy.length);
const cardOf = (lo, hi) => ds.describeFound({ kind: 'verse', verse: lo, verseEnd: hi }, { g, density: 'famous' });
const nameOf = (c) => c.label || c.ref.label;
/** a card sent and opened again */
const trip = (lo, hi) => { const c = cardOf(lo, hi), at = wl.webPlace(g, c), url = wl.webLink(at), p = rp.startPlace(g, readLink(url)); return { name: nameOf(c), sent: at.name, url, p, back: p && (p.kind === 'verse' || p.kind === 'range') ? nameOf(cardOf(p.lo, p.hi)) : p && p.label, same: !!p && p.lo === lo && p.hi === hi }; };
// 1. every prophecy's two ends
let bad = 0, multi = 0;
for (let k = 0; k < g.prophecy.length; k++) {
  const d = ds.describeFound({ kind: 'prophecy', prophecy: k }, { g, density: 'famous' });
  for (const [e, v] of [[d.a, d.from], [d.b, d.to]]) {
    if (e.end > v) multi++;
    const t = trip(v, e.end);
    if (!t.same || t.name !== t.back || t.name !== e.label) { bad++; console.log('BAD', k, e.label, t); }
  }
}
console.log('prophecy ends read back:', bad, 'bad; passages of several verses', multi);
// 2. any passage: within a chapter, over a chapter's end, over a book's end
let seed = 7; const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
let n = 0, wrong = [];
for (let i = 0; i < 20000; i++) { const lo = rnd(g.total), len = 1 + rnd(rnd(3) ? 6 : 60), hi = Math.min(g.total - 1, lo + len - 1); const t = trip(lo, hi); n++; if (!t.same || t.name !== t.back) wrong.push([ref(lo), ref(hi), t.name, t.back, t.url]); }
console.log('random passages', n, 'wrong', wrong.length, wrong.slice(0, 5));
// 3. every chapter
let cw = 0; for (let ci = 0; ci < g.chapters.length; ci++) { const c = ds.describeFound({ kind: 'chapter', chapterIndex: ci }, { g, density: 'famous' }); const at = wl.webPlace(g, c), p = rp.startPlace(g, readLink(wl.webLink(at))); if (!p || p.kind !== 'chapter' || p.chapterIndex !== ci || p.label !== at.name) { cw++; if (cw < 5) console.log('chapter', at.name, wl.webLink(at), p); } }
console.log('chapters wrong', cw);
// 4. a passage over a chapter's or a book's end: its name and address
for (const [a, b] of [[vid('john', 3, 35), vid('john', 4, 2)], [vid('genesis', 1, 31), vid('genesis', 2, 3)], [vid('psalms', 119, 176), vid('psalms', 120, 1)], [vid('malachi', 4, 6), vid('malachi', 4, 6) + 2], [vid('psalms', 23, 1), vid('psalms', 23, 6)], [vid('jude', 1, 24), vid('jude', 1, 25)], [vid('obadiah', 1, 5), vid('obadiah', 1, 7)]]) { const t = trip(a, b); console.log(t.name, '|', t.sent, '|', t.url, '|', t.back, t.same); }
// 5. old links and junk
for (const q of ['web=verse', 'web=chapter', 'web=verses:1', 'web=verses:0', 'web=verses:999', 'web=verses:99999999999', 'web=verses:', 'web=verses', 'web=chapters:3', 'web=chapter:3', 'web=Verse', 'web=path', 'web=', 'web=verses%3A3', 'web=verses:3x', 'web=verses:-2', 'web=verses:3.5']) {
  const w = readLink('http://x/?p=bible:john:3:16&' + q); const p = w && rp.startPlace(g, w);
  console.log(q.padEnd(24), JSON.stringify(w), '→', p ? p.label + ' (' + (p.hi - p.lo + 1) + ' verses)' : p);
}
for (const q of ['p=bible:john:3:99&web=verse', 'p=bible:john:3:99&web=verses:3', 'p=bible:john:99:1&web=verse', 'p=bible:nobook:1:1&web=verse', 'p=bible:john:3:0&web=verse', 'p=bible:matthew:1:22&web=verses:2', 'p=bible:matthew-plain:1:22&web=verses:2', 'p=bible:psalms:23:0&web=verse', 'p=bible:revelation:22:21&web=verses:9']) {
  const w = readLink('http://x/?' + q); let p; try { p = w && rp.startPlace(g, w); } catch (e) { p = { label: 'THREW ' + e.message, lo: 0, hi: 0 }; }
  console.log(q.padEnd(46), JSON.stringify(w), '→', p ? p.kind + ' ' + p.label + ' (' + (p.hi - p.lo + 1) + ')' : p);
}
