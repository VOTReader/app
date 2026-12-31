// @ts-nocheck — free-var globals stubbed per test
/* link-end.js: an end of a link by its name, its place and its words. A reader of the KJV read the NKJV on every card
   and row of theirs, whatever Bible the page was in (2026-12-27). */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { endName, endPlace, endWords } from './link-end.js';

const V28 = 'And we know that all things work together for good to those who love God';
const K28 = 'And we know that all things work together for good to them that love God';
const reads = (translation) => { globalThis.StateStore = { get: () => ({ settings: { translation } }) }; };
const end = (over) => ({ type: 'bible', key: 'bible:romans:8:28', bookId: 'romans', chapter: 8, verse: 28, label: 'Romans 8:28', ...over });

beforeEach(() => {
  window.__ALL_BOOKS = { romans: { id: 'romans', title: 'Romans', chapters: [{ num: 8, sections: [{ verses: [{ n: 28, text: V28 }, { n: 29, text: 'For whom He foreknew' }] }] }] } };
  window.BIBLE_KJV = { romans: { 8: [{ n: 28, text: K28 }, { n: 29, text: 'For whom he did foreknow' }] } };
  window.BIBLE_ORIG = { romans: { 8: [{ n: 28, text: 'οἴδαμεν δὲ' }] } };
  window.MATTHEW = { chapters: [{ num: 5, verses: [{ n: 3, text: 'Blessed are the poor in spirit' }] }] };
});
afterEach(() => { for (const k of ['StateStore', '__ALL_BOOKS', 'BIBLE_KJV', 'BIBLE_ORIG', 'MATTHEW']) delete globalThis[k]; });

describe('the words of an end', () => {
  it('a verse is in the reader\u2019s own Bible, however it was chosen and whatever was kept of it', () => {
    reads('kjv');
    expect(endWords(end({ preview: V28 }))).toBe(K28);                       // typed: "Romans 8:28"
    expect(endWords(end({ text: V28, preview: V28 }))).toBe(K28);            // the whole verse, in the verse picker
    expect(endWords(end({ verseEnd: 29 }))).toBe(K28 + ' For whom he did foreknow');
    reads('nkjv');
    expect(endWords(end({ preview: K28 }))).toBe(V28);
  });
  it('a verse, or several, taken on the page by their numbers are whole too', () => {
    reads('kjv');
    expect(endWords(end({ start: 0, end: 71, text: V28 }))).toBe(K28);
    expect(endWords(end({ key: 'bible:romans:8:28-29', verseEnd: 29, start: 0, end: 22, text: V28 + ' For whom He foreknew' }))).toBe(K28 + ' For whom he did foreknow');
    delete window.__ALL_BOOKS;   // not there yet: what was kept
    expect(endWords(end({ start: 0, end: 71, text: V28 }))).toBe(V28);
    expect(endWords(end({ start: 0, end: 71 }))).toBe('');
  });
  it('words chosen in a text stay the words that were chosen', () => {
    reads('kjv');
    expect(endWords(end({ start: 12, end: 23, text: 'all things work' }))).toBe('all things work');
    expect(endWords(end({ key: 'bible:romans:8:28:17-38', partial: true, text: 'all things work', preview: 'all things work' }))).toBe('all things work');
  });
  it('the Study Bible\u2019s own words, a letter\u2019s, and what was kept while the Bible is not there', () => {
    reads('kjv');
    expect(endWords({ type: 'study', key: 'study:matthew-5:3', bookId: 'matthew', chapter: 5, verse: 3 })).toBe('Blessed are the poor in spirit');
    expect(endWords({ type: 'letter', key: 'letter:the-wide-path:4', text: 'Thus says The Lord' })).toBe('Thus says The Lord');
    delete window.__ALL_BOOKS;
    expect(endWords(end({ preview: V28 }))).toBe(V28);
    expect(endWords(null)).toBe('');
  });
  it('beside the Hebrew and Greek, English, as Search and My Web have it', () => {
    reads('orig');
    expect(endWords(end({ preview: V28 }))).toBe(V28);
  });
});

describe('a verse the reader\u2019s Bible leaves out (Mark 9:44 in the BSB)', () => {
  const at = (verse, over) => end({ key: 'bible:mark:9:' + verse, bookId: 'mark', chapter: 9, verse, ...over });
  beforeEach(() => {
    window.__ALL_BOOKS.mark = { id: 'mark', title: 'Mark', chapters: [{ num: 9, sections: [{ verses: [43, 44, 45].map((n) => ({ n, text: 'nkjv ' + n })) }] }] };
    window.TRANSLATION_OPTIONS = [{ id: 'nkjv', label: 'NKJV' }, { id: 'bsb', label: 'BSB' }, { id: 'lxx', label: 'LXX', ot: true, desc: 'Septuagint \u2014 in English' }];
    window.BIBLE_BSB = { mark: { 9: [{ n: 43, text: 'bsb 43' }, { n: 45, text: 'bsb 45' }] } };
  });
  afterEach(() => { delete window.BIBLE_BSB; delete window.TRANSLATION_OPTIONS; });
  it('stands in the NKJV\u2019s words, and its place says so', () => {
    reads('bsb');
    expect([endWords(at(44)), endPlace(at(44))]).toEqual(['nkjv 44', 'New Testament \u00b7 NKJV']);
    expect([endWords(at(43, { verseEnd: 45 })), endPlace(at(43, { verseEnd: 45 }))]).toEqual(['bsb 43 nkjv 44 bsb 45', 'New Testament \u00b7 BSB; 44 NKJV']);
    expect([endPlace(at(43)), endPlace(at(44, { start: 2, end: 6, text: 'nkjv' }))]).toEqual(['New Testament', 'New Testament']);
    for (const own of ['nkjv', 'orig']) { reads(own); expect(endPlace(at(44))).toBe('New Testament'); }
  });
  it('so too where the BSB is the Bible beside the Septuagint', () => {
    globalThis.StateStore = { get: () => ({ settings: { translation: 'lxx', bibleBefore: 'bsb' } }) };
    expect([endPlace(at(43)), endPlace(at(44))]).toEqual(['New Testament \u00b7 BSB', 'New Testament \u00b7 NKJV']);
  });
});

describe('beside the Septuagint (Corbin, 2026-12-27)', () => {
  const at = (chapter, verse, over) => end({ key: `bible:jeremiah:${chapter}:${verse}`, bookId: 'jeremiah', chapter, verse, ...over });
  beforeEach(() => {
    const verses = [12, 13, 14, 15, 16, 17].map((n) => ({ n, text: 'nkjv ' + n }));
    window.__ALL_BOOKS.jeremiah = { id: 'jeremiah', title: 'Jeremiah', chapters: [{ num: 33, sections: [{ verses }] }] };
    window.TRANSLATION_OPTIONS = [{ id: 'nkjv', label: 'NKJV' }, { id: 'kjv', label: 'KJV' }, { id: 'lxx', label: 'LXX', ot: true, desc: 'Septuagint — in English' }];
    window.BIBLE_LXX = { jeremiah: { 33: [{ n: 12, text: 'lxx 12' }, { n: 13, text: 'lxx 13' }, { n: 17, text: 'lxx 17', has: ['33:16'] }] } };
    globalThis.StateStore = { get: () => ({ settings: { translation: 'lxx', bibleBefore: 'kjv' } }) };
  });
  afterEach(() => { delete window.BIBLE_LXX; delete window.TRANSLATION_OPTIONS; });
  it('a verse it has not says so, and shows none of the words kept with the link', () => {
    expect(endWords(at(33, 12, { preview: 'nkjv 12' }))).toBe('lxx 12');
    expect(endWords(at(33, 14, { text: 'nkjv 14', preview: 'nkjv 14' }))).toBe('Not in the Septuagint');
    expect(endWords(at(33, 14, { verseEnd: 15, preview: 'nkjv 14 nkjv 15' }))).toBe('Not in the Septuagint');
    expect(endWords(at(33, 16, { preview: 'nkjv 16' }))).toBe('With verse 17');
    expect(endWords(at(33, 12, { verseEnd: 17 }))).toBe('lxx 12 lxx 13 lxx 17');
    expect(endWords(at(33, 14, { start: 2, end: 6, text: 'nkjv' }))).toBe('nkjv');   // words he chose stay his
  });
  it('a New Testament verse is in the Bible read before, and its place names that one', () => {
    expect([endWords(end({ preview: V28 })), endPlace(end())]).toEqual([K28, 'New Testament \u00b7 KJV']);
    expect(endPlace(end({ start: 12, end: 23, text: 'all things work' }))).toBe('New Testament');   // chosen words are whose they were
    expect(endPlace(at(33, 12))).toBe('Old Testament');
  });
});

it('an end\u2019s name and place, once for the card in "Links here" and the row in Yours', () => {
  expect(endName({ label: 'Psalms 23:1' })).toBe('Psalm 23:1');
  expect(endName(null)).toBe('(no longer here)');
  expect([end(), { type: 'bible', bookId: 'genesis' }, { type: 'study' }, { type: 'letter', collection: 'Volume Two' }, { type: 'study-letter' }, { type: 'journal' }, null].map(endPlace))
    .toEqual(['New Testament', 'Old Testament', 'Matthew Study Bible', 'Volume Two', 'Bible Study', '', '']);
});
