// @ts-nocheck — COL_BY_READ_KEY stubbed per test (a free global in the bundle)
/* read-item-facts — the facts Settings > Reading progress shows for one item (11-29). */
import { describe, it, expect, afterEach } from 'vitest';
import {
  readItemKey, timesRead, partRead, historyMatches, visitsByItem, itemFacts, itemStatus, timesWord, factDate, factTime,
} from './read-item-facts.js';

afterEach(() => { delete globalThis.COL_BY_READ_KEY; });

describe('timesRead', () => {
  it('reads counts, legacy true as one, and nothing as zero', () => {
    const r = { 'v1:mark:1': 13, 'v1:mark:2': true, 'v1:mark:3': 1 };
    expect(timesRead(r, 'v1:mark:1')).toBe(13);
    expect(timesRead(r, 'v1:mark:2')).toBe(1);
    expect(timesRead(r, 'v1:mark:3')).toBe(1);
    expect(timesRead(r, 'v1:mark:4')).toBe(0);
    expect(timesRead(null, 'v1:mark:1')).toBe(0);
  });
  it('builds the same key useMarkAsRead writes', () => {
    expect(readItemKey('volume-two', 'v2-5')).toBe('v1:volume-two:v2-5');
  });
});

describe('partRead', () => {
  it('weighs by words when the tracker kept them', () => {
    expect(partRead({ b: 10, c: [0, 1, 2], t: 5, w: 620, tw: 1000 })).toEqual({ pct: 62, words: 620, totalWords: 1000, at: 5 });
  });
  it('falls back to blocks, and says nothing for none or a finished read', () => {
    expect(partRead({ b: 4, c: [0], t: 1 })).toMatchObject({ pct: 25, words: null });
    expect(partRead({ b: 4, c: [], t: 1 })).toBeNull();
    expect(partRead({ b: 2, c: [0, 1], t: 1 })).toBeNull();
    expect(partRead(null)).toBeNull();
  });
});

describe('History matching', () => {
  it('matches chapters by book and number, studies by slug and part, letters by their collection screen', () => {
    globalThis.COL_BY_READ_KEY = new Map([['volume-two', { indexScreen: 'volume-two-index' }]]);
    expect(historyMatches({ type: 'chapter', bookId: 'mark', chapterNum: 3 }, 'mark', 3)).toBe(true);
    expect(historyMatches({ type: 'chapter', bookId: 'luke', chapterNum: 3 }, 'mark', 3)).toBe(false);
    expect(historyMatches({ type: 'study-chapter', studySlug: 'lamb', studyChapterId: 'c1' }, 'bible-study-lamb', 'c1')).toBe(true);
    expect(historyMatches({ type: 'letter', letterId: 'a', volumeScreen: 'volume-two-index' }, 'volume-two', 'a')).toBe(true);
    // a legacy letter row names no collection, and letter ids repeat across collections
    expect(historyMatches({ type: 'letter', letterId: 'a' }, 'volume-two', 'a')).toBe(false);
    expect(historyMatches({ type: 'letter', letterId: 'a', volumeScreen: 'other' }, 'volume-two', 'a')).toBe(false);
  });
  it('groups a book\'s visits by item, newest first, counting each day\'s visits', () => {
    const h = [
      { type: 'chapter', bookId: 'mark', chapterNum: 1, ts: 100, visits: 3 },
      { type: 'chapter', bookId: 'mark', chapterNum: 1, ts: 300 },
      { type: 'chapter', bookId: 'mark', chapterNum: 2, ts: 200 },
      { type: 'chapter', bookId: 'luke', chapterNum: 1, ts: 400 },
      null,
    ];
    const m = visitsByItem(h, 'mark', [1, 2, 3]);
    expect(m.get('1')).toEqual([{ ts: 300, visits: 1 }, { ts: 100, visits: 3 }]);
    expect(m.get('2')).toEqual([{ ts: 200, visits: 1 }]);
    expect(m.has('3')).toBe(false);
    const f = itemFacts({ count: 2, frontier: null, days: m.get('1') });
    expect(f).toMatchObject({ visits: 4, lastAt: 300, firstAt: 100 });
  });
});

describe('words', () => {
  it('says the status a row shows', () => {
    expect(itemStatus({ count: 13, part: null })).toBe('Read 13 times');
    expect(itemStatus({ count: 1, part: { pct: 40 } })).toBe('Read once · 40% into another read');
    expect(itemStatus({ count: 0, part: { pct: 62 } })).toBe('62% read');
    expect(itemStatus({ count: 0, part: null })).toBe('Not read yet');
    expect(timesWord(2)).toBe('twice');
    expect(timesWord(1200)).toBe('1,200 times');
  });
  it('dates this year without the year, and earlier years with it', () => {
    const now = new Date(2026, 10, 29).getTime();
    expect(factDate(new Date(2026, 10, 26).getTime(), now)).toBe('Nov 26');
    expect(factDate(new Date(2025, 0, 2).getTime(), now)).toBe('Jan 2, 2025');
  });
});

describe('the edges: junk records say the least they can', () => {
  it('timesRead floors a count and reads a junk or negative mark as one read', () => {
    const r = { a: 2.9, b: 'many', c: -3, d: 0.5, e: '4' };
    expect(timesRead(r, 'a')).toBe(2);
    expect(timesRead(r, 'b')).toBe(1);
    expect(timesRead(r, 'c')).toBe(1);
    expect(timesRead(r, 'd')).toBe(1);
    expect(timesRead(r, 'e')).toBe(4);
    expect(timesRead(undefined, 'a')).toBe(0);
  });

  it('partRead with no usable time stamps the frontier at 0', () => {
    expect(partRead({ b: 4, c: [0] })).toMatchObject({ pct: 25, at: 0 });
    expect(partRead({ b: 4, c: [0], t: 'soon' })).toMatchObject({ at: 0 });
  });

  it('historyMatches refuses junk rows, unknown types, and studies under a plain book', () => {
    expect(historyMatches(null, 'mark', 1)).toBe(false);
    expect(historyMatches('mark 1', 'mark', 1)).toBe(false);
    expect(historyMatches({ type: 'song', songId: 's1' }, 'mark', 's1')).toBe(false);
    expect(historyMatches({ type: 'study-chapter', studySlug: 'lamb', studyChapterId: 'c1' }, 'mark', 'c1')).toBe(false);
    // the study id stands in when the row kept no slug
    expect(historyMatches({ type: 'study-chapter', studyId: 'lamb', studyChapterId: 'c1' }, 'bible-study-lamb', 'c1')).toBe(true);
    // no collection map on this page: a letter row matches nothing
    expect(historyMatches({ type: 'letter', letterId: 'a', volumeScreen: 'volume-two-index' }, 'volume-two', 'a')).toBe(false);
  });

  it('visitsByItem groups letters and study parts, and skips rows it cannot place', () => {
    globalThis.COL_BY_READ_KEY = new Map([['volume-two', { indexScreen: 'volume-two-index' }]]);
    const h = [
      { type: 'letter', letterId: 'a', volumeScreen: 'volume-two-index', ts: 100, visits: 2 },
      { type: 'letter', letterId: 'b', volumeScreen: 'volume-two-index', ts: 'junk', visits: 'many' },
      { type: 'study-chapter', studySlug: 'lamb', studyChapterId: 'c1', ts: 200 },
      { type: 'song', songId: 's1', ts: 300 },
      { type: 'chapter', chapterNum: 9, ts: 400 },
    ];
    const m = visitsByItem(h, 'volume-two', ['a', 'b']);
    expect(m.get('a')).toEqual([{ ts: 100, visits: 2 }]);
    expect(m.get('b')).toEqual([{ ts: 0, visits: 1 }]);
    expect(m.size).toBe(2);
    const s = visitsByItem(h, 'bible-study-lamb', ['c1']);
    expect(s.get('c1')).toEqual([{ ts: 200, visits: 1 }]);
    expect(visitsByItem(null, 'mark', [1]).size).toBe(0);
    expect(visitsByItem([], 'mark', [1]).size).toBe(0);
  });

  it('itemFacts with no days (or junk days) has no visits and no dates', () => {
    expect(itemFacts({ count: 0, frontier: null, days: [] }))
      .toMatchObject({ visits: 0, lastAt: 0, firstAt: 0, part: null });
    expect(itemFacts({ count: 1, frontier: null, days: undefined }))
      .toMatchObject({ days: [], visits: 0, lastAt: 0, firstAt: 0 });
  });

  it('factDate without a now uses this year, and factTime says the hour', () => {
    const thisYear = new Date().getFullYear();
    expect(factDate(new Date(thisYear, 0, 2).getTime())).toBe('Jan 2');
    expect(factTime(new Date(2026, 10, 26, 15, 14).getTime())).toBe('3:14 PM');
  });
});
