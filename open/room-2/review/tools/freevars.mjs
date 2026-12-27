// free variables of each built bundle, compared between the two copies
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
const require = createRequire('/tmp/claude-0/s/624242455109/scratchpad/wt-base/package.json');
const espree = require('espree');
const { analyze } = require('eslint-scope');
const S = '/tmp/claude-0/s/624242455109/scratchpad/';
const out = {};
for (const copy of ['wt-base', 'wt-lane']) for (const b of ['bundle-b', 'bundle-c', 'bundle-d', 'bundle-w']) {
  const code = readFileSync(S + copy + '/app/src/main/assets/dist/' + b + '.js', 'utf8');
  const ast = espree.parse(code, { ecmaVersion: 2022, sourceType: 'script', range: true });
  const sm = analyze(ast, { ecmaVersion: 2022, sourceType: 'script' });
  const g = sm.globalScope, free = {};
  for (const r of g.through) { const n = r.identifier.name; const e = free[n] || (free[n] = { read: 0, write: 0, typeof: 0 }); if (r.isWrite()) e.write++; else e.read++; }
  // typeof X guards
  const re = /typeof ([A-Za-z_$][\w$]*)/g; let m; const tof = {}; while ((m = re.exec(code))) tof[m[1]] = (tof[m[1]] || 0) + 1;
  for (const n in free) free[n].typeof = tof[n] || 0;
  const declared = g.variables.map((v) => v.name);
  out[copy + '/' + b] = { free, declared };
}
writeFileSync(S + 'review/freevars.json', JSON.stringify(out, null, 1));
for (const b of ['bundle-b', 'bundle-c', 'bundle-d', 'bundle-w']) {
  const A = out['wt-base/' + b].free, B = out['wt-lane/' + b].free;
  console.log('==', b, 'free names', Object.keys(A).length, '->', Object.keys(B).length, 'declared', out['wt-base/' + b].declared, out['wt-lane/' + b].declared);
  console.log('  gone:', Object.keys(A).filter((n) => !B[n]).map((n) => n + JSON.stringify(A[n])).join(' ') || 'none');
  console.log('  new :', Object.keys(B).filter((n) => !A[n]).map((n) => n + JSON.stringify(B[n])).join(' ') || 'none');
  const ch = Object.keys(B).filter((n) => A[n] && JSON.stringify(A[n]) !== JSON.stringify(B[n]));
  console.log('  other counts:', ch.map((n) => n + ' ' + A[n].read + '/' + A[n].typeof + '->' + B[n].read + '/' + B[n].typeof).join(', '));
}
