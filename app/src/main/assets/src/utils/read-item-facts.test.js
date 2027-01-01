// @ts-nocheck — COL_BY_READ_KEY stubbed per test (a free global in the bundle)
/* read-item-facts — the facts Settings > Reading progress shows for one item (11-29). */
import { describe, it, expect, afterEach } from 'vitest';
import { readItemKey, timesRead, partRead } from './read-item-facts.js';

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
});

