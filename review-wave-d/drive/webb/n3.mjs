// of the lines of a passage a prophecy opens, how many leave from a verse after its first? (the next card does not know them for the way he came)
import { g, pm } from './model.mjs';
let lines = 0, later = 0; const seen = new Map();
for (const p of g.prophecy) for (const [v, o] of [[p.a, p.b], [p.b, p.a]]) { const e = pm.verseBlock(g, v, 'nkjv', o); if (e.ref.end > v) seen.set(v + '-' + e.ref.end, [v, e.ref.end, e.ref.label]); }
for (const [v, end, label] of seen.values()) { const rows = pm.threadsFrom(g, v, end, 'famous').rows; const mine = rows.filter((r) => { return r.hereVerse !== v; }).length; lines += rows.length; later += mine; if (/Matthew 1:22|Matthew 2:1|Matthew 21:6/.test(label)) console.log(label, rows.length, 'lines,', mine, 'from a later verse', Object.keys(rows[0]).join(' ')); }
console.log(seen.size, 'passages', lines, 'lines', later, 'from a later verse');
