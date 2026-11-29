// @ts-nocheck — COL_BY_READ_KEY stubbed per test (a free global in the bundle)
/* read-item-facts — the facts Settings > Reading progress shows for one item (11-29). */
import { describe, it, expect, afterEach } from 'vitest';
import {
  readItemKey, timesRead, partRead, historyMatches, visitsByItem, itemFacts, itemStatus, timesWord, factDate,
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
