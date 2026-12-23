/* findInList: what a search over one of the reader's own lists finds. */
import { describe, it, expect } from 'vitest';
import { findInList, foundSpans, nearFound } from './list-find.js';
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

describe('findInList with places', () => {
  const PLACED = [['Awake', 'volume two letter 5'], ['my own words on volume 2', 'your journal'], ['A letter to the churches', 'volume one letter 12']];
  /** @param {string} typed @param {((r: string[]) => boolean) | null} [is] */
  const at = (typed, is) => findInList(PLACED, typed, (r) => foldLower(r[0]), { words: (r) => r[1], is }).map((r) => PLACED.indexOf(r));
  it('finds a row by the name of its place, however the volume is written', () => {
    expect(at('volume two letter 5')).toEqual([0]);
    expect(at('Vol. 2')).toEqual([0]);
    expect(at('letter 12')).toEqual([2]);
  });
  it('his own "volume 2" is still found as he wrote it', () => {
    expect(at('volume 2')).toEqual([0, 1]);
  });
  it('one word is looked for in the words alone', () => {
    expect(at('letter')).toEqual([2]);
  });
  it('a place and a word of the row together', () => {
    expect(at('volume two awake')).toEqual([0]);
    expect(at('volume one awake')).toEqual([]);
  });
  it('a reference finds what stands there', () => {
    expect(at('isa 40', (r) => r[0] === 'Awake')).toEqual([0]);
  });
});

describe('foundSpans and nearFound', () => {
  /** @param {string} text @param {string} typed */
  const marked = (text, typed) => foundSpans(text, typed).map(([a, b]) => text.slice(a, b));
  it('marks the phrase as the text writes it', () => {
    expect(marked('He said, “Come to Me”, and Dad’s voice', "dad's")).toEqual(['Dad’s']);
    expect(marked('Amó Dios, amó', 'amo')).toEqual(['Amó', 'amó']);
  });
  it('or each word, at the start of a word, none over another', () => {
    expect(marked('The Lord is my shepherd', 'shepherd lord')).toEqual(['Lord', 'shepherd']);
    expect(marked('Psalms 123:1', '23 psalms')).toEqual(['Psalms']);
    expect(marked('nothing here', 'zebra')).toEqual([]);
  });
  it('a long text gives the piece around the hit, cut between words', () => {
    const long = 'one two three four five six seven eight nine ten '.repeat(12) + 'the shepherd ' + 'and more words after it '.repeat(12);
    const near = nearFound(long, 'shepherd', 120);
    expect(near).toContain('shepherd');
    expect(near.length).toBeLessThan(150);
    expect(near).toMatch(/^… \w/);
    expect(near).toMatch(/\w …$/);
    expect(long).toContain(near.slice(2, -2));
    expect(nearFound('short words', 'short', 120)).toBe('short words');
    expect(nearFound(long, 'zebra', 120)).toBe('');
  });
});
