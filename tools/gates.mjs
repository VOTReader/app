#!/usr/bin/env node
/* Every check that needs no browser and no test runner, in one list, side by side.

     npm run gates                 all of them (under a minute on the PC)
     npm run gates -- css budget   those with these words in their name
     npm run gates -- --list       their names and commands
     npm run gates -- --built      without building first: the tree is built

   CI's `gates` job runs this same command. A gate is one line below. `after` names the one it waits for: the checks of what
   the build writes wait for the build, and the build and the checks that read names wait for the names.
   `on`: a commit that touches such a file runs the gate (tools/commit-checks.mjs).
   Commit first: `built` compares the tree with the commit. `needs: 'history'` is left out of a shallow clone (CI). */
import { spawn, execFileSync } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.BASE_SHA && !/^0+$/.test(process.env.BASE_SHA) ? process.env.BASE_SHA : 'origin/main';
const TEXTS = /^app\/src\/main\/assets\/src\/data\//, CSS = /^app\/src\/main\/assets\/[^/]*\.css$/;
const DATA = /^app\/src\/main\/assets\/src\/(data\/|stores\/mark-shifts)|^tools\/(block-ids|mark-history)/;

/** Python's tests at the root, all but the three that read PDFs (PyMuPDF, requirements-ocr.txt). */
const pyTests = () => readdirSync(ROOT).filter((f) => /^test_.*\.py$/.test(f)).map((f) => f.slice(0, -3))
  .filter((m) => !['test_msb_pdf_diff', 'test_vot_pdf_extract', 'test_vot_pdf_render'].includes(m));

/** @type {Array<{id: string, run: string, after?: string, env?: Record<string, string>, needs?: 'history', when?: RegExp, on?: RegExp}>} */
export const GATES = [
  { id: 'names', run: 'python tools/gen-eslint-globals.py' },
  { id: 'build', after: 'names', run: 'npm run build' },
  { id: 'built', after: 'build', run: 'node tools/check-build-committed.mjs app/src/main/assets/ tools/' },
  // the code
  { id: 'lint', after: 'names', run: 'npx eslint --concurrency 3 --max-warnings 0 app/src/main/assets/src app/src/main/assets/service-worker.js tools' },
  { id: 'types', after: 'names', run: 'npx tsc --noEmit' },
  { id: 'types-data', after: 'names', run: 'npx tsc -p tsconfig.strict-data.json --noEmit' },
  { id: 'structure', after: 'names', run: 'node tools/smoke-lite.js' },
  { id: 'app-size', run: 'node tools/check-app-size.js', on: /\/src\/app\.jsx$/ },
  { id: 'type-scale', run: 'node tools/check-type-scale.js', on: CSS },
  { id: 'css-tokens', run: 'node tools/check-css-tokens.js', on: CSS },
  { id: 'python', run: `python -m unittest ${pyTests().join(' ')}` },
  // the texts, the Bibles and their timings
  { id: 'data', run: 'python check_balance.py --strict', on: TEXTS },
  { id: 'schemas', run: 'node tools/validate-schemas.js --strict', on: TEXTS },
  { id: 'bibles', run: 'node tools/bible-mends.mjs --check', on: /^app\/src\/main\/assets\/src\/data\/bible-|^tools\/bible-(mends|sums)/ },
  { id: 'footnotes', run: 'node tools/audit-footnotes.js --check', on: TEXTS },
  { id: 'block-ids', run: `node tools/block-ids.mjs --check --base ${BASE}`, on: /^app\/src\/main\/assets\/src\/data\/|^tools\/block-ids/ },
  { id: 'marks', run: 'node tools/mark-history-proof.mjs', needs: 'history', when: DATA },
  { id: 'audio-sync', run: 'node tools/check-audio-sync.js', on: /^app\/src\/main\/assets\/src\/data\/|^tools\/(check-audio-sync|audio-fragments-lib)/ },
  { id: 'bible-sync', run: 'python tools/validate-bible-sync.py --structural --all-editions', on: /^app\/src\/main\/assets\/src\/data\/bible-/ },
  { id: 'audio-manifest', run: 'node tools/check-audio-manifest.js', on: /audio-manifest|audio-renditions-lib/ },
  { id: 'editions', run: 'node tools/check-drive-edition-routing.mjs' },
  // what the build wrote, and what the phone and the site will be given
  { id: 'csp', after: 'build', run: 'node tools/sync-csp-hashes.js --check' },
  { id: 'integrity', after: 'build', run: 'node tools/check-asset-integrity.js' },
  { id: 'corpus-version', after: 'build', run: 'node tools/check-corpus-version.js --check' },
  { id: 'search-index', after: 'build', run: 'node tools/check-search-index-version.js --check' },
  { id: 'runtime-assets', after: 'build', run: 'node tools/list-runtime-src-assets.js --check' },
  { id: 'apk-assets', after: 'build', run: 'node tools/check-apk-assets.js' },
  { id: 'budget', after: 'build', run: 'node tools/check-bundle-budget.js', env: { BUDGET_BASE: BASE } },
  { id: 'web-speed', run: 'node tools/check-s22-frame-time.js' },
];

const git = (/** @type {string[]} */ ...a) => { try { return execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (_e) { return ''; } };

/** The gates these words name, with what they wait for. No words: all. */
export function choose(words, gates = GATES) {
  if (!words.length) return gates;
  const want = new Set();
  const add = (/** @type {string} */ id) => { if (want.has(id)) return; want.add(id); const g = gates.find((x) => x.id === id); if (g && g.after) add(g.after); };
  for (const w of words) {
    const hit = gates.filter((g) => g.id === w), all = hit.length ? hit : gates.filter((g) => g.id.includes(w));
    if (!all.length) throw new Error(`no gate named ${w}: npm run gates -- --list`);
    all.forEach((g) => add(g.id));
  }
  return gates.filter((g) => want.has(g.id));
}

/** Runs them, `jobs` at a time, each when the one it waits for has passed. */
export async function runGates(todo, { jobs = Math.max(3, Math.min(12, availableParallelism())), cwd = ROOT, say = console.log } = {}) {
  const began = Date.now(), waiting = [...todo], done = new Map(), bad = [];
  let live = 0;
  await new Promise((/** @type {(v?: unknown) => void} */ end) => {
    const next = () => {
      for (let i = 0; i < waiting.length && live < jobs;) {
        const g = waiting[i], dep = g.after && todo.some((t) => t.id === g.after) ? done.get(g.after) : 0;
        if (dep === undefined) { i++; continue; }
        waiting.splice(i, 1);
        if (dep !== 0) { done.set(g.id, 1); say(`-      ${g.id}: not run, ${g.after} failed`); i = 0; continue; }
        live++;
        const t = Date.now(), out = [];
        const p = spawn(g.run, { cwd, shell: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1', ...g.env }, stdio: ['ignore', 'pipe', 'pipe'] });
        p.stdout.on('data', (d) => out.push(d)); p.stderr.on('data', (d) => out.push(d));
        p.on('close', (code) => {
          live--; done.set(g.id, code === 0 ? 0 : 1);
          say(`${code === 0 ? 'ok    ' : 'FAILED'} ${g.id.padEnd(15)} ${((Date.now() - t) / 1000).toFixed(1).padStart(5)} s`);
          if (code !== 0) { bad.push(g); say(Buffer.concat(out).toString('utf8').trim().split('\n').slice(-40).map((l) => '    ' + l.slice(0, 400)).join('\n') + `\n    again: ${g.run}`); }
          next();
        });
      }
      if (!live && !waiting.length) end();
    };
    next();
  });
  say(`\n${todo.length} gates, ${Math.round((Date.now() - began) / 1000)} s: ${bad.length ? bad.length + ' failed: ' + bad.map((g) => g.id).join(', ') : 'all pass'}`);
  return bad;
}

async function main(argv) {
  const list = argv.includes('--list'), words = argv.filter((a) => !a.startsWith('--'));
  let todo = choose(words);
  if (!words.length) {
    const shallow = git('rev-parse', '--is-shallow-repository') === 'true', files = git('diff', '--name-only', `${BASE}...HEAD`).split('\n');
    todo = todo.filter((g) => !(g.needs === 'history' && shallow) && (!g.when || files.some((f) => g.when.test(f))));
  }
  if (argv.includes('--built')) todo = todo.filter((g) => !['names', 'build', 'built'].includes(g.id));
  if (list) { for (const g of todo) console.log(`${g.id.padEnd(15)} ${g.run}`); return 0; }
  return (await runGates(todo)).length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then((c) => process.exit(c), (e) => { console.error('gates: ' + e.message); process.exit(2); });
}
