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
      { num: 29, sections: [{ heading: '', verses: [verse(18, 'Observing the law, the servant is happy.')] }] },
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
  it('a name three letters off is found by its sound, a word of another language is not (2026-12-25)', async () => {
    const r = await VotSearchMini.search('endurith forever');
    expect(r.results[0].doc.ref).toBe('Psalms 136:20');
    expect((await VotSearchMini.search('proverti')).corrections).toEqual([{ from: 'proverti', to: 'poverty' }]);
    expect((await VotSearchMini.search('sluggaird')).corrections).toEqual([{ from: 'sluggaird', to: 'sluggard' }]);
    expect((await VotSearchMini.search('slambour')).corrections).toEqual([{ from: 'slambour', to: 'slumber' }]);
    expect((await VotSearchMini.search('cuando dormire')).corrections).toEqual([]);
  });
  it('a word near one of the texts\' is that word, not a farther one that sounds nearly like it: "observant" is no servant', async () => {
    expect((await VotSearchMini.search('observant')).corrections).toEqual([{ from: 'observant', to: 'observing' }]);
  });
  it('a real word no text holds is never searched as another: it is named, and the other words are searched (2026-12-22)', async () => {
    // the file's words: "sleet" and "peach" are one slip from "sleep" and "peace"
    expect((await VotSearchMini.search('sleet in safety')).corrections).toEqual([{ from: 'sleet', to: 'sleep' }]);
    VotSearchMini.setAlignLexicon(null, ' peach sleet ');
    try {
      const r = await VotSearchMini.search('sleet in safety');
      expect(r.corrections).toEqual([]);
      expect(r.absent).toEqual(['sleet']);
      expect(r.results.map((x) => x.doc.ref)).toEqual(['Psalms 4:8']);
      const alone = await VotSearchMini.search('peach');
      expect(alone.results).toEqual([]);
      expect(alone.absent).toEqual(['peach']);
      // beside it a slip is still corrected, and it is no sign of nonsense
      const both = await VotSearchMini.search('sleet shepard');
      expect(both.corrections).toEqual([{ from: 'shepard', to: 'shepherd' }]);
      expect(both.absent).toEqual(['sleet']);
      // ...but beside a word that is lost it is one more of them: the line is another language, nothing guessed
      expect((await VotSearchMini.search('sleet zorbplex shepard lord')).corrections).toEqual([]);
      expect((await VotSearchMini.search('zorbplex shepard lord peace')).corrections).toEqual([{ from: 'shepard', to: 'shepherd' }]);
      // a word a text holds is found, whatever the list says
      VotSearchMini.setAlignLexicon(null, ' sleep ');
      expect((await VotSearchMini.search('sleep')).absent).toEqual([]);
    } finally { VotSearchMini.setAlignLexicon(null); }
  });
  it('the held word an absent one may be a slip of is offered, never searched (2026-12-22)', async () => {
    // "sleet" names sleep, "peach" names no word
    VotSearchMini.setAlignLexicon(null, ' peach sleet>sleep ');
    try {
      const alone = await VotSearchMini.search('sleet');
      expect(alone.results).toEqual([]);
      expect(alone.absent).toEqual(['sleet']);
      expect(alone.instead).toEqual([{ from: 'sleet', to: 'sleep' }]);
      expect((await VotSearchMini.search('peach')).instead).toEqual([]);
      // the words beside it say what the list does not: "lie down in peace"
      const line = await VotSearchMini.search('lie down in peach');
      expect(line.corrections).toEqual([]);
      expect(line.instead).toEqual([{ from: 'peach', to: 'peace' }]);
      expect(line.results.map((x) => x.doc.ref)).toEqual(['Psalms 4:8']);
      // ...and nothing where they stand nowhere near it, nor for a word the list names that this index does not hold
      expect((await VotSearchMini.search('poverty peach')).instead).toEqual([]);
      VotSearchMini.setAlignLexicon(null, ' sleet>street ');
      expect((await VotSearchMini.search('sleet')).instead).toEqual([]);
      expect((await VotSearchMini.search('sleep')).instead).toEqual([]);
    } finally { VotSearchMini.setAlignLexicon(null); }
  });
  it('one lost word beside one near spelling: nothing guessed, the near spelling offered; two lost words: none', async () => {
    const one = await VotSearchMini.search('zorbplex tleep');
    expect(one.corrections).toEqual([]);
    expect(one.nearWords).toEqual([{ from: 'tleep', to: 'sleep' }]);
    expect((await VotSearchMini.search('zorbplex quaffnim tleep')).nearWords || []).toEqual([]);
    expect((await VotSearchMini.search('tleep')).nearWords || []).toEqual([]);
  });
});
