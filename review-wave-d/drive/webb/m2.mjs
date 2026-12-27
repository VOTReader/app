// the List's number against the card's, for every chapter, verse and passage, with filters and both strengths
import { g, pick, ds, pm, filters, fs, vid, ref, S } from './model.mjs';
const frame = await import(S + 'frame-set.js');
const pairs = frame.prophecySet(g);
const sets = [null, { prophecy: true }, { cited: true }, { distance: 'near' }, { distance: 'far' }, { testament: 'on' }, { testament: 'oo', distance: 'middle' }, { fromBook: 0, toBook: 0 }, { fromBook: 22 }, { fromBook: 22, toBook: 39 }, { strength: 'strong' }, { strength: 'strongest', testament: 'nn' }, { cited: true, prophecy: true }];
let n = 0, bad = [];
for (const s of sets) {
  const masks = s ? filters.filterMasks(g, { ...filters.NO_FILTERS, ...s }, pairs) : null;
  filters.setFilterMasks(g, masks);
  for (const density of ['famous', 'essential']) {
    for (let ci = 0; ci < g.chapters.length; ci++) {
      const [lo, hi] = pick.chapterRange(g, ci);
      const list = pick.nearbyThreads(g, lo, hi, density, masks).length;
      const card = ds.describeFound({ kind: 'chapter', chapterIndex: ci }, { g, density });
      const t = pm.threadsFrom(g, lo, hi);
      const rows = t.rows.filter((r) => new Set(pick.threadsKept(g, t.ids, density, masks)).has(r.index)).length;
      n++; if (list !== card.connections || list !== rows || card.of !== t.rows.length) bad.push([JSON.stringify(s), density, ref(lo), { list, card: card.connections, of: card.of, rows, all: t.rows.length }]);
    }
  }
}
filters.setFilterMasks(g, null);
console.log('chapters x filters', n, 'differ', bad.length, bad.slice(0, 5));
// duplicate rows inside one list (same verse to same verse twice)?
let dup = 0, ex = [];
for (let ci = 0; ci < g.chapters.length; ci++) { const [lo, hi] = pick.chapterRange(g, ci); const t = pm.threadsFrom(g, lo, hi); const seen = new Map(); for (const r of t.rows) { const k = r.hereVerse + '>' + r.otherVerse; if (seen.has(k)) { dup++; if (ex.length < 8) ex.push([ref(r.hereVerse), r.other.label, seen.get(k).other.label, r.index, seen.get(k).index]); } else seen.set(k, r); } }
console.log('the same two verses listed twice:', dup, ex);
// twins: prophecies over the same two verses with other passages
const by = new Map(); g.prophecy.forEach((p, k) => { const key = Math.min(p.a, p.b) + ':' + Math.max(p.a, p.b); (by.get(key) || by.set(key, []).get(key)).push(k); });
for (const [key, ks] of by) if (ks.length > 1) console.log('twin', ks.map((k) => { const p = g.prophecy[k]; const s = pm.endRef(g, p.a, p.b).label + ' ↔ ' + pm.endRef(g, p.b, p.a).label; return k + ' ' + s + ' (' + p.studyId + '/' + p.chapterId + ' p' + p.p + ')'; }));
