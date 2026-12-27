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
  EVERYDAY: { 'mouse trap': ['goats'], 'goat cheese': ['goats'] },
  NAMED_PASSAGES: [LIONS, HOUSE], NAMED_PASSAGE_INDEX: { 'lions den': LIONS, 'house on the rock': HOUSE },
  COMMANDS: [], COMMAND_MAP: {}, VOLUME_TOKEN_MAP: {}, VOLUME_COLLECTIONS: [{ id: 'v1', screen: 'vot-one-letter', dataVar: 'LETTERS_V1', prefaceVar: null, label: 'Volume One' }],
  OT_BOOK_IDS: ['daniel'], NT_BOOK_IDS: ['matthew'], GENRE_GROUPS: {}, WORD_NUMS: {}, ROMAN_NUMS: {},
};
const chapter = (num, ...verses) => ({ num, sections: [{ heading: '', verses: verses.map(([n, text]) => ({ n, text })) }] });
const BOOKS = {
  daniel: { id: 'daniel', title: 'Daniel', chapters: [
    chapter(5, [6, 'The joints of his loins were loosened, and his knees knocked against each other.']),
    chapter(6, [16, 'And they brought Daniel and cast him into the den of lions.']),
    chapter(7, [4, 'Look from the lions\u2019 dens, from the mountains of the leopards.']),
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
  /* "den" was the start of "dens" (Song of Solomon 4:8), so "the lions den" was searched as "the lions" (2026-12-26). */
  it('a name said whole is that name, though its last word begins another in some text', async () => {
    const r = await VotSearchMini.search('the lions\u2019 den');
    expect([r.parsed.kind, r.results[0].doc.ref]).toEqual(['named-passage', 'Daniel 7:4']);
    expect(r.results.map((e) => e.doc.ref)).toContain('Daniel 6:16');
    expect(await read('the lions de')).toEqual(['text', []]);
  });
  it('a word heard for another: "the sun of god" is the Son, where a text says so and none has the word beside its neighbour', async () => {
    expect((await read('the sun of god'))[1]).toEqual([{ from: 'sun', to: 'son' }]);
    expect((await read('he reins over all'))[1]).toEqual([{ from: 'reins', to: 'reigns' }]);
    expect((await read('sun and the clouds'))[1]).toEqual([]);
    expect((await read('he rains over all'))[1], 'a title holds its words').toEqual([]);
    expect((await read('the sun of david'))[1], 'no text says it either way').toEqual([]);
  });
  /* A MARK IS NO SLIP (2026-12-26). "Once saved, always saved" never came back: "saved," was a slip of "saved", the line put
     right was the line itself, and it was searched again for ever; so did any such name no text says with a comma, a colon or an
     opening quote in it ("climate change). */
  it('a name with a mark in it is that name, and comes back: a comma, a colon, a quote just opened', async () => {
    const plain = await VotSearchMini.search('mouse trap');
    expect(plain.asked).toEqual({ topic: 'goats', side: null, from: 'mouse trap' });
    for (const q of ['Mouse, trap', 'mouse trap,', 'mouse: trap', 'mouse \u2014 trap', 'mouse-trap']) {
      const r = await VotSearchMini.search(q);
      expect([q, r.asked && r.asked.topic, r.corrections]).toEqual([q, 'goats', []]);
      expect(r.results.map((e) => e.doc.ref)).toEqual(plain.results.map((e) => e.doc.ref));
    }
    // (in quotes it is those words alone, as before)
    for (const q of ['"mouse trap', '"mouse trap"', '\u201cmouse trap\u201d']) expect([q, (await VotSearchMini.search(q)).asked]).toEqual([q, undefined]);
    expect(await read('lions, den')).toEqual(['named-passage', []]);
  });
  it('...and its slip is still put right beside the mark, a possessive too', async () => {
    expect(await read('loins, den')).toEqual(['named-passage', [{ from: 'loins', to: 'lions' }]]);
    expect(await read('the hose on the rock,')).toEqual(['named-passage', [{ from: 'hose', to: 'house' }]]);
    expect(await read('loin\u2019s den')).toEqual(['named-passage', [{ from: 'loins', to: 'lions' }]]);
  });
  it('says which word fits: "holy goast" is the ghost, "goast" alone the goats', async () => {
    expect((await read('holy goast'))[1]).toEqual([{ from: 'goast', to: 'ghost' }]);
    expect((await read('goast'))[1]).toEqual([{ from: 'goast', to: 'goats' }]);
  });
});
