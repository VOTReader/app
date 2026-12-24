/* A numbered book typed without its number (ref-edge.js numberless): "corinthians 13", "timothy 3:16", on the app's own
   tables, and a small file of what each verse is worth. */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { edgeReading, readReference } from './ref-edge.js';
import { scopeWord } from './scope-word.js';
import { suggest } from './suggest.js';
import { setWorth } from './worth.js';

/** A book's chapters, each as many verses worth 1; `best` ("3:16") worth 9. @param {number} chapters @param {string} [best] */
const book = (chapters, best = '') => Array.from({ length: chapters }, (_, i) => {
  const [c, v] = best.split(':').map(Number);
  return Array.from({ length: 20 }, (__, k) => (c === i + 1 && v === k + 1 ? '9' : '1')).join('');
});
const WORTH = { topics: {}, worth: {
  '1corinthians': book(16, '13:4'), '2corinthians': book(13, '5:17'), '1timothy': book(6, '6:10'), '2timothy': book(4, '3:16'),
  '1kings': book(22), '2kings': book(25), '1samuel': book(31, '17:4'), '2samuel': book(24, '12:7'), '1peter': book(5), '2peter': book(3),
} };

let prev;
beforeAll(async () => {
  prev = window.VotSearchData;
  await import('./search-tables.fixture.js');   // sets window.VotSearchData
});
afterAll(() => { window.VotSearchData = prev; setWorth(null); });
beforeEach(() => setWorth(WORTH));

/** The place a query is read as, and the other book when it may be that. @param {any} p */
const place = (p) => (p && p.kind === 'ref-bible' ? p.bookId + ' ' + p.chapter + (p.verseStart ? ':' + p.verseStart : '') + (p.twin ? ' or ' + p.twin.bookId : '') : p && p.kind);
const at = (/** @type {string} */ q) => place(readReference(q));

describe('a numbered book without its number', () => {
  it('is the one whose chapter or verse is read most, the other named beside it', () => {
    expect(at('corinthians 13')).toBe('1corinthians 13 or 2corinthians');
    expect(at('Corinthians 5:17')).toBe('2corinthians 5:17 or 1corinthians');
    expect(at('timothy 3:16')).toBe('2timothy 3:16 or 1timothy');
    expect(at('tim 3 16')).toBe('2timothy 3:16 or 1timothy');
    expect(readReference('corinthians 13').twin).toEqual({ bookId: '2corinthians', bookTitle: '2 Corinthians' });
  });
  it('is the one that has the place, when only one does; words when neither does', () => {
    expect(at('kings 25')).toBe('2kings 25');
    expect(at('peter 5:7')).toBe('1peter 5:7');
    expect(at('corinthians 13:19 kjv')).toBe('1corinthians 13:19 or 2corinthians');
    expect(at('corinthians 99')).toBe('text');
  });
  it('a slip in a long name too; a name with a book of its own, a letter and any other word are as they were', () => {
    expect(at('corinthains 13')).toBe('1corinthians 13 or 2corinthians');
    expect(at('john 3')).toBe('john 3');
    expect(at('letter 5')).toBe('ref-letter');
    expect(at('timothy 3')).toBe('ref-letter');
    expect(at('lantern 3')).toBe('text');
  });
  it('before the file is read it is the first, the other beside it', () => {
    setWorth(null);
    expect(at('timothy 3:16')).toBe('1timothy 3:16 or 2timothy');
  });
});

describe('with words beside it', () => {
  /** @type {Record<string, string>} */ const SAID = {
    '1samuel 17:4': 'a champion named goliath', '2samuel 12:7': 'then nathan said to david', '1corinthians 13:4': 'love suffers long and is kind',
    '1peter 3:5': 'in former times the holy women', '1timothy 6:10': 'for the love of money is a root', '2timothy 3:16': 'all scripture is given by inspiration',
  };
  const facts = {
    hasVerse: () => true, bibleHolds: () => true, textsHold: () => true, bibleHoldsRun: () => false, namesTitle: () => false,
    verseWords: (/** @type {string} */ b, /** @type {number} */ c, /** @type {number} */ v) => (v > 20 ? null : (SAID[b + ' ' + c + ':' + v] || 'and').split(' ')),
  };
  const edge = (/** @type {string} */ q) => place(edgeReading(q, {}, facts));
  it('is the book whose chapter says them, else the one read most', () => {
    expect(edge('samuel 12 nathan')).toBe('2samuel 12 or 1samuel');
    expect(edge('goliath samuel 17')).toBe('1samuel 17 or 2samuel');
    expect(edge('corinthians 13 love')).toBe('1corinthians 13 or 2corinthians');
    expect(edge('corinthians 13 lanterns')).toBe('1corinthians 13 or 2corinthians');
    expect(edge('timothy 6 money')).toBe('1timothy 6');
    expect(edge('timothy 3:16 lanterns')).toBe('2timothy 3:16 or 1timothy');
  });
  it('a man’s name and a number of times is the man', () => {
    expect(edge('peter 3 times denied jesus')).toBeNull();
    expect(edge('peter 3 holy women')).toBe('1peter 3 or 2peter');
  });
  it('named with no chapter, both its books are looked in; John is the gospel', () => {
    expect(scopeWord('corinthians temple')).toMatchObject({ books: ['1corinthians', '2corinthians'], rest: 'temple', wordish: false });
    expect(scopeWord('denied peter')).toMatchObject({ books: ['1peter', '2peter'], wordish: true });
    expect(scopeWord('john fishermen')).toMatchObject({ books: ['john'] });
  });
  it('both are offered while it is typed', () => {
    const offered = suggest('corinth').map((s) => s.label);
    expect(offered.slice(0, 2)).toEqual(['1 Corinthians', '2 Corinthians']);
    expect(suggest('1 cor').map((s) => s.label)).toEqual(['1 Corinthians']);
  });
});
