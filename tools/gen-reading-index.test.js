// @ts-nocheck
/* gen-reading-index — the reading index is the data's, the build writes it, and the commit carries it. */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { generate, OUT_FILE, DATA_DIR, NAMES, loadGlobals } from './gen-reading-index.mjs';
import { COLLECTIONS } from '../app/src/main/assets/src/data/scripture-resolution.js';
import { titleSlug } from '../app/src/main/assets/src/utils/title-slug.js';

const root = resolve(__dirname, '..');

describe('gen-reading-index', () => {
  it('the committed file is what the data gives (npm run build writes it)', () => {
    expect(readFileSync(OUT_FILE, 'utf8').replace(/\r\n/g, '\n') === generate(), 'STALE: run npm run build and commit src/data/reading-index.js').toBe(true);
  });

  it('finds every collection\'s file by itself, so a new one needs no row', () => {
    const g = loadGlobals(NAMES);
    const missing = COLLECTIONS.filter((c) => NAMES.includes(c.globalName) && !Array.isArray(g[c.globalName])).map((c) => c.globalName);
    expect(missing).toEqual([]);
    expect(g.BIBLE_STUDIES.length).toBeGreaterThan(0);
  });

  it('never reads or holds Hidden Manna', () => {
    expect(NAMES).not.toContain('HIDDEN_MANNA');
    const hm = loadGlobals(['HIDDEN_MANNA']).HIDDEN_MANNA;
    const text = readFileSync(OUT_FILE, 'utf8');
    expect(hm.filter((l) => text.includes(l.id) || text.includes(l.title)).length).toBe(0);
  });

  it('the build runs it first, and the commit hook stages what it writes', () => {
    const build = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')).scripts.build;
    expect(build.startsWith('node tools/gen-reading-index.mjs && ')).toBe(true);
    const add = readFileSync(resolve(root, '.githooks/pre-commit'), 'utf8').match(/\n\s*git add app\/src\/main\/assets\/dist\/(?:[^\n]*\\\n)*[^\n]*/);
    expect(add && add[0]).toContain('app/src/main/assets/src/data/reading-index.js');
  });

  it('no other source file reads the index: reading-order.js answers for it', () => {
    const src = resolve(DATA_DIR, '..');
    const readers = readdirSync(src, { recursive: true }).map(String).map((f) => f.replace(/\\/g, '/'))
      .filter((f) => /\.jsx?$/.test(f) && !/\.test\.jsx?$/.test(f) && f !== 'data/reading-index.js')
      .filter((f) => /reading-index\.js/.test(readFileSync(resolve(src, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')));
    expect(readers).toEqual(['utils/reading-order.js']);
  });
});

describe('titleSlug', () => {
  it.each([
    ['A Spectacle For My Name’s Sake', 'a-spectacle-for-my-name-s-sake'],
    ['“And He Shall Be Called I AM”', 'and-he-shall-be-called-i-am'],
    ['Keep The Passover', 'keep-the-passover'],
    ['  …Awaken... Partake  ', 'awaken-partake'],
  ])('%s', (t, id) => { expect(titleSlug(t)).toBe(id); });
});
