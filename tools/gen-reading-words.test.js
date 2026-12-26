// @ts-nocheck
/* gen-reading-words — the word table is the data's, page for page with the reading index, and the build writes it. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { generate, OUT_FILE } from './gen-reading-words.mjs';
import { READING_WORDS } from '../app/src/main/assets/src/data/reading-words.js';
import { READING_INDEX } from '../app/src/main/assets/src/data/reading-index.js';

const root = resolve(__dirname, '..');

describe('gen-reading-words', () => {
  it('the committed file is what the data gives (npm run build writes it)', () => {
    expect(readFileSync(OUT_FILE, 'utf8').replace(/\r\n/g, '\n') === generate(), 'STALE: run npm run build and commit src/data/reading-words.js').toBe(true);
  });

  it('has one count, above none, for every page the reading index lists', () => {
    const lens = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.length]));
    expect(lens(READING_WORDS.letters)).toEqual(lens(READING_INDEX.letters));
    expect(lens(READING_WORDS.studies)).toEqual(Object.fromEntries(READING_INDEX.studies.map((s) => [s[0], s[4].length])));
    expect(READING_WORDS.answers.length).toBe(READING_INDEX.answers.length);
    const all = [...Object.values(READING_WORDS.letters), ...Object.values(READING_WORDS.studies), READING_WORDS.answers].flat();
    expect(all.filter((n) => !(Number.isInteger(n) && n > 0))).toEqual([]);
  });

  it('a study counts its prophecy cards, or a plan gives ten sections of More Than a Man on one day as seven minutes (r10)', () => {
    const [, ...sections] = READING_WORDS.studies['more-than-a-man'];
    expect(sections.slice(0, 10).reduce((a, n) => a + n, 0)).toBeGreaterThan(120000);
    expect(sections[5]).toBeGreaterThan(30000);
  });

  it('the build runs it after the index, and the commit hook stages what it writes', () => {
    const build = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')).scripts.build;
    expect(build.startsWith('node tools/gen-reading-index.mjs && node tools/gen-reading-words.mjs && ')).toBe(true);
    const add = readFileSync(resolve(root, '.githooks/pre-commit'), 'utf8').match(/\n\s*git add app\/src\/main\/assets\/dist\/(?:[^\n]*\\\n)*[^\n]*/);
    expect(add && add[0]).toContain('app/src/main/assets/src/data/reading-words.js');
  });
});
