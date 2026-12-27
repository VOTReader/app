import { g, pick, ds, pm, vc, ref } from './model.mjs';
let amb = 0, nosub = 0, longer = 0;
for (let k = 0; k < g.prophecy.length; k++) {
  const p = g.prophecy[k], key = vc.letterKeyOf(p), sites = vc.letterCiteSites(g, key);
  for (const v of [p.a, p.b]) {
    const at = sites.filter((s) => s.verse === v && s.paragraph === p.p);
    const ends = [...new Set(at.map((s) => s.verseEnd))], subs = at.filter((s) => s.sub);
    if (!subs.length) { nosub++; console.log('no block site', k, ref(v), key, p.p, at.map((s) => [ref(s.verse), ref(s.verseEnd), s.sub])); }
    if (ends.length > 1) { amb++; console.log('two ends', k, ref(v), at.map((s) => ref(s.verseEnd) + (s.sub ? '*' + s.sub.join(':') : ''))); }
    const l = pm.endRef(g, v, v === p.a ? p.b : p.a);
    if ((l.end || v) !== Math.max(...ends, v)) { longer++; console.log('named shorter', k, l.label, 'its longest', ref(Math.max(...ends))); }
  }
}
console.log({ amb, nosub, longer });
// letters: header number, rows, the live region's number
let lbad = 0, L = new Set(g.votEdges.map((e) => e.key || vc.letterKeyOf(e)));
for (const key of L) { const l = ds.letterOf(g, key); const n = pm.letterPassages(g, key).length; if (l.passages !== n) { lbad++; console.log(key, l.passages, n); } }
console.log('letters', L.size, 'numbers differ', lbad);
