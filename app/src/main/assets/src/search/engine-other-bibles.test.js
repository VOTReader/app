/* A line typed in another translation's words, through the whole search (Corbin 2026-12-31, reading the BSB: "The lord will keep
   your life" had Psalm 121:7 last on the page; "Searches should also sprawl across all translations ... if there's a word for
   word match for a different translation, that's okay and expected"). The Bibles are packed as the app's are
   (tools/build-wordings.mjs) and read as the search worker reads them. Synthetic texts only. */
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { VotSearchMini as E } from './engine.js';
import { atOnce } from './shares.js';
import { findWordings, openWordings } from './wordings.js';

const g = /** @type {any} */ (globalThis);
const verses = (/** @type {string[]} */ ...texts) => texts.map((text, i) => ({ n: i + 1, text }));
const book = (/** @type {string} */ id, /** @type {string} */ title, /** @type {any[]} */ vs) => ({ id, title, chapters: [{ num: 1, sections: [{ heading: '', verses: vs }] }] });
const TEXTS = /** @type {Record<string, Record<string, any[]>>} */ ({
  nkjv: {
    psalms: verses('The LORD shall preserve you from all evil; He shall preserve your soul.', 'The LORD shall guard the gate of the city by night.', 'The keeper of the lamp sings in the tower.', 'Blessed is the watchman who waits for the morning.', 'My soul waits for the LORD more than those who watch.', 'He gives sleep to the weary.'),
    matthew: verses('And the porter opened the door by night.', 'The lamp shone in the tower.', 'The neighbor of the porter honored the lamp.'),
  },
  bsb: {
    psalms: verses('The LORD will guard you from all evil; He will preserve your soul.', 'The LORD will watch the gate of the city at night.', 'The keeper of the lamp sings from the tower.', 'Blessed is the watchman who waits for morning.', 'My soul waits for the LORD more than watchmen do.', 'He grants sleep to the weary.'),
    matthew: verses('And the doorkeeper opened the door at night.', 'The lamp shone within the tower.', 'The neighbour of the porter honoured the lamp.'),
  },
  ebr: {
    psalms: verses('Yahweh, will keep thee from all harm, He will keep thy life.', 'Yahweh will watch over the gate of the city by night.', 'The keeper of the lamp singeth in the watchtower.', 'How happy the watchman who tarrieth for the morning!', 'My soul tarrieth for Yahweh more than they who watch.', 'He giveth slumber to the fainting.'),
    matthew: verses('And the porter opened the door in the night.', 'The lamp gleamed in the tower.', 'The neighbor of the porter honored the lamp.'),
  },
});
const LETTER = { id: 'l1', num: 1, title: 'The Watch', blocks: [{ type: 'para', segments: [{ t: 'text', v: 'Thus says The Lord: I will keep you in the day of trouble, and you shall have life; the gate shall stand. Blessed is the watchman, says The Lord. The painting over the arch is old.' }] }] };
const VOT_DATA = {
  STOP_WORDS_TRIMMED: new Set(['the', 'of', 'and', 'is', 'my', 'a', 'to', 'in', 'he', 'that', 'his', 'for', 'i', 'you', 'your', 'not', 'will', 'shall', 'from', 'all', 'by', 'at', 'who']),
  SYNONYM_MAP: {}, BOOK_ABBREVS: { psalm: 'psalms', psalms: 'psalms', matthew: 'matthew' }, BOOK_DISPLAY: { psalms: 'Psalms', matthew: 'Matthew' },
  NAMED_PASSAGES: [], NAMED_PASSAGE_INDEX: {}, COMMANDS: [], COMMAND_MAP: {}, VOLUME_TOKEN_MAP: {},
  VOLUME_COLLECTIONS: [{ id: 'v1', screen: 'vot-one-letter', dataVar: 'LETTERS_V1', prefaceVar: null, label: 'Volume One' }],
  OT_BOOK_IDS: ['psalms'], NT_BOOK_IDS: ['matthew'], GENRE_GROUPS: {}, WORD_NUMS: {}, ROMAN_NUMS: {},
};
const SPOKEN = {
  BIBLE_RVR: {
    psalms: { 1: verses('Jehová te guardará de todo mal; él guardará tu alma.', 'Jehová guardará la puerta de la ciudad de noche.', 'El guarda de la lámpara canta en la torre.') },
    'matthew-plain': { 1: verses('Y el portero abrió la puerta de noche.', 'La lámpara brilló en la torre.', 'El prójimo del portero honró la lámpara.') },
  },
  BIBLE_ORIG: {
    psalms: { 1: verses('יְהוָה יִשְׁמָרְךָ מִכָּל־רָע', 'וְשָׁלוֹם לָעִיר', 'שָׁלוֹם בַּלַּיְלָה') },
    matthew: { 1: verses('καὶ ὁ θυρωρὸς ἤνοιξε τὴν θύραν νυκτός.', 'ὁ λύχνος ἔλαμψεν ἐν τῷ πύργῳ.', 'ὁ πλησίον τοῦ θυρωροῦ ἐτίμησε τὸν λύχνον.') },
  },
};
const GLOBALS = {
  ...SPOKEN,
  BOOKS: { psalms: book('psalms', 'Psalms', TEXTS.nkjv.psalms), 'matthew-plain': book('matthew-plain', 'Matthew', TEXTS.nkjv.matthew) },
  BIBLE_BSB: { psalms: { 1: TEXTS.bsb.psalms }, 'matthew-plain': { 1: TEXTS.bsb.matthew } },
  TRANSLATION_OPTIONS: [{ id: 'nkjv', label: 'NKJV' }, { id: 'bsb', label: 'BSB' }, { id: 'rvr', label: 'RVR1960' }, { id: 'orig', label: 'HEB/GK' }],
  LETTERS_V1: [LETTER],
};
/** @type {any} */ let prevData;
/** @type {Record<string, any>} */ const prev = {};
/** The Bibles, asked. */ const find = vi.fn();
/** @type {any} */ let W;

beforeAll(async () => {
  prevData = g.VotSearchData; g.VotSearchData = VOT_DATA;
  g.translateVerse = (await import('../data/translations.js')).translateVerse;
  g.loadTranslation = () => Promise.resolve();
  for (const [k, v] of Object.entries(GLOBALS)) { prev[k] = g[k]; g[k] = v; }
  const tool = '../../../../../../tools/build-wordings.mjs', { packOf } = await import(/* @vite-ignore */ tool);
  const bibles = Object.fromEntries(Object.entries(TEXTS).map(([id, books]) => [id, Object.fromEntries(Object.entries(books).map(([b, vs]) => [b, { 1: new Map(vs.map((v) => [v.n, v.text])) }]))]));
  W = atOnce(openWordings(Uint8Array.from(packOf(bibles, ['psalms', 'matthew'], Object.keys(TEXTS)).whole).buffer));
  await E.init({ translation: 'bsb' });
});
afterAll(() => {
  E.setWordings(null);
  g.VotSearchData = prevData;
  for (const k of Object.keys(GLOBALS)) if (prev[k] === undefined) delete g[k]; else g[k] = prev[k];
  delete g.translateVerse; delete g.loadTranslation;
});
beforeEach(() => { find.mockReset().mockImplementation((ask) => findWordings(W, ask)); E.setWordings({ find }); });

const search = (/** @type {string} */ q, /** @type {any} */ more = {}) => E.search(q, { translation: 'bsb', ...more });
const name = (/** @type {any} */ e) => (e.doc.ref || e.doc.title) + (e.wording ? ' ' + e.wording : '');

describe('a line in another Bible’s words', () => {
  it('leads the page, in the words and the Bible it was found by', async () => {
    const first = /** @type {any} */ ((await search('The lord will keep your life')).results[0]);
    expect(name(first)).toBe('Psalms 1:1 ebr');
    expect(first.words).toBe('Yahweh, will keep thee from all harm, He will keep thy life.');
    expect(first.terms).toContain('yahweh');
    // (what it was before: the letter that says something like it)
    E.setWordings(null);
    expect(name((await search('The lord will keep your life')).results[0])).not.toMatch(/ebr|1:1/);
  });

  it('is his own Bible’s when that says it: no other is shown', async () => {
    for (const q of ['the keeper of the lamp sings', 'he will preserve your soul', 'blessed is the watchman who waits', 'the neighbor of the porter honored']) expect((await search(q)).results.filter((/** @type {any} */ e) => e.wording), q).toEqual([]);
  });

  it('is found with a slip in it', async () => {
    const { results, corrections } = await search('how happy the watchmann who tarrieth for the morning');
    expect(name(results[0])).toBe('Psalms 1:4 ebr');
    expect(corrections || []).toEqual([]);
  });

  it('is found when its book is typed with it, there and nowhere else', async () => {
    for (const q of ['the lord will keep your life in psalms', 'psalms the lord will keep your life']) expect(name((await search(q)).results[0])).toBe('Psalms 1:1 ebr');
    expect((await search('the lord will keep your life in matthew')).results.filter((/** @type {any} */ e) => e.wording)).toEqual([]);
  });

  it('that is the name of a story: the story’s own verses first, unless it is one of them', async () => {
    const named = async (/** @type {string} */ bookId) => {
      VOT_DATA.NAMED_PASSAGES = [{ keys: ['lamp gleamed in the tower'], bookId, chapter: 1, verseStart: 2, verseEnd: 3 }];
      return (await search('lamp gleamed in the tower')).results.map(name).filter((/** @type {string} */ n) => /^(?:Psalms|Matthew)/.test(n));
    };
    try {
      expect((await named('matthew'))[0]).toBe('Matthew 1:2 ebr');
      const other = await named('psalms');
      expect(other[0]).toMatch(/^Psalms 1:[23]$/);
      expect(other).toContain('Matthew 1:2 ebr');
    } finally { VOT_DATA.NAMED_PASSAGES = []; }
  });

  it('a word no text of his has is no unknown word when another Bible has it', async () => {
    const r = await search('watchtower');
    expect(name(r.results[0])).toBe('Psalms 1:3 ebr');
    expect([r.absent, r.corrections, r.lost].flat().filter(Boolean)).toEqual([]);
  });

  it('...and none misspelt: his own are not searched for the word it is near ("fainting" for "painting")', async () => {
    const { results, corrections } = await search('fainting');
    expect(name(results[0])).toBe('Psalms 1:6 ebr');
    expect([corrections, results.map(name).filter((/** @type {string} */ n) => /Letter/.test(n))]).toEqual([[], []]);
    E.setWordings(null);
    expect((await search('fainting')).corrections).toEqual([{ from: 'fainting', to: 'painting' }]);
  });

  it('a word his letters have and no verse of his: the letter stays first, the verse is there', async () => {
    const { results, lacks } = await search('life');
    expect(results.map(name)).toEqual(['Volume One · Letter 1', 'Psalms 1:1 ebr']);
    expect(lacks).toMatchObject({ scriptures: [] });
  });

  it('words in quotes that only another Bible says are its verse alone', async () => {
    expect((await search('"slumber to the fainting"')).results.map(name)).toEqual(['Psalms 1:6 ebr']);
  });

  it('a verse his list has is there once', async () => {
    const at = (await search('the porter opened the door in the night')).results.map(name).filter((/** @type {string} */ n) => /Matthew 1:1/.test(n));
    expect(at).toEqual(['Matthew 1:1 ebr']);
  });
});

describe('a line typed in Spanish, Greek or Hebrew', () => {
  const found = async (/** @type {string} */ q, /** @type {any} */ o = {}) => (await E.search(q, { translation: 'bsb', ...o })).results
    .map((/** @type {any} */ e) => [e.doc.ref, e.wording, (e.marks || []).map(([a, b]) => e.words.slice(a, b)).join('|')]);

  it.each([
    ['as it is printed', 'Jehová te guardará de todo mal', [['Psalms 1:1', 'rvr', 'Jehová te guardará de todo mal']]],
    ['without its accents, its last word half typed', 'jehova guardara la puerta de la ciu', [['Psalms 1:2', 'rvr', 'Jehová guardará la puerta de la ciudad']]],
    ['as another Bible in Spanish has it', 'el Señor guardará la puerta de la ciudad', [['Psalms 1:2', 'rvr', 'guardará la puerta de la ciudad']]],
    ['in Greek, without its accents', 'ο λυχνος ελαμψεν', [['Matthew 1:2', 'orig', 'ὁ λύχνος ἔλαμψεν']]],
    ['in Hebrew, without its points', 'יהוה ישמרך', [['Psalms 1:1', 'orig', 'יְהוָה יִשְׁמָרְךָ']]],
    ['a Hebrew word, by itself and with "and" written on it', 'שלום', [['Psalms 1:3', 'orig', 'שָׁלוֹם'], ['Psalms 1:2', 'orig', 'וְשָׁלוֹם']]],
  ])('opens its verse in that Bible, the words marked: %s', async (_how, line, is) => {
    expect(await found(line)).toEqual(is);
  });

  it('only for such a line: English with a Spanish word in it, one that Bible has not, and the Volumes alone are searched as ever', async () => {
    for (const q of ['the keeper of the lamp', 'el porter', 'la lámpara y el dragón verde', 'me a casa']) expect((await found(q)).filter((r) => r[1] === 'rvr'), q).toEqual([]);
    expect(await found('Jehová te guardará', { corpus: 'volumes' })).toEqual([]);
  });

  it('a Bible that is slow to come is waited for, with nothing in its place; one that does not come is said', async () => {
    const q = 'Jehová te guardará', file = () => document.querySelector('script[src*="bible-rvr"]');
    delete g.BIBLE_RVR;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const first = E.search(q, { translation: 'bsb' });
      for (let i = 0; i < 50 && !file(); i++) await vi.advanceTimersByTimeAsync(20);
      await vi.advanceTimersByTimeAsync(7000);
      expect(await first).toMatchObject({ comes: true, results: [] });
      // (the next one knows at once)
      const next = E.search(q, { translation: 'bsb' });
      await vi.advanceTimersByTimeAsync(200);
      expect(await next).toMatchObject({ comes: true, results: [] });
      const there = E.whenWordings();
      g.BIBLE_RVR = SPOKEN.BIBLE_RVR;
      /** @type {any} */ (file()).dispatchEvent(new Event('load'));
      expect([await there, await found(q)]).toEqual([true, [['Psalms 1:1', 'rvr', 'Jehová te guardará']]]);
      delete g.BIBLE_RVR;
      const fails = () => { const f = /** @type {any} */ (file()); f.dispatchEvent(new Event('error')); f.remove(); };
      fails();
      const last = E.search(q, { translation: 'bsb' });
      for (let i = 0; i < 50 && !file(); i++) await vi.advanceTimersByTimeAsync(20);
      fails();
      expect(await last).toMatchObject({ without: ['scriptures'], results: [] });
    } finally { vi.useRealTimers(); g.BIBLE_RVR = SPOKEN.BIBLE_RVR; }
  });
});

describe('when the other Bibles are not asked, or do not answer', () => {
  it('inside the Volumes, for a place, a date, and with words left out', async () => {
    await search('the lord will keep your life', { corpus: 'volumes' });
    await search('psalm 1:2');
    await search('letters from 2006');
    expect(find).not.toHaveBeenCalled();
    expect((await search('+life the lord will keep')).results.every((/** @type {any} */ e) => !e.wording)).toBe(true);
  });

  it('inside a book, only of it', async () => {
    expect((await search('the porter opened the door in the night', { scope: { volumeId: 'bible', bookId: 'psalms' } })).results.every((/** @type {any} */ e) => !e.wording)).toBe(true);
    expect(find.mock.calls[0][0]).toMatchObject({ own: 'bsb', ownNew: 'bsb', book: 'psalms' });
  });

  it('a fault of theirs leaves his own list as it was', async () => {
    const q = 'the lord will keep your life';
    E.setWordings(null);
    const own = (await search(q)).results.map(name);
    find.mockImplementation(() => { throw new Error('the file is broken'); });
    E.setWordings({ find });
    expect((await search(q)).results.map(name)).toEqual(own);
  });
});
