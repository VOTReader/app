/* The two hooks, in a real repository: what is staged is what is judged, and main takes only a commit whose tests passed. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from './test-spawn.js';
import { gatesFor, typeErrors } from './commit-checks.mjs';
import { checksFor } from './push-checks.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), FILE = 'tools/thing.js';
let root, home;
const run = (cmd, ...a) => spawnSync(cmd, a, { cwd: home, encoding: 'utf8', env: { ...process.env, GATE_SKIP: '1', VOT_PUSH_LOG: join(root, 'pushes.log') } });
const git = (...a) => run('git', ...a);
const put = (f, text) => { mkdirSync(dirname(join(home, f)), { recursive: true }); writeFileSync(join(home, f), text); };
const head = (ref = 'HEAD') => git('rev-parse', ref).stdout.trim();

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'vot-hooks-')); home = join(root, 'home');
  spawnSync('git', ['init', '-q', '--bare', '-b', 'main', join(root, 'origin.git')]);
  spawnSync('git', ['clone', '-q', '-c', 'core.autocrlf=false', '-c', 'user.name=T', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', join(root, 'origin.git'), home]);
  symlinkSync(resolve(HERE, '..', 'node_modules'), join(home, 'node_modules'), 'junction');
  put('.gitignore', 'node_modules\n'); put('package.json', '{ "type": "module", "scripts": { "test:fast": "node tools/suite.mjs" } }\n');
  put('eslint.config.js', "export default [{ ignores: ['app/src/main/assets/src/data/**'] }, { rules: { 'no-debugger': 'error' } }];\n");
  put('tools/gates.mjs', ''); put('tools/suite.mjs', "import { appendFileSync } from 'node:fs'; appendFileSync('.git/ran', 'x');\n");
  git('add', '-A'); git('commit', '-qm', 'first'); git('push', '-q', 'origin', 'HEAD:main');
  git('config', 'core.hooksPath', resolve(HERE, '..', '.githooks'));
}, 60000);
afterAll(() => { rmSync(join(home, 'node_modules'), { force: true, recursive: false }); rmSync(root, { recursive: true, force: true, maxRetries: 5 }); });

describe('a commit', () => {
  it('is refused for what is staged, though the file on disk is right again', () => {
    const before = head();
    put(FILE, 'debugger;\n'); git('add', FILE); put(FILE, 'export const a = 1;\n');
    const r = git('commit', '-m', 'bad');
    expect(r.status, r.stderr).not.toBe(0);
    expect(r.stderr).toMatch(/tools\/thing\.js:1:1 {2}Unexpected 'debugger' statement/);
    expect(head()).toBe(before);
  }, 60000);
  it('goes through for what is staged, and an edit that is not staged stays where it is', () => {
    git('add', FILE); put(FILE, 'debugger;\n');
    const r = git('commit', '-m', 'good');
    expect(r.status, r.stderr).toBe(0);
    expect(git('show', 'HEAD:' + FILE).stdout).toBe('export const a = 1;\n');
    expect(readFileSync(join(home, FILE), 'utf8')).toBe('debugger;\n');
    git('checkout', '--', FILE);
  }, 60000);
  it('goes through with a file ESLint is told to leave alone (src/data)', () => {
    const text = 'app/src/main/assets/src/data/text.js';
    put(text, 'export const t = 1;\n'); git('add', text);
    const r = git('commit', '-m', 'text');
    expect(r.status, r.stderr + r.stdout).toBe(0);
    expect(git('show', 'HEAD:' + text).stdout).toBe('export const t = 1;\n');
  }, 60000);
  it('runs the gates of what it touches', () => {
    const ids = (...f) => gatesFor(f, resolve(HERE, '..')).map((g) => g.id);
    expect(ids('app/src/main/assets/src/data/answers.js')).toEqual(expect.arrayContaining(['data', 'schemas', 'block-ids', 'audio-sync']));
    expect(ids('app/src/main/assets/app.css')).toEqual(['type-scale', 'css-tokens']);
    expect(ids('README.md', 'tools/stack.mjs')).toEqual([]);
    expect(gatesFor(['tools/preview-server.py'], resolve(HERE, '..'))[0].run).toBe('python -m unittest test_preview_server');
  });
  it('does not answer for a type error in a file with unstaged edits', () => {
    const said = 'src\\a.js(1,2): error TS1: x\nsrc/b.js(3,4): error TS2: y\n';
    expect(typeErrors(said, ['src/a.js'], ['src/b.js'])).toEqual(['src/b.js(3,4): error TS2: y']);
    expect(typeErrors(said, ['src/a.js'], ['src/a.js'])).toHaveLength(2);
  });
});

describe('a push', () => {
  const ran = () => (existsSync(join(home, '.git', 'ran')) ? readFileSync(join(home, '.git', 'ran'), 'utf8').length : 0);
  it('of a branch goes straight out', () => {
    expect(git('push', '-q', 'origin', 'HEAD:side').status).toBe(0);
    expect(ran()).toBe(0);
  }, 60000);
  it('to main runs the tests here when CI has not, once for a tree', () => {
    const r = git('push', '-q', 'origin', 'HEAD:main');
    expect(r.status, r.stderr).toBe(0);
    expect(ran()).toBe(1);
    git('commit', '-q', '--allow-empty', '-m', 'the same tree'); expect(git('push', '-q', 'origin', 'HEAD:main').status).toBe(0);
    expect(ran()).toBe(1);
  }, 60000);
  it('to main is refused when a test fails, and when the files here are not that commit', () => {
    const main = head();
    put('tools/suite.mjs', 'process.exit(1);\n'); git('commit', '-qam', 'red');
    const red = git('push', '-q', 'origin', 'HEAD:main');
    expect(red.status).not.toBe(0); expect(red.stderr).toMatch(/tests failed, nothing was pushed/);
    put(FILE, 'export const a = 2;\n');
    expect(git('push', '-q', 'origin', 'HEAD:main').stderr).toMatch(/not the commit that goes to main[\s\S]*tools\/thing\.js/);
    git('fetch', '-q'); expect(head('origin/main')).toBe(main);
  }, 60000);
  it('is tested by what it changes', () => {
    const ids = (...f) => checksFor(f).map((c) => c.id);
    expect(ids('README.md', 'docs/x.md')).toEqual([]);
    expect(ids('test_x.py')).toEqual(['gates']);
    expect(ids('app/src/main/assets/app.css')).toEqual(['gates', 'tests']);
    expect(ids('app/src/main/java/x/Main.kt')).toEqual(['gates', 'kotlin']);
  });
});
