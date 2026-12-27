import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
export function open(copy) {
  const require = createRequire(path.join(copy, 'package.json')); const espree = require('espree');
  const root = path.join(copy, 'app/src/main/assets/src'); const files = [];
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(jsx?|mjs)$/.test(e.name) && fs.statSync(p).size < 3e6) files.push(p); } })(root);
  const cache = new Map();
  const parse = (f) => { if (!cache.has(f)) { const txt = fs.readFileSync(f, 'utf8'); let ast = null; try { ast = espree.parse(txt, { ecmaVersion: 'latest', sourceType: 'module', ecmaFeatures: { jsx: true }, loc: true, range: true }); } catch (e) { try { ast = espree.parse(txt, { ecmaVersion: 'latest', sourceType: 'script', ecmaFeatures: { jsx: true }, loc: true, range: true }); } catch (e2) { console.error('PARSE', f, e.message); } } cache.set(f, { txt, ast }); } return cache.get(f); };
  return { root, files, parse };
}
export function visit(n, fn, parent = null) { if (!n || typeof n.type !== 'string') return; fn(n, parent); for (const k of Object.keys(n)) { if (k === 'loc' || k === 'range' || k === 'parent') continue; const v = n[k]; if (Array.isArray(v)) v.forEach((x) => x && typeof x === 'object' && visit(x, fn, n)); else if (v && typeof v === 'object' && typeof v.type === 'string') visit(v, fn, n); } }
