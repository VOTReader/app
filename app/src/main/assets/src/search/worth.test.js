/* The verses that matter most come first (worth.js, 2026-12-23): for a word or a topic, among the verses alone. */
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import SHIPPED from '../../search-worth.json';
import './search-tables.fixture.js';
import { byWorth, keepTopic, setWorth, topicKey, topicVerses } from './worth.js';

const T = { worth: { genesis: ['0a'], matthew: ['z0'], psalms: ['55'] }, topics: { worry: '1.1.1 2.1.2', 'end tim': '0.1.2' } };
/** The run's state as the stages hand it on: five texts found by the words, a letter among the verses. */
const run = (/** @type {any} */ over = {}) => {
  const verse = (bookId, chapterNum, verseNum) => ({ kind: 'verse', bookId, chapterNum, verseNum });
  /** @type {Record<string, any>} */ const docs = { g1: verse('genesis', 1, 1), g2: verse('genesis', 1, 2), p1: verse('psalms', 1, 1), l: { kind: 'letter', title: 'A Letter' }, x: { kind: 'letter', title: 'Another' } };
  const stored = { m1: verse('matthew-plain', 1, 1), p2: verse('psalms', 1, 2) };
  return {
    p: { phrase: null, must: [], mustNot: [] }, keyword: true, options: {}, wanted: 'light',
    scoreMap: { l: 20, g1: 10, g2: 9, p1: 8, x: 1 }, docLookup: { ...docs }, rankedIds: ['l', 'g1', 'g2', 'p1', 'x'], matchedTerms: {}, units: [{ term: 'light', literal: true }], runAt: {}, typedTokens: ['light'], heldWhole: [],
    eng: { isStopTerm: (w) => w === 'the', index: () => ({ getStoredFields: (id) => stored[id] }), verseIds: () => new Map([['matthew:1:1', 'm1'], ['psalms:1:2', 'p2']]) },
    ...over,
  };
};
const order = (c) => c.rankedIds.slice().sort((a, b) => c.scoreMap[b] - c.scoreMap[a]);
beforeAll(() => setWorth(T));
afterEach(() => setWorth(T));
afterAll(() => setWorth(null));

describe('byWorth', () => {
  it('a word\'s verses change places among themselves; the letters keep theirs', () => {
    const c = run();
    byWorth(c);
    expect(order(c)).toEqual(['l', 'g2', 'p1', 'g1', 'x']);
    expect([c.scoreMap.g2, c.scoreMap.p1, c.scoreMap.g1]).toEqual([10, 9, 8]);
  });
  it('two words that are no topic: only the verses holding them in a row trade places', () => {
    const two = { wanted: 'first light', units: [{ term: 'first', literal: true }, { term: 'light', literal: true }, { term: 'lights', literal: false }], typedTokens: ['first', 'light'] };
    const none = run(two);
    byWorth(none);
    expect(order(none)).toEqual(['l', 'g1', 'g2', 'p1', 'x']);
    const c = run({ ...two, runAt: { g1: 0, p1: 0 }, heldWhole: ['g1', 'p1'] });
    byWorth(c);
    expect(order(c)).toEqual(['l', 'p1', 'g2', 'g1', 'x']);
  });
  it('a topic\'s verses lead, the ones that do not say its word too', () => {
    const c = run({ wanted: 'worries' });
    byWorth(c);
    expect(order(c).slice(0, 3)).toEqual(['l', 'm1', 'p2']);
    expect(c.docLookup.m1).toMatchObject({ id: 'm1', bookId: 'matthew-plain' });
    expect(c.matchedTerms.m1).toEqual([]);
    expect(Math.max(...Object.values(c.scoreMap))).toBe(20);
  });
  it('a quote, a longer search, +/- words and no table are left alone', () => {
    for (const over of [{ p: { phrase: 'be still', must: [], mustNot: [] } }, { keyword: false }, { p: { phrase: null, must: ['light'], mustNot: [] } }, { p: { phrase: null, must: [], mustNot: ['dark'] } }]) {
      const c = run({ wanted: 'worries', ...over });
      byWorth(c);
      expect(c.scoreMap).toEqual({ l: 20, g1: 10, g2: 9, p1: 8, x: 1 });
    }
    setWorth({});
    const c = run({ wanted: 'worries' });
    byWorth(c);
    expect(c.scoreMap.g1).toBe(10);
  });
  it('three words or more that a text holds in a row are a line of it, whatever topic they name', () => {
    const line = { wanted: 'worries', typedTokens: ['of', 'the', 'worries'], heldWhole: ['g2'], runAt: { g2: 0 } };
    const c = run(line);
    byWorth(c);
    expect(c.scoreMap.g1).toBe(10);
    const asked = run({ ...line, options: { _topic: true } });
    byWorth(asked);
    expect(order(asked)[1]).toBe('m1');
  });
  it('a word no text holds: the topic\'s verses in their order, and an everyday word its own', () => {
    const c = run({ wanted: 'something else', options: { _topic: true, _typed: 'worry' }, scoreMap: {}, docLookup: {}, rankedIds: [] });
    byWorth(c);
    expect(order(c)).toEqual(['m1', 'p2']);
  });
  it('and keeps that order when the meaning has added its own', () => {
    const verse = (bookId, chapterNum, verseNum) => ({ doc: { kind: 'verse', bookId, chapterNum, verseNum } });
    const c = run({ wanted: 'worry' });
    byWorth(c);
    c.idOf = new Map();
    const letter = { doc: { kind: 'letter', title: 'A Letter' } };
    c.out = [verse('genesis', 1, 2), letter, verse('psalms', 1, 2), verse('matthew-plain', 1, 1)];
    keepTopic(c);
    expect(c.out.map((e) => e.doc.bookId || 'letter')).toEqual(['matthew-plain', 'letter', 'psalms', 'genesis']);
  });
  it('a topic taken out of its question is a topic however long', () => {
    const c = run({ keyword: false, options: { _topic: true }, wanted: 'worry' });
    byWorth(c);
    expect(order(c)[1]).toBe('m1');
  });
});

describe('the shipped table', () => {
  it('a topic by any form of its words, the small ones aside', () => {
    expect(topicKey('The End Times')).toBe(topicKey('end of time'));
    expect(topicKey('forgiveness')).toBe(topicKey('Forgive'));
    expect(topicKey('constructor')).toBe('constructor');
    setWorth(SHIPPED);
    expect(topicVerses('constructor')).toEqual([]);
    expect(topicVerses('Tithing').slice(0, 2)).toContain('malachi:3:8');
    expect(topicVerses('worrying')).toContain('philippians:4:6');
  });
  it('counts the Bible\'s 31,102 verses, and every topic names verses in it', () => {
    const n = Object.values(SHIPPED.worth).flat().reduce((a, c) => a + c.length, 0);
    expect(n).toBe(31102);
    const books = Object.values(SHIPPED.worth);
    for (const [k, list] of Object.entries(SHIPPED.topics)) for (const r of list.split(' ')) {
      const [b, c, v] = r.split('.');
      const ch = books[parseInt(b, 36)][Number(c) - 1];
      if (!ch || Number(v) > ch.length) throw new Error(k + ' ' + r);
    }
  });
});
