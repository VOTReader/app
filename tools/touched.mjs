/* Which unit tests can a change touch? Those that reach a changed file: by importing it, by importing what imports it, or by
   naming it (a test that reads app.css or runs tools/build.py has that name in its text). A test that walks over whole
   folders is asked at any change of the app or the tools. One second for the whole repository, nothing to keep up to date. */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, posix } from 'node:path';

const CODE = /\.(m?js|jsx)$/, TEST = /\.test\.(m?js|jsx)$/, WRITTEN = /\/dist\/|\/vendor\/|\.min\.js$|\/src\/data\/(bible-|books|audio-sync|scripture-web-data)/;
const IMPORT = /(?:^|[^\w$.])(?:import|export)\s*(?:[\w$*\s{},]*?from\s*)?['"]([^'"\n]+)['"]|import\(\s*(?:\/\*.*?\*\/\s*)?['"`]([^'"`\n]+)['"`]\s*\)|require\(\s*['"]([^'"\n]+)['"]\s*\)|vi\.(?:do)?[mM]ock\(\s*['"]([^'"\n]+)['"]/g;
const LOADED = /import\([^\n]*?([\w.-]+\.m?jsx?)['"`]/g;   // import(pathToFileURL(join(ASSETS, 'src/data/canon-books.js')))
const NAMED = /[\w.$-]+\.(?:m?js|jsx|css|html|json|webmanifest|py|kt|kts|xml|yml|lock|svg|d\.ts)\b/g;
const WALKS_FOLDERS = /readdirSync|globSync|ls-files|import\.meta\.glob/;
/** Every test, whatever they import. */
const ALL = /^(vitest\.(config|setup)\.js|package(-lock)?\.json|tools\/[\w-]+\.setup\.js)$/;

const inside = (/** @type {string} */ f) => /^(app\/src\/main\/assets|tools|relay|votes|mail)\//.test(f);

/** What each test reaches. @param {string} root @param {string[]} [files] files that may be gone from the tree by now */
export function graph(root, files = []) {
  const known = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 }).split('\n').filter(Boolean);
  const there = new Set(known), tests = known.filter((f) => TEST.test(f) && read(root, f) !== null);
  /** @type {Map<string, string[]>} */ const byName = new Map();
  for (const f of [...known, ...files]) { const n = posix.basename(f); byName.set(n, [...new Set([...(byName.get(n) || []), f])]); }

  const named = (/** @type {string} */ n) => { const at = byName.get(posix.basename(n)) || []; return at.length <= 3 ? at : []; };
  // what vitest.setup.js puts on the page under its bare name, a file that uses the name needs
  /** @type {Map<string, string>} */ const handed = new Map();
  for (const [, names, from] of (read(root, 'vitest.setup.js') || '').matchAll(/^import \{([^}]+)\} from '\.\/([^']+)'/gm)) for (const n of names.split(',')) handed.set(n.trim(), from);
  const bare = handed.size ? new RegExp('\\b(?:' + [...handed.keys()].join('|') + ')\\b', 'g') : null;

  /** @type {Map<string, Set<string>>} */ const needs = new Map();
  const needsOf = (/** @type {string} */ f) => {
    const had = needs.get(f);
    if (had) return had;
    /** @type {Set<string>} */ const out = new Set();
    needs.set(f, out);
    const src = CODE.test(f) && !WRITTEN.test(f) ? read(root, f) : null;
    if (src === null) return out;
    for (const m of src.matchAll(IMPORT)) {
      const said = m[1] || m[2] || m[3] || m[4];
      if (!said || !said.startsWith('.')) continue;
      const at = posix.normalize(posix.join(posix.dirname(f), said.split('?')[0]));
      for (const c of [at, at + '.js', at + '.jsx', at + '.mjs', at + '/index.js']) if (there.has(c) || files.includes(c)) { out.add(c); break; }
    }
    for (const [, n] of src.matchAll(LOADED)) named(n).forEach((x) => out.add(x));
    if (bare) for (const [n] of src.matchAll(bare)) out.add(/** @type {string} */ (handed.get(n)));
    if (TEST.test(f)) for (const [n] of src.matchAll(NAMED)) named(n).forEach((x) => out.add(x));
    return out;
  };

  const reach = (/** @type {string} */ t) => {
    const seen = new Set([t]), next = [t];
    for (let f = next.pop(); f; f = next.pop()) for (const d of needsOf(f)) if (!seen.has(d)) { seen.add(d); next.push(d); }
    return seen;
  };
  return { tests, reach };
}

/** The tests these files can touch. @param {string} root @param {string[]} files changed files, from the root @returns {string[]} */
export function touchedTests(root, files) {
  const { tests, reach } = graph(root, files);
  if (files.some((f) => ALL.test(f))) return tests;
  const folders = files.some((f) => inside(f) && !TEST.test(f));
  return tests.filter((t) => { if (folders && WALKS_FOLDERS.test(read(root, t) || '')) return true; const seen = reach(t); return files.some((f) => seen.has(f)); });
}

const texts = new Map();
function read(/** @type {string} */ root, /** @type {string} */ f) {
  const at = join(root, f);
  if (!texts.has(at)) { try { texts.set(at, readFileSync(at, 'utf8')); } catch (_e) { texts.set(at, null); } }
  return /** @type {string | null} */ (texts.get(at));
}
