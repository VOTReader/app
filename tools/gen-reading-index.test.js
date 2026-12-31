// @ts-nocheck
/* gen-reading-index — the reading index is the data's, the build writes it, and the commit carries it. */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { generate, OUT_FILE, DATA_DIR, NAMES, loadGlobals } from './gen-reading-index.mjs';
import { COLLECTIONS } from '../app/src/main/assets/src/data/scripture-resolution.js';
import { titleSlug } from '../app/src/main/assets/src/utils/title-slug.js';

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
