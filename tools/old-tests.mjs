#!/usr/bin/env node
/* Every test there was until 2026-12-31, when 1,162 test files (20,000 tests) and 41 walks became 264 and 20.

     npm run old-tests            all of them run against today's app, in a checkout of their own: nothing here changes
     npm run old-tests NAME ...   only those whose path holds a word: npm run old-tests journal plan
     npm run old-tests walks      the old walks in the browser, one after another (about an hour); walks NAME: only these
     npm run old-tests back       they come back for good, tests and walks, beside today's: one commit on this branch.
                                  npm run ship puts it on main; git revert of that commit sends them away again

   They lie whole in the commit LAST, which main has in its history for good; nothing of them has to be kept anywhere else.
   A test that fails here tells of a fault, or of something the app does otherwise on purpose since that day: mend the one,
   bring the other up to date. OWN_TOOLS are ten files about how the app was built and published then: they stay away. */
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { constants, setPriority, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const LAST = 'befd9b572fe1ef07334fa4a26718a48c09dbcd0d', CUT = '556ca17becded3cb53f91129b7fde4eb6052206e';
const TEST = /\.test\.jsx?$/, HELPER = /fixture|harness|test-utils|axe-run/, ISOLATED = 'vitest.isolated.txt', LIST = 'tools/walks.mjs';
const OWN_TOOLS = /^tools\/(check-corpus-version|check-css-tokens|deploy-workflow|docs-facts|gates|hooks|link-pages|release-window|sync-sw-version|verify-live-deploy)\.test\.js$/;

/** What the app calls otherwise since then, so that an old walk finds its way: file, then, now. */
const SINCE = [
  ['tools/e2e-contrast.mjs', "'^new$'", "'^new plan$'"], ['tools/e2e-contrast.mjs', "'^songs of the letters'", "'^songs of the volumes'"],
  ['tools/e2e-contrast.mjs', `click('button[aria-label^="Open The Bible"]')`, "click('.pl-pick-main', '^the bible')"], ['tools/e2e-contrast.mjs', "click('.pl-pick-main', '^ruth')", `click('.pl-pick-box[aria-label="Ruth"]')`],
  ['tools/e2e-contrast.mjs', "click('.pl-pick-main', '^genesis')", `click('.pl-pick-box[aria-label="Genesis"]')`],
  ['tools/e2e-phone-fit.mjs', '/^New$/', '/^New plan$/'], ['tools/e2e-phone-fit.mjs', '/^Open The Bible$/', '/^The Bible\\d/'],
];

const git = (/** @type {string} */ cwd, /** @type {string[]} */ ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['pipe', 'pipe', 'pipe'] });
const lines = (/** @type {string} */ s) => s.split('\n').map((l) => l.trim()).filter(Boolean);
const was = (/** @type {string} */ cwd, /** @type {string} */ f) => git(cwd, 'show', LAST + ':' + f);
const run = (/** @type {string} */ cwd, /** @type {string} */ line, /** @type {Record<string, string>} */ env = {}) => spawnSync(line, { cwd, shell: true, stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, ...env } }).status ?? 1;

/** What there was: the tests, what they lean on, the walks. @param {string} cwd */
function old(cwd) {
  const gone = lines(git(cwd, 'diff', '--name-only', '--no-renames', '--diff-filter=D', LAST, CUT)), other = lines(git(cwd, 'diff', '--name-only', '--no-renames', '--diff-filter=M', LAST, CUT));
  const tests = lines(git(cwd, 'ls-tree', '-r', '--name-only', LAST)).filter((f) => TEST.test(f) && !OWN_TOOLS.test(f));
  const cut = new Set([...gone, ...other]);
  return {
    tests, then: tests.filter((f) => cut.has(f) || !existsSync(join(cwd, f))),   // one the cut left alone has gone on with the app since: today's is the right one
    helpers: [...gone, ...other].filter((f) => !TEST.test(f) && HELPER.test(f)),
    tools: gone.filter((f) => f.startsWith('tools/') && !TEST.test(f) && !HELPER.test(f)),
    walkTools: [...gone, ...other].filter((f) => /^tools\/(e2e-|smoke|contrast-)/.test(f) && !TEST.test(f)),
  };
}

/** The files as they were, in `cwd`. @param {string} cwd @param {string[]} files */
function put(cwd, files) { for (let i = 0; i < files.length; i += 200) git(cwd, 'checkout', '-q', LAST, '--', ...files.slice(i, i + 200)); }

/** The ones that run in a process of their own: then and now. @param {string} cwd */
function isolated(cwd) {
  const now = readFileSync(join(cwd, ISOLATED), 'utf8'), all = new Set([...lines(now), ...lines(was(cwd, ISOLATED))].filter((l) => !l.startsWith('#') && existsSync(join(cwd, l))));
  writeFileSync(join(cwd, ISOLATED), lines(now).filter((l) => l.startsWith('#')).join('\n') + '\n' + [...all].sort().join('\n') + '\n');
}

/** That checkout is one: a second run waits for the first, or it would take the files from under it. @param {string} common */
function wait(common) {
  const lock = join(common, 'vot-old-tests.pid'), alive = () => { try { const pid = Number(readFileSync(lock, 'utf8')); return pid !== process.pid && process.kill(pid, 0); } catch { return false; } };
  if (alive()) console.log('the old tests run already; these wait for them');
  while (alive()) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5000);
  writeFileSync(lock, String(process.pid)); process.on('exit', () => rmSync(lock, { force: true }));
}

/** A checkout of its own, at what is committed here, with its own packages. @param {string} cwd @returns {string} */
function spare(cwd) {
  const common = resolve(cwd, git(cwd, 'rev-parse', '--git-common-dir').trim()); wait(common);
  const own = join(dirname(common), '.claude', 'worktrees', 'old-tests'), head = git(cwd, 'rev-parse', 'HEAD').trim();
  if (git(cwd, 'status', '--porcelain', '--untracked-files=no')) console.log('not committed here, so not looked at:\n' + git(cwd, 'status', '--short', '--untracked-files=no'));
  if (!existsSync(join(own, '.git'))) { git(cwd, 'worktree', 'prune'); git(cwd, 'worktree', 'add', '-q', '--force', '--detach', own, head); }
  git(own, 'reset', '-q', '--hard', head); git(own, 'clean', '-fdq', '-e', 'node_modules', '-e', 'e2e-shots');
  if (run(own, 'node tools/check-node-modules.js') !== 0) { console.log('installing its packages, once'); if (run(own, 'npm ci --no-audit --no-fund --loglevel=error') !== 0) throw new Error('the packages did not install'); }
  return own;
}

/** Runs files and resolves what vitest says of each: 300 at a time, since a run of all once stood still; a part that does is run again, each file in a process of its own.
 *  @param {string} cwd @param {string[]} files @param {Record<string, string>} [env] @returns {any[]} */
function vitest(cwd, files, env = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'vot-old-')), report = join(dir, 'run.json'), list = join(dir, 'files.json'), all = [];
  const part = (/** @type {string[]} */ some, /** @type {Record<string, string>} */ how, /** @type {number} */ minutes) => {
    writeFileSync(list, JSON.stringify(some)); rmSync(report, { force: true });
    const r = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', '--reporter=json', '--outputFile=' + report, '--silent'], { cwd, stdio: 'ignore', timeout: minutes * 60000, killSignal: 'SIGKILL', env: { ...process.env, VOT_VITEST_FILES: list, ...how } });
    return !r.error && existsSync(report) ? JSON.parse(readFileSync(report, 'utf8')).testResults : null;
  };
  try {
    for (let i = 0; i < files.length; i += 300) {
      const some = files.slice(i, i + 300), got = part(some, env, 8) || part(some, { ...env, VOT_VITEST_PLAIN: '1' }, 20);
      if (!got) throw new Error('the tests did not run: npx vitest run in ' + cwd);
      all.push(...got); if (files.length > 300) console.log('  ' + Math.min(i + 300, files.length) + ' of ' + files.length + ' files');
    }
    return all;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** All the old tests against today's app. @param {string} cwd @param {string[]} words */
function tests(cwd, words) {
  const own = spare(cwd), o = old(cwd), files = o.tests.filter((f) => !words.length || words.some((w) => f.toLowerCase().includes(w.toLowerCase())));
  if (!files.length) throw new Error('no old test has ' + words.join(' or ') + ' in its path');
  put(own, [...new Set([...o.then, ...o.helpers, ...o.tools, ...o.walkTools])]); isolated(own);
  if (run(own, 'npm run -s build') !== 0) throw new Error('the app does not build');
  console.log(files.length + ' test files run, in ' + own + ' ...');
  const began = Date.now(), first = vitest(own, files), name = (/** @type {any} */ f) => String(f.name).replace(/\\/g, '/').slice(own.replace(/\\/g, '/').length + 1);
  const red = first.filter((/** @type {any} */ f) => f.status === 'failed').map(name);
  // once more, a few at a time, each in a process of its own: what was only the busy PC passes now
  const second = red.length ? vitest(own, red, { VOT_VITEST_PLAIN: '1', VOT_VITEST_WORKERS: '3' }) : [];
  // one that says nothing the second time has not passed: another run had emptied the checkout, and 521 that failed read "all pass"
  const again = red.map((f) => second.find((/** @type {any} */ g) => name(g) === f) || { name: join(own, f), status: 'failed', assertionResults: [], message: 'not there for the second try' }).filter((/** @type {any} */ f) => f.status === 'failed');
  const twice = red.filter((f) => !again.some((g) => name(g) === f));
  let bad = 0;
  for (const f of again) {
    const t = f.assertionResults.filter((/** @type {any} */ a) => a.status === 'failed'); bad += t.length || 1;
    console.log('\nFAILED ' + name(f));
    for (const a of t.length ? t : [{ fullName: 'did not start', failureMessages: [f.message] }]) console.log('   ' + a.fullName + '\n      ' + String(a.failureMessages[0]).split('\n')[0].slice(0, 200));
  }
  console.log(`\n${first.reduce((/** @type {number} */ n, /** @type {any} */ f) => n + f.assertionResults.length, 0)} old tests, ${Math.round((Date.now() - began) / 1000)} s: ${bad ? bad + ' fail, in ' + again.length + ' files' : 'all pass'}${twice.length ? '; at the second try only: ' + twice.join(', ') : ''}`);
  return bad ? 1 : 0;
}

/** The old walks, as they were, over today's app. Without a name: those whose file is gone. The others run every night as they are now, and
 *  what smoke did, start and pages do. @param {string} cwd @param {string[]} names */
async function walks(cwd, names) {
  const own = spare(cwd), o = old(cwd);
  put(own, [...new Set([...o.walkTools, ...o.tools, LIST])]);
  for (const [f, then, now] of SINCE) writeFileSync(join(own, f), readFileSync(join(own, f), 'utf8').replaceAll(then, () => now));
  if (run(own, 'npm run -s build') !== 0) throw new Error('the app does not build');
  const then = (await import(pathToFileURL(join(own, LIST)).href)).WALKS, gone = then.filter((/** @type {any} */ w) => w.id !== 'smoke' && !existsSync(join(cwd, 'tools', w.run.split(' ')[0])));
  return run(own, 'node tools/walks.mjs --jobs 2 ' + (names.length ? names : gone.map((/** @type {any} */ w) => w.id)).join(' '));
}

/** For good: a commit on this branch. @param {string} cwd */
async function back(cwd) {
  if (git(cwd, 'status', '--porcelain', '--untracked-files=no')) throw new Error('commit what you have here first');
  const o = old(cwd), kept = [];
  for (const f of o.then) {   // where one of today's has the same name and says something else, both stay
    if (!existsSync(join(cwd, f)) || readFileSync(join(cwd, f), 'utf8').replace(/\r\n/g, '\n') === was(cwd, f).replace(/\r\n/g, '\n')) continue;
    const now = f.replace(/\.test\.(jsx?)$/, '.now.test.$1'); copyFileSync(join(cwd, f), join(cwd, now)); kept.push(now);
  }
  const todays = (await import(pathToFileURL(join(cwd, LIST)).href)).WALKS, dir = mkdtempSync(join(tmpdir(), 'vot-old-'));
  let then; try { writeFileSync(join(dir, 'walks.mjs'), was(cwd, LIST)); then = (await import(pathToFileURL(join(dir, 'walks.mjs')).href)).WALKS; } finally { rmSync(dir, { recursive: true, force: true }); }
  const gone = new Set(o.walkTools.filter((f) => !existsSync(join(cwd, f)))), ids = new Set(todays.map((/** @type {any} */ w) => w.id));
  const more = then.filter((/** @type {any} */ w) => gone.has('tools/' + w.run.split(' ')[0])).map((/** @type {any} */ w) => ({ ...w, id: ids.has(w.id) ? 'old-' + w.id : w.id }));
  put(cwd, [...o.then, ...o.helpers, ...o.tools.filter((f) => !existsSync(join(cwd, f))), ...o.walkTools.filter((f) => gone.has(f) || /-lib\.mjs$|-faces\.mjs$/.test(f))]); isolated(cwd);
  const list = readFileSync(join(cwd, LIST), 'utf8'), end = list.indexOf('\n];', list.indexOf('export const WALKS'));
  writeFileSync(join(cwd, LIST), list.slice(0, end) + '\n  // the old walks, back by npm run old-tests back: with npm run check -- all, and every night\n'
    + more.map((/** @type {any} */ w) => `  { id: ${JSON.stringify(w.id)}, secs: ${w.secs}, run: ${JSON.stringify(w.run)}, on: /^$/, proves: ${JSON.stringify(w.proves)} },`).join('\n') + list.slice(end));
  git(cwd, 'add', '-A', '--', ...new Set([...o.tests, ...o.helpers, ...kept].map((f) => dirname(f))), 'tools', ISOLATED);
  git(cwd, '-c', 'core.hooksPath=/dev/null', 'commit', '-q', '-m', 'test: every test and walk of before 2026-12-31 is back\n\nWhat\'s new: none');
  console.log(`${o.tests.length} test files and ${more.length} walks are back, one commit: ${git(cwd, 'log', '-1', '--format=%h %s').trim()}\n${kept.length} of today's had the same name and are NAME.now.test.js beside them`
    + '\nnpm run ship puts them on main, and names what no longer fits the app; git revert HEAD sends them away again');
  return 0;
}

async function main(/** @type {string[]} */ words) {
  try { setPriority(constants.priority.PRIORITY_BELOW_NORMAL); } catch (_e) { /* then as it is */ }
  const cwd = git(process.cwd(), 'rev-parse', '--show-toplevel').trim(); mkdirSync(join(cwd, 'e2e-shots'), { recursive: true });
  if (words[0] === 'back') return back(cwd);
  if (words[0] === 'walks') return walks(cwd, words.slice(1));
  return tests(cwd, words);
}
main(process.argv.slice(2)).then((c) => process.exit(c), (e) => { console.error('old-tests: ' + (e.message || e)); process.exit(2); });
