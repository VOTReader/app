// @ts-nocheck
/* plan-shelves — everything there is to read stands on a shelf, once, and what is picked makes a plan's parts. */
import { describe, it, expect } from 'vitest';
import { shelves, allWorks, workKey, setAll, toggleOne, stateOf, partsOf, nameOf, findWorks, pickedIn, unitOf } from './plan-shelves.js';
import { wholeItems } from './plan-builder.js';
import { READING_CHAIN } from './scripture-resolution.js';
import { planStudies } from './plan-catalog.js';
import { readingName, readingsLabel } from '../utils/plan-now.js';

const w = (key) => allWorks().find((x) => workKey(x) === key);

describe('the shelves', () => {
  it('hold the whole corpus: every book, collection and study, Answers and the Garden', () => {
    const keys = allWorks().map(workKey);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.filter((k) => k.startsWith('b:'))).toHaveLength(66);
    for (const v of READING_CHAIN) expect(keys).toContain('l:' + v);
    for (const s of planStudies()) expect(keys).toContain('s:' + s.id);
    expect(keys.slice(-2)).toEqual(['l:answers', 'g:garden']);
    for (const x of allWorks()) { expect(x.name, workKey(x)).toBeTruthy(); expect(wholeItems(x).length, x.name).toBeGreaterThan(0); for (const it of wholeItems(x)) expect(readingName(it).name, it.k).toBeTruthy(); }
  });
  it('call their pages by their own word', () => {
    expect(['b:john', 'b:psalms', 'l:one', 'l:wtlb1', 'l:answers', 'g:garden'].map((k) => unitOf(w(k)))).toEqual(['chapter', 'psalm', 'letter', 'entry', 'topic', 'page']);
    expect(readingsLabel(wholeItems(w('g:garden')).slice(11, 15))).toBe('The Garden, pages 12-15');
  });
});

describe('picking', () => {
  it('a set, a work, one page; whole again when the last page is put back', () => {
    const gospels = shelves()[0].sets.find((s) => s.name === 'The Gospels').works;
    let p = setAll([], gospels, true);
    expect(stateOf(p, gospels)).toBe(true);
    p = toggleOne(p, w('b:john'), 3);
    expect([stateOf(p, gospels), pickedIn(p, w('b:john'))]).toEqual(['some', 20]);
    p = toggleOne(p, w('b:john'), 3);
    expect(p.find((x) => x.id === 'john').some).toBe(null);
    expect(setAll(p, gospels, false)).toEqual([]);
  });
  it('the Bible and the Volumes are one part each, every other work its own; a set gives its name', () => {
    const all = shelves(), of = (...keys) => partsOf(setAll([], keys.map(w), true));
    expect(of('b:genesis', 'b:john', 'l:rebuke', 'l:wtlb1', 'g:garden').map((p) => [p.name, p.n])).toEqual([['Genesis and John', 3], ["The Lord's Rebuke", 1], ['Words To Live By: Part One', 1], ['A Return to The Garden', 4]]);
    expect(partsOf(setAll([], all[0].sets[0].works, true))[0].name).toBe('The Bible');
    expect(partsOf(setAll([], all[0].sets[3].works, true))[0].name).toBe('The Law');
    expect(partsOf(setAll([], all[1].works, true))[0].name).toBe('All seven Volumes');
    expect(nameOf(of('b:genesis', 'l:rebuke'))).toBe("Genesis and The Lord's Rebuke");
    expect(nameOf(partsOf(setAll([], allWorks(), true)))).toBe('Everything');
    expect(nameOf(of('b:genesis', 'l:rebuke', 'l:wtlb1'))).toBe('Genesis and 2 more');
  });
});

describe('Find', () => {
  it('finds a work, a letter by its title and a chapter as one says it', () => {
    expect(findWorks('rebuke').works.map((x) => x.id)).toContain('rebuke');
    expect(findWorks('john 3').pages[0]).toMatchObject({ id: 3, name: 'John 3' });
    expect(findWorks('psalm 23').pages[0]).toMatchObject({ name: 'Psalm 23' });
    expect(findWorks('john 30').pages.some((x) => x.w.id === 'john')).toBe(false);
    expect(findWorks('the wide path').pages[0].name).toBe('The Wide Path');
    expect(findWorks('x').pages).toEqual([]);
  });
});
