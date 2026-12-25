/* A NAME SEARCH KNOWS, A SLIP OFF (engine.js nameSlip, besideOf; 2026-12-25). "last super" and "loins den" are words the texts
   have, and gave 1 Samuel; "holy goast" gave goats. A line no text says, one slip from what readers call a passage
   (search-words.json), is that name. Fixture texts only. */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { VotSearchMini } from './engine.js';

const LIONS = { keys: ['lions den'], bookId: 'daniel', chapter: 6 };
const HOUSE = { keys: ['house on the rock'], bookId: 'matthew', chapter: 7, verseStart: 24, verseEnd: 27 };
const GHOST = ['holy spirit', 'holy ghost'];
const VOT_DATA = {
  STOP_WORDS_TRIMMED: new Set(['the', 'of', 'and', 'on', 'a', 'to', 'in', 'he', 'his', 'by', 'up']),
  SYNONYM_MAP: { 'holy spirit': GHOST, 'holy ghost': GHOST },
  BOOK_ABBREVS: { matthew: 'matthew', daniel: 'daniel' }, BOOK_DISPLAY: { matthew: 'Matthew', daniel: 'Daniel' },
  ALIKE: { sun: ['son'], son: ['sun'], reins: ['reigns', 'rains'], rains: ['reigns', 'reins'] },
  NAMED_PASSAGES: [LIONS, HOUSE], NAMED_PASSAGE_INDEX: { 'lions den': LIONS, 'house on the rock': HOUSE },
  COMMANDS: [], COMMAND_MAP: {}, VOLUME_TOKEN_MAP: {}, VOLUME_COLLECTIONS: [{ id: 'v1', screen: 'vot-one-letter', dataVar: 'LETTERS_V1', prefaceVar: null, label: 'Volume One' }],
  OT_BOOK_IDS: ['daniel'], NT_BOOK_IDS: ['matthew'], GENRE_GROUPS: {}, WORD_NUMS: {}, ROMAN_NUMS: {},
};
const chapter = (num, ...verses) => ({ num, sections: [{ heading: '', verses: verses.map(([n, text]) => ({ n, text })) }] });
const BOOKS = {
  daniel: { id: 'daniel', title: 'Daniel', chapters: [
    chapter(5, [6, 'The joints of his loins were loosened, and his knees knocked against each other.']),
    chapter(6, [16, 'And they brought Daniel and cast him into the den of lions.']),
  ] },
  matthew: { id: 'matthew', title: 'Matthew', chapters: [
    chapter(7, [24, 'A wise man built his house on the rock.'], [25, 'A mouse on the rock was seen by a horse.']),
    chapter(25, [32, 'As a shepherd divides his sheep from the goats.'], [33, 'The goats on the left, the holy ones on the right.']),
    chapter(27, [50, 'He cried again, and yielded up the ghost.'], [54, 'Truly this was the Son of God.'], [55, 'He reigns over all.']),
  ] },
};

describe('a name search knows, a slip off', () => {
  let prev;
  beforeAll(async () => {
    prev = window.VotSearchData;
    window.VotSearchData = VOT_DATA;
    /** @type {any} */ (globalThis).BOOKS = BOOKS;
    /** @type {any} */ (globalThis).LETTERS_V1 = [{ id: 'rains', num: 1, title: 'Over All He Rains', blocks: [{ type: 'para', segments: [{ t: 'text', v: 'The sun and the clouds are His.' }] }] }];
    await VotSearchMini.init();
  });
  afterAll(() => { window.VotSearchData = prev; delete (/** @type {any} */ (globalThis).BOOKS); delete (/** @type {any} */ (globalThis).LETTERS_V1); });
  const read = async (q, o) => { const r = await VotSearchMini.search(q, o); return [r.parsed.kind, r.corrections]; };

  it('is that name, though the slip is a word too: "loins den", "the hose on the rock"', async () => {
    // (once the texts' words are read, just after the index)
    await vi.waitFor(async () => expect(await read('loins den')).toEqual(['named-passage', [{ from: 'loins', to: 'lions' }]]));
    expect(await read('the hose on the rock')).toEqual(['named-passage', [{ from: 'hose', to: 'house' }]]);
    expect(await read('lions den')).toEqual(['named-passage', []]);
  });
  it('...but not where a text says the line, its last word is still being typed, or the reader asks for the words themselves', async () => {
    expect(await read('mouse on the rock')).toEqual(['text', []]);
    expect(await read('house on the roc')).toEqual(['text', []]);
    expect(await read('loins den', { asTyped: true })).toEqual(['text', []]);
  });
  it('a word heard for another: "the sun of god" is the Son, where a text says so and none has the word beside its neighbour', async () => {
    expect((await read('the sun of god'))[1]).toEqual([{ from: 'sun', to: 'son' }]);
    expect((await read('he reins over all'))[1]).toEqual([{ from: 'reins', to: 'reigns' }]);
    expect((await read('sun and the clouds'))[1]).toEqual([]);
    expect((await read('he rains over all'))[1], 'a title holds its words').toEqual([]);
    expect((await read('the sun of david'))[1], 'no text says it either way').toEqual([]);
  });
  it('says which word fits: "holy goast" is the ghost, "goast" alone the goats', async () => {
    expect((await read('holy goast'))[1]).toEqual([{ from: 'goast', to: 'ghost' }]);
    expect((await read('goast'))[1]).toEqual([{ from: 'goast', to: 'goats' }]);
  });
});
