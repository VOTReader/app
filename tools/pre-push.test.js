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

/** A commit whose parent is HEAD and whose tree is HEAD's plus `files` ({path: content}). Never checked out. */
function commitWith(files) {
  const idx = join(mkdtempSync(join(tmpdir(), 'vot-prepush-')), 'index');
  // CI's runners have no git identity, and commit-tree refuses without one
  const who = { GIT_AUTHOR_NAME: 'pre-push test', GIT_AUTHOR_EMAIL: 'test@invalid', GIT_COMMITTER_NAME: 'pre-push test', GIT_COMMITTER_EMAIL: 'test@invalid' };
  const env = { ...process.env, ...who, GIT_INDEX_FILE: idx };
  git(['read-tree', 'HEAD'], { env });
  for (const [path, content] of Object.entries(files)) {
    const blob = git(['hash-object', '-w', '--stdin'], { env, input: content });
    git(['update-index', '--add', '--cacheinfo', `100644,${blob},${path}`], { env });
  }
  const tree = git(['write-tree'], { env });
  return { sha: git(['commit-tree', tree, '-p', 'HEAD', '-m', 'pre-push test'], { env }), tree };
}
const plus = (path, line) => ({ [path]: readFileSync(resolve(root, path), 'utf8') + line });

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
    expect(status, out).toBe(0);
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
    expect(status, out).toBe(0);
    expect(out).toMatch(/would run: vitest npm run test:coverage/);
  }, HOOK_RUN_MS);

  it('runs only the tools/ suite when the push changes a gate script and no app source', () => {
    const { sha } = commitWith(plus('tools/check-bundle-budget.js', '\n// pre-push test\n'));
    const { out, status } = push(line(sha));
    expect(status, out).toBe(0);
    expect(out).toMatch(/would run: vitest-tools npx vitest run tools\//);
    expect(out).not.toMatch(/would run: vitest npm/);
  }, HOOK_RUN_MS);

  it('runs the Kotlin tests when the push changes an input the Robolectric suite reads', () => {
    const { sha } = commitWith(plus('app/src/main/AndroidManifest.xml', '\n'));
    const { out, status } = push(line(sha));
    expect(status, out).toBe(0);
    expect(out).toMatch(/would run: gradle \S+ :app:testDebugUnitTest :app:jacocoTestCoverageVerification/);
    expect(out).not.toMatch(/would run: vitest/);
  }, HOOK_RUN_MS);

  it('runs nothing for a push of docs, a branch delete, or commits already on the remote', () => {
    const { sha } = commitWith(plus('AGENTS.md', '\n'));
    const head = git(['rev-parse', 'HEAD']);
    for (const stdin of [line(sha), `(delete) ${ZERO} refs/heads/x ${head}\n`, line(head, head)]) {
      const { out, status } = push(stdin);
      expect(status, out).toBe(0);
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
    writeFileSync(join(cache, `${tree}.vitest`), 'passed\n');
    const { out, status } = push(line(sha), { env: { VOT_PREPUSH_CACHE: cache } });
    expect(status, out).toBe(0);
    expect(out).toMatch(/vitest already passed on tree/);
    expect(out).not.toMatch(/would run: vitest/);
  }, HOOK_RUN_MS);

  // audit 2026-12-07 (E3): any non-empty LAND_GATED_SHA used to skip every gate. Now it stands only for a gate that
  // really passed on that commit's tree (the pass cache land.sh's own run writes), and only for that gate.
  it("trusts land.sh's gate run on the commits before its rebase: a gate that passed on that tree", () => {
    const gated = commitWith(plus('app/src/main/assets/src/utils/backup.js', '\n// as the lane built it\n'));
    const { sha } = commitWith(plus('app/src/main/assets/src/utils/backup.js', '\n// landed, rebased\n'));
    const cache = mkdtempSync(join(tmpdir(), 'vot-prepush-cache-'));
    writeFileSync(join(cache, `${gated.tree}.vitest`), 'passed\n');
    const { out, status } = push(line(sha), { env: { LAND_GATED_SHA: gated.sha, VOT_PREPUSH_CACHE: cache } });
    expect(status, out).toBe(0);
    expect(out).toMatch(/vitest passed on the commit land\.sh gated/);
    expect(out).not.toMatch(/would run/);
  }, HOOK_RUN_MS);

  it('runs the gates when LAND_GATED_SHA names a commit no gate passed on, or no commit at all', () => {
    const { sha } = commitWith(plus('app/src/main/assets/src/utils/backup.js', '\n// landed\n'));
    for (const value of [sha, 'yes', git(['rev-parse', 'HEAD'])]) {
      const { out, status } = push(line(sha), { env: { LAND_GATED_SHA: value } });
      expect(status, out).toBe(0);
      expect(out, value).toMatch(/would run: vitest npm run test:coverage/);
    }
  }, HOOK_RUN_MS);

  it("a pass on land.sh's commit stands only for that gate, not for one its run never needed", () => {
    const gated = commitWith(plus('app/src/main/assets/src/utils/backup.js', '\n// app source only\n'));
    const { sha } = commitWith({ ...plus('app/src/main/assets/src/utils/backup.js', '\n// landed\n'), ...plus('app/build.gradle.kts', '\n// pre-push test\n') });
    const cache = mkdtempSync(join(tmpdir(), 'vot-prepush-cache-'));
    writeFileSync(join(cache, `${gated.tree}.vitest`), 'passed\n');
    const { out, status } = push(line(sha), { env: { LAND_GATED_SHA: gated.sha, VOT_PREPUSH_CACHE: cache } });
    expect(status, out).toBe(0);
    expect(out).not.toMatch(/would run: vitest/);
    expect(out).toMatch(/would run: gradle/);
  }, HOOK_RUN_MS);

  it("appends who pushed which commit to the swarm's push log, so a red branch CI pages the pusher (nw12)", () => {
    const { sha } = commitWith(plus('AGENTS.md', '\n'));
    const head = git(['rev-parse', 'HEAD']);
    const log = join(mkdtempSync(join(tmpdir(), 'vot-prepush-log-')), 'pushes.log');
    const env = { VOT_PUSH_LOG: log, SWARM_LANE: 'readalong' };
    let r = push(`refs/heads/x ${sha} refs/heads/overhaul ${head}\n`, { env });
    expect(r.status, r.out).toBe(0);
    r = push(`(delete) ${ZERO} refs/heads/x ${head}\n`, { env });   // a branch delete pushes nothing: no line
    expect(r.status, r.out).toBe(0);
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
