/* the functions that the lane changed (or that hold a changed line) and that no walk of mine has run yet: node tools/uncovered.mjs [file part] */
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
const S = '/tmp/claude-0/s/624242455109/scratchpad/', C = S + 'review/cover/', SRC = 'app/src/main/assets/src/';
const req = createRequire(S + 'wt-lane/package.json'); const espree = req('espree'); const { TraceMap, originalPositionFor } = req('@jridgewell/trace-mapping');
const walk = (n, f) => { if (!n || typeof n.type !== 'string') return; f(n); for (const k in n) { if (k === 'range' || k === 'loc') continue; const v = n[k]; if (Array.isArray(v)) for (const x of v) walk(x, f); else if (v && typeof v.type === 'string') walk(v, f); } };
const fns = (code, o) => { const out = []; walk(espree.parse(code, { ecmaVersion: 'latest', range: true, loc: true, ...o }), (n) => { if (/Function/.test(n.type)) out.push(n); }); return out; };
const ran = { b: new Set(), c: new Set(), d: new Set() }; let walks = 0;
if (existsSync(C + 'ran.jsonl')) for (const l of readFileSync(C + 'ran.jsonl', 'utf8').split('\n')) if (l) { const r = JSON.parse(l); walks++; for (const b of ['b', 'c', 'd']) for (const x of r[b]) ran[b].add(x); }
/** file -> [{line, col, run}] of every function that ships */
const cache = C + 'fns.json'; let ships;
if (existsSync(cache)) ships = JSON.parse(readFileSync(cache, 'utf8')); else {
  ships = [];
  for (const b of ['b', 'c', 'd']) {
    const code = readFileSync(C + 'bundle-' + b + '.js', 'utf8'), map = new TraceMap(readFileSync(C + 'bundle-' + b + '.js.map', 'utf8'));
    const starts = [0]; for (let i = 0; i < code.length; i++) if (code[i] === '\n') starts.push(i + 1);
    const at = (o) => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (starts[m] <= o) lo = m; else hi = m - 1; } return { line: lo + 1, column: o - starts[lo] }; };
    for (const f of fns(code, { sourceType: 'script' })) { const p = originalPositionFor(map, at(f.range[0])); ships.push([b, f.range[0], f.range[1], p.source ? p.source.replace(/^.*?assets\/src\//, '') : '', p.line, p.column]); }
  }
  writeFileSync(cache, JSON.stringify(ships));
}
const byEnd = { b: new Map(), c: new Map(), d: new Map() }; for (const b of ['b', 'c', 'd']) for (const r of ran[b]) { const [s, e] = r.split('-').map(Number); if (!byEnd[b].has(e)) byEnd[b].set(e, []); byEnd[b].get(e).push(s); }
const near = (list, x) => (list ? list.some((s) => Math.abs(s - x) <= 40) : false);
const files = new Map(); for (const [b, s, e, src, line, col] of ships) { if (!src) continue; if (!files.has(src)) files.set(src, []); files.get(src).push({ b, line, col, run: near(byEnd[b].get(e), s), size: e - s }); }
const diff = execFileSync('git', ['-C', '/home/user/app', 'diff', '-U0', '3a6efe942..a51dab369', '--', SRC], { encoding: 'utf8', maxBuffer: 1 << 28 });
const changed = new Map(); let cur = null; for (const l of diff.split('\n')) { if (l.startsWith('+++ ')) { cur = l.slice(6).replace(SRC, ''); if (!changed.has(cur)) changed.set(cur, []); } else if (l.startsWith('@@')) { const m = /\+(\d+)(?:,(\d+))?/.exec(l); const n = m[2] === undefined ? 1 : Number(m[2]); changed.get(cur).push([Number(m[1]), n ? Number(m[1]) + n - 1 : Number(m[1])]); } }
let all = 0, not = 0; const want = process.argv[2] || '';
for (const [f, hunks] of [...changed].sort()) {
  if (/\.test\.|fixture|harness/.test(f) || !/\.jsx?$/.test(f) || !f.includes(want) || !existsSync(S + 'wt-lane/' + SRC + f)) continue;
  const code = readFileSync(S + 'wt-lane/' + SRC + f, 'utf8'); let src; try { src = fns(code, { sourceType: 'module', ecmaFeatures: { jsx: true } }); } catch (e) { console.log(f, 'NOT READ', e.message); continue; }
  const lines = code.split('\n'), mini = files.get(f) || []; const out = [];
  const isComment = (n) => /^\s*(\/\/|\/?\*|\*)/.test(lines[n - 1] || '') || !(lines[n - 1] || '').trim() || /^import |^export \{|^\} from/.test(lines[n - 1] || '');
  const picked = new Set(); for (const [a, z] of hunks) for (let n = a; n <= z; n++) { if (isComment(n)) continue; let best = null; for (const x of src) if (x.loc.start.line <= n && x.loc.end.line >= n && (!best || x.range[1] - x.range[0] < best.range[1] - best.range[0])) best = x; if (best) picked.add(best); }
  for (const x of picked) { all++; const m = mini.filter((q) => q.line === x.loc.start.line).sort((p, q) => Math.abs(p.col - x.loc.start.column) - Math.abs(q.col - x.loc.start.column))[0]; if (m && m.run) continue; not++; out.push((m ? '' : '(inlined or not found) ') + x.loc.start.line + ': ' + lines[x.loc.start.line - 1].trim().slice(0, 130)); }
  if (out.length) console.log(f + '\n   ' + out.join('\n   '));
}
console.log('walks', walks, 'changed functions', all, 'not run yet', not);
