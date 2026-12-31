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

  it('one made on the whole of an NKJV verse before its words were mended, in every Bible; not one on a part of it', () => {
    const now = 'For He is coming to judge the earth. With righteousness He shall judge the world.';
    g.BOOKS.psalms = { id: 'psalms', title: 'Psalms', chapters: [{ num: 98, sections: [{ verses: [{ n: 9, text: now }] }] }] };
    const key = 'bible:psalms:98:9', at = now.indexOf('With'), then = 'For He comes to judge the earth. With righteousness He shall judge the world.';
    expect(marksWholeVerse(key, mark(then), 'kjv')).toBe(false);
    g.BIBLE_NKJV_WAS = { 'psalms:98:9': [[7, 'comes', 'is coming']] };   // and words that came to it from its neighbor:
    g.BOOKS.psalms.chapters[0].sections[0].verses.push({ n: 8, text: 'before the LORD, ' + now });
    g.BIBLE_NKJV_WAS['psalms:98:8'] = [[0, '', 'before the LORD, ']];
    try {
      expect(marksWholeVerse(key, mark(then), 'kjv')).toBe(true);
      expect(marksWholeVerse('bible:psalms:98:8', mark(now), 'kjv')).toBe(true);
      expect(marksWholeVerse(key, mark(then.slice(0, at - 5), { end: at - 5 }), 'kjv')).toBe(false);
    } finally { delete g.BIBLE_NKJV_WAS; }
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

  // [verse, the Bible it was marked in, the Bible on the page, whole there]
  it.each([
    ['hebrews:13:8', 'nkjv', 'kjv', true], ['hebrews:13:8', 'nkjv', 'gnv', false], ['hebrews:13:8', 'gnv', 'web', false], ['hebrews:13:8', 'gnv', 'gnv', true],
    ['hosea:13:9', 'ylt', 'nkjv', false], ['hosea:13:9', 'ylt', 'lsv', false], ['hosea:13:9', 'nkjv', 'lsv', true], ['hosea:13:9', 'nkjv', 'ylt', false],
    ['songofsolomon:2:1', 'ylt', 'lsv', true], ['songofsolomon:2:1', 'web', 'ylt', false],
    ['philippians:1:16', 'nkjv', 'asv', false], ['philippians:1:16', 'asv', 'bsb', true], ['philippians:1:17', 'bsb', 'kjv', false], ['philippians:1:16', 'nkjv', 'kjv', true],
    ['matthew-plain:23:13', 'nkjv', 'web', false], ['matthew-plain:23:14', 'web', 'nkjv', false], ['matthew-plain:23:13', 'web', 'hnv', true], ['matthew-plain:23:13', 'nkjv', 'asv', true],
    ['1kings:18:33', 'bsb', 'rvr', true], ['1kings:18:33', 'nkjv', 'rvr', false], ['1kings:18:34', 'rvr', 'gnv', true], ['luke:7:18', 'net', 'rvr', true], ['luke:7:18', 'rvr', 'kjv', false],
    ['1kings:16:30', 'nkjv', 'rvr', false], ['1kings:16:30', 'rvr', 'rvr', true], ['1kings:16:31', 'nkjv', 'rvr', true], ['acts:11:25', 'rvr', 'bsb', false],
    ['romans:9:12', 'bsb', 'ylt', false], ['acts:3:19', 'kjv', 'web', true], ['acts:3:19', 'kjv', 'net', false],
  ])('%s marked in the %s: whole on a page of the %s: %s', (verse, made, page, whole) => {
    expect(marksWholeVerse('bible:' + verse, mark('The words there', { whole: made }), page)).toBe(whole);
  });

  it('a mark that names no Bible was made where the numbers are the NKJV’s, and a page that names none has them', () => {
    expect(marksWholeVerse('bible:hosea:13:9', mark('O Israel', { whole: 1 }), 'ylt')).toBe(false);
    expect(marksWholeVerse('bible:hosea:13:9', mark('O Israel', { whole: 1 }), 'kjv')).toBe(true);
    expect(marksWholeVerse('bible:hosea:13:9', mark('O Israel', { whole: 1 }))).toBe(true);
    g.BOOKS.hosea = { id: 'hosea', title: 'Hosea', chapters: [{ num: 13, sections: [{ verses: [{ n: 9, text: 'O Israel, you are destroyed, But your help is from Me.' }] }] }] };
    const old = mark('O Israel, you are destroyed, But your help is from Me');
    expect([marksWholeVerse('bible:hosea:13:9', old, 'web'), marksWholeVerse('bible:hosea:13:9', old, 'ylt')]).toEqual([true, false]);
  });

  it('in the Spanish Bible, whose own verses hold a neighbor’s words in some places, it is that verse only where they do not', () => {
    const whole = (/** @type {string} */ verse, /** @type {string} */ made, /** @type {string} */ page) => marksWholeVerse('bible:' + verse, mark('its words', { whole: made }), page);
    expect(whole('1kings:18:32', 'nkjv', 'rvr')).toBe(true);
    for (const verse of ['1kings:18:33', '1kings:16:30', 'luke:7:18', 'acts:11:25', 'judges:11:40']) {
      expect(whole(verse, 'nkjv', 'rvr'), verse).toBe(false);
      expect(whole(verse, 'rvr', 'kjv'), verse + ', the other way').toBe(false);
      expect(whole(verse, 'rvr', 'rvr'), verse + ', in the Spanish itself').toBe(true);
    }
    expect(whole('1kings:18:33', 'gnv', 'rvr'), 'the Geneva divides it as the Spanish does').toBe(true);
  });
});
