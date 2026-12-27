import { g } from './model.mjs';
const by = {};
for (const e of g.votEdges || []) { const k = e.key || e.letterKey; const p = k.split(':')[0]; (by[p] = by[p] || new Set()).add(k); }
for (const p in by) console.log(p, by[p].size, [...by[p]].slice(0, 70).join(' '). slice(0, p === 'study' ? 6000 : 300));
console.log(Object.keys(g.votEdges[0]));
