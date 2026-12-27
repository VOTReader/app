// Every picture (svg / IconFrame) of each file in both copies, in order of appearance, with what is really set on the <svg> element.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
const S = '/tmp/claude-0/s/624242455109/scratchpad/';
const require = createRequire(S + 'wt-lane/package.json');
const espree = require('espree');
const parse = (code) => espree.parse(code, { ecmaVersion: 'latest', sourceType: 'module', ecmaFeatures: { jsx: true }, range: true, loc: true });
const walk = (n, f, up) => { if (!n || typeof n.type !== 'string') return; f(n, up); for (const k of Object.keys(n)) { if (k === 'loc' || k === 'range') continue; const v = n[k]; if (Array.isArray(v)) v.forEach((c) => walk(c, f, n)); else if (v && typeof v.type === 'string') walk(v, f, n); } };
const A = 'app/src/main/assets/src/';
const files = readdirSync(S + 'wt-lane/' + A, { recursive: true }).map(String).filter((f) => f.endsWith('.jsx') && !/\.test\.|harness/.test(f));
const text = (code, n) => code.slice(n.range[0], n.range[1]).replace(/\s+/g, ' ');
function valueOf(code, a, consts) {
  if (a.value === null) return true;
  if (a.value.type === 'Literal') return String(a.value.value);
  const e = a.value.expression;
  if (e.type === 'Literal') return typeof e.value === 'number' ? String(e.value) : e.value;
  return '{' + text(code, e) + '}';
}
function objOf(code, name, ast) {
  let o = null;
  walk(ast, (n) => { if (n.type === 'VariableDeclarator' && n.id.name === name && n.init) { let i = n.init; if (i.type === 'CallExpression') i = i.arguments[0]; if (i.type === 'ObjectExpression') o = i; } });
  if (!o) return { spread: name };
  const r = {};
  for (const p of o.properties) { if (p.type === 'SpreadElement') { Object.assign(r, objOf(code, p.argument.name, ast)); continue; } const k = p.key.name || p.key.value; r[k] = p.value.type === 'Literal' ? (typeof p.value.value === 'number' ? String(p.value.value) : p.value.value) : /round/.test(text(code, p.value)) ? 'round' : '{' + text(code, p.value) + '}'; }
  return r;
}
function list(copy, f) {
  const p = S + copy + '/' + A + f;
  if (!existsSync(p)) return [];
  const code = readFileSync(p, 'utf8'), ast = parse(code), out = [];
  walk(ast, (n) => {
    if (n.type !== 'JSXElement') return;
    const name = n.openingElement.name.name;
    if (name !== 'svg' && name !== 'IconFrame') return;
    let at = {};
    for (const a of n.openingElement.attributes) {
      if (a.type === 'JSXSpreadAttribute') { if (a.argument.type === 'Identifier') { const o = objOf(code, a.argument.name, ast); Object.assign(at, o); } else at['...'] = text(code, a.argument); continue; }
      const k = a.name.type === 'JSXNamespacedName' ? a.name.namespace.name + ':' + a.name.name.name : a.name.name;
      at[k] = valueOf(code, a);
    }
    if (name === 'IconFrame') {
      const { solid, w, round, cap, className, ...rest } = at;
      at = { viewBox: '0 0 24 24', 'aria-hidden': 'true' };
      if (className !== undefined) at.className = className;
      if (solid) at.fill = solid === true ? 'currentColor' : 'SOLID?' + solid;
      if (w !== undefined) { at.fill = 'none'; at.stroke = 'currentColor'; at.strokeWidth = w; }
      if (round) { at.strokeLinecap = 'round'; at.strokeLinejoin = 'round'; }
      if (cap) at.strokeLinecap = 'round';
      Object.assign(at, rest);
    }
    if (at['aria-hidden'] === true) at['aria-hidden'] = 'true';
    const kids = n.children.map((c) => text(code, c)).join('').replace(/\s+/g, ' ').replace(/> </g, '><').replace(/IconFrame/g, 'svg').trim();
    out.push({ line: n.loc.start.line, at, kids, made: name });
  });
  return out;
}
let same = 0, differ = 0, moved = 0;
for (const f of files) {
  const a = list('wt-base', f), b = list('wt-lane', f);
  if (!a.length && !b.length) continue;
  const n = Math.max(a.length, b.length);
  if (a.length !== b.length) console.log('COUNT', f, a.length, '->', b.length);
  // pair by content
  const left = [...b];
  for (const x of a) {
    let i = left.findIndex((y) => y.kids === x.kids && JSON.stringify(Object.entries(y.at).sort()) === JSON.stringify(Object.entries(x.at).sort()));
    if (i >= 0) { same++; left.splice(i, 1); continue; }
    i = left.findIndex((y) => y.kids === x.kids);
    if (i < 0) { console.log('NOT FOUND by content', f + ':' + x.line, JSON.stringify(x.at), x.kids.slice(0, 160)); moved++; continue; }
    const y = left.splice(i, 1)[0];
    const keys = new Set([...Object.keys(x.at), ...Object.keys(y.at)]);
    const d = [...keys].filter((k) => x.at[k] !== y.at[k]).map((k) => k + ': ' + x.at[k] + ' -> ' + y.at[k]);
    differ++;
    console.log('DIFF', f + ':' + x.line + '->' + y.line, d.join(' | '));
  }
  for (const y of left) console.log('NEW in lane', f + ':' + y.line, y.made, JSON.stringify(y.at), y.kids.slice(0, 160));
}
console.log({ same, differ, moved });
