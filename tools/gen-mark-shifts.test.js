/* gen-mark-shifts (n4-02): the paragraph moves past corpus edits made, which the
   app's corpus mark remap may move readers' marks along. The history walk needs
   git (not run here); the rules it applies per entry are pinned. */
import { describe, it, expect } from 'vitest';
import { movesOf, kindOf, render, mergeShifts, keyedListsOf } from './gen-mark-shifts.mjs';

describe('gen-mark-shifts', () => {
  it('a block inserted above: each unchanged block below it moved down one', () => {
    expect(movesOf(['a', 'b', 'c'], ['a', 'X', 'b', 'c'])).toEqual([[1, 2], [2, 3]]);
  });

  it('a block removed: the ones below moved up; a block that stayed is no move', () => {
    expect(movesOf(['a', 'b', 'c', 'd'], ['a', 'c', 'd'])).toEqual([[2, 1], [3, 2]]);
  });

  it('a block found twice in either version says nothing (a repeated divider)', () => {
    expect(movesOf(['*', 'b', '*'], ['X', '*', 'b', '*'])).toEqual([[1, 2]]);
  });

  it('blocks that swapped are two moves; an edit in place is none', () => {
    expect(movesOf(['a', 'b', 'c'], ['b', 'a', 'c'])).toEqual([[0, 1], [1, 0]]);
    expect(movesOf(['a', 'b', 'c'], ['a', 'B', 'c'])).toEqual([]);
  });

  it('address stage: a key ends in the block id, so a block inserted with its own id moves no key', () => {
    // HEAD: 'X' went in at the top with the next free id (3); a, b, c keep 0, 1, 2.
    expect(movesOf(['a', 'b', 'c'], ['X', 'a', 'b', 'c'], [0, 1, 2], [3, 0, 1, 2])).toEqual([]);
    // A version before the ids (key = index) against the same HEAD: no block's key changed either.
    expect(movesOf(['a', 'b', 'c'], ['X', 'a', 'b', 'c'], undefined, [3, 0, 1, 2])).toEqual([]);
    expect(movesOf(['a', 'c'], ['X', 'a', 'b', 'c'], undefined, [3, 0, 4, 1])).toEqual([]);
    expect(movesOf(['a', 'b', 'c'], ['a', 'X', 'b', 'c'], undefined, [0, 3, 1, 2])).toEqual([]);
    // A pre-id version whose block sat at another place than its id names: a move, in ids.
    expect(movesOf(['b', 'a', 'c'], ['X', 'a', 'b', 'c'], undefined, [3, 0, 1, 2])).toEqual([[0, 1], [1, 0]]);
  });

  it('reads a block id from the data, and a block without one as its index', () => {
    const l = keyedListsOf('var X = [{ id: "e", paragraphs: [{ text: "n", bid: 3 }, { text: "a" }, { text: "b" }] }];').get('e');
    expect(l.ids).toEqual([3, 1, 2]);
    expect(l.content[0]).toBe('{"text":"n"}');
  });

  it('a committed move stays listed when the history walk no longer finds it', () => {
    expect(mergeShifts({ 'letter:a:': [8, 9, 10, 11] }, { 'letter:a:': [8, 9, 9, 10], 'wtlb:b:': [1, 2] }))
      .toEqual({ 'letter:a:': [8, 9, 9, 10, 10, 11], 'wtlb:b:': [1, 2] });
  });

  it('keys by the view that renders the file', () => {
    expect(kindOf('app/src/main/assets/src/data/matthew.js')).toBe('study');
    expect(kindOf('app/src/main/assets/src/data/answers.js')).toBe('wtlb');
    expect(kindOf('app/src/main/assets/src/data/the-blessed.js')).toBe('wtlb');
    expect(kindOf('app/src/main/assets/src/data/holy-days.js')).toBe('wtlb');
    expect(kindOf('app/src/main/assets/src/data/volume-two.js')).toBe('letter');
    expect(kindOf('app/src/main/assets/src/data/bible-studies.js')).toBe('letter');
  });

  it('renders a module the remap imports', () => {
    const src = render({ 'wtlb:x:': [1, 2, 2, 3] });
    expect(src).toContain('export const MARK_SHIFTS = {\n  "wtlb:x:": [1,2,2,3],\n};');
  });
});
