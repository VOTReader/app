/* focus-state: the one shape of "what is chosen, hovered and lit" (CONTRACTS.md §2). A writer that
   sets one field must never drop the others, and the lit set's key must always follow the set. */
import { describe, it, expect } from 'vitest';
import { focusState, withLit, litKeyOf, prophecyIndexOf, brightOf, restOf, BRIGHT_MOST } from './focus-state.js';

describe('focusState', () => {
  it('nothing chosen, hovered or lit is the default, with every field present', () => {
    expect(focusState()).toEqual({
      arc: -1, prophecy: false, underlay: false, range: null, shelf: null, hover: -1, hoverProphecy: -1,
      hoverUnderlay: false, scene: '', lit: null, bright: null, litKey: '',
    });
  });

  it('hoverProphecy: the prophecy pair under the pointer when no arc is (GL review finding 2), -1 for none', () => {
    expect(focusState({ hoverProphecy: 4 }).hoverProphecy).toBe(4);
    expect(focusState({ hoverProphecy: undefined }).hoverProphecy).toBe(-1);
    expect(withLit(focusState({ hoverProphecy: 4 }), [1]).hoverProphecy).toBe(4);
  });

  it("My Web names which list arc and hover index: the reader's links, or Timothy's notes (fix-review #4)", () => {
    expect(focusState({ arc: 4, underlay: true })).toMatchObject({ arc: 4, underlay: true, hoverUnderlay: false });
    expect(focusState({ arc: 4, underlay: /** @type {any} */ (1) }).underlay).toBe(true);
    expect(focusState({ hover: 2, hoverUnderlay: /** @type {any} */ (undefined) }).hoverUnderlay).toBe(false);
    // a copy keeps them; a new choice drops them
    expect(withLit(focusState({ arc: 4, underlay: true, hover: 1, hoverUnderlay: true }), [1])).toMatchObject({ underlay: true, hoverUnderlay: true });
    expect(focusState({ arc: 2 }).underlay).toBe(false);
  });

  it('a patch lands over the defaults and the missing fields stay whole', () => {
    const f = focusState({ arc: 7 });
    expect(f.arc).toBe(7);
    expect(f.range).toBeNull();
    expect(f.hover).toBe(-1);
    expect(focusState({ range: [3, 9] }).range).toEqual([3, 9]);
    expect(focusState({ arc: undefined }).arc).toBe(-1);
    // range2 is retired (w5): nothing wrote it since the bundle sheet's group choosing went
    expect(focusState()).not.toHaveProperty('range2');
  });

  it('copies a lit array into an Int32Array and always recomputes its key', () => {
    const f = focusState({ lit: [4, 2, 9], litKey: 'stale' });
    expect(f.lit).toBeInstanceOf(Int32Array);
    expect(Array.from(f.lit)).toEqual([4, 2, 9]);
    expect(f.litKey).toBe(litKeyOf([4, 2, 9]));
    expect(focusState({ lit: [], litKey: 'stale' })).toMatchObject({ lit: null, litKey: '' });
  });

  it('withLit is a copy: the old focus keeps its set, the chosen arc and hover carry over', () => {
    const before = focusState({ arc: 3, hover: 5 });
    const after = withLit(before, [10, 11]);
    expect(before.lit).toBeNull();
    expect(after).not.toBe(before);
    expect(after).toMatchObject({ arc: 3, hover: 5 });
    expect(Array.from(after.lit)).toEqual([10, 11]);
    expect(withLit(after, null)).toMatchObject({ arc: 3, lit: null, litKey: '' });
  });
});

/* 12-23: on a verse with 73 lines, 73 in full gold were a wall again. The strongest dozen stand
   bright, the others thin, and a row the reader has in view brightens its own line. */
describe('brightOf: the lines in full gold', () => {
  const N = 40;
  // 40 lines out of verse 0; line i has i votes, so the strongest are the last ones
  const g = { count: N, from: new Uint16Array(N), to: Uint16Array.from({ length: N }, (_, i) => i + 1), votes: Int16Array.from({ length: N }, (_, i) => i) };
  const ids = Int32Array.from({ length: N }, (_, i) => i);

  it('the strongest dozen of many, and all of a few', () => {
    expect([...brightOf(g, ids)]).toEqual(Array.from({ length: BRIGHT_MOST }, (_, k) => N - BRIGHT_MOST + k));
    expect(brightOf(g, ids.slice(0, BRIGHT_MOST + 4))).toBeNull();
    expect(brightOf(g, null)).toBeNull();
  });

  it('a row in view brightens its line; one of another verse does not', () => {
    const b = [...brightOf(g, ids, [2, 5, 99])];
    expect(b).toHaveLength(BRIGHT_MOST + 2);
    expect(b.slice(0, 2)).toEqual([2, 5]);
  });

  it('votes alike, the nearer verse first', () => {
    const even = Object.assign({}, g, { votes: new Int16Array(N).fill(7) });
    expect([...brightOf(even, ids)]).toEqual(Array.from({ length: BRIGHT_MOST }, (_, k) => k));
  });

  it('the key follows the bright set, so a scrolled list re-draws the web; a new lit set drops it', () => {
    const all = focusState({ lit: ids });
    const some = withLit(all, ids, Int32Array.from([1, 2]));
    const others = withLit(all, ids, Int32Array.from([1, 3]));
    expect(new Set([all.litKey, some.litKey, others.litKey]).size).toBe(3);
    expect(withLit(some, [4]).bright).toBeNull();
    expect(focusState({ bright: Int32Array.from([1]) }).bright, 'none lit, none bright').toBeNull();
  });
});

describe('restOf: how far the rest of the web steps back', () => {
  it('a line, then a verse, then the path: each further back', () => {
    const line = restOf(focusState({ arc: 1 })), verse = restOf(focusState({ scene: 'verse' })), path = restOf(focusState({ scene: 'path' }));
    expect(line).toBeGreaterThan(verse);
    expect(verse).toBeGreaterThan(path);
    expect(path).toBeGreaterThan(0);
    expect(restOf(null)).toBe(line);
  });
});

describe('litKeyOf', () => {
  it('is empty for no set, and the same for the same ids however they are held', () => {
    expect(litKeyOf(null)).toBe('');
    expect(litKeyOf([])).toBe('');
    expect(litKeyOf([1, 2, 3])).toBe(litKeyOf(Int32Array.from([1, 2, 3])));
  });

  it('changes when an id, the order or the length changes (the renderer re-uploads on a change only)', () => {
    const keys = new Set([[1, 2, 3], [1, 2, 4], [3, 2, 1], [1, 2], [1, 2, 3, 0], [256], [1]].map(litKeyOf));
    expect(keys.size).toBe(7);
  });
});

describe('the prophecy list', () => {
  const g = {
    count: 2, from: Uint16Array.from([1, 5]), to: Uint16Array.from([8, 9]),
    prophecy: [{ a: 2, b: 30 }, { a: 1, b: 8 }],
  };

  it('prophecyIndexOf finds a pair in either order, -1 otherwise', () => {
    expect(prophecyIndexOf(g, 2, 30)).toBe(0);
    expect(prophecyIndexOf(g, 30, 2)).toBe(0);
    expect(prophecyIndexOf(g, 8, 1)).toBe(1);
    expect(prophecyIndexOf(g, 1, 9)).toBe(-1);
    expect(prophecyIndexOf({ prophecy: [] }, 1, 2)).toBe(-1);
    expect(prophecyIndexOf(null, 1, 2)).toBe(-1);
  });

});
