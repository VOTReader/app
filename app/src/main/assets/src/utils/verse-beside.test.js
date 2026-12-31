// @ts-nocheck — reads the shipped Bibles as text (node:fs)
/* Words that stand more than once in their verse: in another Bible the mark is on the ones he marked, or on none. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { placeBeside, placeOnPage, verseToKeep } from './verse-beside.js';
import { versesOf } from '../../../../../../tools/bible-mends.mjs';

const read = {};
const bible = (code) => (read[code] ||= versesOf(code));
const verse = (code, key) => bible(code).get(key.replace(':', ' '));
const HAD = window.BOOKS;
const nkjvHolds = (...keys) => {
  window.BOOKS = {};
  for (const key of keys) {
    const [id, chapter, n] = key.split(':');
    window.BOOKS[id] = { id, title: id, chapters: [{ num: +chapter, sections: [{ verses: [{ n: +n, text: verse('nkjv', key) }] }] }] };
  }
};
/** The words around the mark's place, the mark in brackets. */
const shown = (code, key, ann) => {
  const text = verse(code, key), at = placeOnPage(text, ann, 'bible:' + key, code);
  return at && text.slice(Math.max(0, at.start - 12), at.start) + '[' + text.slice(at.start, at.end) + ']' + text.slice(at.end, at.end + 12);
};
/** A mark on the n-th of the same words. */
const marked = (code, key, words, n, more = {}) => {
  let start = -1;
  for (let i = 0; i <= n; i++) start = verse(code, key).indexOf(words, start + 1);
  expect(start, key + ' has “' + words + '”').toBeGreaterThan(-1);
  return { start, end: start + words.length, text: words, ...more };
};

beforeAll(() => nkjvHolds('john:4:9', 'revelation:6:1', 'exodus:13:22', '1corinthians:7:18', 'luke:17:31'));
afterAll(() => { window.BOOKS = HAD; });

describe('words that repeat in their verse, in another Bible', () => {
  it('the mark is on the ones he marked, not on the nearest', () => {
    expect(shown('web', 'john:4:9', marked('nkjv', 'john:4:9', 'Samaritan', 0))).toBe(' from me, a [Samaritan] woman?” (Fo');
    const beasts = marked('nkjv', 'revelation:6:1', 'one of the', 1), pillar = marked('nkjv', 'exodus:13:22', 'the pillar of', 0);
    expect(shown('kjv', 'revelation:6:1', beasts)).toContain('[one of the] four beasts');
    expect(shown('kjv', 'revelation:6:1', marked('nkjv', 'revelation:6:1', 'one of the', 0))).toContain('[one of the] seals');
    expect(shown('web', 'exodus:13:22', pillar)).toContain('[the pillar of] cloud');
    expect(shown('web', 'exodus:13:22', marked('nkjv', 'exodus:13:22', 'the pillar of', 1))).toContain('[the pillar of] fire');
  });

  it('where it has them once less, the one left is not lent to the other', () => {
    expect(shown('net', '1corinthians:7:18', marked('nkjv', '1corinthians:7:18', 'uncircumcised', 0))).toBe(null);
    expect(shown('net', '1corinthians:7:18', marked('nkjv', '1corinthians:7:18', 'uncircumcised', 1))).toContain('[uncircumcised]? He should');
    expect(shown('kjv', 'luke:17:31', marked('nkjv', 'luke:17:31', 'let him not', 1))).toBe(null);
    expect(shown('kjv', 'luke:17:31', marked('nkjv', 'luke:17:31', 'let him not', 0))).toContain('[let him not] come down');
  });

  it('a mark made in another Bible goes by the verse it kept; one that did not, by the nearest words', () => {
    const his = marked('web', 'john:4:9', 'Samaritan', 1, { bible: 'web' });
    expect(verseToKeep('web', verse('web', 'john:4:9'), 'Samaritan')).toBe(verse('web', 'john:4:9'));
    expect(shown('nkjv', 'john:4:9', { ...his, verse: verse('web', 'john:4:9') })).toBe(' from me, a [Samaritan] woman?” For');
    expect(shown('nkjv', 'john:4:9', his)).not.toBe(null);
  });

  it('only such a mark keeps its verse', () => {
    const text = verse('web', 'john:4:9');
    expect([verseToKeep('web', text, 'being a Jew'), verseToKeep('nkjv', verse('nkjv', 'john:4:9'), 'Samaritan'), verseToKeep(undefined, text, 'Samaritan'), verseToKeep('web', '', 'Samaritan')])
      .toEqual([undefined, undefined, undefined, undefined]);
  });

  it('a verse marked whole is whole where the Bible on the page has a word more', () => {
    const his = verse('web', 'luke:24:48'), mark = { start: 0, end: his.length, text: his }, here = verse('nkjv', 'luke:24:48');
    expect(here).toBe('And you are witnesses of these things.');
    const place = (text, more, page) => placeOnPage(text, { ...mark, ...more }, 'bible:luke:24:48', page);
    expect(place(here, { whole: 'web' }, 'nkjv'), 'nowhere in particular: the engine draws the whole of it').toBe(null);
    expect(place(his, { whole: 'web' }, 'web')).toMatchObject({ start: 0, end: his.length });
    expect(place(here, { bible: 'web' }, 'nkjv'), 'words of a verse stay those words').toMatchObject({ start: 4, end: here.length });
    // a psalm's title is before the verse, in the Bible he marked it in too
    expect(placeOnPage('A Psalm of David. The LORD is my shepherd', { start: 18, end: 41, text: 'The LORD is my shepherd', whole: 'nkjv' }, 'bible:psalms:23:1', 'nkjv')).toMatchObject({ start: 18 });
  });

  it('words that stand once in both, or are not there, are not its business', () => {
    expect(placeBeside('In the beginning God', 'At first God', { start: 17, text: 'God' })).toBe(undefined);
    expect(placeBeside('holy, holy, holy', 'sacred', { start: 6, text: 'holy' })).toBe(undefined);
    expect(placeBeside('holy, holy, holy', 'Holy, holy, holy', { start: 6, text: 'holy' })).toEqual(expect.objectContaining({ start: 6, end: 10 }));
  });

  it('in every fortieth verse of three Bibles, all but one in fifty keep their order', () => {
    const places = (text, words) => [...text.matchAll(new RegExp('(?<![\\p{L}\\p{M}])' + words + '(?![\\p{L}\\p{M}])', 'giu'))].map((m) => m.index);
    let asked = 0, moved = 0, i = 0;
    for (const [key, his] of bible('nkjv')) {
      if (i++ % 40) continue;
      for (const code of ['kjv', 'web', 'net']) {
        const here = bible(code).get(key);
        const words = his.match(/\p{L}{4,} \p{L}{3,}/gu) || [];
        for (const two of here && here !== his ? new Set(words) : []) {
          const mine = places(his, two), there = places(here, two);
          if (mine.length < 2 || mine.length !== there.length) continue;
          mine.forEach((start, k) => {
            const at = placeBeside(his, here, { start, text: his.slice(start, start + two.length) });
            asked++; if (!at || at.start !== there[k]) moved++;
          });
        }
      }
    }
    expect(asked).toBeGreaterThan(200);
    expect(moved / asked).toBeLessThan(0.02);
  }, 60_000);
});
