// @vitest-environment node
/* What npm run ship does to main, on a small repository of its own: only the build and the checks are stand-ins. */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Ship } from './ship.mjs';
import { SUBJECT } from './built.mjs';

process.env.VOT_SHIP_LOG = 'off';
const top = mkdtempSync(join(tmpdir(), 'vot-ship-'));
afterAll(() => rmSync(top, { recursive: true, force: true, maxRetries: 5 }));
const BUILT = 'app/src/main/assets/dist/bundle.js';
let n = 0, here = '', red = (/** @type {string} */ _dir) => '';
const git = (/** @type {string[]} */ ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.hooksPath=/dev/null', ...a], { cwd: here, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const file = (/** @type {string} */ f) => join(here, f);
const write = (/** @type {string} */ f, /** @type {string} */ text) => { mkdirSync(join(file(f), '..'), { recursive: true }); writeFileSync(file(f), text); };
/** A branch of main with these commits: [subject, file, text, ...]. */
const branch = (/** @type {string} */ name, /** @type {string[][]} */ ...commits) => {
  git('checkout', '-q', '-b', name, 'origin/main');
  for (const [subject, ...files] of commits) { for (let i = 0; i < files.length; i += 2) write(files[i], files[i + 1]); git('add', '-A'); git('commit', '-q', '-m', subject); }
};
const main = () => { git('fetch', '-q', 'origin'); return git('log', '--reverse', '--format=%s', 'origin/main').split('\n'); };
const onMain = (/** @type {string} */ f) => { try { return git('show', 'origin/main:' + f); } catch (_e) { return null; } };
const ship = () => new Ship(here, {
  build: async (dir) => {
    writeFileSync(join(dir, BUILT), 'built of ' + readFileSync(join(dir, 'a.txt'), 'utf8') + readFileSync(join(dir, 'b.txt'), 'utf8'));
    execFileSync('git', ['-c', 'core.hooksPath=/dev/null', 'commit', '-q', '--allow-empty', '-am', SUBJECT], { cwd: dir });
  },
  check: async (dir) => red(dir),
});

beforeEach(() => {
  here = join(top, 'r' + ++n, 'clone'); red = () => '';
  mkdirSync(here, { recursive: true });
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', join(top, 'r' + n, 'origin.git')]);
  execFileSync('git', ['init', '-q', '-b', 'main', here]);
  git('config', 'user.name', 't'); git('config', 'user.email', 't@t'); git('config', 'core.autocrlf', 'false');
  git('remote', 'add', 'origin', join(top, 'r' + n, 'origin.git'));
  for (const f of ['a.txt', 'b.txt', BUILT, 'x.test.js']) write(f, f + '\n');
  git('add', '-A'); git('commit', '-q', '-m', 'first'); git('push', '-q', 'origin', 'main'); git('fetch', '-q', 'origin');
});

describe('npm run ship', { timeout: 60000 }, () => {
  it('puts the commits of two branches on top of main in their order, and one build of all of it on top', async () => {
    branch('one', ['one a', 'a.txt', 'A1\n', BUILT, 'its own build\n'], ['one more', 'a.txt', 'A2\n']);
    branch('two', ['two b', 'b.txt', 'B1\n']);
    const said = await ship().ask(['one', 'two']);
    expect(said, said.words).toMatchObject({ ok: true });
    expect(main()).toEqual(['first', 'one a', 'one more', 'two b', SUBJECT]);
    expect(onMain(BUILT)).toBe('built of A2\nB1');
    expect(git('rev-parse', 'origin/main')).toBe(said.sha);
    expect((await ship().ask(['one', 'two'])).words, 'asked for again').toContain('on main already');
    expect(main()).toHaveLength(5);
  });

  it('a change that does not fit is named with what it clashes with, and main stays as it was', async () => {
    branch('mine', ['mine', 'b.txt', 'B\n'], ['and a', 'a.txt', 'mine\n']);
    branch('theirs', ['theirs', 'a.txt', 'theirs\n']);
    expect((await ship().ask(['theirs'])).ok).toBe(true);
    const { ok, words } = await ship().ask(['mine']);
    expect(ok).toBe(false);
    for (const w of ['and a', 'a.txt', 'theirs']) expect(words).toContain(w);
    expect(main()).toEqual(['first', 'theirs', SUBJECT]);
  });

  it('what fails its checks stays off, and holds up nobody who asked at the same time', async () => {
    branch('bad', ['bad', 'a.txt', 'broken\n']);
    branch('good', ['good', 'b.txt', 'B\n']);
    red = (dir) => (readFileSync(join(dir, 'a.txt'), 'utf8') === 'broken\n' ? 'a is broken' : '');
    const s = ship(), changes = (/** @type {string} */ b) => s.from(b), answers = /** @type {any} */ ({});
    await s.put(['bad', 'good'].map((name) => ({ id: name, pid: 1, name, changes: changes(name), dry: false })), (a, ok, words) => { answers[a.name] = [ok, words]; });
    expect(answers.bad[0]).toBe(false); expect(answers.bad[1]).toContain('a is broken');
    expect(answers.good[0]).toBe(true);
    expect(main()).toEqual(['first', 'good', SUBJECT]);
  });

  it('a test that main has taken out stays out, and the rest of the change lands', async () => {
    branch('old', ['old work', 'a.txt', 'A\n', 'x.test.js', 'changed\n']);
    git('checkout', '-q', '-b', 'cut', 'origin/main'); git('rm', '-q', 'x.test.js'); git('commit', '-q', '-m', 'cut');
    expect((await ship().ask(['cut'])).ok).toBe(true);
    const said = await ship().ask(['old']);
    expect(said, said.words).toMatchObject({ ok: true });
    expect([onMain('a.txt'), onMain('x.test.js')]).toEqual(['A', null]);
  });
});
