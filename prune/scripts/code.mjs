import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire('/home/user/app/package.json');
const espree = require('espree');
const R = process.cwd(), SRC = join(R, 'app/src/main/assets/src');
const test = (p) => /\.test\.|fixture|-harness\.|test-utils|__tests__/.test(p);
const files = []; (function w(d) { for (const n of readdirSync(d)) { const f = join(d, n); if (statSync(f).isDirectory()) { if (n !== 'data' || true) w(f); } else if (/\.jsx?$/.test(n) && statSync(f).size < 400000) files.push(f); } })(SRC);
const IDX = readFileSync(join(R, 'app/src/main/assets/index.html'), 'utf8') + readFileSync(join(R, 'app/src/main/assets/service-worker.js'), 'utf8');
const kt = require('child_process').execSync("cat $(git ls-files 'app/src/main/*.kt')", { cwd: R, maxBuffer: 1e8 }).toString();
const uses = new Map(), decl = [];   // name -> Map(file -> count) of identifiers read in shipped code
const lines = {}; let bad = 0;
const add = (m, n, f) => { if (!m.has(n)) m.set(n, new Map()); const x = m.get(n); x.set(f, (x.get(f) || 0) + 1); };
const members = [];
for (const f of files) {
  const p = relative(SRC, f); const s = readFileSync(f, 'utf8'); const code = s.replace(/import\((?=\/)/g, 'import(');
  if (test(p)) continue;
  let ast; try { ast = espree.parse(code, { ecmaVersion: 'latest', sourceType: 'module', ecmaFeatures: { jsx: true }, loc: true }); } catch (e) { bad++; console.log('unparsed', p, e.message); continue; }
  const entry = /_entry|jsx-inject/.test(p);
  (function v(n, par, key) {
    if (!n || typeof n.type !== 'string') return;
    if (n.type === 'ImportDeclaration' || n.type === 'ExportSpecifier') return;
    if (n.type === 'Identifier' || n.type === 'JSXIdentifier') {
      const isDecl = (par.type === 'VariableDeclarator' && key === 'id') || (/Function/.test(par.type) && key === 'id') || (par.type === 'ClassDeclaration' && key === 'id') || (par.type === 'Property' && key === 'key' && !par.computed && !par.shorthand) || (par.type === 'MethodDefinition' && key === 'key');
      if (!isDecl && !entry) add(uses, n.name, p);
    }
    if (n.type === 'Literal' && typeof n.value === 'string' && /^[A-Za-z_$][\w$]*$/.test(n.value) && !entry) add(uses, n.value, p);
    if (n.type === 'ExportNamedDeclaration' && n.declaration) { const d = n.declaration; const ns = d.declarations ? d.declarations.flatMap((x) => x.id.type === 'Identifier' ? [[x.id.name, x]] : []) : d.id ? [[d.id.name, d]] : []; for (const [name, x] of ns) decl.push({ name, p, line: n.loc.start.line, size: x.end - x.start }); }
    if (n.type === 'Property' && !n.computed && /FunctionExpression/.test(n.value.type) && /^(stores|utils|data|search)\//.test(p)) members.push({ name: n.key.name || n.key.value, p, line: n.loc.start.line, size: n.end - n.start });
    for (const k of Object.keys(n)) { if (k === 'loc' || k === 'range' || k === 'parent') continue; const c = n[k]; if (Array.isArray(c)) c.forEach((x) => v(x, n, k)); else if (c && typeof c.type === 'string') v(c, n, k); }
  })(ast, {}, '');
}
const word = (t) => new Set(t.match(/[A-Za-z_$][\w$]*/g)); const I = word(IDX), K = word(kt);
const tools = word(readdirSync(join(R, 'tools')).filter((n) => /\.m?js$/.test(n) && !/test|generated/.test(n)).map((n) => readFileSync(join(R, 'tools', n), 'utf8')).join('\n'));
const show = (list, t) => { list = list.filter((d) => !uses.has(d.name) && !I.has(d.name) && !K.has(d.name)); console.log(`== ${t}: ${list.length}, ${list.reduce((a, d) => a + d.size, 0)} bytes of source`); for (const d of list.sort((a, b) => b.size - a.size)) console.log(d.size, d.name, d.p + ':' + d.line, tools.has(d.name) ? '(a tool names it)' : ''); };
show(decl, 'exports no shipped code reads'); show(members, 'methods no shipped code calls'); console.log('unparsed', bad);
