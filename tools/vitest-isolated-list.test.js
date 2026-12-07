/* vitest.isolated.txt must name every test file that redefines window.location (lw-check-9, 2026-12-06).
   The hook's fast mode runs the rest in vmThreads, where jsdom's location is unforgeable: the redefine throws
   "Cannot redefine property: location" in beforeEach and the whole file goes red there while CI's default pool
   stays green. restore-undo.scenarios.test.js (12-03) met Corbin's hook that way, 25/25. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const listed = new Set(readFileSync(resolve(ROOT, 'vitest.isolated.txt'), 'utf8')
  .split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')));
const REDEFINE = /defineProperty\(\s*(?:window|globalThis|G|g)\s*,\s*['"]location['"]/;

describe('vitest.isolated.txt', () => {
  it('lists every test file that redefines location (it cannot run in the vmThreads fast pool)', () => {
    const files = execFileSync('git', ['ls-files', '*.test.js', '*.test.jsx'], { cwd: ROOT, encoding: 'utf8' })
      .split('\n').filter(Boolean).filter((f) => !f.includes('node_modules'));
    const missing = files.filter((f) => !listed.has(f) && REDEFINE.test(readFileSync(resolve(ROOT, f), 'utf8')));
    expect(missing).toEqual([]);
  });

  it('names only files that exist', () => {
    const tracked = new Set(execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' }).split('\n'));
    expect([...listed].filter((f) => !tracked.has(f))).toEqual([]);
  });
});
