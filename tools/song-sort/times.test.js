// When a line is sung, from what a listening program wrote down: its word times are half wrong, and some of its words are too.
import { describe, it, expect } from 'vitest';
import { filled, heardWords, linesHeard, placed } from './times.mjs';

const LINES = ['Come, all those who are crippled;', 'Let us run and leap for joy together!', 'Come, all those faithless;', 'I shall fill your cup, and watch how it overflows!', 'Come, all murderers;'];
/** Words sung one after another from a second on, half a second each. */
const sing = (/** @type {string} */ t, /** @type {number} */ from) => ({ w: t.split(' ').map((x, i) => [x, from + i * 0.5, from + i * 0.5 + 0.45]) });
const hear = (/** @type {any[]} */ ...segs) => linesHeard(heardWords({ segs }), LINES);
const at = (/** @type {any[]} */ lines) => lines.map((x) => [x.c, Math.round(x.s * 100) / 100]);

describe('the lines a song was heard to sing', () => {
  it('a line begins just before its first word ends, whatever beginning the program gives that word', () => {
    const late = sing('Come all those who are crippled', 20);
    late.w[0] = ['Come', 9, 20.45];                                   // the rest before the line, counted to its first word
    expect(at(hear(late, sing('Let us run and leap for joy together', 24)))).toEqual([[0, 20.25], [1, 24.3]]);
  });
  it('misheard words are the letter’s, also at the head of a line; one sung again is there twice', () => {
    expect(at(hear(sing('Come all those faithles', 5), sing('eye shall fil your cup and watch how it overflow', 8), sing('Come all those faithless', 20)))).toEqual([[2, 5.25], [3, 8.3], [2, 20.25]]);
  });
  it('a few words that stand in the letter by chance are no line of it', () => {
    expect(hear(sing('nobody waits on the road for me tonight and it hurts', 5))).toEqual([]);
  });
});

describe('what was not caught', () => {
  const line = (/** @type {number} */ c, /** @type {number} */ s, /** @type {number} */ e) => ({ c, s, e, m: 5, n: 5, k: 0 });
  it('is put between the lines before and after it when there is room to sing it, and is not when there is none', () => {
    const sung = heardWords({ segs: [sing('led a sun and leaf', 15)] });
    const got = filled([line(0, 10, 13), line(2, 20, 22)], LINES, sung);
    expect(got.map((x) => [x.c, !!x.guess])).toEqual([[0, false], [1, true], [2, false]]);
    expect(got[1].s).toBeGreaterThan(13);
    expect(got[1].e).toBeLessThanOrEqual(20);
    expect(filled([line(0, 10, 13), line(2, 13.6, 16)], LINES, sung).map((x) => x.c)).toEqual([0, 2]);
  });
  it('is no line at all where nothing was heard: there the music plays', () => {
    const before = heardWords({ segs: [sing('who are crippled', 11.4), sing('Come all those faithless', 20)] });
    expect(filled([line(0, 10, 13), line(2, 20, 22)], LINES, before).map((x) => x.c)).toEqual([0, 2]);
  });
});

describe('several of the letter’s lines published as one', () => {
  const pub = [{ t: 'Come all those who are crippled let us run and leap for joy together come all those faithless', s: 10, e: 50 }];
  const even = (/** @type {number} */ c, /** @type {number} */ a) => ({ c, s: 10 + (40 * a) / 18, e: 50 });
  const app = [{ c: 0, s: 10, e: 50 }, even(1, 6), even(2, 14)];     // how the app shares the 40 seconds out over the words
  it('each begins where it was heard; one that was not, between its neighbours by their words', () => {
    const heard = (/** @type {number} */ c, /** @type {number} */ s) => ({ c, s, e: s + 3, m: 5, n: 6, k: 0 });
    expect(placed(app, pub, [heard(1, 14), heard(2, 19)]).map((x) => [x.c, x.a, x.s, x.sure])).toEqual([[1, 6, 14, true], [2, 14, 19, true]]);
    const [x, y] = placed(app, pub, [heard(2, 24)]);
    expect([x.sure, y.sure, x.s]).toEqual([false, true, 16]);
    expect(placed(app, pub, [heard(2, 70)]).every((z) => !z.sure && z.s > 10 && z.s < 50)).toBe(true);
  });
  it('a published line of one line is nobody’s business', () => { expect(placed([{ c: 0, s: 10, e: 12 }], [{ t: LINES[0], s: 10, e: 12 }], [])).toEqual([]); });
});
