/* volume-facts — the seven Volumes' year spans.
   Reckons them from the letters, and pins the no-break spaces round the dash
   (a plain-space row broke across lines at text size 2), and the freeze. */
import { describe, it, expect } from 'vitest';
import { VOLUME_YEARS } from './volume-facts.js';
import { COLLECTIONS } from '../data/scripture-resolution.js';
import { loadGlobals } from '../../../../../../tools/gen-reading-index.mjs';

describe('VOLUME_YEARS', () => {
  it('is frozen', () => {
    expect(Object.isFrozen(VOLUME_YEARS)).toBe(true);
  });

  it('has exactly the seven volumes', () => {
    expect(Object.keys(VOLUME_YEARS)).toEqual(['one', 'two', 'three', 'four', 'five', 'six', 'seven']);
  });

  // Until 2026-12-25 all seven were wrong, typed by hand: three finders of the correctness wave saw it at once.
  it('spans each volume from its first letter to its last, by their own dates', () => {
    const cols = COLLECTIONS.filter((c) => c.volKey in VOLUME_YEARS), corpus = loadGlobals(cols.map((c) => c.globalName));
    expect(cols.length).toBe(7);
    for (const c of cols) {
      const years = corpus[c.globalName].map((l) => +/\/(\d{2,4})$/.exec(l.date.trim())[1]).map((y) => (y < 100 ? 2000 + y : y));
      expect([c.volKey, VOLUME_YEARS[c.volKey]]).toEqual([c.volKey, Math.min(...years) + '\u00a0–\u00a0' + Math.max(...years)]);
    }
  });

  it('uses no-break spaces, never plain spaces, round the dash', () => {
    for (const span of Object.values(VOLUME_YEARS)) {
      expect(span).toContain(' ');
      expect(span).not.toContain(' ');
      expect(span).toContain('–');
    }
  });
});
