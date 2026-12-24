/* search/typed-line.js — a line typed out as the text has it (Corbin 2026-12-24: "Some searches, verbatim the source, are
   correct initially but as you continue to type them out ... what it initially had correct, changes to something incorrect";
   "sometimes it's a character or two").

   A text that says the typed words in a row, the last of them typed as far as it goes ("the Lord is my sh"), stays before
   every text that does not. Two things moved it. A word half typed is in no text, so the run was held by none and a slip or
   the meaning led until it was whole: typed letter by letter, 297 of 2,825 searches for a line had another text first. And
   the run only added to a text's score, which a short text thick with its words could pass.
   Read in the token store (engine.js STORE), every text once. A verse's modern wording (kjv-twin.js), which no card shows, holds
   the line only when no text says it otherwise. */
import { TWIN_GAP } from './kjv-twin.js';

/** Typed words, at least, to be a line; and to lead whatever they say ("mark of the beast" is a name, its best verses first). */
export const LINE_MIN = 3;
export const LINE_LEADS = 5;

/**
 * The texts holding the line, by short id: where it starts in them, whether its last word is whole there, and whether it goes on
 * into the next verse.
 * @param {{ words: string[], toks: ArrayLike<number>, from: ArrayLike<number>, to: ArrayLike<number> }} S
 * @param {Array<[number, number]>} head  the words but the last, each as its numbers in the store (engine.js runIds)
 * @param {string} last @param {number|undefined} sep  what stands between a verse's own words and its KJV wording
 * @param {(sid: number) => number|undefined} next  the verse after this one; undefined for none, and for a text that is no verse
 * @returns {Map<number, { at: number, whole: boolean, on: boolean }>}
 */
export function lineHolders(S, head, last, sep, next) {
  const T = S.toks, n = head.length;
  /** @type {Uint8Array} 1 a word the last may be the start of, 2 the word itself */ const ends = new Uint8Array(S.words.length);
  S.words.forEach((w, i) => { if (w.startsWith(last)) ends[i] = w === last ? 2 : 1; });
  const is = (/** @type {number} */ t, /** @type {number} */ j) => (j < n ? t === head[j][0] || t === head[j][1] : ends[t] > 0);
  const out = new Map(), modern = new Map();
  const [f0, f1] = head[0];
  for (let sid = 0; sid < S.from.length; sid++) {
    const a = S.from[sid], z = S.to[sid];
    let gaps = 0;
    for (let i = a; i < z; i++) {
      if (T[i] === sep) gaps++;
      if (T[i] !== f0 && T[i] !== f1) continue;
      let j = 1, k = i + 1, end = z, at = sid, on = false;
      for (;;) {
        while (j <= n && k < end && is(T[k], j)) { j++; k++; }
        // a verse said to its end goes on in the next (LINE_MIN of its words, for it to be this verse's line)
        const to = j > n || j < LINE_MIN || (k < end && T[k] !== sep) ? undefined : next(at);
        if (to === undefined) break;
        at = to; k = S.from[to]; end = S.to[to]; on = true;
      }
      if (j <= n) continue;
      const whole = ends[T[k - 1]] === 2;
      const list = gaps > TWIN_GAP.length ? modern : out, had = list.get(sid);
      if (!had || (whole && !had.whole)) list.set(sid, { at: i - a, whole, on });
      if (whole) break;
    }
  }
  return out.size ? out : modern;
}
