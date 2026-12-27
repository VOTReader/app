/* what stood on a page in one copy and never in the other: node tools/seendiff.mjs <record> [most lines] [--raw] */
import { readFileSync } from 'node:fs';
const D = '/tmp/claude-0/s/624242455109/scratchpad/review/seen/'; const [rec, most = '60'] = process.argv.slice(2); const RAW = process.argv.includes('--raw');
const norm = (l) => l.replace(/127\.0\.0\.1:\d+/g, 'own').replace(/blob:http:\/\/own\/[0-9a-f-]+/g, 'blob:x').replace(/v\d+\.\d+\.\d+-[0-9a-f]{10}(-new)?/g, 'BUILD')
  .replace(/\b[a-z]{1,10}[-_:](?:1[78]\d{11}|m[a-z0-9]{7})[-_a-z0-9]*/gi, 'ID').replace(/\b1[78]\d{11}\b/g, 'T').replace(/:r[0-9a-z]+:|«r[0-9a-z]+»|_r_[0-9a-z]+_/g, 'RID').replace(/data-thread-labels="\d+"/g, 'data-thread-labels="N"');
const strip = (l) => (/ > svg /.test(l) ? l.replace(/ ?aria-hidden="true"/g, '') : l);
const load = (c) => { const m = new Map(); for (const [l, n] of JSON.parse(readFileSync(D + rec + '-' + c + '.json', 'utf8'))) { const k = RAW ? l : strip(norm(l)); m.set(k, (m.get(k) || 0) + n); } return m; };
const a = load('wt-base'), b = load('wt-lane');
const only = (x, y) => [...x.keys()].filter((l) => !y.has(l));
const oa = only(a, b), ob = only(b, a);
console.log('### seen ' + rec + ': ' + a.size + ' lines in BASE, ' + b.size + ' in LANE; only in BASE ' + oa.length + ', only in LANE ' + ob.length);
// lines that are alike but for their figures are told together
const fig = (l) => l.replace(/\d+/g, '#'); const fa = new Set(oa.map(fig)), fb = new Set(ob.map(fig));
const pa = oa.filter((l) => !fb.has(fig(l))), pb = ob.filter((l) => !fa.has(fig(l)));
console.log('   alike but for figures: ' + (oa.length - pa.length) + ' / ' + (ob.length - pb.length));
for (const [n, l] of [['BASE', pa], ['LANE', pb]]) { l.slice(0, Number(most)).forEach((x) => console.log('  ' + n + ' ' + x.slice(0, 330))); if (l.length > Number(most)) console.log('  ... ' + (l.length - Number(most)) + ' more'); }
if (process.argv.includes('--figures')) for (const l of oa.filter((x) => fb.has(fig(x))).slice(0, Number(most))) console.log('  FIG  ' + l.slice(0, 300) + '\n       ' + (ob.find((x) => fig(x) === fig(l)) || '').slice(0, 300));
