import { describe, it, expect } from 'vitest';
import { pageSides, pageOrder, withPassage } from './page-order.js';

const v = (n) => ({ doc: { kind: 'verse', corpus: 'scriptures', n } });
const l = (n) => ({ doc: { kind: 'letter', corpus: 'volumes', n } });
const names = (list) => list.map((e) => (e.card ? 'card' : e.doc.n));
const shown = (r) => pageSides(r).map((s) => [s.side, ...names(s.entries.slice(0, s.shown))]);

describe('pageSides: All in two sides', () => {
  it('letters only their subject brings take no verse\'s place', () => {
    const e = (kind, n) => Array.from({ length: n }, () => ({ doc: { kind } }));
    const results = [...e('verse', 4), ...e('letter', 3), ...e('verse', 9)];
    expect(pageSides({ results, added: true }).map((s) => [s.side, s.shown])).toEqual([['scriptures', 4], ['volumes', 2]]);
    expect(pageSides({ results }).map((s) => [s.side, s.shown])).toEqual([['scriptures', 3], ['volumes', 2]]);
  });
  it('shows the five texts leading the whole search, grouped, the first one\'s side first', () => {
    const results = [l('L1'), v('V1'), l('L2'), v('V2'), l('L3'), v('V3')];
    expect(shown({ results })).toEqual([['volumes', 'L1', 'L2', 'L3'], ['scriptures', 'V1', 'V2']]);
    expect(shown({ results: [v('V1'), l('L1'), v('V2'), v('V3'), l('L2'), l('L3')] })).toEqual([['scriptures', 'V1', 'V2', 'V3'], ['volumes', 'L1', 'L2']]);
  });
  it('shows two of a side that has two, however low they stand, and never more than it has', () => {
    const verses = ['V1', 'V2', 'V3', 'V4', 'V5', 'V6'].map(v);
    expect(shown({ results: [...verses, l('L1'), l('L2'), l('L3')] })).toEqual([['scriptures', 'V1', 'V2', 'V3'], ['volumes', 'L1', 'L2']]);
    expect(shown({ results: [...verses, l('L1')] })).toEqual([['scriptures', 'V1', 'V2', 'V3', 'V4'], ['volumes', 'L1']]);
    expect(shown({ results: verses })).toEqual([['scriptures', 'V1', 'V2', 'V3', 'V4', 'V5']]);
    expect(shown({ results: [l('L1'), l('L2'), l('L3'), l('L4'), l('L5'), v('V1')] })).toEqual([['volumes', 'L1', 'L2', 'L3', 'L4'], ['scriptures', 'V1']]);
    expect(pageSides({ results: [] })).toEqual([]);
  });
  it('the side of the book or volume named beside the words comes first, with one text more (2026-12-25)', () => {
    const results = [l('L1'), v('V1'), v('V2'), v('V3'), l('L2')];
    expect(shown({ results, side: 'scriptures' })).toEqual([['scriptures', 'V1', 'V2', 'V3'], ['volumes', 'L1', 'L2']]);
    expect(shown({ results: [v('V1'), l('L1'), v('V2'), l('L2'), l('L3')], side: 'volumes' })).toEqual([['volumes', 'L1', 'L2', 'L3'], ['scriptures', 'V1', 'V2']]);
  });
  it('a story found whole is one more on the Bible\'s side, in its place', () => {
    const passage = { place: 0, doc: { kind: 'passage', corpus: 'scriptures', n: 'P' } };
    const results = [l('L1'), v('V1'), v('V2'), l('L2'), v('V3'), v('V4')];
    expect(shown({ results, passage })).toEqual([['volumes', 'L1', 'L2'], ['scriptures', 'P', 'V1', 'V2', 'V3']]);
    expect(names(withPassage([v('V1'), v('V2')], { ...passage, place: 1 }))).toEqual(['V1', 'P', 'V2']);
    expect(shown({ results: [l('L1')], passage })).toEqual([['volumes', 'L1'], ['scriptures', 'P']]);
  });
  it('a side alone is all of its texts, and the Volumes hold no story of the Bible\'s', () => {
    const passage = { place: 0, doc: { kind: 'passage', corpus: 'scriptures', n: 'P' } };
    expect(names(pageOrder({ results: [v('V1'), v('V2')], passage }, { corpus: 'scriptures' }))).toEqual(['P', 'V1', 'V2']);
    expect(names(pageOrder({ results: [l('L1')], passage }, { corpus: 'volumes' }))).toEqual(['L1']);
  });
  it('a Study Bible verse stands with the Bible under All', () => {
    const mt = { doc: { kind: 'verse', corpus: 'volumes', volumeId: 'matthew-study', n: 'M' } };
    expect(shown({ results: [mt, l('L1')] })).toEqual([['scriptures', 'M'], ['volumes', 'L1']]);
  });
});

describe('pageOrder: the whole page as one list', () => {
  it('a reference\'s card, the first screen, then the rest of each side', () => {
    const results = [v('V1'), v('V2'), v('V3'), v('V4'), l('L1'), l('L2'), l('L3')];
    expect(names(pageOrder({ parsed: { kind: 'named-passage' }, results }))).toEqual(['card', 'V1', 'V2', 'V3', 'L1', 'L2', 'V4', 'L3']);
    expect(names(pageOrder({ parsed: { kind: 'text' }, results: [] }))).toEqual([]);
  });
});
