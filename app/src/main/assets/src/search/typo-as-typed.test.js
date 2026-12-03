/* search W6 (P10): a correction can be undone, and a near spelling dropped is offered. "Search instead for shephard"
   searches the words as typed (options.asTyped): nothing corrected, and the spelling it would have used comes back as
   nearWords. Where a query is mostly words no text holds, stage-typo.js guesses no correction; when it dropped exactly
   one near spelling and at most one word is lost, that one comes back as nearWords for "Did you mean". Fixture texts. */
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

describe('as typed, and the near spelling offered', () => {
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

  it('asTyped searches the word as typed: no correction, nothing found, the near spelling offered', async () => {
    const r = await VotSearchMini.search('tleep', { asTyped: true });
    expect(r.corrections).toEqual([]);
    expect(r.results).toEqual([]);
    expect(r.nearWords).toEqual([{ from: 'tleep', to: 'sleep' }]);
  });
  it('asTyped keeps the other words: "a little tleep" finds what holds "a little", nothing corrected', async () => {
    const r = await VotSearchMini.search('a little tleep a little slumber', { asTyped: true });
    expect(r.corrections).toEqual([]);
    expect(r.results.length).toBeGreaterThan(0);
  });
  it('by default the word is still corrected, and nothing is offered besides', async () => {
    const r = await VotSearchMini.search('tleep');
    expect(r.corrections).toEqual([{ from: 'tleep', to: 'sleep' }]);
    expect(r.nearWords || []).toEqual([]);
  });
  it('one lost word beside one near spelling: nothing guessed, the near spelling offered', async () => {
    const r = await VotSearchMini.search('zorbplex tleep');
    expect(r.corrections).toEqual([]);
    expect(r.nearWords).toEqual([{ from: 'tleep', to: 'sleep' }]);
  });
  it('two lost words: no near spelling offered', async () => {
    const r = await VotSearchMini.search('zorbplex quaffnim tleep');
    expect(r.corrections).toEqual([]);
    expect(r.nearWords || []).toEqual([]);
  });
});
