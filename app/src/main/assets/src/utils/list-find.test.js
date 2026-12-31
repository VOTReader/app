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
  it('a reference finds what stands there, and where he wrote it out', () => {
    expect(at('isa 40', (r) => r[0] === 'Awake')).toEqual([0]);
    const wrote = ['Read Isaiah 40:31 again', 'Isaiah 401', 'isaiah 4'];
    expect(findInList(wrote, 'isa 40', foldLower, { words: () => '', said: 'isaiah 40' })).toEqual([wrote[0]]);
  });
  it('"ps 23" too, where he wrote Psalm 23', () => {
    const wrote = ['We read Psalm 23 aloud', 'Psalms 23:1', 'Psalm 123:1', 'Psalm 231'];
    expect(findInList(wrote, 'ps 23', foldLower, { words: () => '', said: 'psalms 23' })).toEqual(wrote.slice(0, 2));
  });
  it('a place typed is a place looked for, never one of its words', () => {
    const rows = ['2 Chronicles 1:7', '1 Chronicles 7:14', 'we read 1 John 3:16', 'John 3:16'];
    expect(findInList(rows, '1 chronicles 7', foldLower, { words: () => '', said: '1 chronicles 7' })).toEqual([rows[1]]);
    expect(findInList(rows, '1 chronicles 9', foldLower, { words: () => '', said: '1 chronicles 9' })).toEqual([]);
    expect(findInList(rows, 'john 3', foldLower, { words: () => '', said: 'john 3' })).toEqual([rows[3]]);
  });
  it('and is marked whole or not at all', () => {
    const marked = (text, ...typed) => foundSpans(text, typed).map(([a, b]) => text.slice(a, b));
    expect(marked('1 Chronicles 7:14', '1 chron 7', '1 chronicles 7')).toEqual(['1 Chronicles 7']);
    expect(marked('2 Kings 1:3', '1 chron 7', '1 chronicles 7')).toEqual([]);
    expect(marked('Psalm 23 and Psalm 231', 'ps 23', 'psalms 23')).toEqual(['Psalm 23']);
  });
  it('the book on its own, "psalms", finds a row that names one of them', () => {
    const rows = ['Psalm 23:1', 'Psalms 1-4', 'John 3:16'];
    for (const typed of ['psalm', 'psalms', 'Psalms ']) expect(findInList(rows, typed, foldLower)).toEqual(rows.slice(0, 2));
    expect(foundSpans(rows[0], 'psalms').map(([a, b]) => rows[0].slice(a, b))).toEqual(['Psalm']);
  });
  it('"psalm 23" is found where he wrote Psalm 23 and where the book is Psalms', () => {
    const rows = ['We read Psalm 23 aloud', 'Psalms 23:1', 'Psalms 123:1'];
    expect(findInList(rows, 'psalm 23', foldLower)).toEqual(rows.slice(0, 2));
    expect(foundSpans(rows[0], 'psalms 23').map(([a, b]) => rows[0].slice(a, b))).toEqual(['Psalm 23']);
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
    expect(foundSpans('The Lord is my shepherd', 'shepherd lord', true)).toEqual([]);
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
