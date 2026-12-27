// prophecy passages that begin with the same verse and end at different ones (a stop is matched by its first verse)
import { g, pm } from './model.mjs';
const m = new Map();
for (const p of g.prophecy) for (const [v, o] of [[p.a, p.b], [p.b, p.a]]) { const e = pm.verseBlock(g, v, 'nkjv', o); if (!m.has(v)) m.set(v, new Map()); const k = m.get(v); if (!k.has(e.ref.label)) k.set(e.ref.label, []); k.get(e.ref.label).push(pm.verseBlock(g, o, 'nkjv', v).ref.label); }
let n = 0; for (const [, k] of m) if (k.size > 1) { n++; if (n <= 12) console.log([...k.entries()].map(([a, b]) => a + ' ← ' + b.join(', ')).join('  |  ')); }
console.log(n, 'first verses of', m.size, 'begin passages of different lengths');
