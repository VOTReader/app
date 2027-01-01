/* What one search tells its two sides (2026-12-23): the words a side does not say, no text that holds only the small
   words, a book named beside the words, a passage's name inside another book, a slip of an everyday word. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { VotSearchMini as E } from './engine.js';
import { setWorth } from './worth.js';

const STOP = new Set(['the', 'a', 'of', 'and', 'is', 'my', 'to', 'in', 'he', 'his', 'for', 'shall', 'not', 'by', 'but', 'was']);
const VOT_DATA = {
  STOP_WORDS_TRIMMED: STOP, STOP_WORDS: STOP, SYNONYM_MAP: { trouble: ['tribulation'] }, EVERYDAY: { horoscope: ['astrology'], stall: ['astrology', 'worry'], field: ['astrology'], gleaming: ['astrology'] },
  BOOK_ABBREVS: { isaiah: 'isaiah', deuteronomy: 'deuteronomy', matthew: 'matthew' }, BOOK_DISPLAY: { isaiah: 'Isaiah', deuteronomy: 'Deuteronomy', matthew: 'Matthew' },
  NAMED_PASSAGES: [{ keys: ['man shall not live by bread alone'], bookId: 'matthew', chapter: 4, verseStart: 4 }, { keys: ['the gleaning'], bookId: 'matthew', chapter: 9 }, { keys: ['the portion'], bookId: 'deuteronomy', chapter: 24 }],
  NAMED_PASSAGE_INDEX: { 'man shall not live by bread alone': { bookId: 'matthew', chapter: 4, verseStart: 4 } }, COMMANDS: [], COMMAND_MAP: {},
  VOLUME_TOKEN_MAP: {}, VOLUME_COLLECTIONS: [{ id: 'v1', screen: 'vot-one-letter', dataVar: 'LETTERS_V1', prefaceVar: null, label: 'Volume One' }],
  OT_BOOK_IDS: ['isaiah', 'deuteronomy'], NT_BOOK_IDS: ['matthew'], GENRE_GROUPS: {}, WORD_NUMS: {}, ROMAN_NUMS: {},
};
const book = (/** @type {string} */ id, /** @type {string} */ title, /** @type {Array<[number, number, string]>} */ vs) => {
  const nums = [...new Set(vs.map(([c]) => c))];
  return { id, title, chapters: nums.map((num) => ({ num, sections: [{ heading: '', verses: vs.filter(([c]) => c === num).map(([, n, text]) => ({ n, text })) }] })) };
};
const letter = (/** @type {string} */ id, /** @type {number} */ num, /** @type {string} */ title, /** @type {string} */ v) => ({ id, num, title, blocks: [{ type: 'para', segments: [{ t: 'text', v }] }] });
/** @type {any} */ const GLOBALS = {
  BOOKS: {
    isaiah: book('isaiah', 'Isaiah', [[7, 14, 'Behold, the virgin shall conceive and bear a Son.'], [37, 5, 'So the servants of the king came to Isaiah.'], [66, 9, 'Shall I bring to the time of birth, and not cause delivery?'], [47, 13, 'Let now those who practise astrology stand up.']]),
    deuteronomy: book('deuteronomy', 'Deuteronomy', [[8, 3, 'Man shall not live by bread alone; but man lives by every word of the LORD.'], [24, 19, 'In the gleaning was the portion of the poor.']]),
    matthew: book('matthew', 'Matthew', [[4, 4, 'Man shall not live by bread alone, but by every word of God.'], [24, 21, 'For then there will be great tribulation.'], [24, 30, 'And He answered the servants and the kings of the earth and said, \u201cIt is sealed.\u201d And He went His way.'], [9, 36, 'He was moved with compassion for the church of his day.']]),
  },
  LETTERS_V1: [
    letter('rapture', 1, 'The Hour', 'The rapture of the church is at hand, says The Lord.'),
    letter('birth', 2, 'Isaiah and the Birth', 'Isaiah spoke of the virgin and of the birth of the Holy One.'),
    letter('sealed', 10, 'The Scroll', 'It is sealed, says The Lord. It is sealed, and it is sealed; yea, it is sealed.'),
    letter('small', 3, 'The Field', 'The ox of the field and the ass of the stall.'),
    letter('stars', 4, 'Stars', 'Astrology is a lie.'),
    ...[1, 2, 3, 4, 5].map((n) => letter('row' + n, 4 + n, 'Row ' + n, 'He sowed a field with barley, row ' + n + '.')),
  ],
};
const refs = (/** @type {any} */ r) => r.results.map((/** @type {any} */ x) => x.doc.letterId || x.doc.ref);

const WORTH = { worth: { isaiah: ['0'], deuteronomy: ['0'], matthew: ['0'] }, topics: { worry: '2.9.36 0.66.9 1.8.3' } };

describe('one search, two sides', () => {
  /** @type {any} */ let prev;
  beforeAll(async () => {
    prev = window.VotSearchData;
    /** @type {any} */ (window).VotSearchData = VOT_DATA;
    for (const k of Object.keys(GLOBALS)) /** @type {any} */ (globalThis)[k] = GLOBALS[k];
    setWorth(WORTH);
    await E.init();
  }, 60000);
  afterAll(() => {
    setWorth(null);
    window.VotSearchData = prev;
    for (const k of Object.keys(GLOBALS)) delete /** @type {any} */ (globalThis)[k];
  });

  it('the letters\u2019 word typed itself has the verses of the everyday word it stands for', async () => {
    const verses = async (/** @type {string} */ q) => refs(await E.search(q)).filter((/** @type {string} */ x) => / \d/.test(x));
    expect(await verses('astrology')).toEqual(await verses('stall'));
    expect((await verses('astrology'))[0]).toBe('Matthew 9:36');
  });

  it('tells the words no verse says and those no text of the Volumes says; a synonym does not say one', async () => {
    expect((await E.search('rapture')).lacks).toEqual({ scriptures: ['rapture'], volumes: [] });
    expect((await E.search('rapture church')).lacks).toEqual({ scriptures: ['rapture'], volumes: [] });
    expect((await E.search('compassion')).lacks).toEqual({ scriptures: [], volumes: ['compassion'] });
    expect((await E.search('trouble')).lacks, 'found by tribulation alone, on neither side').toEqual({ scriptures: [], volumes: [] });
  });

  it('a text that holds only the small words is no answer', async () => {
    const r = refs(await E.search('rapture of the church'));
    expect(r[0]).toBe('rapture');
    expect(r).toContain('Matthew 9:36');
    expect(r).not.toContain('small');
    expect(r).not.toContain('Isaiah 37:5');
    // ...nor when the word they stand beside is in no text ("the nephilim": 373 letters, for "the")
    expect(refs(await E.search('of the nephilim'))).toEqual([]);
    expect(refs(await E.search('astrology of the nephilim'))[0]).toBe('stars');
    // a word in none is found by its other forms alone ("yahusha")
    expect(refs(await E.search('the trouble'))).toEqual(['Matthew 24:21']);
  });

  it('a book named beside the words: its verse that holds them leads the verses, a letter that holds more still first', async () => {
    expect(refs(await E.search('isaiah virgin birth')).slice(0, 2)).toEqual(['birth', 'Isaiah 7:14']);
  });

  it('a verse that is the line goes before the letter that says it more often (said-first.js)', async () => {
    for (const q of ['it is sealed', 'it is seale', '"it is sealed"']) expect([q, ...refs(await E.search(q)).slice(0, 2)]).toEqual([q, 'Matthew 24:30', 'sealed']);
    expect(refs(await E.search('it is sealed', { corpus: 'volumes' }))).toEqual(['sealed']);
  });

  it('inside one book a passage named in another is its words', async () => {
    const line = 'man shall not live by bread alone';
    expect((await E.search(line)).parsed.kind).toBe('named-passage');
    const r = await E.search(line, { scope: { bookId: 'deuteronomy' } });
    expect([r.parsed.kind, refs(r)]).toEqual(['text', ['Deuteronomy 8:3']]);
    expect((await E.search(line, { scope: { bookId: 'matthew' } })).parsed.kind).toBe('named-passage');
  });

  it('a slip of an everyday word is searched as that word is', async () => {
    const r = await E.search('horiscope');
    expect(r.asked).toMatchObject({ topic: 'astrology', from: 'horoscope' });
    expect(r.corrections).toEqual([{ from: 'horiscope', to: 'horoscope' }]);
    expect(refs(r)).toEqual(['stars', 'Isaiah 47:13']);
    // ...before a word of the texts further off ("christanity" was "christened"; here "gleaning")
    expect((await E.search('gleamming')).corrections).toEqual([{ from: 'gleamming', to: 'gleaming' }]);
  });

  it('a slip in a question is put right in the topic it names; two letters still being typed are no slip', async () => {
    const r = await E.search('what does the bible say about compasion');
    expect([r.asked.topic, r.corrections]).toEqual(['compassion', [{ from: 'compasion', to: 'compassion' }]]);
    const typing = await E.search('virgin sh');
    expect([typing.corrections, typing.lost, refs(typing)[0]]).toEqual([[], [], 'Isaiah 7:14']);
  });

  it('an everyday word no text says is searched in the letters\u2019 words inside a longer line too ("russia and israel": nations and israel)', async () => {
    const mixed = await E.search('the horoscope is a lie');
    expect(mixed.asked).toEqual({ topic: 'the astrology is a lie', side: null, says: 'astrology', from: 'horoscope' });
    expect(refs(mixed)[0]).toBe('stars');
    // (as the word alone where nothing else in the line is said, or all that is found is the rest of it)
    for (const q of ['horoscope vs astrology', 'horoscope unheardof', 'horoscope and the birth']) expect([q, (await E.search(q)).asked]).toEqual([q, { topic: 'astrology', side: null, from: q }]);
    // (of two words beside it or more, all are said with it, or the line stays as typed)
    expect((await E.search('horoscope lie barley church')).asked).toBeUndefined();
    expect((await E.search('horoscope for the church of his day')).asked).toBeUndefined();
    expect((await E.search('horoscope unheardof', { asTyped: true })).asked).toBeUndefined();
    expect((await E.search('the church of barley')).asked).toBeUndefined();
  });

  it('a line that goes on past a passage\u2019s name in small words is the verse that says it, while it is typed ("in the beginning was the")', async () => {
    expect((await E.search('in the gleaning')).parsed.kind).toBe('named-passage');
    for (const q of ['in the gleaning was', 'in the gleaning was the']) {
      const r = await E.search(q);
      expect([q, r.parsed.kind, refs(r)[0]]).toEqual([q, 'text', 'Deuteronomy 24:19']);
    }
    // (a name whose own verse says it stays the name)
    expect((await E.search('was the portion of the')).parsed.kind).toBe('named-passage');
  });

  it('a plain question about one finds it whatever is done with it, and no other word so ("believe in god")', async () => {
    for (const q of ['should i believe in the horoscope', 'is it a sin to use a horoscope']) expect([q, (await E.search(q)).asked]).toMatchObject([q, { topic: 'astrology', from: 'horoscope' }]);
  });

  it('an everyday word a letter says itself: that letter first, then the letters\' own word for it; its verses, the topic its row names', async () => {
    const r = await E.search('stall');
    expect(r.asked).toMatchObject({ topic: 'astrology', from: 'stall' });
    expect(refs(r)).toEqual(['small', 'stars', 'Matthew 9:36', 'Isaiah 66:9', 'Deuteronomy 8:3', 'Isaiah 47:13']);
  });

  it('a plain question about one thing readers voted on is searched as that thing', async () => {
    const r = await E.search('is worry a sin');
    expect(r.asked).toMatchObject({ topic: 'worry' });
    expect(refs(r).slice(0, 2)).toEqual(['Matthew 9:36', 'Isaiah 66:9']);
  });

  it('a longer one is asked whole, its topic’s verses first; one about no known topic as typed', async () => {
    const r = await E.search('how do i stop worrying');
    expect(r.asked).toBeUndefined();
    expect(r.parsedTerms).toEqual(expect.arrayContaining(['stop', 'worrying']));
    expect(refs(r).filter((x) => x.includes(':')).slice(0, 2)).toEqual(['Matthew 9:36', 'Isaiah 66:9']);
    expect((await E.search('how do i sow barley')).asked).toBeUndefined();
  });

  it('one that more than a few letters say is theirs too, searched as typed', async () => {
    const r = await E.search('field');
    expect(r.asked).toBeUndefined();
    expect(refs(r)).toHaveLength(6);
  });
});
