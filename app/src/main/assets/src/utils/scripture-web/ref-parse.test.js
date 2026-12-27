// @ts-nocheck -- node built-ins and a stubbed global, as the other real-graph tests here
/* ref-parse: the go-to's words on the web's own verse ids (spec section 4.5), read through the
   app's own reference parser and its own tables (search-data.js), over the real graph. */
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { decodeGraph } from './decode.js';
import { refOfVerse, chapterRange } from './pick.js';
import {
  bookIndexOf, chapterIndexOf, placeOfRef, goToRows, restRows, booksStarting, frameOf, startPlace, bookSpan, bookPlace, webStartOfRef,
} from './ref-parse.js';
import { parseReference } from '../../search/ref-parser.js';

const here = dirname(fileURLToPath(import.meta.url));
const ASSET = resolve(here, '../../data/scripture-web-data.js');
const g = decodeGraph(runInNewContext(readFileSync(ASSET, 'utf8') + ';SCRIPTURE_WEB_DATA', {}));

let prev;
beforeAll(async () => {
  prev = window.VotSearchData;
  await import('../../search/search-tables.fixture.js');   // sets window.VotSearchData
});
afterAll(() => { window.VotSearchData = prev; });
afterEach(() => { delete globalThis.resolveVerseText; });

const place = (q) => placeOfRef(g, parseReference(q, { corpus: 'scriptures' }));
const labels = (rows) => rows.map((r) => r.label + (r.sub ? ' · ' + r.sub : ''));

describe('a reference, on the graph', () => {
  it('book names and abbreviations, Book C, Book C:V, Book C:V-W', () => {
    expect(place('John 3:16')).toMatchObject({ kind: 'verse', label: 'John 3:16' });
    expect(refOfVerse(g, place('John 3:16').verse).label).toBe('John 3:16');
    expect(place('Gen 1:1')).toMatchObject({ kind: 'verse', verse: 0, label: 'Genesis 1:1' });
    expect(place('jn 3 16')).toMatchObject({ kind: 'verse', label: 'John 3:16' });
    expect(place('Isaiah 53')).toMatchObject({ kind: 'chapter', label: 'Isaiah 53' });
    expect(place('Romans')).toMatchObject({ kind: 'book', label: 'Romans' });
    expect(place('Psalm 23:1-6')).toMatchObject({ kind: 'range', label: 'Psalm 23:1-6' });
    expect(place('1st cor 13')).toMatchObject({ kind: 'chapter', label: '1 Corinthians 13' });
  });
  it('a chapter range and a named passage frame their whole span', () => {
    const m = place('Matthew 5-7');
    const ci5 = chapterIndexOf(g, bookIndexOf(g, 'matthew'), 5), ci7 = chapterIndexOf(g, bookIndexOf(g, 'matthew'), 7);
    expect(m).toMatchObject({ kind: 'range', lo: chapterRange(g, ci5)[0], hi: chapterRange(g, ci7)[1], label: 'Matthew 5-7' });
    expect(place('Sermon on the Mount')).toMatchObject({ kind: 'range', lo: m.lo, hi: m.hi });
  });
  it("the parser's Matthew is the web's plain-Bible Matthew", () => {
    expect(g.books[bookIndexOf(g, 'matthew')].id).toBe('matthew-plain');
    expect(bookIndexOf(g, 'matthew-plain')).toBe(bookIndexOf(g, 'matthew'));
    expect(place('Matt 5:3')).toMatchObject({ kind: 'verse', label: 'Matthew 5:3' });
  });
  it('a run past the end of a chapter is named by the verses there are', () => {
    expect(place('John 3:34-99')).toMatchObject({ kind: 'range', label: 'John 3:34-36' });
    expect(place('Psalm 150:6-7'), 'one verse, by its own name').toMatchObject({ kind: 'verse', label: 'Psalm 150:6' });
    expect(place('John 3:16-4:99')).toMatchObject({ kind: 'range', label: 'John 3:16-4:54' });
    expect(place('John 3:16-4:2')).toMatchObject({ kind: 'range', label: 'John 3:16-4:2' });
  });
  it('what the web does not hold is nothing: words, a chapter past the end, a verse past the end', () => {
    expect(place('love one another')).toBeNull();
    expect(place('John 99')).toBeNull();
    expect(place('John 3:99')).toBeNull();
  });
});

describe('the rows with nothing typed', () => {
  it('where the reader has been, then the verses with the most threads at the density shown', () => {
    const rows = restRows(g, { been: ['John 3:16', 'the whole web', 'Isaiah 53', 'John 3:16'], density: 'famous', limit: 3 });
    expect(rows.map((r) => [r.head || '', r.label])).toEqual([
      ['Where you have been', 'John 3:16'], ['', 'Isaiah 53'],
      ['Most connected', 'Isaiah 9:6'], ['', 'Hebrews 12:2'], ['', '1 Peter 2:9'],
    ]);
  });
  it('a verse already among the places is not offered twice; a first visit has the verses alone', () => {
    const first = restRows(g, { density: 'famous', limit: 3 });
    expect(first.map((r) => r.head || '')).toEqual(['Most connected', '', '']);
    const been = restRows(g, { been: [first[0].label], density: 'famous', limit: 3 });
    expect(been.filter((r) => r.label === first[0].label)).toHaveLength(1);
    expect(been).toHaveLength(4);
  });
});

describe('the rows, live as you type', () => {
  it('"John 3:1": the verse itself first, then the verses it begins (most connected first), the chapter last', () => {
    const rows = goToRows(g, 'John 3:1', { density: 'famous', limit: 5 });
    expect(rows).toHaveLength(5);
    expect(labels(rows)[0]).toBe('John 3:1');
    expect(labels(rows)[1], 'the most connected verse it begins').toBe('John 3:16');
    expect(labels(rows)[4]).toBe('John 3 · whole chapter');
    expect(labels(rows).slice(1, 4).every((l) => /^John 3:1\d$/.test(l))).toBe(true);
  });
  it('the phone has three rows, and the whole chapter keeps the last', () => {
    expect(labels(goToRows(g, 'John 3:1', { limit: 3 }))).toEqual(['John 3:1', 'John 3:16', 'John 3 · whole chapter']);
  });
  it('a chapter leads with itself, then its most connected verses; a book with itself, then its chapters', () => {
    const ch = labels(goToRows(g, 'John 3', { limit: 5 }));
    expect(ch[0]).toBe('John 3 · whole chapter');
    expect(ch[1]).toBe('John 3:16');
    const bk = labels(goToRows(g, 'Romans', { limit: 5 }));
    expect(bk[0]).toBe('Romans · whole book');
    expect(bk.slice(1).every((l) => /^Romans \d+ · whole chapter$/.test(l))).toBe(true);
  });
  it('a book name not finished: the books it begins, in canon order', () => {
    expect(labels(goToRows(g, 'Jo'))).toEqual(['Joshua', 'Job', 'Joel', 'Jonah', 'John'].map((t) => t + ' · whole book'));
    expect(labels(goToRows(g, 'Phili'))).toEqual(['Philippians · whole book']);
    expect(labels(goToRows(g, '1 jo'))[0], 'an abbreviation is the book itself').toBe('1 John · whole book');
    const jo = booksStarting(g, 'jo').map((b) => g.books[b].title);
    expect(jo).toEqual(expect.arrayContaining(['Joshua', 'Job', 'Joel', 'Jonah', 'John']));
    expect(jo.indexOf('Joshua')).toBeLessThan(jo.indexOf('John'));
  });
  it('nothing for words, nothing for nothing', () => {
    expect(goToRows(g, 'love one another')).toEqual([]);
    expect(goToRows(g, '   ')).toEqual([]);
  });
  it("a verse row carries the verse's words once the Bible has landed", () => {
    globalThis.resolveVerseText = (ep) => (ep.bookId === 'john' && ep.chapter === 3 && ep.verse === 16 ? 'For God so loved the world' : '');
    const rows = goToRows(g, 'John 3:16');
    expect(rows[0]).toMatchObject({ label: 'John 3:16', text: 'For God so loved the world', sub: '' });
  });
  it("in the reader's own translation, typed or offered, as the panel it opens has it", () => {
    globalThis.resolveVerseText = (ep) => 'NKJV ' + ep.chapter + ':' + ep.verse;
    const chapters = new Proxy({}, { get: (_t, ch) => Array.from({ length: 180 }, (_, i) => ({ n: i + 1, text: 'RVR ' + String(ch) + ':' + (i + 1) })) });
    globalThis.BIBLE_RVR = new Proxy({}, { get: () => chapters });
    try {
      expect(goToRows(g, 'John 3:16', { translation: 'rvr' })[0].text).toBe('RVR 3:16');
      expect(restRows(g, { translation: 'rvr' }).map((r) => r.text.slice(0, 4))).toEqual(['RVR ', 'RVR ', 'RVR ']);
      expect(goToRows(g, 'John 3:16')[0].text, 'none chosen: the base').toBe('NKJV 3:16');
    } finally { delete globalThis.BIBLE_RVR; }
  });
  it("by the number his own Bible prints: the WEB's Romans 14:24", () => {
    expect(goToRows(g, 'romans 14:24', { translation: 'web' })[0].label).toBe('Romans 16:25');
    expect(goToRows(g, 'romans 14:24-26', { translation: 'hnv' })[0].label).toBe('Romans 16:25-27');
    expect(goToRows(g, 'romans 14:24', { translation: 'bsb' })).toEqual([]);
  });
});

describe('where the camera frames a place', () => {
  it('a book fills the canvas area; a chapter about 70 % of it; a verse five chapters, centred on it', () => {
    const rom = place('Romans');
    expect(frameOf(g, rom)).toEqual({ x0: rom.lo, x1: rom.hi + 1 });
    const isa = place('Isaiah 53');
    const f = frameOf(g, isa);
    expect((isa.hi + 1 - isa.lo) / (f.x1 - f.x0)).toBeCloseTo(0.7, 9);
    const j = place('John 3:16');
    const fj = frameOf(g, j);
    expect((fj.x0 + fj.x1) / 2).toBeCloseTo(j.verse + 0.5, 9);
    const john = bookIndexOf(g, 'john');
    const five = chapterRange(g, chapterIndexOf(g, john, 5))[1] + 1 - chapterRange(g, chapterIndexOf(g, john, 1))[0];
    expect(fj.x1 - fj.x0).toBe(five);
  });
});

describe('the start prop (CONTRACTS.md section 8)', () => {
  it('a verse, a book and chapter, a book, a letter', () => {
    expect(startPlace(g, { verse: { bookId: 'matthew', chapter: 5, verse: 3 } })).toMatchObject({ kind: 'verse', label: 'Matthew 5:3' });
    expect(startPlace(g, { verse: { bookId: 'matthew-plain', chapter: 5, verse: 3 } })).toMatchObject({ label: 'Matthew 5:3' });
    expect(startPlace(g, { verse: { bookId: 'john', chapter: 3, verse: 16, verseEnd: 18 } }), 'a shared passage').toEqual(place('John 3:16-18'));
    expect(startPlace(g, { verse: { bookId: 'john', chapter: 3, verse: 35, verseEnd: 37 } })).toMatchObject({ kind: 'range', label: 'John 3:35-4:1' });
    expect(startPlace(g, { verse: { bookId: 'revelation', chapter: 22, verse: 20, verseEnd: 9999 } })).toMatchObject({ kind: 'range', label: 'Revelation 22:20-21', hi: g.total - 1 });
    expect(startPlace(g, { book: 'romans', chapter: 8 })).toMatchObject({ kind: 'chapter', label: 'Romans 8' });
    expect(startPlace(g, { book: 'romans' })).toMatchObject({ kind: 'book', lo: bookSpan(g, bookIndexOf(g, 'romans'))[0] });
    expect(startPlace(g, { letterKey: 'v2:5' })).toEqual({ kind: 'letter', letterKey: 'v2:5' });
  });
  it('a place the web does not hold is nothing; a verse past its chapter is the chapter', () => {
    expect(startPlace(g, { verse: { bookId: 'nope', chapter: 1, verse: 1 } })).toBeNull();
    expect(startPlace(g, { verse: { bookId: 'john', chapter: 3, verse: 99 } })).toMatchObject({ kind: 'chapter', label: 'John 3' });
    expect(startPlace(g, null)).toBeNull();
  });
});

describe("a reader's reference as the web's start (the doors in)", () => {
  it('a verse, a passage, a chapter; a translation tag and a compound tail read past; words are nothing', () => {
    expect(webStartOfRef('Isaiah 13:11')).toEqual({ verse: { bookId: 'isaiah', chapter: 13, verse: 11 } });
    expect(webStartOfRef('1 Kings 22')).toEqual({ book: '1kings', chapter: 22 });
    expect(webStartOfRef('John 14:6 (CJB); Acts 4:12')).toEqual({ verse: { bookId: 'john', chapter: 14, verse: 6 } });
    expect(webStartOfRef('Exodus 12:18\u201320')).toEqual({ verse: { bookId: 'exodus', chapter: 12, verse: 18, verseEnd: 20 } });
    expect(startPlace(g, webStartOfRef('Exodus 12:18-20'))).toEqual(place('Exodus 12:18-20'));
    expect(startPlace(g, webStartOfRef('Matthew 5:3-7:9')), 'over a chapter\'s end: its first verse').toMatchObject({ kind: 'verse', label: 'Matthew 5:3' });
    expect(webStartOfRef('Romans')).toEqual({ book: 'romans' });
    expect(webStartOfRef('love one another')).toBeNull();
    expect(webStartOfRef('')).toBeNull();
    expect(startPlace(g, webStartOfRef('Isaiah 13:11'))).toMatchObject({ kind: 'verse', label: 'Isaiah 13:11' });
  });
});

describe('tests-9 item 10: the uncovered branches', () => {
  it('bookIndexOf guards: no graph, no books, no id; the -plain strip', () => {
    expect(bookIndexOf(null, 'matthew')).toBe(-1);
    expect(bookIndexOf({}, 'matthew')).toBe(-1);
    expect(bookIndexOf(g, null)).toBe(-1);
    expect(bookIndexOf(g, 'matthew-plain-plain')).toBe(bookIndexOf(g, 'matthew'));
  });

  it('a book with no chapters has no span, and no place', () => {
    expect(bookSpan(g, 999)).toBeNull();
    expect(bookPlace(g, -1)).toBeNull();
    expect(bookPlace(g, g.books.length)).toBeNull();
  });

  it('placeOfRef guards: no graph, no parse, a book the web does not hold', () => {
    const r = parseReference('John 3:16', { corpus: 'scriptures' });
    expect(placeOfRef(null, r)).toBeNull();
    expect(placeOfRef(g, null)).toBeNull();
    expect(placeOfRef(g, { kind: 'ref-bible', bookId: 'nope', chapter: 1, verseStart: 1 })).toBeNull();
  });

  it('a chapter range past the book end is nothing; with verses it spans them', () => {
    expect(place('Matthew 5-99')).toBeNull();
    const ci5 = chapterIndexOf(g, bookIndexOf(g, 'matthew'), 5);
    const ci7 = chapterIndexOf(g, bookIndexOf(g, 'matthew'), 7);
    const lo = chapterRange(g, ci5)[0] + 2;
    const hi = chapterRange(g, ci7)[0] + 8;
    expect(place('Matthew 5:3-7:9')).toMatchObject({ kind: 'range', lo, hi, label: 'Matthew 5:3-7:9' });
  });

  it('a named passage with verses labels them', () => {
    const ci5 = chapterIndexOf(g, bookIndexOf(g, 'matthew'), 5);
    const ci7 = chapterIndexOf(g, bookIndexOf(g, 'matthew'), 7);
    const lo = chapterRange(g, ci5)[0] + 2;
    const hi = chapterRange(g, ci7)[0] + 8;
    expect(placeOfRef(g, { kind: 'named-passage', bookId: 'matthew', chapter: 5, verseStart: 3, chapterEnd: 7, verseEnd: 9 }))
      .toMatchObject({ kind: 'range', lo, hi, label: 'Matthew 5:3-7:9' });
  });

  it('booksStarting guards: nothing typed, a name with a digit, no name table', () => {
    expect(booksStarting(g, null)).toEqual([]);
    expect(booksStarting(g, 'john3')).toEqual([]);
    const saved = window.VotSearchData;
    try {
      window.VotSearchData = {};
      expect(booksStarting(g, 'jo')).toEqual([]);
    } finally {
      window.VotSearchData = saved;
    }
  });

  it('goToRows guards: no query, no graph; a quiet chapter ties on verse order', () => {
    expect(goToRows(g, '')).toEqual([]);
    expect(goToRows(g, null)).toEqual([]);
    expect(goToRows(null, 'John 3:16')).toEqual([]);
    expect(labels(goToRows(g, 'Jude 1:1', { density: 'famous', limit: 5 })))
      .toEqual(['Jude 1:1', 'Jude 1:14', 'Jude 1:16', 'Jude 1:18', 'Jude 1 · whole chapter']);
  });

  it('startPlace guards: a verse with no number is the first, an empty start is nothing', () => {
    expect(startPlace(g, { verse: { bookId: 'john', chapter: 3 } })).toMatchObject({ kind: 'verse', label: 'John 3:1' });
    expect(startPlace(g, {})).toBeNull();
    expect(startPlace(g, { book: 'nope' })).toBeNull();
    expect(startPlace(g, { book: 'romans', chapter: 99 })).toMatchObject({ kind: 'book', label: 'Romans' });
  });

  it('a named passage is no web start', () => {
    expect(webStartOfRef('Sermon on the Mount')).toBeNull();
  });
});
