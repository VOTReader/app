/* What the reader opened or marked comes a little sooner (seen.js). */
import { describe, it, expect } from 'vitest';
import { liftSeen, seenOf, seenTexts } from './seen.js';
import { COL_BY_KEY } from '../data/scripture-resolution.js';

const verse = (/** @type {number} */ v, bookId = 'john', ch = 3) => ({ kind: 'verse', bookId, chapterNum: ch, verseNum: v });
const letter = (/** @type {string} */ letterId, volumeId = '') => ({ kind: 'letter', letterId, volumeId });
const list = (/** @type {any[]} */ docs) => docs.map((doc) => ({ doc }));

describe('seenTexts and seenOf', () => {
  it('three books have an "introduction": only the one opened or marked is known, a visit from before its key named the book by its page', () => {
    const books = ['wtlb1', 'wtlb2', 'blessed'];
    const known = (/** @type {any} */ kept) => books.filter((b) => seenOf(seenTexts(kept), letter('introduction', b)));
    expect(known({ marks: ['wtlb:introduction:0'] })).toEqual(['wtlb1']);
    expect(known({ marks: ['wtlb:wtlb2-introduction:0:3-9'] })).toEqual(['wtlb2']);
    expect(known({ marks: ['wtlb:blessed-introduction:0'] })).toEqual(['blessed']);
    expect(known({ history: [{ key: 'lt:wtlb2-introduction', ts: 4, volumeScreen: 'wtlb-two' }] })).toEqual(['wtlb2']);
    for (const b of books) expect(known({ history: [{ key: 'lt:introduction', ts: 4, volumeScreen: COL_BY_KEY.get(b).indexScreen }] }), b).toEqual([b]);
    expect(known({ history: [{ key: 'lt:introduction', ts: 4 }] }), 'the oldest visits name no page').toEqual(['wtlb1']);
    expect(seenOf(seenTexts({ history: [{ key: 'lt:blessed-are-those-who-seek-me', ts: 4 }] }), letter('blessed-are-those-who-seek-me'))).toEqual({ n: 1, ts: 4 });
  });
  it('eight ids are a letter\'s and an entry\'s of the Words both ("devotion"): only the one opened or marked is known, a Holy Days copy with either', () => {
    const texts = [letter('devotion', 'flock'), { kind: 'wtlb', letterId: 'devotion', volumeId: 'wtlb1' }];
    const known = (/** @type {any} */ kept) => texts.filter((d) => seenOf(seenTexts(kept), d)).map((d) => d.volumeId);
    for (const volKey of ['flock', 'wtlb1']) expect(known({ history: [{ key: 'lt:devotion', ts: 4, volumeScreen: COL_BY_KEY.get(volKey).indexScreen }] })).toEqual([volKey]);
    expect(known({ marks: ['letter:devotion:2'] })).toEqual(['flock']);
    expect(known({ marks: ['wtlb:devotion:0'] })).toEqual(['wtlb1']);
    const copy = { kind: 'holy-day', letterId: 'the-salvation-day', volumeId: 'holydays' };
    expect(seenOf(seenTexts({ marks: ['wtlb:the-salvation-day:0'] }), copy)).toEqual({ n: 2 });
  });
  it('the history rows, newest first, and the places marked; a mark counts for more', () => {
    const seen = seenTexts({ history: [{ key: 'ch:john:3', ts: 9 }, { key: 'ch:john:3', ts: 2 }, { key: 'lt:v1-a', ts: 5 }, { key: 'ch:matthew-plain:5', ts: 1 }, { key: 'st:grace:grace-2', ts: 3 }, {}],
      marks: ['bible:john:3:16', 'letter:v2-b:4', 'study:matthew-6:9', 'bible:matthew-plain:7:7', 'wtlb:w1:0', 'wtlb:blessed-introduction:0', 'journal:x', ''] });
    expect(seenOf(seen, verse(1))).toEqual({ n: 1, ts: 9 });
    expect(seenOf(seen, verse(16))).toEqual({ n: 2 });
    expect(seenOf(seen, letter('v1-a'))).toEqual({ n: 1, ts: 5 });
    expect(seenOf(seen, letter('v2-b'))).toEqual({ n: 2 });
    expect(seenOf(seen, letter('w1', 'wtlb1'))).toEqual({ n: 2 });
    expect(seenOf(seen, letter('introduction', 'blessed')), 'a key that names its book too').toEqual({ n: 2 });
    expect(seenOf(seen, verse(3, 'matthew', 5))).toEqual({ n: 1, ts: 1 });
    expect(seenOf(seen, verse(9, 'matthew', 6))).toEqual({ n: 2 });
    expect(seenOf(seen, verse(7, 'matthew-plain', 7))).toEqual({ n: 2 });
    expect(seenOf(seen, { kind: 'bible-study', studyChapterId: 'grace-2' })).toEqual({ n: 1, ts: 3 });
    expect(seenOf(seen, letter('other'))).toBeNull();
  });
});

describe('liftSeen', () => {
  const twelve = list(Array.from({ length: 12 }, (_, i) => letter('l' + i)));
  const ids = (/** @type {any[]} */ r) => r.map((e) => e.doc.letterId);
  it('a text opened rises toward half its place, one marked toward a third; the first stays first and the rest keep their order', () => {
    const seen = seenTexts({ history: [{ key: 'lt:l7', ts: 1 }], marks: ['letter:l9:1'] });
    const out = ids(liftSeen(twelve, seen));
    expect(out[0]).toBe('l0');
    expect(out.indexOf('l9')).toBeLessThan(5);
    expect(out.indexOf('l7')).toBeLessThan(6);
    expect(out.filter((x) => x !== 'l7' && x !== 'l9')).toEqual(['l0', 'l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l8', 'l10', 'l11']);
  });
  it('a reader who has opened them all gets the list as it was, and no card says so', () => {
    /** @type {any[]} */ const told = [];
    const seen = seenTexts({ history: twelve.map((e) => ({ key: 'lt:' + e.doc.letterId })) });
    expect(ids(liftSeen(twelve, seen, (e) => told.push(e)))).toEqual(ids(twelve));
    expect(told).toEqual([]);
  });
  it('tells of each text known, for its card; nothing known, nothing touched', () => {
    /** @type {any[]} */ const told = [];
    liftSeen(twelve, seenTexts({ history: [{ key: 'lt:l3', ts: 7 }] }), (e, k) => told.push([e.doc.letterId, k.ts]));
    expect(told).toEqual([['l3', 7]]);
    expect(liftSeen(twelve, new Map())).toBe(twelve);
    expect(liftSeen(twelve, null)).toBe(twelve);
  });
});
