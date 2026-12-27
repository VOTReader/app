import { g, pick } from './model.mjs';
const P = g.prophecy; let ends = 0, multi = 0; const two = new Set();
const pass = (await import('./model.mjs')).pm;
for (const p of P) for (const [v, o] of [[p.a, p.b], [p.b, p.a]]) { ends++; const e = pass.verseBlock(g, v, 'nkjv', o); if (e.ref.end > v) { multi++; two.add(e.ref.label); } }
console.log(P.length, 'prophecies', ends, 'ends', multi, 'of several verses', [...two].slice(0, 12));
