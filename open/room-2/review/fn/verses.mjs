import { two, data } from './load.mjs';
const [B, L] = await two('utils/scripture-parse.js');
const names = Object.keys(B); console.log('exports same:', JSON.stringify(names) === JSON.stringify(Object.keys(L)), names.join(' '));
let n = 0, bad = 0, multi = 0;
const seen = new Set();
const walk = (o) => { if (!o || typeof o !== 'object' || seen.has(o)) return; seen.add(o); if (o.nkjv && typeof o.nkjv === 'object') for (const [ref, text] of Object.entries(o.nkjv)) if (typeof text === 'string') { n++; for (const r of [ref, ref.replace(/ \([A-Z-]+\)$/, '')]) { const a = JSON.stringify(B.splitIntoVerses(text, r)), b = JSON.stringify(L.splitIntoVerses(text, r)); if (a !== b) { bad++; if (bad < 4) console.log(r, a, b); } if (a && a.length > 60 && a !== 'null') multi++; } } for (const k of Object.keys(o)) walk(o[k]); };
for (const f of ['dist/bundle-a-vot.js', 'dist/bundle-a-matthew.js', 'src/data/answers.js', 'src/data/bible-studies.js', 'src/data/answers-meta.js']) { const box = await data('wt-lane', f).catch((e) => { console.log(f, e.message.slice(0, 100)); return {}; }); for (const k of Object.keys(box)) if (k !== 'window' && k !== 'console') walk(box[k]); console.log(f, 'values so far', n); }
console.log('values', n, 'cut in verses', multi, 'different', bad);
// made-up ones
let q = 7; const rnd = (m) => (q = (q * 48271) % 2147483647) % m; let m2 = 0, bad2 = 0;
for (let i = 0; i < 20000; i++) { const a = 1 + rnd(20), b = a + rnd(6); let t = ''; for (let v = a - rnd(2); v <= b + rnd(2); v++) t += (rnd(5) ? v + '. ' : rnd(2) ? String(v).replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]) : '') + 'word '.repeat(rnd(5)) + (rnd(6) ? '' : (10 + rnd(20)) + '. '); const ref = 'Luke ' + (1 + rnd(9)) + ':' + a + (rnd(4) ? '-' + b : '') + (rnd(9) ? '' : ', ' + (b + 2)); for (const fn of names) { if (typeof B[fn] !== 'function') continue; let x, y; try { x = JSON.stringify(B[fn](t, ref)); } catch (e) { x = 'E' + e.message; } try { y = JSON.stringify(L[fn](t, ref)); } catch (e) { y = 'E' + e.message; } m2++; if (x !== y) { bad2++; if (bad2 < 4) console.log(fn, ref, t, x, y); } } }
console.log('made up', m2, 'different', bad2);
