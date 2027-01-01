/* What readers type for what the texts say (search-words.json): read beside the index, never at boot. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import WORDS from '../../search-words.json';
import { searchData, setReaderWordsSource, readerWords, takeReaderWords } from './search-data.js';

let prev;
const bare = () => ({ STOP_WORDS: new Set(), STOP_WORDS_TRIMMED: new Set(), BOOK_ABBREVS: {}, BOOK_DISPLAY: {}, SYNONYM_MAP: {}, NAMED_PASSAGES: [], NAMED_PASSAGE_INDEX: {} });
beforeEach(() => { prev = window.VotSearchData; window.VotSearchData = /** @type {any} */ (bare()); });
afterEach(() => { window.VotSearchData = prev; setReaderWordsSource(null); vi.unstubAllGlobals(); vi.useRealTimers(); });

const FILE = { synonyms: ['Mercy, compassion', 'holy spirit, holy ghost'], passages: [['john 14:1-16:33', "farewell, the lord's farewell"], ['matthew 5-7', 'sermon on the mount'], ['matthew 7:12', 'golden rule'], ['luke 15:11-32', 'prodigal son'], ['genesis 22', 'binding of isaac'], ['nonsense', 'x']] };

describe('takeReaderWords: the file in the tables the search reads', () => {
  it('a synonym group is every word\'s own, both ways', () => {
    takeReaderWords(FILE);
    expect(searchData().SYNONYM_MAP.mercy).toEqual(['mercy', 'compassion']);
    expect(searchData().SYNONYM_MAP.compassion).toBe(searchData().SYNONYM_MAP.mercy);
    expect(searchData().SYNONYM_MAP['holy ghost']).toEqual(['holy spirit', 'holy ghost']);
    expect(searchData().SYNONYM_MAP.constructor).toBeUndefined();   // a table of its own keys (sweep W24)
  });
  it('the words a title is remembered by, a row a list', () => {
    takeReaderWords({ titles: ['Power, strength, might', 'way, path'] });
    expect(searchData().TITLE_WORDS).toEqual([['power', 'strength', 'might'], ['way', 'path']]);
    takeReaderWords(WORDS);
    const rows = searchData().TITLE_WORDS || [];
    expect(rows.length).toBeGreaterThan(130);
    expect(rows.filter((r) => r.length < 2 || new Set(r).size < r.length || r.some((w) => !/^[a-z]+$/.test(w)))).toEqual([]);
  });
  it('a passage by each shape of reference, and by each of its names; a line that is no reference is left out', () => {
    takeReaderWords(FILE);
    const by = searchData().NAMED_PASSAGE_INDEX;
    expect(by["the lord's farewell"]).toMatchObject({ bookId: 'john', chapter: 14, verseStart: 1, chapterEnd: 16, verseEnd: 33 });
    expect(by['sermon on the mount']).toEqual({ bookId: 'matthew', chapter: 5, chapterEnd: 7, keys: ['sermon on the mount'] });
    expect(by['golden rule']).toEqual({ bookId: 'matthew', chapter: 7, verseStart: 12, keys: ['golden rule'] });
    expect(by['prodigal son']).toMatchObject({ chapter: 15, verseStart: 11, verseEnd: 32 });
    expect(by['binding of isaac']).toEqual({ bookId: 'genesis', chapter: 22, keys: ['binding of isaac'] });
    expect(searchData().NAMED_PASSAGES).toHaveLength(5);
  });
});

describe('readerWords: the file is fetched once, when first needed', () => {
  const answer = (body, ok = true) => vi.fn(async () => ({ ok, status: ok ? 200 : 404, json: async () => body }));
  it('fills the tables, and every later call shares the load', async () => {
    const fetch = answer(FILE); vi.stubGlobal('fetch', fetch);
    setReaderWordsSource('search-words.json');
    await Promise.all([readerWords(), readerWords()]);
    await readerWords();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(searchData().SYNONYM_MAP.mercy).toBeTruthy();
  });
  it('a file that does not load leaves the search without it, and is asked for again', async () => {
    const fetch = answer(null, false); vi.stubGlobal('fetch', fetch);
    setReaderWordsSource('search-words.json');
    await readerWords();
    expect(searchData().NAMED_PASSAGES).toEqual([]);
    await readerWords();
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it('a file that never answers holds a search up once, two seconds at most', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    setReaderWordsSource('search-words.json');
    let done = false;
    const first = readerWords().then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(1900); expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(200); await first; expect(done).toBe(true);
    await readerWords();   // not held again
  });
  it('no file named (tests, tools): nothing to wait for', async () => { await expect(readerWords()).resolves.toBeUndefined(); });
});

describe('the shipped search-words.json', () => {
  it('an everyday word leads to one word or title, and is typed in lower case without apostrophes', () => {
    takeReaderWords(WORDS);
    const seen = new Set();
    for (const [to, names, about] of WORDS.everyday) for (const n of names.split(',').map((x) => x.trim())) {
      expect(seen.has(n), n).toBe(false);
      seen.add(n);
      expect(n).toMatch(/^[a-z0-9 ]+$/);
      expect(searchData().EVERYDAY[n]).toEqual([to, about]);
    }
    expect(searchData().EVERYDAY.constructor).toBeUndefined();
  });
  it('every passage is a reference, and every name leads to one passage', () => {
    takeReaderWords(WORDS);
    expect(searchData().NAMED_PASSAGES).toHaveLength(WORDS.passages.length);
    const seen = new Map();
    for (const [at, names] of WORDS.passages.concat(WORDS.people)) for (const n of names.split(',').map((x) => x.trim())) { expect(seen.get(n) || at, n).toBe(at); seen.set(n, at); }
    expect(Object.entries(searchData().PEOPLE || {}).filter(([, p]) => !p)).toEqual([]);
  });
});
