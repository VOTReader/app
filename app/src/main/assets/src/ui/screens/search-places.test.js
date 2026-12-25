/* The app's own pages by the names a reader types (search-places.js). */
import { describe, it, expect } from 'vitest';
// @ts-ignore -- no node types in this tsconfig
import { readFileSync } from 'node:fs';
// @ts-ignore -- no node types in this tsconfig
import { resolve, dirname } from 'node:path';
// @ts-ignore -- no node types in this tsconfig
import { fileURLToPath } from 'node:url';
import { SEARCH_PLACES, placeNamed } from './search-places.js';

const routes = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../screen-routes.jsx'), 'utf8');

describe('search-places', () => {
  it('a page by its own name, by another it goes by, whatever the case and marks', () => {
    for (const [typed, go] of [['Volume 3', 'vot-three-index'], ['volume three', 'vot-three-index'], ['v7', 'vot-seven-index'], ['The Lord’s Rebuke', 'vot-rebuke-index'],
      ['bookmarks', 'bookmarks-index'], ['my notes', 'notes-index'], ['settings', 'settings'], ['dark mode', 'settings'], ['Songs', 'audio-library-songs'], ['holy days', 'holy-days-index'],
      ['study bible', 'matthew-idx'], ['The Scriptures of Truth', 'matthew-idx']]) {
      const place = placeNamed(typed);
      expect(place && place.go, typed).toBe(go);
    }
  });
  it('words of a text are no page: only a name typed whole', () => {
    for (const q of ['', 'volume', 'book', 'the lord\'s supper', 'note', 'bookmarks of faith']) expect(placeNamed(q), q).toBeNull();
  });
  it('Hidden Manna is no page of these (it is reached from the Matthew study alone)', () => {
    expect(JSON.stringify(SEARCH_PLACES).toLowerCase()).not.toContain('manna');
  });
  it('every page it names is a screen the app opens', () => {
    for (const p of SEARCH_PLACES) expect(routes.includes(p.go) || /-index$/.test(p.go) || /^audio-library/.test(p.go), p.label + ' ' + p.go).toBe(true);
  });
});
