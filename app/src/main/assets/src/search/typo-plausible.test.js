/* A WORD IS CORRECTED ONLY WHERE A CORRECTION IS PLAUSIBLE (search W2, the ladder's UX walk, 2026-12-02). Spanish
   ("el que tiene oidos que oiga") became "el que then odds que og", and nonsense ("zorbplex quaffnim tleep") became
   "... sleep": hundreds of texts for words no text holds. A short word is heard as another only by three consonants or
   more ("tiene" is no "then"); and where half the typed words or more are in no text even corrected, none is guessed.
   The search says how sure it is (confidence.js): 'none' there. Fixture texts only. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { VotSearchMini } from './engine.js';

const VOT_DATA = {
  STOP_WORDS_TRIMMED: new Set(['the', 'of', 'and', 'is', 'my', 'a', 'to', 'in', 'he', 'that', 'his', 'for', 'i', 'you', 'not', 'shall', 'from']),
  SYNONYM_MAP: {},
  BOOK_ABBREVS: { psalms: 'psalms', ps: 'psalms', proverbs: 'proverbs' },
  BOOK_DISPLAY: { psalms: 'Psalms', proverbs: 'Proverbs' },
  NAMED_PASSAGES: [], NAMED_PASSAGE_INDEX: {}, COMMANDS: [], COMMAND_MAP: {}, VOLUME_TOKEN_MAP: {}, VOLUME_COLLECTIONS: [],
  OT_BOOK_IDS: ['psalms', 'proverbs'], NT_BOOK_IDS: [], GENRE_GROUPS: {}, WORD_NUMS: {}, ROMAN_NUMS: {},
};
const verse = (n, text) => ({ n, text });
const GLOBALS = {
  BOOKS: {
    psalms: { id: 'psalms', title: 'Psalms', chapters: [
      { num: 23, sections: [{ heading: '', verses: [verse(1, 'The LORD is my shepherd; I shall not want.')] }] },
      { num: 136, sections: [{ heading: '', verses: [verse(20, 'And Og king of Bashan, For His mercy endures forever.')] }] },
      { num: 4, sections: [{ heading: '', verses: [verse(8, 'I will both lie down in peace, and sleep; then I shall dwell in safety.')] }] },
    ] },
    proverbs: { id: 'proverbs', title: 'Proverbs', chapters: [
      { num: 6, sections: [{ heading: '', verses: [verse(10, 'A little sleep, a little slumber, then poverty will come, and the odds are against you.'), verse(9, 'How long will you slumber, O sluggard? When will you rise from your sleep?')] }] },
    ] },
  },
};

describe('a correction only where it is plausible', () => {
  let prev;
  beforeAll(async () => {
    prev = window.VotSearchData;
    window.VotSearchData = VOT_DATA;
    for (const k of Object.keys(GLOBALS)) globalThis[k] = GLOBALS[k];
    await VotSearchMini.init();
  });
  afterAll(() => {
    window.VotSearchData = prev;
    for (const k of Object.keys(GLOBALS)) delete globalThis[k];
  });

  it('another language is searched as typed: "tiene" is no "then", "oidos" no "odds", "oiga" no "og"', async () => {
    const r = await VotSearchMini.search('el que tiene oidos que oiga');
    expect(r.corrections).toEqual([]);
  });
  it('nonsense is searched as typed, its one near word not guessed at, and nothing is close', async () => {
    const r = await VotSearchMini.search('zorbplex quaffnim tleep');
    expect(r.corrections).toEqual([]);
    expect(r.results).toEqual([]);
  });
  it('a typo among real words, or alone, is still corrected', async () => {
    expect((await VotSearchMini.search('tleep')).corrections).toEqual([{ from: 'tleep', to: 'sleep' }]);
    const r = await VotSearchMini.search('a little tleep a little slumber');
    expect(r.corrections).toEqual([{ from: 'tleep', to: 'sleep' }]);
    expect(r.results[0].doc.ref).toBe('Proverbs 6:10');
  });
  it('a word spelt by ear with three consonants is still heard: "shepard" is shepherd', async () => {
    const r = await VotSearchMini.search('the lord is my shepard');
    expect(r.corrections).toEqual([{ from: 'shepard', to: 'shepherd' }]);
    expect(r.results[0].doc.ref).toBe('Psalms 23:1');
  });
  it('one lost word beside one near spelling: nothing guessed, the near spelling offered; two lost words: none', async () => {
    const one = await VotSearchMini.search('zorbplex tleep');
    expect(one.corrections).toEqual([]);
    expect(one.nearWords).toEqual([{ from: 'tleep', to: 'sleep' }]);
    expect((await VotSearchMini.search('zorbplex quaffnim tleep')).nearWords || []).toEqual([]);
    expect((await VotSearchMini.search('tleep')).nearWords || []).toEqual([]);
  });
});
