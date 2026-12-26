/* A LETTER ASKED FOR BY ITS SUBJECT, AND A ROUND NUMBER TYPED IN DIGITS (2026-12-23), through the engine on a synthetic
   Bible, volume and Answers collection. Fixture texts only (no bench query). */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { VotSearchMini } from './engine.js';

const VOT_DATA = {
  STOP_WORDS_TRIMMED: new Set(['the', 'of', 'and', 'is', 'a', 'to', 'in', 'at', 'was', 'by', 'it', 'he', 'his', 'from', 'about', 'there', 'be', 'no', 'for']),
  SYNONYM_MAP: {}, BOOK_ABBREVS: {}, BOOK_DISPLAY: { nehemiah: 'Nehemiah' },
  NAMED_PASSAGES: [], NAMED_PASSAGE_INDEX: {}, COMMANDS: [], COMMAND_MAP: {}, VOLUME_TOKEN_MAP: {},
  VOLUME_COLLECTIONS: [{ id: 'v1', screen: 'vot-one-letter', dataVar: 'LETTERS_V1', prefaceVar: null, label: 'Volume One' }],
  OT_BOOK_IDS: ['nehemiah'], NT_BOOK_IDS: [], GENRE_GROUPS: {}, WORD_NUMS: {}, ROMAN_NUMS: {},
};
const filler = (/** @type {number} */ n) => 'The people went up to the house and sat by the gate until the evening came. '.repeat(n);
const GLOBALS = {
  BOOKS: { nehemiah: { id: 'nehemiah', title: 'Nehemiah', chapters: [{ num: 1, sections: [{ heading: '', verses: [
    'The four hundred lanterns hung by the gate of the city.',
    'Lanterns were carried to the wall, lanterns of brass.',
    'They kept the watch for four hundred nights beside the tower.',
  ].map((text, i) => ({ n: i + 1, text })) }] }] } },
  LETTERS_V1: [
    { id: 'lanterns', num: 1, title: 'The House of Lanterns and Oil', blocks: [{ segments: [{ v: 'Keep them lit, beloved. ' + filler(4) }] }] },
    { id: 'tower', num: 2, title: 'The Tower', date: '8/31/04', blocks: [{ segments: [{ v: 'There will be a 400-night watch upon the tower. ' + filler(2) }] }] },
    ...Array.from({ length: 6 }, (_, k) => ({ id: 'plain-' + k, num: 10 + k, title: 'Words ' + k, blocks: [{ segments: [{ v: filler(2) }] }] })),
  ],
  ANSWERS: [{ id: 'regarding-lanterns', num: 1, title: 'Regarding Lanterns', paragraphs: [{ text: 'Lanterns, and the lanterns of the house, and lanterns again. Lanterns are lit. ~ From “The House of Lanterns and Oil” ~ ' + filler(1) }] }],
};

let prev;
beforeAll(async () => {
  prev = window.VotSearchData;
  window.VotSearchData = VOT_DATA;
  for (const k of Object.keys(GLOBALS)) globalThis[k] = GLOBALS[k];
  await VotSearchMini.init();
  await VotSearchMini.search('lanterns');
});
afterAll(() => {
  window.VotSearchData = prev;
  for (const k of Object.keys(GLOBALS)) delete globalThis[k];
});
const first = async (/** @type {string} */ q) => {
  const d = (await VotSearchMini.search(q)).results[0].doc;
  return d.kind === 'verse' ? `${d.chapterNum}:${d.verseNum}` : `${d.volumeId}/${d.letterId}`;
};

describe('a letter asked for by its subject', () => {
  it('letters lead, and one titled so comes before the topic page quoting it', async () => {
    expect(await first('where is the letter about lanterns')).toBe('v1/lanterns');
  });
  it('the subject alone keeps its own order', async () => {
    const r = await VotSearchMini.search('where is the letter about lanterns');
    expect(r.asked).toMatchObject({ topic: 'lanterns', side: 'volumes' });
    expect((await VotSearchMini.search('lanterns')).asked).toBeUndefined();
  });
});

describe('the Answers page\u2019s box, kept to its own texts', () => {
  const answers = { scope: { volumeId: 'answers' } };
  it('a question is asked for its topic, as the search does; a book\u2019s box searches the words typed', async () => {
    const r = await VotSearchMini.search('what does the lord say about lanterns', answers);
    expect(r.results.map((/** @type {any} */ e) => e.doc.letterId)).toEqual(['regarding-lanterns']);
    expect(r.asked).toMatchObject({ topic: 'lanterns' });
    expect((await VotSearchMini.search('what does the lord say about lanterns', { scope: { bookId: 'nehemiah' } })).asked).toBeUndefined();
  });
  it('a date is no list of letters there', async () => {
    expect((await VotSearchMini.search('letter from august 31 2004', answers)).dated).toBeUndefined();
  });
});

describe('a date', () => {
  it('is its letters, each with its own; a day none is from has the nearest; a year with none is searched', async () => {
    const r = await VotSearchMini.search('letter from august 31 2004');
    expect(r.results.map((/** @type {any} */ e) => [e.doc.letterId, e.dated])).toEqual([['tower', '8/31/04']]);
    expect(r.dated).toEqual({ label: 'August 31, 2004', exact: true, n: 1 });
    expect((await VotSearchMini.search('9/2/04')).dated).toMatchObject({ exact: false, n: 1 });
    expect((await VotSearchMini.search('2031')).dated).toBeUndefined();
  });
});

describe('a round number typed in digits', () => {
  it('finds the texts that print it in words', async () => {
    expect(await first('400 lanterns')).toBe('1:1');
  });
  it('is read as typed where a text prints those digits', async () => {
    expect(await first('400 night watch')).toBe('v1/tower');
  });
});
