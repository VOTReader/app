/* The update of tools/stack.mjs, on real repositories: an origin, a clone, branches that carry what a build wrote. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { execFileSync } from './test-spawn.js';
import { SUBJECT, git } from './built.mjs';
import { Stack } from './stack.mjs';

vi.setConfig({ testTimeout: 240_000, hookTimeout: 240_000 });   // hundreds of git calls a test: seconds on Linux, a minute on a busy Windows PC
const dirs = [];
let first, home, other, clock = 1_790_000_000;
const DIST = 'app/src/main/assets/dist/bundle-d.js';
const put = (dir, file, text) => { mkdirSync(dirname(join(dir, file)), { recursive: true }); writeFileSync(join(dir, file), text); };
const env = () => ({ ...process.env, GIT_AUTHOR_DATE: ++clock + ' +0000', GIT_COMMITTER_DATE: clock + ' +0000' });
const commit = (dir, subject, files, ...more) => {
  for (const [f, t] of Object.entries(files)) { if (t === null) rmSync(join(dir, f)); else put(dir, f, t); }
  git(dir, 'add', '-A'); execFileSync('git', ['-C', dir, 'commit', '-q', '-m', subject, ...more], { env: env() });
  return git(dir, 'rev-parse', 'HEAD');
};
/** The built file says what sources it was built from. */
const build = async (dir) => {
  const src = git(dir, 'ls-files', 'src').split('\n').map((f) => readFileSync(join(dir, f), 'utf8').trim()).join('|');
  put(dir, DIST, src + '\n'); git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', SUBJECT);
};
const branch = (name, from = 'origin/main') => git(home, 'checkout', '-q', '-B', name, from);
const update = () => { git(home, 'fetch', '-q', '--prune', 'origin', '+refs/heads/*:refs/remotes/origin/*'); return git(home, 'for-each-ref', '--format=%(refname:short)', 'refs/remotes/origin/stack').split('\n').filter(Boolean); };
const subjects = (ref) => git(home, 'log', '--reverse', '--format=%s', 'origin/main..' + ref).split('\n');
const file = (ref, f) => git(home, 'show', ref + ':' + f);
const stack = () => new Stack(home, { build, check: '' });

beforeAll(() => {   // made once, copied for each test
  first = mkdtempSync(join(tmpdir(), 'vot-stack-')); dirs.push(first);
  git(first, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
  const own = ['core.autocrlf=false', 'commit.gpgsign=false', 'user.name=T', 'user.email=t@t'].flatMap((v) => ['-c', v]);
  git(first, 'clone', '-q', ...own, 'origin.git', 'home');
  commit(join(first, 'home'), 'first', { 'src/a.js': 'a\n', 'src/b.js': 'b\n', 'src/old.test.js': 'old\n', [DIST]: 'a|b|old\n', '.gitignore': '.claude/\n' });
  git(join(first, 'home'), 'push', '-q', 'origin', 'HEAD:main');
  git(first, 'clone', '-q', ...own, 'origin.git', 'other');
});
beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  const root = mkdtempSync(join(tmpdir(), 'vot-stack-')); dirs.push(root);
  cpSync(first, root, { recursive: true });
  home = join(root, 'home'); other = join(root, 'other');
  for (const d of [home, other]) git(d, 'remote', 'set-url', 'origin', join(root, 'origin.git'));
  git(home, 'fetch', '-q');
});
afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true, maxRetries: 5 }); });

describe('the update', () => {
  it('takes branch after branch, each built on its own, and is built once', async () => {
    branch('one'); commit(home, 'feat: a', { 'src/a.js': 'A\n', [DIST]: 'one\n' });
    await stack().add(['HEAD']);
    branch('two'); commit(home, 'feat: b', { 'src/b.js': 'B\n', [DIST]: 'two\n' }); commit(home, 'feat: c', { 'src/c.js': 'C\n' });
    await stack().add(['HEAD']);
    expect(update()).toEqual(['origin/stack/2']);
    expect(subjects('origin/stack/2')).toEqual(['feat: a', 'feat: b', 'feat: c', SUBJECT]);
    expect(file('origin/stack/2', DIST)).toBe('A|B|C|old');
    expect(git(home, 'show', '--format=', '--name-only', 'origin/stack/2~3')).toBe('src/a.js');
    expect(git(home, 'status', '--porcelain') + git(home, 'branch', '--show-current')).toBe('two');
  });

  it('takes a commit once, and its newer form in its old place', async () => {
    branch('one'); commit(home, 'feat: a', { 'src/a.js': 'A\n' });
    branch('two'); commit(home, 'feat: b', { 'src/b.js': 'B\n' });
    await stack().add(['one', 'two']);
    await stack().add(['one', 'two']);
    expect(update()).toEqual(['origin/stack/1']);
    git(home, 'checkout', '-q', 'one'); put(home, 'src/a.js', 'A2\n'); git(home, 'commit', '-qa', '--amend', '--no-edit');
    await stack().add(['HEAD']);
    expect(subjects('origin/stack/2')).toEqual(['feat: a', 'feat: b', SUBJECT]);
    expect(file('origin/stack/2', 'src/a.js')).toBe('A2');
  });

  it('stays as it was when a change does not fit, and says what stands where', async () => {
    branch('one'); commit(home, 'feat: a', { 'src/a.js': 'A\n' });
    await stack().add(['one']);
    branch('two'); commit(home, 'feat: b', { 'src/b.js': 'B\n' }); commit(home, 'fix: a', { 'src/a.js': 'other\n' });
    await expect(stack().add(['two'])).rejects.toThrow(/fix: a[\s\S]*src\/a\.js[\s\S]*feat: a/);
    expect(update()).toEqual(['origin/stack/1']);
    // settled on top of the update, as the branch would be: only what is new goes on
    git(home, 'checkout', '-q', '-B', 'two', 'origin/stack/1'); commit(home, 'fix: a', { 'src/a.js': 'both\n' });
    await stack().add(['two']);
    expect(subjects('origin/stack/2')).toEqual(['feat: a', 'fix: a', SUBJECT]);
  });

  it('takes what fits of several, and names the one that does not', async () => {
    branch('one'); commit(home, 'feat: a', { 'src/a.js': 'A\n' });
    branch('two'); commit(home, 'feat: c', { 'src/c.js': 'C\n' }); commit(home, 'fix: a', { 'src/a.js': 'other\n' });
    branch('three'); commit(home, 'feat: b', { 'src/b.js': 'B\n' });
    await expect(stack().add(['one', 'two', 'three'])).rejects.toThrow(/the rest is on; left off: two, [\s\S]*fix: a/);
    expect(subjects('origin/stack/1')).toEqual(['feat: a', 'feat: b', SUBJECT]);   // nothing of two, not even what fits
    await expect(stack().add(['two', 'one'])).rejects.toThrow(/^left off: two, /);
    expect(update()).toEqual(['origin/stack/1']);
  });

  it('drops one and keeps the rest; without any it is gone', async () => {
    branch('one'); commit(home, 'feat: a', { 'src/a.js': 'A\n' });
    branch('two'); commit(home, 'feat: b', { 'src/b.js': 'B\n' });
    await stack().add(['one', 'two']);
    await stack().drop('one');
    expect(subjects('origin/stack/2')).toEqual(['feat: b', SUBJECT]);
    expect(file('origin/stack/2', DIST)).toBe('a|B|old');
    await expect(stack().drop('nothing like it')).rejects.toThrow(/nothing on the update/);
    await stack().drop('feat: b');
    expect(update()).toEqual([]);
  });

  it('follows main: what landed is off it, and a test main took away stays away', async () => {
    branch('one'); const a = commit(home, 'feat: a', { 'src/a.js': 'A\n' }); commit(home, 'feat: b', { 'src/b.js': 'B\n', 'src/old.test.js': 'older\n' });
    await stack().add(['one']);
    git(other, 'fetch', '-q', home, 'one'); git(other, 'cherry-pick', a); commit(other, 'test: old goes', { 'src/old.test.js': null }); git(other, 'push', '-q', 'origin', 'HEAD:main');
    await stack().add([]);
    expect(subjects(update()[0])).toEqual(['feat: b', SUBJECT]);
    expect(git(home, 'ls-tree', '-r', '--name-only', update()[0], 'src')).toBe('src/a.js\nsrc/b.js');
    await stack().add(['one']);
    expect(update()).toEqual(['origin/stack/2']);
  });

  it('waits its turn, and a turn whose holder is gone is nobody\'s', async () => {
    branch('one'); commit(home, 'feat: a', { 'src/a.js': 'A\n' });
    branch('two'); commit(home, 'feat: b', { 'src/b.js': 'B\n' });
    writeFileSync(join(home, '.git', 'vot-stack.lock'), '999999999');
    await Promise.all([stack().add(['one']), stack().add(['two'])]);
    expect(subjects(update()[0]).slice(0, 2).sort()).toEqual(['feat: a', 'feat: b']);
    expect(existsSync(join(home, '.git', 'vot-stack.lock'))).toBe(false);
  });
});
