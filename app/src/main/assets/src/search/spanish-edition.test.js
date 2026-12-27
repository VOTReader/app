// @ts-nocheck — reads the shipped bible-rvr.js as text (node:fs, as data/rvr-text.test.js)
/* A SPANISH BIBLE IS SEARCHED IN SPANISH (i18n-text-n2, n3; audit 2026-11-23). With the Reina-Valera picked, the
   search read a Spanish query through the English tables alone: "el Señor es mi pastor" missed Psalm 23:1 (RVR:
   "Jehová es mi pastor"), "pastor" was searched as "shepherd" too, and "Ez 37" and "Mc 4" opened Ezra and Micah.
   search-data.js reads the tables for the edition searched (setSearchEdition); any other edition reads them
   untouched. */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { parseReference } from './ref-parser.js';
import { searchData, setSearchEdition } from './search-data.js';
import { inTheApp } from '../../../../../../tools/translation-lines.js';

const here = dirname(fileURLToPath(import.meta.url));
const g = /** @type {any} */ (globalThis);

/** @type {any} */ let prevData;
beforeAll(async () => {
  prevData = window.VotSearchData;
  await import('./search-tables.fixture.js');   // sets window.VotSearchData
});
afterAll(() => { window.VotSearchData = prevData; });
afterEach(() => setSearchEdition('nkjv'));

/** The book a reference opens, in an edition. @param {string} q @param {string} edition */
const book = (q, edition) => {
  setSearchEdition(edition);
  const p = /** @type {any} */ (parseReference(q, { corpus: 'all' })) || {};
  return p.kind === 'ref-bible' ? p.bookId + ' ' + p.chapter : p.kind;
};

/* The standard abbreviations: the RVR1960's own 66 (Sociedades Bíblicas Unidas), and four other Spanish Bibles print
   (Mc, Gl, Flp, Sant). */
const RVR_ABBREVS = [['Gn', 'genesis'], ['Éx', 'exodus'], ['Lv', 'leviticus'], ['Nm', 'numbers'], ['Dt', 'deuteronomy'],
  ['Jos', 'joshua'], ['Jue', 'judges'], ['Rt', 'ruth'], ['1 S', '1samuel'], ['2 S', '2samuel'], ['1 R', '1kings'],
  ['2 R', '2kings'], ['1 Cr', '1chronicles'], ['2 Cr', '2chronicles'], ['Esd', 'ezra'], ['Neh', 'nehemiah'],
  ['Est', 'esther'], ['Job', 'job'], ['Sal', 'psalms'], ['Pr', 'proverbs'], ['Ec', 'ecclesiastes'],
  ['Cnt', 'songofsolomon'], ['Is', 'isaiah'], ['Jer', 'jeremiah'], ['Lm', 'lamentations'], ['Ez', 'ezekiel'],
  ['Dn', 'daniel'], ['Os', 'hosea'], ['Jl', 'joel'], ['Am', 'amos'], ['Abd', 'obadiah'], ['Jon', 'jonah'],
  ['Miq', 'micah'], ['Nah', 'nahum'], ['Hab', 'habakkuk'], ['Sof', 'zephaniah'], ['Hag', 'haggai'],
  ['Zac', 'zechariah'], ['Mal', 'malachi'], ['Mt', 'matthew'], ['Mr', 'mark'], ['Lc', 'luke'], ['Jn', 'john'],
  ['Hch', 'acts'], ['Ro', 'romans'], ['1 Co', '1corinthians'], ['2 Co', '2corinthians'], ['Gá', 'galatians'],
  ['Ef', 'ephesians'], ['Fil', 'philippians'], ['Col', 'colossians'], ['1 Ts', '1thessalonians'],
  ['2 Ts', '2thessalonians'], ['1 Ti', '1timothy'], ['2 Ti', '2timothy'], ['Tit', 'titus'], ['Flm', 'philemon'],
  ['He', 'hebrews'], ['Stg', 'james'], ['1 P', '1peter'], ['2 P', '2peter'], ['1 Jn', '1john'], ['2 Jn', '2john'],
  ['3 Jn', '3john'], ['Jud', 'jude'], ['Ap', 'revelation'], ['Mc', 'mark'], ['Gl', 'galatians'], ['Flp', 'philippians'],
  ['Sant', 'james']];

describe('the Reina-Valera abbreviations (i18n-text-n3)', () => {
  it('all 70 open their books in the Spanish edition', () => {
    expect(RVR_ABBREVS.length).toBe(70);
    const missed = RVR_ABBREVS.filter(([a, id]) => book(a + ' 1', 'rvr') !== id + ' 1').map(([a]) => a + ' -> ' + book(a + ' 1', 'rvr'));
    expect(missed).toEqual([]);
  });

  it('"Ez" is Ezequiel and "Mc" Marcos in the Spanish edition, Ezra and Micah in an English one', () => {
    expect(book('Ez 37', 'rvr')).toBe('ezekiel 37');
    expect(book('Mc 4', 'rvr')).toBe('mark 4');
    expect(book('Ez 37', 'nkjv')).toBe('ezra 37');
    expect(book('Mc 4', 'nkjv')).toBe('micah 4');
    expect(book('Ez 37', 'kjv')).toBe('ezra 37');
  });

  it('the rest read the same in every edition: "Sant 1:5" is James, "Gl 5" Galatians', () => {
    for (const ed of ['nkjv', 'rvr']) {
      expect(book('Sant 1:5', ed)).toBe('james 1');
      expect(book('Gl 5:22', ed)).toBe('galatians 5');
    }
    const english = RVR_ABBREVS.filter(([a, id]) => book(a + ' 1', 'nkjv') === id + ' 1').map(([a]) => a);
    expect(english.length).toBe(68);   // all but Ez and Mc
  });

  it('never a near miss, and "gl" alone stays a word search (es1)', () => {
    expect(book('gl', 'rvr')).toBe('text');
    expect(book('judgs 3', 'rvr')).toBe('judges 3');
  });
});

describe('the tables a Spanish edition reads (i18n-text-n2)', () => {
  it('the Spanish small words are stop words in the Spanish edition only', () => {
    setSearchEdition('rvr');
    for (const w of ['el', 'es', 'mi', 'los', 'que']) expect([w, searchData().STOP_WORDS_TRIMMED.has(w)]).toEqual([w, true]);
    expect(searchData().STOP_WORDS_TRIMMED.has('the')).toBe(true);
    // words of the English texts stay searchable
    for (const w of ['sin', 'son', 'sea', 'hay', 'lo']) expect([w, searchData().STOP_WORDS.has(w)]).toEqual([w, false]);
    setSearchEdition('nkjv');
    expect(searchData().STOP_WORDS_TRIMMED.has('el')).toBe(false);
    expect(searchData()).toBe(window.VotSearchData);
  });

  it('no English synonyms for a word the Spanish Bible holds; English words keep theirs', () => {
    setSearchEdition('rvr');
    expect(searchData().SYNONYM_MAP.pastor).toBeUndefined();
    expect(searchData().SYNONYM_MAP.sin).toBeUndefined();
    expect(searchData().SYNONYM_MAP.shepherd).toBeDefined();
    setSearchEdition('nkjv');
    expect(searchData().SYNONYM_MAP.pastor).toContain('shepherd');
  });

  it.skipIf(!inTheApp('rvr'))('SYNONYM_KEYS_ES is every English synonym key the RVR text holds as a word', () => {
    const RVR = vm.runInNewContext(readFileSync(resolve(here, '../data/bible-rvr.js'), 'utf8') + '\n;BIBLE_RVR');
    const fold = (/** @type {string} */ s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const words = new Set();
    for (const b of Object.keys(RVR)) for (const c of Object.keys(RVR[b])) for (const v of RVR[b][c]) for (const t of fold(v.text).match(/[a-z]+/g) || []) words.add(t);
    const D = window.VotSearchData;
    const clash = Object.keys(D.SYNONYM_MAP).filter((k) => words.has(fold(k))).sort();
    expect([...(D.SYNONYM_KEYS_ES || [])].sort()).toEqual(clash);
  });
});

/* The search itself, on a few verses in both editions. */
const NKJV_BOOKS = {
  psalms: { id: 'psalms', title: 'Psalms', chapters: [{ num: 23, sections: [{ heading: '', verses: [
    { n: 1, text: 'The LORD is my shepherd; I shall not want.' }] }] }] },
  ezekiel: { id: 'ezekiel', title: 'Ezekiel', chapters: [{ num: 34, sections: [{ heading: '', verses: [
    { n: 8, text: 'As I live, says the Lord GOD, surely because My flock became a prey, and My flock became food for every beast of the field, because there was no shepherd, nor did My shepherds search for My flock.' }] }] }] },
  hebrews: { id: 'hebrews', title: 'Hebrews', chapters: [{ num: 13, sections: [{ heading: '', verses: [
    { n: 6, text: 'So we may boldly say: The LORD is my helper; I will not fear. What can man do to me?' },
    { n: 7, text: 'Remember those who rule over you, who have spoken the word of God to you, whose faith follow.' },
    { n: 20, text: 'Now may the God of peace who brought up our Lord Jesus from the dead, that great Shepherd of the sheep.' }] }] }] },
};
const BIBLE_RVR = {
  psalms: { 23: [{ n: 1, text: 'Jehová es mi pastor; nada me faltará.' }] },
  ezekiel: { 34: [{ n: 8, text: 'Vivo yo, ha dicho Jehová el Señor, que por cuanto mi rebaño fue para ser robado, y mis ovejas fueron para ser presa de todas las fieras del campo, sin pastor; ni mis pastores buscaron mis ovejas.' }] },
  hebrews: { 13: [
    { n: 6, text: 'de manera que podemos decir confiadamente: El Señor es mi ayudador; no temeré Lo que me pueda hacer el hombre.' },
    { n: 7, text: 'Acordaos de vuestros pastores, que os hablaron la palabra de Dios; considerad cuál haya sido el resultado de su conducta, e imitad su fe.' },
    { n: 20, text: 'Y el Dios de paz que resucitó de los muertos a nuestro Señor Jesucristo, el gran pastor de las ovejas.' }] },
};
const SET = ['BOOKS', 'BIBLE_RVR', 'loadTranslation', 'caches', 'requestIdleCallback'];

describe('a Spanish query in the Spanish edition (i18n-text-n2)', () => {
  /** @type {any} */ let E;
  beforeEach(async () => {
    for (const k of SET) delete g[k];
    g.BOOKS = NKJV_BOOKS;
    g.BIBLE_RVR = BIBLE_RVR;
    vi.resetModules();
    E = (await import('./engine.js')).VotSearchMini;
  });
  afterEach(() => { for (const k of SET) delete g[k]; });

  const first = (/** @type {any} */ r) => r.results[0] && r.results[0].doc.bookId + ' ' + r.results[0].doc.chapterNum + ':' + r.results[0].doc.verseNum;

  it('"el Señor es mi pastor" leads with Psalm 23:1, "Jehová es mi pastor", accents typed or not', async () => {
    await E.init({ translation: 'rvr' });
    expect(first(await E.search('el Señor es mi pastor', { translation: 'rvr' }))).toBe('psalms 23:1');
    expect(first(await E.search('el senor es mi pastor', { translation: 'rvr' }))).toBe('psalms 23:1');
  });

  it('a verse that prints "el Señor" is still found by it', async () => {
    await E.init({ translation: 'rvr' });
    expect(first(await E.search('El Señor es mi ayudador', { translation: 'rvr' }))).toBe('hebrews 13:6');
  });

  it('the parse in the Spanish edition opens Ezequiel and Marcos', async () => {
    await E.init({ translation: 'rvr' });
    const p = (await E.search('Ez 37', { translation: 'rvr' })).parsed;
    expect([p.kind, p.bookId, p.chapter]).toEqual(['ref-bible', 'ezekiel', 37]);
    expect((await E.search('Mc 4', { translation: 'rvr' })).parsed.bookId).toBe('mark');
  });

  it('a reader of the Hebrew and Greek searches the English: the NKJV index is his, built or asked for', async () => {
    g.loadTranslation = vi.fn(() => Promise.resolve());
    await E.init({ translation: 'orig' });
    expect(E.isCurrent({ translation: 'orig' })).toBe(true);
    expect(E.isCurrent({ translation: 'nkjv' })).toBe(true);
    const r = await E.search('the Lord is my shepherd', { translation: 'orig' });
    expect(first(r)).toBe('psalms 23:1');
    expect(r.results[0].doc.translation || 'nkjv').toBe('nkjv');
    expect(g.loadTranslation, 'its text is not read for a search').not.toHaveBeenCalled();
  });

  it('the English edition reads as it did: "the lord is my shepherd" is Psalm 23:1, "Ez 37" Ezra', async () => {
    await E.init({ translation: 'nkjv' });
    expect(first(await E.search('the lord is my shepherd', { translation: 'nkjv' }))).toBe('psalms 23:1');
    expect((await E.search('Ez 37', { translation: 'nkjv' })).parsed.bookId).toBe('ezra');
  });
});
