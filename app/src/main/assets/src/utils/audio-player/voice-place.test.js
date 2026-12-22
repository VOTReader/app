// @ts-check
/* The same words in another voice (12-22): the place a voice switch goes on from. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { chapterPlace, letterPlace, placesReady } from './voice-place.js';

const g = /** @type {any} */ (globalThis);
const T = (/** @type {string} */ asset, key = 'one:a') => /** @type {any} */ ({ key, url: 'https://example.test/x/' + asset + '.mp3' });

describe('letterPlace', () => {
  beforeEach(() => {
    g.AUDIO_MANIFEST = { 'one:a': [['p1', 'B', 'Part 1'], ['p2', 'B', 'Part 2']] };
    // The letter's own reading: two files, one text.
    g.AUDIO_SYNC = { 'one:a': [[4, 0, 0, 40, 0], [20, 1, 0, 30, 0], [35, 1, 31, 80, 0], [3, 2, 0, 50, 1], [30, 2, 51, 90, 1]] };
    g.AUDIO_SYNC_ALT = { alt: [[2, 0, 0, 40, 0], [11, 1, 0, 30, 0], [19, 1, 31, 80, 0], [28, 2, 0, 50, 0], [44, 2, 51, 90, 0]] };
  });
  afterEach(() => { for (const k of ['AUDIO_MANIFEST', 'AUDIO_SYNC', 'AUDIO_SYNC_ALT', 'AUDIO_LENGTHS']) delete g[k]; });

  it('goes on at the sentence being read, from its beginning', () => {
    expect(letterPlace([T('p1'), T('p2')], 0, 26, [T('alt')])).toEqual({ part: 0, at: 10.7 });
    expect(letterPlace([T('p1'), T('p2')], 1, 31, [T('alt')])).toEqual({ part: 0, at: 43.7 });
  });

  it('finds the part that has the words, and goes back to where it came from', () => {
    expect(letterPlace([T('alt')], 0, 50, [T('p1'), T('p2')])).toEqual({ part: 1, at: 29.7 });
    expect(letterPlace([T('alt')], 0, 12, [T('p1'), T('p2')])).toEqual({ part: 0, at: 19.7 });
  });

  it('before the first words it starts at the top, and a second part’s lead-in is that part', () => {
    expect(letterPlace([T('p1'), T('p2')], 0, 1, [T('alt')])).toEqual({ part: 0, at: 0 });
    expect(letterPlace([T('p1'), T('p2')], 1, 1, [T('alt')])).toEqual({ part: 0, at: 27.7 });
  });

  it('a reading with no timings is placed by the share heard, ten seconds early; without lengths it starts over', () => {
    expect(letterPlace([T('alt')], 0, 30, [T('bare')])).toEqual({ part: 0, at: 0 });
    g.AUDIO_LENGTHS = { alt: [1, 60], bare: [1, 120], b1: [1, 40], b2: [1, 80] };
    expect(letterPlace([T('alt')], 0, 30, [T('bare')])).toEqual({ part: 0, at: 50 });
    expect(letterPlace([T('alt')], 0, 30, [T('b1'), T('b2')])).toEqual({ part: 1, at: 10 });
    expect(letterPlace([T('alt')], 0, 2, [T('bare')])).toEqual({ part: 0, at: 0 });
  });
});

describe('chapterPlace', () => {
  const kjv = T('k', 'bible-brm-kjv:jonah'), nkjv = T('w', 'bible-wop-nkjv:jonah');
  beforeEach(() => {
    g.BIBLE_SYNC_BRM_KJV = { jonah: { 2: [300, 1200, 0, 2500] } };
    g.BIBLE_SYNC_WOP_NKJV = { jonah: { 2: [900, 0, 2600, 3800] } };
  });
  afterEach(() => { delete g.BIBLE_SYNC_BRM_KJV; delete g.BIBLE_SYNC_WOP_NKJV; });

  it('goes on at the verse being read, or the nearest proven one before it', () => {
    expect(chapterPlace(kjv, 2, 26, nkjv)).toBe(37.7);
    expect(chapterPlace(kjv, 2, 13, nkjv)).toBe(8.7);   // verse 2 has no proven onset there: verse 1
    expect(chapterPlace(kjv, 2, 1, nkjv)).toBe(0);
  });

  it('a chapter with no timings starts over', () => {
    expect(chapterPlace(kjv, 3, 26, nkjv)).toBe(0);
  });
});

it('nothing is waited for on a page that can fetch no timings', () => {
  expect(placesReady(['one'])).toBeNull();
});
