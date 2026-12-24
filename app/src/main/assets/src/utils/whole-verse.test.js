// @ts-check
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { marksWholeVerse } from './whole-verse.js';

const NKJV = '“For God so loved the world that He gave His only begotten Son, that whoever believes in Him should not perish but have everlasting life.';
const KEY = 'bible:john:3:16';
const g = /** @type {any} */ (globalThis);
let had = /** @type {any} */ (undefined);
beforeEach(() => { had = g.BOOKS; g.BOOKS = { john: { id: 'john', title: 'John', chapters: [{ num: 3, sections: [{ verses: [{ n: 16, text: NKJV }, { n: 17, text: 'Now Jesus Himself, the Christ, wept.' }] }] }] } }; });
afterEach(() => { g.BOOKS = had; });
const mark = (/** @type {string} */ text, more = {}) => ({ start: 0, text, ...more });

describe('whether a mark was made on a whole verse', () => {
  it('a mark that says so', () => {
    expect(marksWholeVerse(KEY, mark('Car Dios amó', { whole: 1 }))).toBe(true);
    expect(marksWholeVerse('study:matthew-5:3', mark('Blessed', { whole: 1 }))).toBe(true);
  });

  it('an older one, by the verse in the NKJV: with its full stop or without, and with the names restored', () => {
    expect(marksWholeVerse(KEY, mark(NKJV))).toBe(true);
    expect(marksWholeVerse(KEY, mark(NKJV.slice(1, -1), { start: 1 }))).toBe(true);
    expect(marksWholeVerse('bible:john:3:17', mark('Now YahuShua Himself, HaMashiach, wept.'))).toBe(true);
  });

  it('not one on some of the words, wherever they stand', () => {
    expect(marksWholeVerse(KEY, mark(NKJV.slice(0, 60)))).toBe(false);
    expect(marksWholeVerse(KEY, mark('should not perish but have everlasting life'))).toBe(false);
    expect(marksWholeVerse(KEY, mark(NKJV.replace(' everlasting life.', '')))).toBe(false);
    expect(marksWholeVerse(KEY, mark(NKJV.replace('“For ', '')))).toBe(false);
    expect(marksWholeVerse('bible:john:3:17', mark('Now Jesus Himself, the Christ'))).toBe(false);
    expect(marksWholeVerse(KEY, mark(NKJV, { start: 4 }))).toBe(false);   // in a Bible that has an “And” before the same words
    expect(marksWholeVerse(KEY, { start: 0 })).toBe(false);
  });

  it('nor where nobody can tell: a verse that is not there, a letter’s paragraph', () => {
    expect(marksWholeVerse('bible:john:3:99', mark(NKJV))).toBe(false);
    expect(marksWholeVerse('letter:a:1', mark(NKJV))).toBe(false);
  });

  it('nor Philippians 1:16 and 17, which change places in some Bibles', () => {
    expect(marksWholeVerse('bible:philippians:1:16', mark('The former', { whole: 1 }))).toBe(false);
    expect(marksWholeVerse('bible:philippians:1:17', mark('but the latter', { whole: 1 }))).toBe(false);
    expect(marksWholeVerse('bible:philippians:1:18', mark('What then?', { whole: 1 }))).toBe(true);
  });
});
