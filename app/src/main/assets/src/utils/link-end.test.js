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

it('an end\u2019s name and place, once for the card in "Links here" and the row in Yours', () => {
  expect(endName({ label: 'Psalms 23:1' })).toBe('Psalm 23:1');
  expect(endName(null)).toBe('(no longer here)');
  expect([end(), { type: 'bible', bookId: 'genesis' }, { type: 'study' }, { type: 'letter', collection: 'Volume Two' }, { type: 'study-letter' }, { type: 'journal' }, null].map(endPlace))
    .toEqual(['New Testament', 'Old Testament', 'Matthew Study Bible', 'Volume Two', 'Bible Study', '', '']);
});
