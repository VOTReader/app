import { ANSWERS, META } from './data.mjs';
const all = [];
for (const e of ANSWERS) for (const s of META[e.id].sections || []) all.push([s.title.length, e.id, s.at, s.title]);
all.sort((a, b) => b[0] - a[0]); for (const x of all.slice(0, 24)) console.log(x.join(' | '));
