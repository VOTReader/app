/* A WORD WITH A HYPHEN IS ONE WORD TOO (2026-12-31). The King James prints "Beth-el" and "Beth-lehem", the American Standard
   "to-day" and "first-born", and search read them by their parts alone: "bethlehem" missed Ruth and Samuel in the King James,
   and of "bethel" it said that no text has it. Fixture texts only (no bench query). */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { buildMiniSearchOptions } from './search-config.js';
import { highlightSpans, matchExcerpt } from './snippet.js';

const VOT_DATA = {
  STOP_WORDS_TRIMMED: new Set(['the', 'is', 'my', 'of', 'and', 'i', 'to', 'he', 'they', 'in', 'a', 'was']),
  SYNONYM_MAP: {}, BOOK_ABBREVS: { ruth: 'ruth' }, BOOK_DISPLAY: { ruth: 'Ruth' },
  NAMED_PASSAGES: [], NAMED_PASSAGE_INDEX: {}, COMMANDS: [], COMMAND_MAP: {},
  VOLUME_TOKEN_MAP: {}, VOLUME_COLLECTIONS: [],
  OT_BOOK_IDS: ['ruth'], NT_BOOK_IDS: [], GENRE_GROUPS: {}, WORD_NUMS: {}, ROMAN_NUMS: {},
};
const verses = (/** @type {string[]} */ ...texts) => texts.map((text, i) => ({ n: i + 1, text }));
const NKJV = verses('The travelers rested at Bethlehem beside the well.', 'A shepherd was born at Bethlehem.', 'The beginning of barley harvest.', 'The Gentiles are fellow heirs with them.', 'He sanctified the firstborn of the flock.', 'Thy brother was a peacemaker among all the men of that city.');
const KJV = verses('The travellers rested at Beth-lehem beside the well.', 'A shepherd was born at Bethlehem.', 'The beginning of barley harvest.', 'The Gentiles are fellowheirs with them.', 'He sanctified the first-born of the flock.', 'Thy brother was a peace-maker among all the men of that city.');
const SET = ['BOOKS', 'BIBLE_KJV', 'TRANSLATION_OPTIONS', 'loadTranslation', 'translateVerse', 'caches', 'requestIdleCallback'];
const g = /** @type {any} */ (globalThis);

describe('a word with a hyphen, in the index', () => {
  const { tokenize } = buildMiniSearchOptions();
  it('is found by its parts and as one word', () => {
    expect(tokenize('They came to Beth-el.')).toEqual(['they', 'came', 'to', 'beth', 'el', 'bethel']);
    expect(tokenize('her mother-in-law')).toEqual(['her', 'mother', 'in', 'law', 'motherinlaw']);
  });
  it('a dash between words joins nothing, nor does one between numbers', () => {
    expect(tokenize('Behold—the Lord, 3-4')).toEqual(['behold', 'the', 'lord', '3', '4']);
  });
});

describe('a word with a hyphen, in a search', () => {
  /** @type {any} */ let E;
  /** @type {any} */ let prevData;
  beforeEach(async () => {
    prevData = window.VotSearchData;
    window.VotSearchData = VOT_DATA;
    for (const k of SET) delete g[k];
    g.BOOKS = { ruth: { id: 'ruth', title: 'Ruth', chapters: [{ num: 1, sections: [{ heading: '', verses: NKJV }] }] } };
    g.BIBLE_KJV = { ruth: { 1: KJV } };
    g.TRANSLATION_OPTIONS = [{ id: 'nkjv', label: 'NKJV' }, { id: 'kjv', label: 'KJV' }];
    vi.resetModules();
    g.translateVerse = (await import('../data/translations.js')).translateVerse;
    g.loadTranslation = vi.fn(() => Promise.resolve());
    E = (await import('./engine.js')).VotSearchMini;
    await E.init({ translation: 'kjv' });
  });
  afterEach(() => {
    window.VotSearchData = prevData;
    for (const k of SET) delete g[k];
  });

  it('"bethlehem" finds the King James’s "Beth-lehem" beside its "Bethlehem", and is no slip', async () => {
    const r = await E.search('bethlehem', { translation: 'kjv' });
    expect(r.results.map((/** @type {any} */ e) => e.doc.ref).sort()).toEqual(['Ruth 1:1', 'Ruth 1:2']);
    expect([...(r.absent || []), ...(r.corrections || [])]).toEqual([]);
  });
  it('typed as it is printed, it is found as before', async () => {
    for (const q of ['beth-lehem', 'beth lehem']) expect((await E.search(q, { translation: 'kjv' })).results[0].doc.ref).toBe('Ruth 1:1');
  });
  // "woe to the naysayers", a letter's own line ("woe to the nay-sayers"), had that letter fifth
  it('a line with it typed as one word is said in a row, in quotes too, and + and - read it', async () => {
    const kjv = (/** @type {string} */ q) => E.search(q, { translation: 'kjv' });
    const line = (await kjv('rested at bethlehem beside')).results[0];
    expect([line.doc.ref, line.says]).toEqual(['Ruth 1:1', true]);
    expect((await kjv('born at bethlehem')).results[0].doc.ref).toBe('Ruth 1:2');   // (printed whole there)
    const quoted = await kjv('"rested at bethlehem"');
    expect([quoted.unquoted, quoted.results.map((/** @type {any} */ e) => e.doc.ref)]).toEqual([undefined, ['Ruth 1:1']]);
    expect((await kjv('travellers +bethlehem')).results.map((/** @type {any} */ e) => e.doc.ref)).toContain('Ruth 1:1');
    expect((await kjv('at -bethlehem')).results.map((/** @type {any} */ e) => e.doc.ref)).toEqual([]);
  });
  // "about the naysayers they is making my people go wrong": that letter first before the word was one, thirteenth after
  it('one no text prints whole counts in a line for its two words, as if typed so; alone it finds its own texts', async () => {
    const refs = async (/** @type {string} */ q) => (await E.search(q, { translation: 'kjv' })).results.map((/** @type {any} */ e) => e.doc.ref);
    expect(await refs('the peacemaker gathered barley')).toEqual(await refs('the peace maker gathered barley'));
    expect((await refs('the peacemaker gathered barley'))[0]).toBe('Ruth 1:6');
    expect(await refs('peacemaker')).toEqual(['Ruth 1:6']);
    const slip = await E.search('the peacemaker amung all the men', { translation: 'kjv' });   // (its other words' slips are mended still)
    expect([slip.results[0].doc.ref, slip.corrections]).toEqual(['Ruth 1:6', [{ from: 'amung', to: 'among' }]]);
  });
  // (VOTMaster, the same day: with the joined word asked for beside the parts, "fellow-heirs" found nothing in the NKJV's "fellow heirs")
  it('a hyphen typed where the text has none: two words of the text, or its one word', async () => {
    const refs = async (/** @type {string} */ q, /** @type {string} */ translation) => (await E.search(q, { translation })).results.map((/** @type {any} */ e) => e.doc.ref);
    expect(await refs('beth-lehem', 'kjv')).toContain('Ruth 1:2');
    expect(await refs('fellow-heirs', 'kjv')).toEqual(['Ruth 1:4']);
    await E.init({ translation: 'nkjv' });
    expect(await refs('fellow-heirs', 'nkjv')).toEqual(['Ruth 1:4']);
    expect(await refs('first-born', 'nkjv')).toEqual(['Ruth 1:5']);
    expect(await refs('first-born of the flock', 'nkjv')).toEqual(['Ruth 1:5']);
  });
});

describe('a word with a hyphen, on its card', () => {
  const marked = (/** @type {string} */ text, /** @type {string[]} */ ...terms) => highlightSpans(text, terms).filter((s) => s.hit).map((s) => s.text);
  it('is marked whole for the word typed as one', () => {
    expect(marked('They came to Beth-lehem at evening.', 'bethlehem')).toEqual(['Beth-lehem']);
    expect(marked('And it came to pass to-day, today.', 'today')).toEqual(['to-day', 'today']);
  });
  it('is marked whole for its parts and the word beside each other, a short part too', () => {
    expect(marked('They came to Beth-lehem at evening.', 'beth', 'lehem', 'bethlehem')).toEqual(['Beth-lehem']);
    expect(marked('Woe to the nay-sayers!', 'nay', 'naysayers', 'sayers')).toEqual(['nay-sayers']);
    expect(marked('Woe to the nay-sayers!', 'nay')).toEqual(['nay']);
  });
  it('a part of it marks that part, and a dash is no hyphen', () => {
    expect(marked('They came to Beth-el.', 'beth')).toEqual(['Beth']);
    expect(marked('The Lord—is good', 'lordis')).toEqual([]);
  });
  it('the page opens at it', () => {
    const text = 'In those days the judges ruled the land, and the people did as they would, every man in his own way. '.repeat(6) + 'And they came to Beth-lehem.';
    expect(matchExcerpt(text, ['bethlehem'])).toMatch(/Beth-lehem/);
  });
});
