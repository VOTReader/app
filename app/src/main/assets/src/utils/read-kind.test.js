import { describe, it, expect, afterEach } from 'vitest';
import { readKind, countedReads } from './read-kind.js';

const G = /** @type {any} */ (globalThis);

describe('read kind (POL5: the mock words "1 letter read" only where true)', () => {
  afterEach(() => { delete G.COL_BY_READ_KEY; });

  it('counts the marks Settings counts: no Answers topics, no Hidden Manna (C3), no letter that left its Volume', () => {
    const marks = { 'v1:john:3': 1, 'v1:volume-one:chosen-by-god': { count: 2 }, 'v1:matthew:5': 1, 'v1:bible-study-purity:purity-ch1': 1, 'v1:answers:the-sabbath': 1, 'v1:hidden-manna:12': 1, 'v1:volume-seven:my-anger-runs-deep': 1 };
    expect(Object.keys(countedReads(marks))).toEqual(['v1:john:3', 'v1:volume-one:chosen-by-god', 'v1:matthew:5', 'v1:bible-study-purity:purity-ch1']);
    expect(countedReads(marks)['v1:volume-one:chosen-by-god']).toEqual({ count: 2 });
    expect(countedReads(null)).toEqual({});
    G.COL_BY_READ_KEY = new Map([['volume-one', {}], ['hidden-manna', {}]]);
    expect(readKind(countedReads({ 'v1:john:3': 1, 'v1:hidden-manna:12': 1 }))).toBe('chapter');
  });
});
