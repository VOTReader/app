import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const t = readFileSync(process.argv[2], 'utf8'); const i = t.indexOf('const SRCH_QUICK_PICKS = {'); const j = t.indexOf('};', i);
const P = vm.runInNewContext('(' + t.slice(i + 'const SRCH_QUICK_PICKS = '.length, j + 1) + ')');
const at = (now) => { const turn = Math.floor(now / (6 * 3600000)); const next = (pool, n) => { const all = P[pool].split('|'); return Array.from({ length: n }, (_, k) => all[(turn * n + k) % all.length]); }; const b = next('scriptures', 3); return next('volumes', 7).flatMap((q, k) => (k % 2 ? [q, b[(k - 1) / 2]] : [q])); };
console.log('11:55Z', at(Date.UTC(2026, 11, 27, 11, 55)).join(' | ')); console.log('12:05Z', at(Date.UTC(2026, 11, 27, 12, 5)).join(' | '));
let n = 0; const d = 2000; for (let k = 0; k < d; k++) if (at(Date.UTC(2026, 11, 27) + k * 6 * 3600000).includes('Psalm 91')) n++; console.log('slots that hold Psalm 91:', n, 'of', d);
