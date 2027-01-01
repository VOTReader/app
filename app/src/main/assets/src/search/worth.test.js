/* The verses that matter most come first (worth.js, 2026-12-23): for a word or a topic, among the verses alone. */
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import SHIPPED from '../../search-worth.json';
import './search-tables.fixture.js';
import { byWorth, isTopicWord, keepTopic, setWorth, standing, subjectOf, topicKey, topicVerses, topicWords, worthOf } from './worth.js';

const T = { worth: { genesis: ['0a'], matthew: ['z0'], psalms: ['55'] }, topics: { worry: '1.1.1 2.1.2', 'end time': '0.1.2' } };
/** The run's state as the stages hand it on: five texts found by the words, a letter among the verses. */
const run = (/** @type {any} */ over = {}) => {
  const verse = (bookId, chapterNum, verseNum) => ({ kind: 'verse', bookId, chapterNum, verseNum });
  /** @type {Record<string, any>} */ const docs = { g1: verse('genesis', 1, 1), g2: verse('genesis', 1, 2), p1: verse('psalms', 1, 1), l: { kind: 'letter', title: 'A Letter' }, x: { kind: 'letter', title: 'Another' } };
  const stored = { m1: verse('matthew-plain', 1, 1), p2: verse('psalms', 1, 2) };
  return {
    p: { phrase: null, must: [], mustNot: [] }, keyword: true, options: {}, wanted: 'light',
    scoreMap: { l: 20, g1: 10, g2: 9, p1: 8, x: 1 }, docLookup: { ...docs }, rankedIds: ['l', 'g1', 'g2', 'p1', 'x'], matchedTerms: {}, units: [{ term: 'light', literal: true }], runAt: {}, typedTokens: ['light'], heldWhole: [], runInKjv: new Set(),
    eng: { termExists: (/** @type {string} */ w) => w !== 'coffee', otherForm: () => '', docTokens: () => [], tokenPlace: (/** @type {string} */ t, /** @type {number} */ at) => { const w = [...t.matchAll(/[a-z]+/gi)][at]; return w ? w.index : -1; }, isStopTerm: (w) => w === 'the', index: () => ({ getStoredFields: (id) => stored[id] }), verseIds: () => new Map([['matthew:1:1', 'm1'], ['psalms:1:2', 'p2']]) },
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
  it('a topic\'s verse that says the word in another form carries it, for its card to mark', () => {
    const c = run({ wanted: 'worry' });
    c.eng.index = () => ({ getStoredFields: () => ({ kind: 'verse', bookId: 'psalms', chapterNum: 1, verseNum: 2, text: 'Which of you by worrying can add one cubit?' }) });
    byWorth(c);
    expect(c.matchedTerms.p2).toEqual(['worrying']);
  });
  it('a topic\'s verse the words found faintly stands no lower than one they did not find', () => {
    const faint = { scoreMap: { l: 20, g1: 10, g2: 9, p2: 0.01 }, rankedIds: ['l', 'g1', 'g2', 'p2'] };
    const c = run({ wanted: 'worries', ...faint });
    c.docLookup.p2 = { kind: 'verse', bookId: 'psalms', chapterNum: 1, verseNum: 2 };
    byWorth(c);
    expect(order(c).slice(0, 3)).toEqual(['l', 'm1', 'p2']);
  });
  /* "lord's supper": 1 Corinthians 11:20 alone says it, and the voters named the verses round it. */
  it('a phrase one verse or two say in a row is theirs before the topic\'s; said by more, the topic\'s verses keep their lead', () => {
    const ends = { wanted: 'end times', units: [{ term: 'end', origin: 0, literal: true }, { term: 'times', origin: 1, literal: true }], typedTokens: ['end', 'times'], termMask: { g1: 3, p1: 3, g2: 1 } };
    const scores = () => ({ scoreMap: { l: 40, p1: 30, g1: 10, g2: 1, x: 0.5 } });
    const one = run({ ...ends, ...scores(), runAt: { p1: 0 }, heldWhole: ['p1'] });
    byWorth(one);
    expect(order(one).slice(0, 3)).toEqual(['l', 'p1', 'g2']);
    const none = run({ ...ends, ...scores() });
    byWorth(none);
    expect(order(none).slice(0, 2)).toEqual(['l', 'g2']);
    const more = run({ ...ends, ...scores(), runAt: { p1: 0, g1: 0, m1: 0 }, heldWhole: ['p1', 'g1', 'm1'] });
    more.rankedIds.push('m1');
    more.scoreMap.m1 = 0.5;
    more.docLookup.m1 = { kind: 'verse', bookId: 'matthew', chapterNum: 1, verseNum: 1 };
    byWorth(more);
    expect(order(more).slice(0, 2)).toEqual(['l', 'g2']);
  });
  it('a word with one that says who, or "not" ("love me", "crucify him"): a verse people mark that says both comes up; with "the", or "ye" after it, it is the word alone', () => {
    const two = (/** @type {string} */ small) => {
      const c = run({ wanted: 'worry ' + small, units: [{ term: 'worry', literal: true }, { term: small, literal: true }], typedTokens: ['worry', small], runAt: { g1: 0, p1: 0 }, heldWhole: ['g1', 'p1'] });
      c.eng.isStopTerm = (w) => w === small;
      byWorth(c);
      return order(c).filter((id) => c.docLookup[id].kind === 'verse');
    };
    expect(two('him').slice(0, 3)).toEqual(['m1', 'p1', 'p2']);
    expect(two('the').slice(0, 2)).toEqual(['m1', 'p2']);
    expect(two('ye').slice(0, 2)).toEqual(['g2', 'p1']);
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
  it('a line two verses or more say ("it is finished", "do not be afraid") is the best known of them, the others left where they stand', () => {
    const verse = (chapterNum, verseNum, bookId = 'genesis') => ({ kind: 'verse', bookId, chapterNum, verseNum });
    const line = (/** @type {string[]} */ heldWhole) => run({ heldWhole, wanted: 'do not fear', typedTokens: ['do', 'not', 'fear'], keyword: true, docLookup: { a: verse(1, 1), b: verse(1, 3), c: verse(1, 2), d: verse(1, 4), e: verse(1, 1, 'psalms') }, scoreMap: { e: 9, a: 5, b: 4, c: 3, d: 2 }, rankedIds: ['e', 'a', 'b', 'c', 'd'] });
    const c = line(['a', 'b', 'c']);
    byWorth(c);
    expect(order(c).slice(0, 2)).toEqual(['e', 'c']);
    const two = line(['a', 'c']);
    byWorth(two);
    expect(order(two)).toEqual(['e', 'c', 'b', 'a', 'd']);
    // (Matthew stands in the index twice, his Bible's and the Study Bible's: one verse)
    const twice = line(['c', 'd']);
    Object.assign(twice.docLookup, { c: verse(1, 2, 'matthew'), d: verse(1, 2, 'matthew-plain') });
    byWorth(twice);
    expect(order(twice)).toEqual(['e', 'a', 'b', 'c', 'd']);
  });
  it('one that begins with the line before a better known one that has it further on; one that says it in a wording not shown after', () => {
    const verse = (chapterNum, verseNum, bookId = 'psalms') => ({ kind: 'verse', bookId, chapterNum, verseNum, text: 'you shall not covet your neighbors house or wife or ox' });
    const line = (/** @type {any} */ over) => { const c = run({ heldWhole: ['a', 'b', 'c', 'd'], wanted: 'you shall not covet', typedTokens: ['you', 'shall', 'not', 'covet'], docLookup: { a: verse(1, 2, 'genesis'), b: verse(1, 1), c: verse(1, 2), d: verse(1, 1, 'genesis') }, scoreMap: { a: 9, b: 8, c: 7, d: 6 }, rankedIds: ['a', 'b', 'c', 'd'], ...over }); byWorth(c); return order(c); };
    const T1 = { worth: { genesis: ['0a'], psalms: ['88'] }, topics: {} };
    setWorth(T1);
    const at = { a: 9, b: 9, c: 9, d: 9 };
    expect(line({ runAt: at })).toEqual(['a', 'b', 'c', 'd']);
    expect(line({ runAt: { ...at, c: 1 } })[0]).toBe('c');
    expect(line({ runAt: at, runInKjv: new Set(['a']) })).toEqual(['b', 'c', 'a', 'd']);
    // (two that say it only there go by how much they are read, however long they are as he has them)
    const long = { a: { ...verse(1, 2, 'genesis'), text: 'one '.repeat(900) }, b: verse(1, 1), c: verse(1, 2), d: verse(1, 1, 'genesis') };
    expect(line({ docLookup: long, runAt: at, runInKjv: new Set(['a', 'b', 'c', 'd']) })[0]).toBe('a');
    // (a psalm begins after the title some Bibles print in its first verse)
    const psalm = { a: verse(1, 2, 'genesis'), b: { ...verse(1, 1), text: 'For the choirmaster. A Psalm of David. You shall not covet, nor steal.' }, c: verse(1, 2), d: verse(1, 1, 'genesis') };
    expect(line({ docLookup: psalm, runAt: { ...at, b: 7 } })[0]).toBe('b');
  });
  it('one that says it by itself before a better known one whose sentence goes on ("Woman, why are you weeping?")', () => {
    const verse = (bookId, verseNum, text) => ({ kind: 'verse', bookId, chapterNum: 1, verseNum, text });
    setWorth({ worth: { genesis: ['0a'], psalms: ['88'] }, topics: {} });
    const c = run({ heldWhole: ['a', 'b', 'c'], wanted: 'why are you weeping', typedTokens: ['why', 'are', 'you', 'weeping'], scoreMap: { a: 9, b: 8, c: 7 }, rankedIds: ['a', 'b', 'c'], runAt: { a: 3, b: 4, c: 2 },
      docLookup: { a: verse('genesis', 2, 'Then he said, Why are you weeping and breaking my heart?'), b: verse('psalms', 1, 'Then they said, Woman, why are you weeping?'), c: verse('psalms', 2, 'Tell me why are you weeping here?') } });
    byWorth(c);
    expect(order(c)).toEqual(['b', 'a', 'c']);
  });
  it('by itself: a mark before it, and its sentence ends with it, or pauses', () => {
    const line = [['“Woman, ', 'why are you weeping?” '], ['', 'Come and see.'], ['be troubled; ', 'do not be afraid; '], ['“', 'Why are you weeping and '], ['', 'Trust in the LORD, '], ['Tell me ', 'why are you weeping?']];
    expect(line.map(([before, said]) => standing(before, said))).toEqual([2, 2, 1.4, 1, 1.4, 1]);
  });
  it('of two that say it only in the King James\u2019s words, the one that is it there ("Thou shalt not kill." for "You shall not murder.")', () => {
    const verse = (verseNum, text) => ({ kind: 'verse', bookId: 'psalms', chapterNum: 1, verseNum, text });
    setWorth({ worth: { psalms: ['a5a'] }, topics: {} });
    const kjv = { a: 'for this you shall not commit adultery you shall not kill you shall not steal', b: 'you shall not kill', c: 'you have heard it said you shall not kill' }, own = { a: 'one two', b: 'you shall not murder', c: 'three' };
    const toks = Object.fromEntries(Object.entries(kjv).map(([k, t]) => [k, [...own[k].split(' '), '|', ...t.split(' ')]]));
    const at = { a: 2 + 1 + 7, b: 4 + 1, c: 1 + 1 + 5 }, base = run();
    const c = run({ heldWhole: ['a', 'b', 'c'], wanted: 'you shall not kill', typedTokens: ['you', 'shall', 'not', 'kill'], scoreMap: { a: 9, b: 8, c: 7 }, rankedIds: ['a', 'b', 'c'], runAt: at, runInKjv: new Set(['a', 'b', 'c']),
      docLookup: { a: verse(1, own.a), b: verse(2, own.b), c: verse(3, own.c) }, eng: { ...base.eng, docTokens: (/** @type {string} */ id) => toks[id] } });
    byWorth(c);
    expect(order(c)).toEqual(['b', 'c', 'a']);
  });
  it('a longer line as well ("honour thy father and thy mother"); a verse that is the line before one that has it in it ("Thou shalt not kill.")', () => {
    const verse = (chapterNum, verseNum, text = 'honor your father and mother and live long') => ({ kind: 'verse', bookId: 'genesis', chapterNum, verseNum, text });
    const line = (/** @type {any} */ docLookup) => { const c = run({ heldWhole: Object.keys(docLookup), wanted: 'honor your father and mother', typedTokens: ['honor', 'your', 'father', 'and', 'mother'], keyword: false, docLookup, scoreMap: { a: 9, b: 9, c: 7, d: 6 }, rankedIds: ['a', 'b', 'c', 'd'] }); byWorth(c); return order(c); };
    expect(line({ a: verse(1, 1), b: verse(1, 3), c: verse(1, 2), d: verse(1, 4) })).toEqual(['c', 'a', 'b', 'd']);
    // (verse 2 is read a good deal more than 4, and says it among hundreds of words)
    expect(line({ a: verse(1, 1), b: verse(1, 3), c: verse(1, 2, 'one '.repeat(900) + 'honor your father and mother'), d: verse(1, 4, 'Honor your father and mother.') })[0]).toBe('d');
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
    // a verse there for the topic alone is told so, for its card
    expect(c.out.map((e) => !!e.byTopic)).toEqual([true, false, true, false]);
  });
  it('a topic no text says has its verses before the letters that say the rest of the question ("can i drink coffee")', () => {
    const c = run({ wanted: 'can i drink worry', options: { _topic: true, _typed: 'worry' } });
    const letter = { doc: { kind: 'letter', title: 'A Letter' }, terms: ['drink'] }, verse = { doc: { kind: 'verse', bookId: 'matthew-plain', chapterNum: 1, verseNum: 1 } };
    const first = (/** @type {any} */ x) => { c.idOf = new Map(); c.out = [letter, { ...verse }]; byWorth(c); keepTopic(Object.assign(c, x)); return c.out[0].doc.kind; };
    expect(first({})).toBe('letter');
    expect(first({ eng: { ...c.eng, termExists: () => false } })).toBe('verse');
    // a word the letters say in another form ("cremation") or in their own way ("the pope") keeps them first
    expect(first({ eng: { ...c.eng, termExists: () => false, otherForm: () => 'cremate' } })).toBe('letter');
    expect(first({ eng: { ...c.eng, termExists: () => false }, options: { _topic: true, _typed: 'worry', _said: true } })).toBe('letter');
  });
  it('a topic taken out of its question is a topic however long', () => {
    const c = run({ keyword: false, options: { _topic: true }, wanted: 'worry' });
    byWorth(c);
    expect(order(c)[1]).toBe('m1');
  });
});

describe('a topic\'s name as a word', () => {
  it('one no text holds is a word all the same, in any form; what a verse is worth is 0 with no table', () => {
    setWorth({ ...T, words: 'insecurity adhd' });
    expect(topicWords()).toEqual(['insecurity', 'adhd']);
    expect([isTopicWord('ADHD'), isTopicWord('insecurities'), isTopicWord('light')]).toEqual([true, true, false]);
    expect([worthOf('matthew', 1, 1) > 0, worthOf('matthew', 1, 9), worthOf('nahum', 1, 1)]).toEqual([true, 0, 0]);
    // Matthew's chapters are "matthew-plain" in the search's texts, whose lines were taken for verses nobody reads (2026-12-31)
    expect(worthOf('matthew-plain', 1, 1)).toBe(worthOf('matthew', 1, 1));
    setWorth(null);
    expect([isTopicWord('adhd'), topicWords(), worthOf('matthew', 1, 1)]).toEqual([false, [], 0]);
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
  it('two words a letter apart, and two things by one word, have each their own ("care" opened with the verses for "car")', () => {
    setWorth(SHIPPED);
    expect(topicVerses('care')[0]).toBe('1peter:5:7');
    expect(topicVerses('cars')).not.toContain('1peter:5:7');
    expect(topicVerses('rape').slice(0, 3)).toContain('deuteronomy:22:25');
    expect(topicVerses('smoking')[0]).toBe('1corinthians:6:19');
    expect((subjectOf('rap') || { name: '' }).name).toBe('music');
    expect((subjectOf('coping') || { name: '' }).name).toBe('being overwhelmed');
    expect(topicVerses('my job')).toContain('colossians:3:23');
  });
  it('what one is or has is the thing itself ("being lonely" had no letter of loneliness)', () => {
    setWorth(SHIPPED);
    for (const [q, name] of [['being lonely', 'lonely'], ['getting married', 'marriage'], ['having an affair', 'adultery'], ['feeling guilty', 'guilt']]) expect([q, subjectOf(q)]).toEqual([q, subjectOf(name)]);
    expect(subjectOf('being')).toBeUndefined();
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
