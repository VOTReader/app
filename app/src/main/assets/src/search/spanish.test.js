// @ts-nocheck (node's own modules)
/* With the Spanish Bible picked, search reads Spanish: its books by the short forms it prints, its small words as small words,
   "sin" as its own word ("without") and not the English one, and "el Señor" where it prints "Jehová". Picked or not, an English
   line reads as it always did. */
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { library, refs } from './small-library.fixture.js';
import { VotSearchMini as E } from './engine.js';
import { searchData, setSearchEdition } from './search-data.js';
import { translateVerse } from '../data/translations.js';
import { inTheApp } from '../../../../../../tools/translation-lines.js';

/** The short forms the Spanish Bible prints, and four that others do. */
const BOOKS = `Gn genesis, Éx exodus, Lv leviticus, Nm numbers, Dt deuteronomy, Jos joshua, Jue judges, Rt ruth, 1 S 1samuel, 2 S 2samuel, 1 R 1kings, 2 R 2kings, 1 Cr 1chronicles, 2 Cr 2chronicles, Esd ezra, Neh nehemiah,
  Est esther, Job job, Sal psalms, Pr proverbs, Ec ecclesiastes, Cnt songofsolomon, Is isaiah, Jer jeremiah, Lm lamentations, Ez ezekiel, Dn daniel, Os hosea, Jl joel, Am amos, Abd obadiah, Jon jonah, Miq micah,
  Nah nahum, Hab habakkuk, Sof zephaniah, Hag haggai, Zac zechariah, Mal malachi, Mt matthew, Mr mark, Lc luke, Jn john, Hch acts, Ro romans, 1 Co 1corinthians, 2 Co 2corinthians, Gá galatians, Ef ephesians,
  Fil philippians, Col colossians, 1 Ts 1thessalonians, 2 Ts 2thessalonians, 1 Ti 1timothy, 2 Ti 2timothy, Tit titus, Flm philemon, He hebrews, Stg james, 1 P 1peter, 2 P 2peter, 1 Jn 1john, 2 Jn 2john,
  3 Jn 3john, Jud jude, Ap revelation, Mc mark, Gl galatians, Flp philippians, Sant james`.split(/,\s+/).map((s) => /** @type {[string, string]} */ ([s.slice(0, s.lastIndexOf(' ')), s.slice(s.lastIndexOf(' ') + 1)]));
/** The book a typed place opens in a Bible. */
const book = (/** @type {string} */ q, /** @type {string} */ edition) => { setSearchEdition(edition); const p = /** @type {any} */ (E.parse(q)); return p.kind === 'ref-bible' ? p.bookId : p.kind; };
afterEach(() => setSearchEdition('nkjv'));

it('a book by its short form: every one in the Spanish Bible, and all but two in an English one', () => {
  expect(BOOKS.length).toBe(70);
  expect(BOOKS.map(([short]) => [short, book(short + ' 1', 'rvr')])).toEqual(BOOKS);
  expect(BOOKS.filter(([short, id]) => book(short + ' 1', 'nkjv') !== id).map(([short]) => [short, book(short + ' 1', 'nkjv')])).toEqual([['Ez', 'ezra'], ['Mc', 'micah']]);
  expect([book('gl', 'rvr'), book('judgs 3', 'rvr')]).toEqual(['text', 'judges']);   // (alone, two letters are a word; a slip is still one)
});

it.skipIf(!inTheApp('rvr'))('a word of the Spanish Bible that is also an English one calls up no English words', () => {
  const RVR = vm.runInNewContext(readFileSync(resolve(import.meta.dirname, '../data/bible-rvr.js'), 'utf8') + '\n;BIBLE_RVR');
  const fold = (/** @type {string} */ s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const words = new Set(Object.values(RVR).flatMap((b) => Object.values(b)).flat().flatMap((v) => fold(v.text).match(/[a-z]+/g) || []));
  const english = Object.keys(searchData().SYNONYM_MAP);
  setSearchEdition('rvr');
  expect(english.filter((w) => words.has(fold(w)) && searchData().SYNONYM_MAP[w])).toEqual([]);
  expect(searchData().SYNONYM_MAP.shepherd).toContain('pastor');   // (an English word keeps its own)
});

describe('a search', () => {
  const G = /** @type {any} */ (globalThis);
  beforeAll(() => {
    library({ bible: {
      psalms: { 23: ['The LORD is my shepherd; I shall not want.'] },
      ezekiel: { 34: { 8: 'There was no shepherd, nor did My shepherds search for My flock.' }, 37: ['The hand of the LORD came upon me.'] },
      hebrews: { 13: { 6: 'The LORD is my helper; I will not fear.', 20: 'That great Shepherd of the sheep.' } },
    } });
    G.BIBLE_RVR = {
      psalms: { 23: [{ n: 1, text: 'Jehová es mi pastor; nada me faltará.' }] },
      ezekiel: { 34: [{ n: 8, text: 'Mi rebaño fue para ser robado, sin pastor; ni mis pastores buscaron mis ovejas.' }], 37: [{ n: 1, text: 'La mano de Jehová vino sobre mí.' }] },
      hebrews: { 13: [{ n: 6, text: 'El Señor es mi ayudador; no temeré.' }, { n: 20, text: 'Nuestro Señor Jesucristo, el gran pastor de las ovejas.' }] },
    };
    G.TRANSLATION_OPTIONS = [{ id: 'nkjv' }, { id: 'rvr', lang: 'es' }];
    G.translateVerse = translateVerse;
  });
  afterAll(() => { for (const k of ['BIBLE_RVR', 'TRANSLATION_OPTIONS', 'translateVerse']) delete G[k]; });

  it.each([
    ['rvr', 'ezekiel', { 'el Señor es mi pastor': 'Psalms 23:1', 'el senor es mi pastor': 'Psalms 23:1', 'El Señor es mi ayudador': 'Hebrews 13:6', 'sin pastor': 'Ezekiel 34:8', 'temere': 'Hebrews 13:6' }],
    ['nkjv', 'ezra', { 'the lord is my shepherd': 'Psalms 23:1', 'lord is my helper': 'Hebrews 13:6', 'shepherds search': 'Ezekiel 34:8' }],
  ])('in the Bible he reads: %s', async (translation, ez, table) => {
    await E.init({ translation });
    expect((await E.search('Ez 37', { translation })).parsed.bookId).toBe(ez);
    expect(!!(await E.search('los que', { translation })).stopWordsOnly).toBe(ez === 'ezekiel');   // (nothing but small words, in Spanish)
    for (const [q, at] of Object.entries(table)) expect.soft([q, refs(await E.search(q, { translation }))[0]]).toEqual([q, at]);
  });
});
