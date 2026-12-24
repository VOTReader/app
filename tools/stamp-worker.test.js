/* The search worker's bundle carries the hash of what its reading of the library is made by (tools/stamp-worker.mjs):
   what one build kept is never taken for another's (src/search/worker-ops.js MADE_BY). */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MARK, stamped } from './stamp-worker.mjs';

const ASSETS = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'app', 'src', 'main', 'assets');
const read = (/** @type {string} */ p) => readFileSync(resolve(ASSETS, p), 'utf8');

describe('stamp-worker', () => {
  it('another hash for other code, and for another file; the same whatever the line ends', () => {
    const code = `const a = "${MARK}"; read(a);`;
    const one = stamped(code, 'the wording\n');
    expect(one).toMatch(/^const a = "[0-9a-f]{16}"; read\(a\);$/);
    expect(stamped(code, 'the wording\r\n')).toBe(one);
    expect(new Set([one, stamped(code, 'another wording\n'), stamped(code + ' ', 'the wording\n').trim()]).size).toBe(3);
  });

  it('refuses a bundle with no mark, or two', () => {
    expect(() => stamped('no mark')).toThrow('0 marks');
    expect(() => stamped(MARK + MARK)).toThrow('2 marks');
  });

  it('the built bundle is stamped with its own code and the shipped KJV wording', () => {
    const bundle = read('dist/bundle-w.js');
    expect(bundle).not.toContain(MARK);
    const marks = [...bundle.matchAll(/["'`]([0-9a-f]{16})["'`]/g)].map((m) => m[1]);
    expect(marks, 'one hash stands in it').toHaveLength(1);
    expect(stamped(bundle.replace(marks[0], MARK), read('search-kjv-twin.json'))).toBe(bundle);
  });
});
