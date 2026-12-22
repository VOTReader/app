/* findInList: what a search over one of the reader's own lists finds. */
import { describe, it, expect } from 'vitest';
import { findInList } from './list-find.js';
import { foldLower } from './fold-accents.js';

const ROWS = ['Psalms 23:1 The Lord is my shepherd', 'Psalms 123:1 Unto You I lift up my eyes', 'John 14:1 Let not your heart be troubled',
  'Dad’s favorite', 'He said, “Come to Me”', 'Porque de tal manera amó Dios al mundo'];
/** @param {string} typed */
const find = (typed) => findInList(ROWS, typed, foldLower).map((r) => ROWS.indexOf(r));

describe('findInList', () => {
  it('finds the words as typed, case and accents off', () => {
    expect(find('MY SHEPHERD')).toEqual([0]);
    expect(find('amo dios')).toEqual([5]);
    expect(find('')).toHaveLength(ROWS.length);
  });
  it('a keyboard’s straight quotes find the text’s curly ones', () => {
    expect(find("dad's")).toEqual([3]);
    expect(find('"come to me"')).toEqual([4]);
  });
  it('"Psalm 23" finds Psalms 23, and not Psalms 123', () => {
    expect(find('psalm 23')).toEqual([0]);
    expect(find('Psalm 123')).toEqual([1]);
  });
  it('every word on its own, only when no row holds them as one piece', () => {
    expect(find('shepherd lord')).toEqual([0]);
    expect(find('troubled heart')).toEqual([2]);
    expect(find('the lord')).toEqual([0]);
    expect(find('shepherd giants')).toEqual([]);
    expect(find('zebra')).toEqual([]);
  });
});
