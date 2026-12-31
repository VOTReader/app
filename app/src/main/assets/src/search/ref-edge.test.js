/* A reference typed with words (search200 fix1, the refwords hunt): ref-edge.js read through the engine, on a
   synthetic Bible and letter. Every query here is made up for the fixture; none is a bench query. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { VotSearchMini } from './engine.js';
import { edgeReading, foldNumberWords, readReference, refInWords } from './ref-edge.js';
import { translationLines } from '../../../../../../tools/translation-lines.js';
import { setWorth } from './worth.js';

const VOT_DATA = {
  STOP_WORDS_TRIMMED: new Set(['the', 'of', 'and', 'is', 'a', 'to', 'in', 'at', 'over', 'was', 'by', 'it', 'so', 'upon']),
  SYNONYM_MAP: {},
  BOOK_ABBREVS: { john: 'john', jn: 'john', isaiah: 'isaiah', is: 'isaiah', isa: 'isaiah', mark: 'mark', 'song of solomon': 'song-of-solomon', '1 john': '1-john' },
  BOOK_DISPLAY: { john: 'John', isaiah: 'Isaiah' },
  NAMED_PASSAGES: [
    { keys: ['the harbor vigil', 'harbor vigil'], bookId: 'john', chapter: 3, verseStart: 1, verseEnd: 3 },
    { keys: ['walking on water'], bookId: 'isaiah', chapter: 3, verseStart: 1, verseEnd: 1 },   // told again in John 6:16-21 (PARALLELS)
    { keys: ['isaiah 3'], bookId: 'isaiah', chapter: 3 },
    // tests-9 item 6: a passage whose bookId is the matthew-plain key (bookKey's other side),
    // one whose book is in BOOK_ABBREVS but not BOOK_DISPLAY (the bookTitle fallback),
    // one whose only key folds to nothing (passageKey falsy), and one with no keys at all
    { keys: ['matthew plain vigil'], bookId: 'matthew-plain', chapter: 1, verseStart: 1, verseEnd: 2 },
    { keys: ['mark vigil'], bookId: 'mark', chapter: 1, verseStart: 1, verseEnd: 1 },
    { keys: ['the'], bookId: 'john', chapter: 3 },
    { bookId: 'john', chapter: 3, verseStart: 1, verseEnd: 3 },
  ],
  NAMED_PASSAGE_INDEX: {}, COMMANDS: [], COMMAND_MAP: {},
  VOLUME_TOKEN_MAP: {},
  VOLUME_COLLECTIONS: [{ id: 'v1', screen: 'vot-one-letter', dataVar: 'LETTERS_V1', prefaceVar: null, label: 'Volume One' }],
  OT_BOOK_IDS: ['isaiah'], NT_BOOK_IDS: ['john'], GENRE_GROUPS: {}, WORD_NUMS: {}, ROMAN_NUMS: {},
};
const verses = (/** @type {string[]} */ texts) => [{ heading: '', verses: texts.map((text, i) => ({ n: i + 1, text })) }];
const GLOBALS = {
  BOOKS: {
    john: { id: 'john', title: 'John', chapters: [
      { num: 1, sections: verses([
        'Lanterns were hung along the old quay at evening.',
        // a verse outside the harbor vigil (John 3:1-3) holding a whole query that names it
        'The keeper of the harbor sang over the gray water in the harbor vigil.',
      ]) },
      { num: 3, sections: verses([
        'A lantern burned beside the quiet harbor at dusk.',
        'The keeper of the harbor sang over the gray water.',
        'And the gulls rested upon the long stone wall.',
        'Whoever watches the harbor keeps the lantern lit.',
      ]) },
    ] },
    isaiah: { id: 'isaiah', title: 'Isaiah', chapters: [{ num: 3, sections: verses(['The keeper of the harbor sang a new song.']) }] },
  },
  LETTERS_V1: [
    // a letter printing the verse with its reference, and a name the Bible never uses
    { id: 'harbor', num: 1, title: 'Songs at the Harbor', blocks: [{ segments: [{ v: 'It is written in John 3:2, the keeper of the harbor sang over the gray water. So Yahushua keeps the harbor, and the keeper sang. Whosoever watcheth the harbor shall see the lantern. They kept the harbor vigil.' }] }] },
    // a title with a reference in it
    { id: 'dusk', num: 2, title: 'Lanterns at Dusk (John 3:1)', blocks: [{ segments: [{ v: 'At dusk the lanterns were lit along the quay.' }] }] },
  ],
};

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

describe('a Bible reference at the start or end of the words', () => {
  it('at the start: its card, and the rest is what is searched under it', async () => {
    const r = await VotSearchMini.search('john 3 2 the keeper of the harbor sang over the gray water');
    expect(r.parsed).toMatchObject({ kind: 'ref-bible', bookId: 'john', chapter: 3, verseStart: 2, alsoText: true, text: 'the keeper of the harbor sang over the gray water' });
    expect(r.parsedTerms).not.toContain('john');
    expect(r.parsedTerms).not.toContain('3');
    expect(r.results.length).toBeGreaterThan(0);
  });

  it('at the end, a citation’s colon and brackets read as the reference', async () => {
    const end = await VotSearchMini.search('the keeper of the harbor sang john 3:2');
    expect(end.parsed).toMatchObject({ kind: 'ref-bible', chapter: 3, verseStart: 2, text: 'the keeper of the harbor sang' });
    const cited = await VotSearchMini.search('(John 3:2) The keeper of the harbor sang');
    expect(cited.parsed).toMatchObject({ kind: 'ref-bible', chapter: 3, verseStart: 2, text: 'The keeper of the harbor sang' });
  });

  it('words that only frame the reference make the card alone', async () => {
    const r = await VotSearchMini.search('john 3 2 bible verse');
    expect(r.parsed).toMatchObject({ kind: 'ref-bible', chapter: 3, verseStart: 2 });
    expect(r.parsed.alsoText).toBeFalsy();
    expect(r.results).toEqual([]);
  });

  it('stays words: a word only the other texts use, a chapter the Bible lacks, a wordish book with no verse', async () => {
    expect((await VotSearchMini.search('john 3 2 yahushua keeps the harbor')).parsed.kind).toBe('text');
    expect((await VotSearchMini.search('john 7 2 the keeper of the harbor sang')).parsed.kind).toBe('text');
    expect((await VotSearchMini.search('is 3 the keeper of the harbor sang')).parsed.kind).toBe('text');
  });

  it('the KJV’s form of a word the Bible holds is the Bible’s word, not an outside one', async () => {
    const r = await VotSearchMini.search('john 3 4 whosoever watcheth the harbor');
    expect(r.parsed).toMatchObject({ kind: 'ref-bible', chapter: 3, verseStart: 4, text: 'whosoever watcheth the harbor' });
  });

  it('a small word before the reference is prose citing it: the words stay words', async () => {
    expect((await VotSearchMini.search('in john 3 2 the keeper of the harbor sang')).parsed.kind).toBe('text');
  });

  it('a tab that reads no Bible reference keeps the words', async () => {
    const r = await VotSearchMini.search('john 3 2 the keeper of the harbor sang', { corpus: 'volumes' });
    expect(r.parsed.kind).toBe('text');
  });

  it('a number typed in words beside other words is a word, no chapter or verse', async () => {
    expect((await VotSearchMini.search('john three days the keeper sang')).parsed.kind).toBe('text');
    expect((await VotSearchMini.search('the keeper sang to john three')).parsed.kind).toBe('text');
  });

  it('words another verse holds in a row, typed beside a verse that does not: that verse’s words, no card', async () => {
    expect((await VotSearchMini.search('john 3 3 a lantern burned beside the quiet harbor')).parsed.kind).toBe('text');
    expect((await VotSearchMini.search('a lantern burned beside the quiet harbor john 3 3')).parsed.kind).toBe('text');
    // the reading that holds them keeps its card, and so does a rest too short to tell
    expect((await VotSearchMini.search('john 3 a lantern burned beside the quiet harbor')).parsed).toMatchObject({ kind: 'ref-bible', chapter: 3, alsoText: true });
    expect((await VotSearchMini.search('john 3 3 the harbor')).parsed).toMatchObject({ kind: 'ref-bible', chapter: 3, verseStart: 3, text: 'the harbor' });
  });

  it('a text’s whole title typed is the title, the reference in it no card', async () => {
    expect((await VotSearchMini.search('lanterns at dusk john 3 1')).parsed.kind).toBe('text');
  });
});

describe('a chapter typed with a word of it (2026-12-23)', () => {
  /** The first texts of a search, a verse as its place. @param {string} q @param {any} [o] */
  const first = async (q, o) => (await VotSearchMini.search(q, o)).results.map((e) => (e.doc.kind === 'verse' ? e.doc.bookId + ' ' + e.doc.chapterNum + ':' + e.doc.verseNum : e.doc.title));
  it('its verses saying the word come first, the other texts after them, none twice', async () => {
    const r = await first('john 3 harbor');
    expect(new Set(r.slice(0, 3))).toEqual(new Set(['john 3:1', 'john 3:2', 'john 3:4']));
    expect(r.slice(3)).toContain('Songs at the Harbor');
    expect(new Set(r).size).toBe(r.length);
    expect((await first('harbor john 1'))[0]).toBe('john 1:2');
    expect((await first('john 1 through 3 lanterns')).slice(0, 3)).toEqual(expect.arrayContaining(['john 1:1', 'john 3:1', 'john 3:4']));
  });
  it('a passage named beside its chapter, too', async () => {
    expect((await first('john 3 harbor vigil'))[0]).toMatch(/^john 3:/);
  });
  it('a verse typed, a word the chapter does not say, small words alone, and a search kept to a book are as they were', async () => {
    const at = async (/** @type {string} */ q) => (await first(q))[0];
    expect(await at('john 3 2 lanterns')).toBe(await at('lanterns'));
    expect(await at('isaiah 3 lanterns')).toBe(await at('lanterns'));
    expect(await at('the dusk john 1')).toBe(await at('the dusk'));
    expect(await first('john 3 harbor', { scope: { bookId: 'isaiah' } })).toEqual(['isaiah 3:1']);
  });
  it('and the chapter\u2019s verses on that topic, those saying the word before them (worth.js)', async () => {
    setWorth({ worth: { isaiah: ['', '', '0'], john: ['00', '', '0009'] }, topics: { dusk: '1.3.4 1.1.1' } });
    try {
      expect((await first('john 3 dusk')).slice(0, 2)).toEqual(['john 3:1', 'john 3:4']);
      expect((await first('john 1 dusk'))[0]).toBe('john 1:1');
    } finally { setWorth(null); }
  });
  it('a volume\u2019s tab has no such verses', async () => {
    expect((await first('john 3 harbor', { corpus: 'volumes' })).join()).not.toMatch(/john 3:/);
  });
});

describe('a whole reference in a shape the parser did not read', () => {
  const card = async (/** @type {string} */ q) => (await VotSearchMini.search(q)).parsed;
  it('numbers in words, a verse list, a range in words', async () => {
    expect(await card('john three two')).toMatchObject({ kind: 'ref-bible', chapter: 3, verseStart: 2 });
    expect(await card('john 3 1 2')).toMatchObject({ kind: 'ref-bible', chapter: 3, verseStart: 1, verseEnd: 2 });
    expect(await card('john 3 1 to 3')).toMatchObject({ kind: 'ref-bible', chapter: 3, verseStart: 1, verseEnd: 3 });
    expect(await card('john 1 through 3')).toMatchObject({ kind: 'ref-bible', chapter: 1, chapterEnd: 3 });
  });

  it('the name of a translation, any the app has, by its letters or in full; a word of it is a word', () => {
    const g = /** @type {any} */ (globalThis), was = g.TRANSLATION_OPTIONS;
    g.TRANSLATION_OPTIONS = [...translationLines(), { id: 'xa', label: 'XA-R', desc: 'Some Other Version 1901 — made up' }];
    const at = (/** @type {string} */ q) => { const r = readReference(q, {}); return r.kind === 'ref-bible' ? r.chapter + ':' + r.verseStart : r.kind; };
    try {
      for (const o of g.TRANSLATION_OPTIONS.filter((o) => o.id !== 'orig')) {
        for (const name of [o.id, o.label, '(' + o.label + ')', o.desc.split(' — ')[0], 'in the ' + o.desc.split(' — ')[0]]) expect(at('john 3:16 ' + name.toLowerCase()), name).toBe('3:16');
      }
      expect(at('isaiah 3 1 some other')).toBe('3:1');
      expect(['john 3:16 greek', 'john 3 16 in greek', 'john 3:16 (Hebrew)'].map(at)).toEqual(Array(3).fill('3:16'));
      expect(at('acts 16 greek'), 'a word of the chapter').toBe('text');
      expect(['john 3:16 some', 'john 3:16 other boat', 'the xa', 'chapter 3 xa'].map(at)).toEqual(Array(4).fill('text'));
    } finally { g.TRANSLATION_OPTIONS = was; }
  });

  it('a frame round the book, the chapter first, a version spelled out', async () => {
    expect(await card('the gospel of john chapter three verse two')).toMatchObject({ kind: 'ref-bible', chapter: 3, verseStart: 2 });
    expect(await card('chapter 3 of john verse 2')).toMatchObject({ kind: 'ref-bible', chapter: 3, verseStart: 2 });
    expect(await card('john 3:2 king james version')).toMatchObject({ kind: 'ref-bible', chapter: 3, verseStart: 2 });
    expect(await card('the book of isaiah')).toMatchObject({ kind: 'ref-book', bookId: 'isaiah' });
  });

  it('a chapter said by its place, before the book or after it', async () => {
    for (const q of ['the third chapter of john', '3rd chapter of john', 'john third chapter', 'john the 3rd chapter']) expect(await card(q), q).toMatchObject({ kind: 'ref-bible', chapter: 3 });
    expect(await card('third chapter of john verse two')).toMatchObject({ kind: 'ref-bible', chapter: 3, verseStart: 2 });
    expect(await card('the third chapter of john 2nd verse')).toMatchObject({ kind: 'ref-bible', chapter: 3, verseStart: 2 });
    expect((await card('the third day john sang')).kind).toBe('text');   // an order word beside other words is prose's
  });

  it('a question round a reference', async () => {
    expect(await card('what does john 3 2 say')).toMatchObject({ kind: 'ref-bible', chapter: 3, verseStart: 2 });
    expect(await card('what does the bible say about john 3')).toMatchObject({ kind: 'ref-bible', chapter: 3 });
  });

  it('beside words, the shape is read at the edge too; words with a number word stay words', async () => {
    expect(await card('john 3 1 2 a lantern burned beside the quiet harbor')).toMatchObject({ kind: 'ref-bible', chapter: 3, verseStart: 1, verseEnd: 2, text: 'a lantern burned beside the quiet harbor' });
    expect((await card('john the one who sang')).kind).toBe('text');
  });

  it('the engine\u2019s parse reads them with no index', () => {
    expect(VotSearchMini.parse('john three two', { corpus: 'all' })).toMatchObject({ kind: 'ref-bible', chapter: 3, verseStart: 2 });
  });
});

describe('a named passage inside a longer query', () => {
  /** @param {string} q @param {any} [o] */
  const card = async (q, o) => (await VotSearchMini.search(q, o)).parsed;
  it('its card when the rest is a reference over it, its book, or words one of its verses holds in a row', async () => {
    // beside its chapter or its book, the name is what is looked for there
    expect(await card('the harbor vigil john 3')).toMatchObject({ kind: 'named-passage', bookId: 'john', chapter: 3, verseStart: 1, verseEnd: 3, text: 'the harbor vigil' });
    expect(await card('harbor vigil in john')).toMatchObject({ kind: 'named-passage', bookId: 'john', chapter: 3, verseStart: 1, verseEnd: 3, text: 'harbor vigil in' });
    expect(await card('harbor vigil the gulls rested upon the long stone wall')).toMatchObject({ kind: 'named-passage', chapter: 3, text: 'harbor vigil the gulls rested upon the long stone wall' });
  });

  /* search200 audit n218: spans holding more words than the longest name are skipped unfolded; a name inside a long
     query, little words round it and inside it, is found as before */
  it('a name inside a long query is read as before; spans longer than any name are not tried', async () => {
    expect(await card('harbor vigil the keeper of the harbor sang over the gray water')).toMatchObject({ kind: 'named-passage', bookId: 'john', chapter: 3, verseStart: 1, verseEnd: 3 });
    expect(await card('the harbor vigil the keeper of the harbor sang over the gray water john 3')).toMatchObject({ kind: 'ref-bible', chapter: 3 });
    expect((await card('the keeper of the harbor sang over the gray water and the gulls rested upon the long stone wall in the harbor vigil')).kind).toBe('text');
    expect((await card('the harbor vigil and the gulls rested upon the long stone wall and the keeper of the harbor sang over the gray water')).kind).toBe('text');
  });

  it('a parallel telling of it, named by its book', async () => {
    expect(await card('walking on water in john')).toMatchObject({ kind: 'named-passage', bookId: 'john', chapter: 6, verseStart: 16, verseEnd: 21 });
  });

  it('a verse typed inside it is that verse\u2019s card, the name what is searched under it', async () => {
    expect(await card('harbor vigil john 3 2')).toMatchObject({ kind: 'ref-bible', chapter: 3, verseStart: 2, text: 'harbor vigil' });
  });

  it('a name that is itself a reference: only the words beside it are searched', async () => {
    expect(await card('isaiah 3 the keeper of the harbor sang a new song')).toMatchObject({ kind: 'named-passage', bookId: 'isaiah', chapter: 3, text: 'keeper of the harbor sang a new song' });
  });

  it('two words in a row are no saying of it; a whole query a verse outside it holds is that verse’s', async () => {
    expect((await card('the gray water of the harbor vigil')).kind).toBe('text');
    expect((await card('the keeper of the harbor sang over the gray water in the harbor vigil')).kind).toBe('text');
  });

  it('words none of its verses holds stay words; a tab reading no Bible reference reads none', async () => {
    expect((await card('harbor vigil a lantern at the quay')).kind).toBe('text');
    expect((await card('harbor vigil in john', { corpus: 'volumes' })).kind).toBe('text');
  });
});

describe('tests-9 item 6: the uncovered branches', () => {
  it('number words fold: hundreds, tens, teens, ones, and the and that joins them', () => {
    expect(foldNumberWords(['one', 'hundred', 'and', 'nineteen'])).toEqual(['119']);
    expect(foldNumberWords(['hundred'])).toEqual(['100']);
    expect(foldNumberWords(['three', 'hundred'])).toEqual(['300']);
    expect(foldNumberWords(['one', 'hundred', 'and', 'twenty'])).toEqual(['120']);
    expect(foldNumberWords(['one', 'hundred', 'and', 'three'])).toEqual(['103']);
    expect(foldNumberWords(['twenty', 'three'])).toEqual(['23']);
    expect(foldNumberWords(['twenty'])).toEqual(['20']);
    expect(foldNumberWords(['thirteen'])).toEqual(['13']);
  });

  it('a psalm, a chapter or a verse said by its place is its number', () => {
    // (this fixture has no Psalms: what is read of them is held in ref-parser.real.test.js)
    expect(refInWords('chapter twenty three of john')).toBe('john 23');
    expect(refInWords('the hundred and nineteenth chapter of john')).toBe('john 119');
    expect(refInWords('john fifty-third chapter 5th verse')).toBe('john 53:5');
    expect(refInWords('the second coming')).toBeNull();
    expect(refInWords('second chapter')).toBeNull();
  });

  it('a whole query in words: a frame with its ordinal, a frame naming no book, the before a book', () => {
    expect(refInWords("paul's first letter to the john")).toBe('1 john');
    expect(refInWords('the first letter of saint john')).toBe('1 john');
    expect(refInWords('the book of nowhere')).toBeNull();
    expect(refInWords('the song of solomon')).toBe('song of solomon');
    expect(refInWords('the john')).toBeNull();
  });

  it('a whole query in words: the chapter first, a leading ordinal, nothing at all, a hyphen, a range running backward', () => {
    expect(refInWords('chapter 3 of john the baptist verse 2')).toBeNull();
    expect(refInWords('chapter 3 of john')).toBe('john 3');
    expect(refInWords('first john 3 2')).toBe('1 john 3 2');
    expect(refInWords('')).toBeNull();
    expect(refInWords('john twenty-three')).toBe('john 23');
    expect(refInWords('john 3 5 to 2 king james version')).toBe('john 3 5 to 2');
  });

  it('a reference typed straight is read at once, and the parse needs no options', async () => {
    const r = await VotSearchMini.search('john 3:2');
    expect(r.parsed).toMatchObject({ kind: 'ref-bible', chapter: 3, verseStart: 2 });
    expect(VotSearchMini.parse('john three two')).toMatchObject({ kind: 'ref-bible', chapter: 3, verseStart: 2 });
    expect(VotSearchMini.parse('what does john 3 2 say')).toMatchObject({ kind: 'ref-bible', chapter: 3, verseStart: 2 });
  });

  it('a chapter range at the start is checked against the index, end chapter and all', async () => {
    const r = await VotSearchMini.search('john 1 through 3 the keeper of the harbor sang');
    expect(r.parsed).toMatchObject({ kind: 'ref-bible', chapter: 1, chapterEnd: 3, alsoText: true, text: 'the keeper of the harbor sang' });
  });

  it('a named passage with no rest, a rest that is no telling, and a rest naming the passage again', async () => {
    const card = async (/** @type {string} */ q) => (await VotSearchMini.search(q)).parsed;
    // parseReference reads the whole name itself, so this card carries no text; the rest-empty card below does
    expect(await card('the harbor vigil')).toMatchObject({ kind: 'named-passage', bookId: 'john', chapter: 3, verseStart: 1, verseEnd: 3 });
    // 'from' is trimmed by passageInside but not by passageKey, so this reaches the rest-empty card (unlike 'of the', which parseReference reads whole)
    expect(await card('the harbor vigil from')).toMatchObject({ kind: 'named-passage', bookId: 'john', chapter: 3, verseStart: 1, verseEnd: 3, text: 'the harbor vigil from' });
    expect(await card('harbor vigil john 1 through 3')).toMatchObject({ kind: 'named-passage', bookId: 'john', chapter: 3, verseStart: 1, verseEnd: 3, text: 'harbor vigil' });
    // the passage declines it (the chapter overlaps no telling), and the edge reading then reads the end reference itself — 'vigil' is no outside word here
    expect(await card('harbor vigil john 1')).toMatchObject({ kind: 'ref-bible', chapter: 1, text: 'harbor vigil' });
    expect((await card('harbor vigil isaiah')).kind).toBe('text');
    expect(await card('harbor vigil the harbor vigil')).toMatchObject({ kind: 'named-passage', bookId: 'john', chapter: 3, text: 'harbor vigil the harbor vigil' });
  });

  it('a passage whose book is the plain-Matthew key, and one whose book has no display name', async () => {
    const card = async (/** @type {string} */ q) => (await VotSearchMini.search(q)).parsed;
    expect((await card('matthew plain vigil john')).kind).toBe('text');
    expect(await card('mark vigil mark')).toMatchObject({ kind: 'named-passage', bookId: 'mark', bookTitle: 'mark', chapter: 1, verseStart: 1, verseEnd: 1 });
  });

  it('one word is no passage, and an edge reading with no options reads any corpus', async () => {
    expect((await VotSearchMini.search('harbor')).parsed.kind).toBe('text');
    const facts = { hasVerse: () => true, bibleHolds: () => true, textsHold: () => false, verseWords: () => null, bibleHoldsRun: () => false, namesTitle: () => false };
    expect(edgeReading('harbor vigil john', {}, facts)).toMatchObject({ kind: 'named-passage', bookId: 'john', chapter: 3, verseStart: 1, verseEnd: 3 });
  });
});
