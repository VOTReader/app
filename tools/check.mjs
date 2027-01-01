#!/usr/bin/env node
/* Everything that has to hold, in one list, and of it only what a change can touch.

     npm run check                  what this branch changes against origin/main, uncommitted edits too
     npm run check -- lint tabs     these, by name: a check, a walk, or a test file
     npm run check -- all           the whole list
     npm run check -- list          the names

   npm run ship asks the same of what it puts on main, once; nobody has to run this first. Here it builds this tree, there the
   ship has (--built). A check is one line below:
   `on` names the files that wake it. Walks are in walks.mjs, unit tests beside their files (touched.mjs picks them). */
import { constants, setPriority, tmpdir } from 'node:os';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { isBuilt, MIXED, sameByHand } from './built.mjs';
import { touchedTests } from './touched.mjs';
import { WALKS, runWalks, walksFor } from './walks.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = /^app\/src\/main\/assets\/(?!.*\.test\.jsx?$)/, DATA = /^app\/src\/main\/assets\/src\/data\//, CODE = /\.(m?js|jsx)$/;
const KOTLIN = /^(app\/src\/(main|test)\/.*\.kt|app\/src\/main\/(AndroidManifest\.xml|res\/.*)|app\/build\.gradle\.kts|gradle\/libs\.versions\.toml)$/;
const WIN = process.platform === 'win32', NEVER = /(?!)/;

/** @type {Array<{id: string, run: string, on: RegExp, base?: boolean}>} */
export const CHECKS = [
  // the code
  { id: 'types', run: 'npx tsc --noEmit && npx tsc -p tsconfig.strict-data.json --noEmit', on: /^(app\/src\/main\/assets\/src|tools)\/.*\.(m?js|jsx|d\.ts)$|^tsconfig/ },
  { id: 'structure', run: 'node tools/structure.mjs', on: /^app\/src\/main\/(assets\/src\/(?!data\/bible-).*\.jsx?$|.*\.kt$)/ },
  { id: 'shared-state', run: 'node tools/check-bundle-state.js', on: /^app\/src\/main\/assets\/src\/(?!data\/).*\.jsx?$/ },
  { id: 'css-names', run: 'node tools/check-css-tokens.js', on: /\.css$|^app\/src\/main\/assets\/(index\.html|src\/styles\/)/ },
  // the texts, the Bibles and their timings
  { id: 'data', run: 'python check_balance.py --strict', on: DATA },
  { id: 'schemas', run: 'node tools/validate-schemas.js --strict', on: DATA },
  { id: 'footnotes', run: 'node tools/audit-footnotes.js --check', on: DATA },
  { id: 'block-ids', run: 'node tools/block-ids.mjs --check --base', base: true, on: /^app\/src\/main\/assets\/src\/data\/|^tools\/block-ids/ },
  { id: 'audio-sync', run: 'node tools/check-audio-sync.js', on: /^app\/src\/main\/assets\/src\/data\/|^tools\/(check-audio-sync|audio-fragments-lib)/ },
  { id: 'audio-manifest', run: 'node tools/check-audio-manifest.js && node tools/check-drive-edition-routing.mjs', on: /audio-(manifest|renditions-lib|track)/ },
  { id: 'bibles', run: 'node tools/bible-mends.mjs --check && node tools/gen-restored-nt.mjs --check', on: /^app\/src\/main\/assets\/src\/data\/(bible-|books\.js|matthew-plain)|^tools\/(bible-(mends|sums)|gen-restored)/ },
  { id: 'bible-sync', run: 'python tools/validate-bible-sync.py --structural --all-editions', on: /^app\/src\/main\/assets\/src\/data\/bible-/ },
  // (a thousand searches whose text has to come up; a change of the ranking is judged by all five thousand first: npm run bench)
  { id: 'search-bench', run: 'npm run -s bench -- --quick', on: /^app\/src\/main\/assets\/(search-[\w-]+\.json|semantic\/|src\/search\/(?!.*(test|fixture)\.js$|(recent-searches|suggest|seen|cache|shares|bytes|worker|worker-client|warm-at-launch|notes-index)\.js$))|^tools\/search-bench/ },
  { id: 'marks', run: 'node tools/mark-history-proof.mjs', on: /\/stores\/(mark-shifts|corpus-mark-remap)\.js$|^tools\/(gen-mark-shifts|mark-history-proof)/ },
  // what the build wrote, and what the phone and the site will be given
  { id: 'hashes', run: 'node tools/check-asset-integrity.js && node tools/sync-csp-hashes.js --check', on: APP },
  { id: 'versions', run: 'node tools/check-corpus-version.js --check && node tools/check-search-index-version.js --check', on: APP },
  { id: 'files', run: 'node tools/list-runtime-src-assets.js --check && node tools/check-apk-assets.js', on: /^app\/(build\.gradle\.kts$|src\/main\/assets\/(?!.*\.test\.jsx?$))/ },
  { id: 'kotlin', run: (WIN ? 'gradlew.bat' : './gradlew') + ' -q :app:testDebugUnitTest', on: KOTLIN },
  // by name only, Mondays at night (D:/Swarm/tools/vot-publish.py): the websites' pages as they are today, and every test with the clock 400 days ahead
  { id: 'site-links', run: 'python tools/fetch-site-pages.py && npx vitest run app/src/main/assets/src/utils/site-link.test.js', on: NEVER },
  { id: 'clock', run: 'npm run -s test:clock -- +400d --tz America/Denver', on: NEVER },
];

/** What a change has to pass. @param {string} root @param {string[]} files changed by hand, from the root */
export function planFor(root, files) {
  const has = (/** @type {string} */ f) => existsSync(join(root, f));
  const python = files.map((f) => (/^(?:tools\/)?(?:test_)?([^/]+)\.py$/.exec(f) || [])[1]).filter(Boolean).map((n) => 'test_' + n.replace(/-/g, '_')).filter((m) => has(m + '.py'));
  return {
    checks: CHECKS.filter((c) => files.some((f) => c.on.test(f))),
    lint: files.some((f) => /^(eslint\.config\.js|tools\/eslint-globals\.generated\.js)$/.test(f)) ? ['app/src/main/assets/src', 'app/src/main/assets/service-worker.js', 'tools']
      : files.filter((f) => CODE.test(f) && !isBuilt(f) && has(f)),
    tests: touchedTests(root, files), walks: walksFor(files), python: [...new Set(python)],
  };
}
/** All of it. @param {string} root */
const whole = (root) => ({ checks: CHECKS.filter((c) => c.on !== NEVER), lint: ['app/src/main/assets/src', 'app/src/main/assets/service-worker.js', 'tools'], tests: ['all'], walks: WALKS,
  python: readdirSync(root).filter((f) => /^test_.*\.py$/.test(f)).map((f) => f.slice(0, -3)).filter((m) => !['test_msb_pdf_diff', 'test_vot_pdf_extract', 'test_vot_pdf_render'].includes(m)) });   // those three read PDFs (requirements-ocr.txt)

/** Runs a line; resolves its exit code and its words. */
const sh = (/** @type {string} */ cwd, /** @type {string} */ line, /** @type {Record<string, string>} */ env = {}) => new Promise((/** @type {(r: {code: number, said: string}) => void} */ done) => {
  const out = [], p = spawn(line, { cwd, shell: true, env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', FORCE_COLOR: '0', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  p.stdout.on('data', (d) => out.push(d)); p.stderr.on('data', (d) => out.push(d));
  p.on('close', (code) => done({ code: code ?? 1, said: Buffer.concat(out).toString('utf8') }));
});

/** The unit tests. A file that fails runs once more by itself: a fault of the app fails again, one of a busy machine does not. */
async function unit(/** @type {string} */ root, /** @type {string[]} */ files) {
  const dir = mkdtempSync(join(tmpdir(), 'vot-check-')), report = join(dir, 'run.json'), list = join(dir, 'files.json');
  const vitest = (/** @type {string[]} */ some, /** @type {Record<string, string>} */ env = {}) => {
    if (some[0] !== 'all') { writeFileSync(list, JSON.stringify(some)); env.VOT_VITEST_FILES = list; }
    return sh(root, 'npx vitest run --reporter=dot --reporter=json --outputFile.json="' + report + '" --silent=passed-only', env);
  };
  try {
    const first = await vitest(files);
    if (first.code === 0) return first;
    /** @type {any[]} */ const red = existsSync(report) ? JSON.parse(readFileSync(report, 'utf8')).testResults.filter((/** @type {any} */ f) => f.status === 'failed') : [];
    if (!red.length || red.length > 12) return first;
    return await vitest(red.map((f) => String(f.name).replace(/\\/g, '/').slice(root.length + 1)), { VOT_VITEST_PLAIN: '1', VOT_VITEST_WORKERS: '4' });
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** Runs a plan, side by side. @param {ReturnType<typeof planFor>} plan @param {{root?: string, base?: string, say?: (s: string) => void}} [o]
 *  @returns {Promise<string[]>} the names of what failed */
export async function run(plan, { root = ROOT, base = 'origin/main', say = console.log } = {}) {
  const began = Date.now(), bad = /** @type {string[]} */ ([]);
  const one = async (/** @type {string} */ id, /** @type {Promise<{code: number, said: string}>} */ work, /** @type {string} */ again) => {
    const t = Date.now(), { code, said } = await work, secs = ((Date.now() - t) / 1000).toFixed(1).padStart(5);
    say((code === 0 ? 'ok     ' : 'FAILED ') + id.padEnd(15) + secs + ' s');
    if (code !== 0) { bad.push(id); say(said.trim().split('\n').slice(-60).map((l) => '    ' + l.slice(0, 400)).join('\n') + '\n    again: ' + again); }
  };
  const quote = (/** @type {string[]} */ some) => some.map((f) => '"' + f + '"').join(' ');
  // The PC runs other things too, and all of it at once once had it beeping (2026-12-31): three checks at a time, a few
  // workers and browsers, behind whatever he is doing; many walks wait until the unit tests are through.
  try { setPriority(constants.priority.PRIORITY_BELOW_NORMAL); } catch (_e) { /* then as it is */ }
  const todo = [
    ...plan.checks.map((c) => () => one(c.id, sh(root, c.run + (c.base ? ' ' + base : '')), 'npm run check -- ' + c.id)),
    plan.lint.length && (() => one('lint', sh(root, 'npx eslint --no-warn-ignored --max-warnings 0 ' + (plan.lint.length > 60 ? 'app/src/main/assets/src app/src/main/assets/service-worker.js tools' : quote(plan.lint))), 'npx eslint ' + plan.lint.slice(0, 5).join(' '))),
    plan.python.length && (() => one('python', sh(root, 'python -m unittest ' + plan.python.join(' ')), 'python -m unittest ' + plan.python.slice(0, 5).join(' '))),
  ].filter((t) => typeof t === 'function');
  const lane = async () => { for (let t = todo.shift(); t; t = todo.shift()) await t(); };
  const tests = plan.tests.length ? one(plan.tests[0] === 'all' ? 'unit tests' : plan.tests.length + ' unit tests', unit(root, plan.tests), 'npx vitest run FILE') : null;
  const walked = async () => { if (plan.walks.length > 6) await tests; if (plan.walks.length) bad.push(...await runWalks(plan.walks, { root, say })); };
  await Promise.all([lane(), lane(), lane(), tests, walked()]);
  say(Math.round((Date.now() - began) / 1000) + ' s: ' + (bad.length ? 'FAILED: ' + bad.join(', ') : 'all pass'));
  return bad;
}

/** What a branch and the tree on top of it change by hand. @param {string} root @param {string} base */
export function changedFiles(root, base) {
  const git = (/** @type {string[]} */ ...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
  const from = git('merge-base', base, 'HEAD').trim();
  const files = [...git('diff', '--name-only', '--no-renames', from).split('\n'), ...git('ls-files', '-o', '--exclude-standard').split('\n')].filter(Boolean);
  return [...new Set(files)].filter((f) => {
    if (!MIXED.includes(f)) return !isBuilt(f);
    try { return !sameByHand(git('show', from + ':' + f), readFileSync(join(root, f), 'utf8')); } catch (_e) { return true; }
  });
}

async function main(/** @type {string[]} */ argv) {
  const at = argv.indexOf('--base'), base = at < 0 ? 'origin/main' : argv.splice(at, 2)[1], built = argv.includes('--built'), words = argv.filter((a) => !a.startsWith('--'));
  if (words[0] === 'list') { for (const c of CHECKS) console.log(c.id.padEnd(16) + c.run); for (const w of WALKS) console.log(w.id.padEnd(16) + w.proves); return 0; }
  let plan;
  if (words[0] === 'all') plan = whole(ROOT);
  else if (words.length) {
    const tests = words.filter((w) => /\.test\.jsx?$/.test(w)), names = words.filter((w) => !tests.includes(w)), all = whole(ROOT);
    const checks = CHECKS.filter((c) => names.includes(c.id)), walks = WALKS.filter((w) => names.some((n) => w.id === n || w.id.startsWith(n + '-')));
    const unknown = names.filter((n) => !['lint', 'python', 'tests'].includes(n) && !checks.some((c) => c.id === n) && !walks.some((w) => w.id === n || w.id.startsWith(n + '-')));
    if (unknown.length) throw new Error('nothing named ' + unknown.join(', ') + ': npm run check -- list');
    plan = { checks, walks, tests: names.includes('tests') ? ['all'] : tests, lint: names.includes('lint') ? all.lint : [], python: names.includes('python') ? all.python : [] };
  } else {
    const files = changedFiles(ROOT, base);
    plan = planFor(ROOT, files);
    console.log(files.length + ' files changed: ' + [...plan.checks.map((c) => c.id), plan.lint.length && 'lint', plan.tests.length && plan.tests.length + ' unit tests', plan.python.length && 'python', ...plan.walks.map((w) => w.id)].filter(Boolean).join(', '));
  }
  if (!built && (plan.walks.length || plan.checks.some((c) => ['hashes', 'versions', 'files'].includes(c.id)))) {
    const { code, said } = await sh(ROOT, 'python tools/gen-eslint-globals.py && npm run -s build');
    console.log(said.trim().split('\n').slice(-30).join('\n'));
    if (code !== 0) return 1;
  }
  return (await run(plan, { base })).length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2)).then((c) => process.exit(c), (e) => { console.error('check: ' + (e.message || e)); process.exit(2); });
