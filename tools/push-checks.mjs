#!/usr/bin/env node
/* What a push is checked for (.githooks/pre-push). A branch goes straight out: CI tests it. A push to main has to be a
   commit whose tests have passed: on CI (npm run stack ship brings such a one), or here, now, all of them but the browser
   walks and the search benches, about three minutes. A tree that passed here once is not asked again. */
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ciOf, repoOf } from './ci-state.mjs';

const SWARM = 'D:/Swarm/tools', WEEK = 7 * 86400_000;
const WORDS_ONLY = /\.(md|txt)$/;
const TESTED = /^(app\/src\/main\/assets\/|relay\/|votes\/|mail\/|tools\/.*\.(m?js|json)$|vitest\.|package(-lock)?\.json$)/;
const KOTLIN = /^(app\/src\/(main|test)\/.*\.kt|app\/src\/main\/(AndroidManifest\.xml|res\/.*)|app\/build\.gradle\.kts|gradle\/libs\.versions\.toml)$/;

/** What has to pass for a push of these files. @param {string[]} files @returns {Array<{id: string, run: string, heavy?: boolean}>} */
export function checksFor(files) {
  const real = files.filter((f) => !WORDS_ONLY.test(f));
  if (!real.length) return [];
  return [
    { id: 'gates', run: 'node tools/gates.mjs' },
    ...(real.some((f) => TESTED.test(f)) ? [{ id: 'tests', run: 'npm run -s test:fast', heavy: true }] : []),
    ...(real.some((f) => KOTLIN.test(f)) ? [{ id: 'kotlin', run: './gradlew :app:testDebugUnitTest :app:jacocoTestCoverageVerification', heavy: true }] : []),
  ];
}

/** Trees that passed here, by name; a week of them. */
export function passes(dir) {
  return {
    has: (/** @type {string} */ tree) => { try { return readFileSync(join(dir, tree + '.main'), 'utf8').startsWith(tree); } catch (_e) { return false; } },
    add: (/** @type {string} */ tree) => {
      mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, tree + '.main'), tree + ' ' + new Date().toISOString() + '\n');
      for (const f of readdirSync(dir)) if (Date.now() - statSync(join(dir, f)).mtimeMs > WEEK) rmSync(join(dir, f), { force: true });
    },
  };
}

async function main(/** @type {string[]} */ argv) {
  for (const k of Object.keys(process.env)) if (k.startsWith('GIT_')) delete process.env[k];
  const git = (/** @type {string[]} */ ...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 28 }).trim();
  const can = (/** @type {string[]} */ ...a) => spawnSync('git', a, { stdio: 'ignore' }).status === 0;
  const done = passes(join(resolve(git('rev-parse', '--git-common-dir')), 'vot-gates'));
  const log = process.env.VOT_PUSH_LOG || SWARM + '/logs/pushes.log', lane = process.env.SWARM_LANE || '?', url = argv[1] || '';
  for (const line of readFileSync(0, 'utf8').split('\n').filter(Boolean)) {
    const [, sha, to, from] = line.split(' ');
    if (/^0+$/.test(sha)) continue;
    const at = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19);
    if (process.env.VOT_PUSH_LOG || existsSync(log)) appendFileSync(log, at + ' ' + lane + ' ' + sha + ' ' + to.replace('refs/heads/', '') + ' pre-push\n');   // main-ci-watch.py reads who pushed what
    if (to !== 'refs/heads/main') continue;
    const checks = checksFor(git('diff', '--name-only', /^0+$/.test(from) || !can('cat-file', '-e', from) ? 'origin/main...' + sha : from + '...' + sha).split('\n').filter(Boolean));
    const tree = git('rev-parse', sha + '^{tree}'), gated = process.env.LAND_GATED_SHA;   // land.sh, when main moved after its tests
    if (!checks.length || done.has(tree) || (gated && done.has(git('rev-parse', gated + '^{tree}')))) continue;
    const repo = repoOf(url), ci = repo ? await ciOf(repo, sha).catch(() => null) : null;
    if (ci && ci.state === 'green') { console.log('[push] CI found ' + sha.slice(0, 9) + ' green'); continue; }
    const differs = git('diff', '--name-only', sha, '--').split('\n').filter((f) => f && !WORDS_ONLY.test(f));
    if (differs.length) {
      console.log('[push] the files here are not the commit that goes to main, so testing them says nothing of it:\n    ' + differs.slice(0, 15).join('\n    ') + '\nFIX: commit them, or let CI test the commit: npm run stack add, npm run stack ship');
      return 1;
    }
    console.log('[push] ' + sha.slice(0, 9) + ' has no green CI run; testing it here: ' + checks.map((c) => c.id).join(', '));
    for (const c of checks) {
      const began = Date.now(), gate = SWARM + '/gate.sh', line2 = c.heavy && existsSync(gate) ? '. ' + gate + ' && gate_take "pre-push ' + c.id + '" && ' + c.run : c.run;
      const r = spawnSync('bash', ['-c', line2], { stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, TZ: 'UTC', BASE_SHA: from } });
      if (r.status !== 0) { console.log('\n[push] ' + c.id + ' failed, nothing was pushed. FIX: put the above right, commit, push again (alone: ' + c.run + ')'); return 1; }
      console.log('[push] ' + c.id + ' passed (' + Math.round((Date.now() - began) / 1000) + ' s)');
    }
    done.add(tree);
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2)).then((c) => process.exit(c), (e) => { console.error('push-checks: ' + (e.stack || e)); process.exit(1); });
