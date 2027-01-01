/* findInList: what a search over one of the reader's own lists finds. */
import { describe, it, expect } from 'vitest';
import { findInList, foundSpans } from './list-find.js';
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

describe('findInList with places', () => {
  const PLACED = [['Awake', 'volume two letter 5'], ['my own words on volume 2', 'your journal'], ['A letter to the churches', 'volume one letter 12']];
  /** @param {string} typed @param {((r: string[]) => boolean) | null} [is] */
  const at = (typed, is) => findInList(PLACED, typed, (r) => foldLower(r[0]), { words: (r) => r[1], is }).map((r) => PLACED.indexOf(r));
  it('a reference finds what stands there, and where he wrote it out', () => {
    expect(at('isa 40', (r) => r[0] === 'Awake')).toEqual([0]);
    const wrote = ['Read Isaiah 40:31 again', 'Isaiah 401', 'isaiah 4'];
    expect(findInList(wrote, 'isa 40', foldLower, { words: () => '', said: 'isaiah 40' })).toEqual([wrote[0]]);
  });
  it('a place typed is a place looked for, never one of its words', () => {
    const rows = ['2 Chronicles 1:7', '1 Chronicles 7:14', 'we read 1 John 3:16', 'John 3:16'];
    expect(findInList(rows, '1 chronicles 7', foldLower, { words: () => '', said: '1 chronicles 7' })).toEqual([rows[1]]);
    expect(findInList(rows, '1 chronicles 9', foldLower, { words: () => '', said: '1 chronicles 9' })).toEqual([]);
    expect(findInList(rows, 'john 3', foldLower, { words: () => '', said: 'john 3' })).toEqual([rows[3]]);
  });
});

describe('foundSpans and nearFound', () => {
  /** @param {string} text @param {string} typed */
  const marked = (text, typed) => foundSpans(text, typed).map(([a, b]) => text.slice(a, b));
  it('marks the phrase as the text writes it', () => {
    expect(marked('He said, “Come to Me”, and Dad’s voice', "dad's")).toEqual(['Dad’s']);
    expect(marked('Amó Dios, amó', 'amo')).toEqual(['Amó', 'amó']);
  });
});
