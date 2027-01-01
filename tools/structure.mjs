#!/usr/bin/env node
/* The app's structure, read off its source in a second: every collection has its data file, no module imports itself in a
   circle, every module is in a bundle, and every page function the phone app calls has a receiver.

     node tools/structure.mjs     says what is wrong, exit 1 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkKtEvents } from './kt-events-check.mjs';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'app', 'src', 'main', 'assets', 'src');
const ENTRIES = ['stores/_entry-b.js', 'renderer/_entry.js', 'ui/_entry-d.js', 'search/worker.js', 'ui/jsx-inject.js'];
/** In no bundle, and how the page gets it instead. */
const OUTSIDE = ['ui/a11y/axe-run.js'];   // the accessibility tools put it into a live page
const TESTS = /\.test\.|\.fixture\.|(^|\/)fixtures?\/|-harness\.|(^|\/)test-utils/;
const IMPORT = /(import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|(import)\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;

const all = (/** @type {string} */ dir) => /** @type {string[]} */ (readdirSync(join(SRC, dir)).flatMap((n) => { const p = posix.join(dir, n); return statSync(join(SRC, p)).isDirectory() ? all(p) : /\.(m?js|jsx)$/.test(n) ? [p] : []; }));
const issues = /** @type {string[]} */ ([]);

// the collections
const linked = [...readFileSync(join(SRC, 'data/scripture-resolution.js'), 'utf8').matchAll(/(?:globalName|prefaceGlobal):\s*'([A-Z_][A-Z0-9_]*)'/g)].map((m) => m[1]);
const declared = new Set(readdirSync(join(SRC, 'data')).filter((f) => f.endsWith('.js')).flatMap((f) => [...readFileSync(join(SRC, 'data', f), 'utf8').matchAll(/^(?:export\s+)?(?:const|let|var)\s+([A-Z_][A-Z0-9_]*)\s*=/gm)].map((m) => m[1])));
if (!linked.length) issues.push('data/scripture-resolution.js names no collection: COLLECTIONS is not as this reads it');
for (const name of new Set(linked)) if (!declared.has(name)) issues.push('COLLECTIONS names ' + name + ', and no file in src/data has it');

// the modules: what each imports, those of it that it needs while it loads, and which of them nothing reaches
const graph = /** @type {Map<string, {all: string[], first: string[]}>} */ (new Map());
const read = (/** @type {string} */ file) => {
  const out = { all: /** @type {string[]} */ ([]), first: /** @type {string[]} */ ([]) };
  graph.set(file, out);
  for (const m of readFileSync(join(SRC, file), 'utf8').matchAll(IMPORT)) {
    const said = m[2] || m[4] || m[5];
    if (!said.startsWith('.')) continue;
    const at = posix.normalize(posix.join(posix.dirname(file), said)), to = [at, at + '.js', at + '.jsx', at + '/index.js'].find((c) => existsSync(join(SRC, c)) && statSync(join(SRC, c)).isFile());
    if (!to) continue;
    out.all.push(to); if (m[1] || m[3]) out.first.push(to);
    if (!graph.has(to)) read(to);
  }
};
for (const e of ENTRIES) if (!graph.has(e)) read(e);
for (const f of all('.')) if (!graph.has(f) && !TESTS.test(f) && !f.startsWith('data/') && !OUTSIDE.includes(f)) issues.push(f + ' is in no bundle: nothing imports it');
const done = new Set(), path = /** @type {string[]} */ ([]);
const round = (/** @type {string} */ f) => {
  if (path.includes(f)) { issues.push('a circle of imports: ' + [...path.slice(path.indexOf(f)), f].join(' > ')); return; }
  if (done.has(f)) return;
  done.add(f); path.push(f); for (const d of graph.get(f)?.first || []) round(d); path.pop();
};
for (const e of ENTRIES) round(e);

// the phone app's calls
issues.push(...checkKtEvents().issues);

if (issues.length) { console.error(issues.map((i) => '  ' + i).join('\n')); process.exit(1); }
console.log('structure: ' + graph.size + ' modules, ' + new Set(linked).size + ' collections, all as they should be');
