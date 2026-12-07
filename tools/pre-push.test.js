/**
 * .githooks/pre-push runs the two heavy gates (vitest, the Kotlin unit tests) ONCE per push instead of once per
 * commit (ln1 item 6, 2026-10-05; audit-gates.md row 6). The commit hook keeps the data gates, lint-staged, tsc and
 * the build. These cases RUN the hook with git's real pre-push stdin (`<local ref> <local sha> <remote ref>
 * <remote sha>`) against commits built in memory (commit-tree on a private index; the working tree and the
 * developer's index are never touched). VOT_PREPUSH_DRY=1 prints each gate it would run instead of running it, so
 * the suite never starts a vitest inside a vitest; everything before that line (triggers, the tree guard, the
 * pass cache, land.sh's hand-off) is the real code.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, writeFileSync, mkdtempSync, existsSync } from 'fs';
import { execFileSync, spawnSync } from './test-spawn.js'; // file stdio: no pipe another worker's child can hold
import { resolve, dirname, join } from 'path';
import { tmpdir } from 'os';
import { fileURLToPath } from 'url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const HOOK = '.githooks/pre-push';
const ZERO = '0'.repeat(40);
const git = (args, opts = {}) => execFileSync('git', args, { cwd: root, encoding: 'utf8', ...opts }).trim();

/** A commit whose parent is `parent` (HEAD) and whose tree is the parent's plus `files` ({path: content}). Never checked out. */
function commitWith(files, parent = 'HEAD') {
  const idx = join(mkdtempSync(join(tmpdir(), 'vot-prepush-')), 'index');
  // CI's runners have no git identity, and commit-tree refuses without one
  const who = { GIT_AUTHOR_NAME: 'pre-push test', GIT_AUTHOR_EMAIL: 'test@invalid', GIT_COMMITTER_NAME: 'pre-push test', GIT_COMMITTER_EMAIL: 'test@invalid' };
  const env = { ...process.env, ...who, GIT_INDEX_FILE: idx };
  git(['read-tree', parent], { env });
  for (const [path, content] of Object.entries(files)) {
    const blob = git(['hash-object', '-w', '--stdin'], { env, input: content });
    git(['update-index', '--add', '--cacheinfo', `100644,${blob},${path}`], { env });
  }
  const tree = git(['write-tree'], { env });
  return { sha: git(['commit-tree', tree, '-p', parent, '-m', 'pre-push test'], { env }), tree };
}
const plus = (path, line) => ({ [path]: readFileSync(resolve(root, path), 'utf8') + line });
/** service-worker.js with another cache version and worker fingerprint: the lines sync-sw-version.js writes on rebuild */
const swVersion = (v, fp) => {
  const path = 'app/src/main/assets/service-worker.js';
  const next = readFileSync(resolve(root, path), 'utf8')
    .replace(/const CACHE_VERSION = '[^']*';/, `const CACHE_VERSION = '${v}';`)
    .replace(/const WORKER_FINGERPRINT = '[^']*';/, `const WORKER_FINGERPRINT = '${fp}';`);
  return { [path]: next };
};
/** A pass record as the hook writes it: it names the tree and the gate. */
const record = (cache, tree, gate) => writeFileSync(join(cache, `${tree}.${gate}`), `${tree} ${gate} 2026-12-07 00:00:00 test\n`);
/** A dry run prints the gates instead of running them, and never lets a push through. */
const DRY = 3;

/** Run the hook as `git push` would; `guard: false` skips the working-tree guard (these commits are not on disk). */
function push(stdin, { guard = false, env: extra = {} } = {}) {
  const cache = mkdtempSync(join(tmpdir(), 'vot-prepush-cache-'));
  const env = { ...process.env, VOT_PREPUSH_DRY: '1', VOT_PREPUSH_CACHE: cache, GATE_SKIP: '1', LAND_GATED_SHA: '', ...extra };
  if (guard) delete env.VOT_PREPUSH_NO_TREE_GUARD; else env.VOT_PREPUSH_NO_TREE_GUARD = '1';
  const r = spawnSync('sh', [HOOK, 'origin', 'https://example.invalid/repo.git'], { cwd: root, env, input: stdin, encoding: 'utf8' });
  return { out: (r.stdout || '') + (r.stderr || ''), status: r.status, cache };
}
/** Each case runs the real hook in sh plus a handful of git calls: 1-2 s alone, but Git Bash spawns crawl when the
 * commit hook's fast run has every core busy, and one case took over 60 s there (flakes.jsonl 11-04 09:44). The
 * ceiling is for a loaded machine; a hook that really hangs still fails. */
const HOOK_RUN_MS = 180_000;
const line = (sha, base = git(['rev-parse', 'HEAD'])) => `refs/heads/x ${sha} refs/heads/main ${base}\n`;

describe('pre-push: the heavy gates run once per push (ln1 item 6)', () => {
  it.skipIf(!existsSync(resolve(root, HOOK)))('is a hook git will run', () => {
    expect(readFileSync(resolve(root, HOOK), 'utf8')).toMatch(/^#!\/bin\/sh\n/);
  });

  it('runs vitest when the pushed commits change app source', () => {
    const { sha } = commitWith(plus('app/src/main/assets/src/ui/components/HistoryEntryCard.jsx', '\n// pre-push test\n'));
    const { out, status } = push(line(sha));
    expect(status, out).toBe(DRY);
    expect(out).toMatch(/\[pre-push\] would run: vitest npm run test:hook/);
    expect(out).not.toMatch(/would run: gradle/);
  }, HOOK_RUN_MS);

  // nw-landgate (10-23): main went red on a per-file floor (dom-bookmarks.js) after a push the fast run passed
  it.each([
    ['a hooks/stores/utils file', 'app/src/main/assets/src/utils/backup.js'],
    ['a file with its own floor', 'app/src/main/assets/src/renderer/dom-bookmarks.js'],
    ['the test of a floored file', 'app/src/main/assets/src/renderer/dom-bookmarks.test.js'],
  ])('runs vitest with coverage when the push touches %s', (_, path) => {
    const { sha } = commitWith(plus(path, '\n// pre-push test\n'));
    const { out, status } = push(line(sha));
    expect(status, out).toBe(DRY);
    expect(out).toMatch(/would run: vitest npm run test:coverage/);
  }, HOOK_RUN_MS);

  it('runs only the tools/ suite when the push changes a gate script and no app source', () => {
    const { sha } = commitWith(plus('tools/check-bundle-budget.js', '\n// pre-push test\n'));
    const { out, status } = push(line(sha));
    expect(status, out).toBe(DRY);
    expect(out).toMatch(/would run: vitest-tools npx vitest run tools\//);
    expect(out).not.toMatch(/would run: vitest npm/);
  }, HOOK_RUN_MS);

  it('runs the Kotlin tests when the push changes an input the Robolectric suite reads', () => {
    const { sha } = commitWith(plus('app/src/main/AndroidManifest.xml', '\n'));
    const { out, status } = push(line(sha));
    expect(status, out).toBe(DRY);
    expect(out).toMatch(/would run: gradle \S+ :app:testDebugUnitTest :app:jacocoTestCoverageVerification/);
    expect(out).not.toMatch(/would run: vitest/);
  }, HOOK_RUN_MS);

  it('runs nothing for a push of docs, a branch delete, or commits already on the remote', () => {
    const { sha } = commitWith(plus('AGENTS.md', '\n'));
    const head = git(['rev-parse', 'HEAD']);
    for (const stdin of [line(sha), `(delete) ${ZERO} refs/heads/x ${head}\n`, line(head, head)]) {
      const { out, status } = push(stdin);
      expect(status, out).toBe(DRY);
      expect(out, stdin).not.toMatch(/would run/);
    }
  }, HOOK_RUN_MS);

  it('refuses to test a working tree that is not the commit being pushed', () => {
    // the gates read files on disk; this commit's backup.js is not what is on disk
    const { sha } = commitWith(plus('app/src/main/assets/src/utils/backup.js', '\n// only the commit has this\n'));
    const { out, status } = push(line(sha), { guard: true });
    expect(status, out).toBe(1);
    expect(out).toContain('app/src/main/assets/src/utils/backup.js');
    expect(out).not.toMatch(/would run/);
    // hub 11-20: the refusal names its fix on one line the gate summary reads
    expect(out.split('\n').filter((l) => l.startsWith('FIX' + ': '))[0]).toMatch(/commit the files listed above/);
  }, HOOK_RUN_MS);

  it('skips a gate that already passed on the same tree (the pass cache)', () => {
    const { sha, tree } = commitWith(plus('app/src/main/assets/src/utils/backup.js', '\n// cached\n'));
    const cache = mkdtempSync(join(tmpdir(), 'vot-prepush-cache-'));
    record(cache, tree, 'vitest-cov');
    const { out, status } = push(line(sha), { env: { VOT_PREPUSH_CACHE: cache } });
    expect(status, out).toBe(DRY);
    expect(out).toMatch(/vitest-cov already passed on tree/);
    expect(out).not.toMatch(/would run: vitest/);
  }, HOOK_RUN_MS);

  // audit 2026-12-07 (E3): any non-empty LAND_GATED_SHA used to skip every gate. Now it stands only for a gate that
  // really passed on that commit's tree (the pass cache land.sh's own run writes), and only for that gate.
  /** land.sh's landing: the lane's change gated on its fork, main moved meanwhile, the same change rebased onto main
   * with the generated parts rebuilt (dist/, the service worker's cache version and worker fingerprint) */
  function landing(change, { rebasedChange = change } = {}) {
    const gated = commitWith({ ...change, ...swVersion('v1.0.2-aaaaaaaaaa', 'aaaaaaaaaaaa'), ...plus('app/src/main/assets/dist/bundle-c.js', '\n// built on the fork\n') });
    const main = commitWith(plus('AGENTS.md', '\n<!-- main moved -->\n'));
    const pushed = commitWith({ ...swVersion('v1.0.2-bbbbbbbbbb', 'bbbbbbbbbbbb'), ...plus('app/src/main/assets/dist/bundle-c.js', '\n// rebuilt on main\n'), ...rebasedChange }, main.sha);
    return { gated, main, pushed };
  }
  it("trusts land.sh's gate run on the commits before its rebase: a gate that passed on that tree", () => {
    const { gated, main, pushed } = landing(plus('app/src/main/assets/src/utils/backup.js', '\n// as the lane built it\n'));
    const cache = mkdtempSync(join(tmpdir(), 'vot-prepush-cache-'));
    record(cache, gated.tree, 'vitest-cov');
    const { out, status } = push(line(pushed.sha, main.sha), { env: { LAND_GATED_SHA: gated.sha, VOT_PREPUSH_CACHE: cache } });
    expect(status, out).toBe(DRY);
    expect(out).toMatch(/vitest-cov passed on the commit land\.sh gated/);
    expect(out).not.toMatch(/would run/);
  }, HOOK_RUN_MS);

  it('runs the gates when LAND_GATED_SHA names a commit no gate passed on, or no commit at all', () => {
    const { sha } = commitWith(plus('app/src/main/assets/src/utils/backup.js', '\n// landed\n'));
    for (const value of [sha, 'yes', git(['rev-parse', 'HEAD'])]) {
      const { out, status } = push(line(sha), { env: { LAND_GATED_SHA: value } });
      expect(status, out).toBe(DRY);
      expect(out, value).toMatch(/would run: vitest npm run test:coverage/);
    }
  }, HOOK_RUN_MS);

  it("a pass on land.sh's commit stands only for that gate, not for one its run never needed", () => {
    const { gated, main, pushed } = landing({ ...plus('app/src/main/assets/src/utils/backup.js', '\n// landed\n'), ...plus('app/build.gradle.kts', '\n// pre-push test\n') });
    const cache = mkdtempSync(join(tmpdir(), 'vot-prepush-cache-'));
    record(cache, gated.tree, 'vitest-cov');   // its run never needed gradle
    const { out, status } = push(line(pushed.sha, main.sha), { env: { LAND_GATED_SHA: gated.sha, VOT_PREPUSH_CACHE: cache } });
    expect(status, out).toBe(DRY);
    expect(out).not.toMatch(/would run: vitest/);
    expect(out).toMatch(/would run: gradle/);
  }, HOOK_RUN_MS);

  // audit 2026-12-07 (review of E3): LAND_GATED_SHA could name any commit whose tree passed in the last week (origin/main,
  // or another lane's), planted or copied records counted, a fast run stood for the coverage run, and the dry-run and
  // cache variables worked on a real push.
  it("LAND_GATED_SHA stands only for a commit whose changes are this push's (not main, not another change)", () => {
    const head = commitWith({});   // stands in for main: a commit under the push, its tree passed
    const other = landing(plus('app/src/main/assets/src/utils/backup.js', '\n// another lane\'s change\n'));
    const mine = landing(plus('app/src/main/assets/src/utils/backup.js', '\n// my change\n'));
    const cache = mkdtempSync(join(tmpdir(), 'vot-prepush-cache-'));
    for (const t of [head.tree, other.gated.tree]) { record(cache, t, 'vitest'); record(cache, t, 'vitest-cov'); }
    const pushed = commitWith(plus('app/src/main/assets/src/utils/backup.js', '\n// my change\n'), head.sha);
    for (const [gated, stdin] of [[head.sha, line(pushed.sha, head.sha)], [other.gated.sha, line(mine.pushed.sha, mine.main.sha)]]) {
      const { out, status } = push(stdin, { env: { LAND_GATED_SHA: gated, VOT_PREPUSH_CACHE: cache } });
      expect(status, out).toBe(DRY);
      expect(out, gated).toMatch(/would run: vitest npm run test:coverage/);
      expect(out).toContain('are not this push');
    }
    // a change made again by hand after the rebase is not the gated one either
    const redone = landing(plus('app/src/main/assets/src/utils/backup.js', '\n// mine\n'), { rebasedChange: plus('app/src/main/assets/src/utils/backup.js', '\n// mine, edited\n') });
    record(cache, redone.gated.tree, 'vitest-cov');
    const { out } = push(line(redone.pushed.sha, redone.main.sha), { env: { LAND_GATED_SHA: redone.gated.sha, VOT_PREPUSH_CACHE: cache } });
    expect(out).toMatch(/would run: vitest npm run test:coverage/);
  }, HOOK_RUN_MS);

  it('ignores only anchored generated lines in service-worker.js and index.html, never untested code elsewhere', () => {
    const base = plus('app/src/main/assets/src/utils/backup.js', '\n// mine\n');
    const swPath = 'app/src/main/assets/service-worker.js';
    const htmlPath = 'app/src/main/assets/index.html';
    const swText = readFileSync(resolve(root, swPath), 'utf8');
    const htmlText = readFileSync(resolve(root, htmlPath), 'utf8');
    const cache = mkdtempSync(join(tmpdir(), 'vot-prepush-cache-'));

    // Untested lines in another file (even exact generated lines) or unanchored lines in SW / index.html must run the gate
    const smuggled = [
      ['sha256 substring in backup.js', plus('app/src/main/assets/src/utils/backup.js', "\n// mine\nbroken(); // 'sha256-\n")],
      ['CACHE_VERSION line in backup.js', plus('app/src/main/assets/src/utils/backup.js', "\n// mine\nconst CACHE_VERSION = 'v1.0.2-1234567890';\n")],
      ['trailing code on CACHE_VERSION in service-worker.js', { ...base, [swPath]: swText.replace(/const CACHE_VERSION = '[^']*';/, "const CACHE_VERSION = 'v1.0.2-bbbbbbbbbb'; broken();") }],
      ['sha256 comment in index.html script', { ...base, [htmlPath]: htmlText + "\n<script>broken(); // 'sha256-aaaa'</script>\n" }],
      ['unsafe-inline added to index.html CSP', { ...base, [htmlPath]: htmlText.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'") }],
    ];
    for (const [label, rebasedChange] of smuggled) {
      const { gated, main, pushed } = landing(base, { rebasedChange });
      record(cache, gated.tree, 'vitest-cov');
      const { out, status } = push(line(pushed.sha, main.sha), { env: { LAND_GATED_SHA: gated.sha, VOT_PREPUSH_CACHE: cache } });
      expect(status, `${label}\n${out}`).toBe(DRY);
      expect(out, label).toMatch(/would run: vitest npm run test:coverage/);
      expect(out, label).toContain('are not this push');
    }

    // Legitimate rebuild diffs: ASSET_INTEGRITY 64-hex hash in service-worker.js and CSP sha256 hash in index.html still match
    const swHash = swText
      .replace(/const CACHE_VERSION = '[^']*';/, "const CACHE_VERSION = 'v1.0.2-cccccccccc';")
      .replace(/const WORKER_FINGERPRINT = '[^']*';/, "const WORKER_FINGERPRINT = 'cccccccccccc';")
      .replace(/('\.\/dist\/bundle-c\.js': ')[0-9a-f]{64}(',)/, `$1${'c'.repeat(64)}$2`);
    const htmlHash = htmlText.replace(/'sha256-[A-Za-z0-9+/]+={0,2}'/, "'sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='");
    const ok = landing(base, { rebasedChange: { ...base, [swPath]: swHash, [htmlPath]: htmlHash } });
    record(cache, ok.gated.tree, 'vitest-cov');
    const res = push(line(ok.pushed.sha, ok.main.sha), { env: { LAND_GATED_SHA: ok.gated.sha, VOT_PREPUSH_CACHE: cache } });
    expect(res.status, res.out).toBe(DRY);
    expect(res.out).toMatch(/vitest-cov passed on the commit land\.sh gated/);
    expect(res.out).not.toMatch(/would run/);
  }, HOOK_RUN_MS);

  it('an empty, hand-made or copied pass record is no pass', () => {
    const { sha, tree } = commitWith(plus('app/src/main/assets/src/ui/components/HistoryEntryCard.jsx', '\n// planted\n'));
    const other = commitWith(plus('app/src/main/assets/src/ui/components/HistoryEntryCard.jsx', '\n// really ran\n'));
    for (const plant of [() => '', () => 'passed\n', () => `${other.tree} vitest 2026-12-07 00:00:00 test\n`]) {
      const cache = mkdtempSync(join(tmpdir(), 'vot-prepush-cache-'));
      for (const g of ['vitest', 'vitest-cov']) writeFileSync(join(cache, `${tree}.${g}`), plant());
      const { out, status } = push(line(sha), { env: { VOT_PREPUSH_CACHE: cache } });
      expect(status, out).toBe(DRY);
      expect(out, JSON.stringify(plant())).toMatch(/would run: vitest npm run test:hook/);
    }
  }, HOOK_RUN_MS);

  it('a pass of the fast vitest run does not stand for the coverage run a floored file needs', () => {
    const { sha, tree } = commitWith(plus('app/src/main/assets/src/utils/backup.js', '\n// fast only\n'));
    const cache = mkdtempSync(join(tmpdir(), 'vot-prepush-cache-'));
    record(cache, tree, 'vitest');
    const { out, status } = push(line(sha), { env: { VOT_PREPUSH_CACHE: cache } });
    expect(status, out).toBe(DRY);
    expect(out).toMatch(/would run: vitest npm run test:coverage/);
  }, HOOK_RUN_MS);

  it('a dry run never lets a push through, even one that needs no gate', () => {
    const { sha } = commitWith(plus('AGENTS.md', '\n'));
    const { out, status } = push(line(sha));
    expect(status, out).toBe(DRY);
    expect(out).toContain('dry run');
  }, HOOK_RUN_MS);

  it('VOT_PREPUSH_CACHE is read only in a dry run: a real push checks its own record', () => {
    // a real push of a commit that is not on disk: with no pass of its own it stops at the tree guard (exit 1) before
    // any gate runs; a record in a cache the pusher named must not let it through
    const { sha, tree } = commitWith(plus('app/src/main/assets/src/ui/components/HistoryEntryCard.jsx', '\n// named cache\n'));
    const cache = mkdtempSync(join(tmpdir(), 'vot-prepush-cache-'));
    for (const g of ['vitest', 'vitest-cov']) record(cache, tree, g);
    const log = join(mkdtempSync(join(tmpdir(), 'vot-prepush-log-')), 'pushes.log');
    const { out, status } = push(line(sha), { guard: true, env: { VOT_PREPUSH_DRY: '', VOT_PREPUSH_CACHE: cache, VOT_PUSH_LOG: log } });
    expect(status, out).toBe(1);
    expect(out).toContain('the working tree is not the commit being pushed');
    expect(out).not.toMatch(/already passed/);
  }, HOOK_RUN_MS);

  it("appends who pushed which commit to the swarm's push log, so a red branch CI pages the pusher (nw12)", () => {
    const { sha } = commitWith(plus('AGENTS.md', '\n'));
    const head = git(['rev-parse', 'HEAD']);
    const log = join(mkdtempSync(join(tmpdir(), 'vot-prepush-log-')), 'pushes.log');
    const env = { VOT_PUSH_LOG: log, SWARM_LANE: 'readalong' };
    let r = push(`refs/heads/x ${sha} refs/heads/overhaul ${head}\n`, { env });
    expect(r.status, r.out).toBe(DRY);
    r = push(`(delete) ${ZERO} refs/heads/x ${head}\n`, { env });   // a branch delete pushes nothing: no line
    expect(r.status, r.out).toBe(DRY);
    expect(readFileSync(log, 'utf8')).toMatch(new RegExp(`^\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d readalong ${sha} overhaul pre-push\\n$`));
    // a dry run that names no log leaves the real one alone. Other pushes append to the real log while this runs (flake
    // 10-15: 18545 -> 18624 bytes mid-test), so look for this push's own lane and commit, not for a change in size
    const real = 'D:/Swarm/tools/logs/pushes.log';
    const lane = `pre-push-test-${sha.slice(0, 12)}`;
    push(line(sha), { env: { SWARM_LANE: lane, VOT_PUSH_LOG: undefined } });
    const after = existsSync(real) ? readFileSync(real, 'utf8') : '';
    expect(after).not.toContain(lane);
    expect(after).not.toContain(sha);
  }, HOOK_RUN_MS);

  it('vitest and gradle run through heavy_run (the machine-wide gates.lock), and the old-branch fallback stays', () => {
    const hook = readFileSync(resolve(root, HOOK), 'utf8');
    expect(hook).toMatch(/elif grep -q '"test:hook"' package\.json; then\n\s*heavy_run vitest npm run test:hook\n\s*else\n\s*heavy_run vitest npm run test:coverage\n/);
    expect(hook).toMatch(/^\s*export TZ=UTC$/m);
    expect(hook).toMatch(/^\s*heavy_run vitest-tools npx vitest run tools\/$/m);
    expect(hook).toMatch(/^\s*heavy_run gradle "\$GRADLE_CMD" :app:testDebugUnitTest :app:jacocoTestCoverageVerification$/m);
    // nw-gradle (10-23): the stale-Kotlin-daemon retry runs through heavy_run too, only after an 'it is internal' failure
    expect(hook).toMatch(/grep -q "it is internal" "\$glog"; then\n(.*\n)?\s*heavy_run gradle env 'ORG_GRADLE_PROJECT_kotlin\.compiler\.execution\.strategy=in-process' "\$GRADLE_CMD" :app:testDebugUnitTest/);
    const takes = hook.split('\n').filter((l) => /gate_take/.test(l) && !l.trim().startsWith('#'));
    expect(takes).toHaveLength(1);
  });
});
