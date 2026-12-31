/* What stands under a passage opened by its name (stage-passage.js): the story's own texts before a verse that only holds some of the words. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { VotSearchMini as E } from './engine.js';
import { toldAgain, saysName } from './stage-passage.js';

const NAMED = [
  { bookId: 'matthew', chapter: 19, verseStart: 16, verseEnd: 24, keys: ['rich young ruler'] },
  { bookId: 'genesis', chapter: 19, verseStart: 15, verseEnd: 26, keys: ["lot's wife"] },
  { bookId: 'genesis', chapter: 1, chapterEnd: null, verseStart: null, verseEnd: null, keys: ['creation story'] },
  { bookId: 'psalms', chapter: 55, verseStart: 22, verseEnd: null, keys: ['cast your cares on the lord'] },
];
const VOT_DATA = {
  STOP_WORDS_TRIMMED: new Set(['the', 'a', 'an', 'of', 'and', 'to', 'in', 'he', 'his', 'was', 'who', 'you', 'your', 'on', 'for', 'that', 'is']),
  SYNONYM_MAP: {}, BOOK_ABBREVS: { genesis: 'genesis', matthew: 'matthew', mark: 'mark', luke: 'luke', ruth: 'ruth', psalms: 'psalms' },
  BOOK_DISPLAY: { genesis: 'Genesis', matthew: 'Matthew', mark: 'Mark', luke: 'Luke', ruth: 'Ruth', psalms: 'Psalms' },
  NAMED_PASSAGES: NAMED, NAMED_PASSAGE_INDEX: Object.fromEntries(NAMED.flatMap((p) => p.keys.map((k) => [k, p]))), COMMANDS: [], COMMAND_MAP: {}, VOLUME_TOKEN_MAP: {},
  VOLUME_COLLECTIONS: [{ id: 'v4', screen: 'vot-four-letter', dataVar: 'LETTERS_V4', prefaceVar: null, label: 'Volume Four' }],
  OT_BOOK_IDS: ['genesis', 'ruth', 'psalms'], NT_BOOK_IDS: ['matthew', 'mark', 'luke'], GENRE_GROUPS: {}, WORD_NUMS: {}, ROMAN_NUMS: {},
};
const sec = (/** @type {string} */ heading, /** @type {Array<[number, string]>} */ ...v) => ({ heading, verses: v.map(([n, text]) => ({ n, text })) });
const book = (/** @type {string} */ id, /** @type {string} */ title, /** @type {any[]} */ ...chapters) => ({ id, title, chapters });
const matthew = (/** @type {string} */ id) => book(id, 'Matthew', { num: 19, sections: [sec('The Rich Young Ruler', [16, 'Now behold, one came and said to Him, Good Teacher, what shall I do?'], [22, 'But when the young man heard that saying, he went away sorrowful.'], [23, 'It is hard for a rich man to enter the kingdom.'])] });
const GLOBALS = {
  BOOKS: {
    genesis: book('genesis', 'Genesis', { num: 1, sections: [sec('In the Beginning', [1, 'In the beginning God made the heavens, the first of creation.'])] },
      { num: 19, sections: [sec('Lot Flees', [15, 'The angels urged Lot, saying, Arise, take your wife.'], [17, 'Do not look behind you.'], [26, 'But his wife looked back behind him, and she became a pillar of salt.'])] }),
    ruth: book('ruth', 'Ruth', { num: 3, sections: [sec('At the Threshing Floor', [10, 'You did not go after young men, whether poor or rich.'], [11, 'The side rooms were in one story, and over it another story.'])] }),
    psalms: book('psalms', 'Psalms', { num: 55, sections: [sec('A Cry', [22, 'Cast your burden on the Lord, and He shall sustain you.'], [23, 'They cast lots, and the Lord saw their cares.'])] }),
    'matthew-plain': matthew('matthew-plain'), matthew: matthew('matthew'),
    mark: book('mark', 'Mark', { num: 10, sections: [sec('The Rich Young Ruler', [17, 'As He was going out on the road, one came running.'], [22, 'He was sad at this word, for he had great possessions.'])] }),
    luke: book('luke', 'Luke', { num: 17, sections: [sec('The Kingdom', [32, 'Remember Lot’s wife.'])] }, { num: 18, sections: [sec('The Rich Young Ruler', [18, 'Now a certain ruler asked Him, saying, Good Teacher.'])] }),
  },
  LETTERS_V4: [{ id: 'riches', num: 1, title: 'Riches', blocks: [{ type: 'para', segments: [{ t: 'text', v: 'The young shall fade and the rich shall mourn, and every ruler shall bow down.' }] }] }],
};
const nm = (/** @type {any} */ e) => (e.doc.kind === 'verse' ? e.doc.ref : e.doc.letterId);
const list = async (/** @type {string} */ q, /** @type {any} */ o = { limit: 5 }) => (await E.search(q, o)).results.map(nm);

describe('under a passage opened by its name', () => {
  /** @type {any} */ let prev;
  beforeAll(async () => {
    prev = window.VotSearchData;
    window.VotSearchData = /** @type {any} */ (VOT_DATA);
    for (const k of Object.keys(GLOBALS)) /** @type {any} */ (globalThis)[k] = /** @type {any} */ (GLOBALS)[k];
    await E.init();
  }, 60000);
  afterAll(() => {
    window.VotSearchData = prev;
    for (const k of Object.keys(GLOBALS)) delete /** @type {any} */ (globalThis)[k];
  });

  it('where the story is told again, then its own verses, and no verse of another story; Matthew\'s two copies are one', async () => {
    const r = await E.search('rich young ruler', { limit: 5 });
    expect(r.parsed.kind).toBe('named-passage');
    const bible = r.results.filter((/** @type {any} */ e) => e.doc.kind === 'verse').map(nm);
    expect(bible.slice(0, 2)).toEqual(['Mark 10:17', 'Luke 18:18']);
    expect(bible[2]).toMatch(/^Matthew 19:2[23]$/);
    expect(bible).not.toContain('Ruth 3:10');
    expect(new Set(bible).size).toBe(bible.length);
    expect(r.results.map(nm)).toContain('riches');   // the letters keep their places
    expect(r.truncated).toBe(true);   // the rest is in "All"
  });
  it('a verse elsewhere that says the name stands beside the passage\'s own', async () => {
    const r = await list("lot's wife");
    expect(r.slice(0, 2)).toEqual(['Genesis 19:26', 'Luke 17:32']);
    expect(r).not.toContain('Genesis 19:15');   // the card quotes it
  });
  it('all of them asked for: the same first, and the others after', async () => {
    const r = (await list('rich young ruler', { limit: 50, allWords: true })).filter((n) => n !== 'riches');
    expect(r.slice(0, 2)).toEqual(['Mark 10:17', 'Luke 18:18']);
    expect(r).toContain('Ruth 3:10');
    expect(r.indexOf('Ruth 3:10')).toBeGreaterThan(r.indexOf('Matthew 19:23'));
  });
  it('"story" is no word of a name, and one verse\'s name keeps the words\' own list', async () => {
    expect(await list('creation story')).not.toContain('Ruth 3:11');
    expect(await list('cast your cares on the lord')).toContain('Psalms 55:22');
  });
});

describe('toldAgain', () => {
  const S = [['matthew-plain', 8, 23, 27, 'The Storm Calmed'], ['matthew', 8, 23, 27, 'The Storm Calmed'], ['mark', 4, 35, 41, 'The Storm Calmed'], ['mark', 4, 1, 9, 'Introduction'], ['luke', 1, 1, 4, 'Introduction'], ['psalms', 1, 1, 6, 'The Way of the Righteous'], ['proverbs', 4, 10, 19, 'The Way of the Righteous']]
    .map(([bookId, ch, v, ve, heading]) => /** @type {any} */ ({ bookId, ch, v, ve, heading }));
  it('another book\'s section under the same heading, by its first verse', () => {
    expect(toldAgain(S, { bookId: 'mark', chapter: 4, verseStart: 38 })).toEqual(['matthew:8:23']);
    expect(toldAgain(S, { bookId: 'matthew', chapter: 8, verseStart: 23 })).toEqual(['mark:4:35']);
  });
  it('none for a heading many books open with, and for a place with no section', () => {
    expect(toldAgain(S, { bookId: 'luke', chapter: 1 })).toEqual([]);
    expect(toldAgain(S, { bookId: 'john', chapter: 1 })).toEqual([]);
  });
  it('a psalm and a proverb under one heading tell no one story', () => {
    expect(toldAgain(S, { bookId: 'psalms', chapter: 1 })).toEqual([]);
  });
});

describe('saysName', () => {
  const says = (/** @type {string} */ text, /** @type {string} */ name) => saysName(text.split(' '), name.split(' '));
  it('its words in any order and form, near each other', () => {
    expect(says('to hear the wisdom of solomon', 'solomon wisdom')).toBe(true);
    expect(says('the town of mary and her sister martha', 'mary martha')).toBe(true);
  });
  it('not far apart, and not some of them', () => {
    expect(says('horseman he had 1 thousand 4 hundred chariot', '4 horseman')).toBe(false);
    expect(says('young men whether poor or rich', 'rich young ruler')).toBe(false);
  });
});
