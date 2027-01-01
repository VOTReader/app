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
import { ARCHAIC_NORMALIZE, NUMBER_FOLD, kjvEncode } from './tokenize.js';

/** Typed words, at least, to be a line; and to lead whatever they say ("mark of the beast" is a name, its best verses first). */
export const LINE_MIN = 3;
export const LINE_LEADS = 5;

/** The words the texts are read by another for, or by one with the word before them (tokenize.js). */
const FOLDED = Object.keys({ ...NUMBER_FOLD, ...ARCHAIC_NORMALIZE }).concat('ever evermore day morrow night more one thing where not'.split(' '));
/**
 * What a word half typed is read as once it is whole, where that is another word: "tw" is 2, 12 and 20, "tho" you. `one`: with the word
 * before it, "thirty-n" is 39 and "for ev" forever.
 * @param {string} begun @param {string} before @returns {{ alone: string[], one: string[] }}
 */
export function readAs(begun, before) {
  const words = FOLDED.filter((w) => w.startsWith(begun)), read = (/** @type {string} */ s) => { const t = kjvEncode(s); return t.length < 2 ? t : []; };
  return { alone: words.flatMap((w) => read(w).filter((t) => t !== w)), one: before ? words.flatMap((w) => read(before + ' ' + w)) : [] };
}

/**
 * The texts holding the line, by short id: where it starts in them, whether its last word is whole there, and whether it goes on
 * into the next verse.
 * @param {{ words: string[], toks: ArrayLike<number>, from: ArrayLike<number>, to: ArrayLike<number> }} S
 * @param {Array<[number, number]>} head  the words but the last, each as its numbers in the store (engine.js runIds)
 * @param {(word: string) => number} ends  1 for a word the last may be the start of, 2 for the word itself
 * @param {number|undefined} sep  what stands between a verse's own words and its KJV wording
 * @param {(sid: number) => number|undefined} next  the verse after this one; undefined for none, and for a text that is no verse
 * @returns {Map<number, { at: number, whole: boolean, on: boolean, kjv: boolean }>}  `kjv`: by its KJV wording alone
 */
export function lineHolders(S, head, ends, sep, next) {
  const T = S.toks, n = head.length, E = Uint8Array.from(S.words, ends);
  const is = (/** @type {number} */ t, /** @type {number} */ j) => (j < n ? t === head[j][0] || t === head[j][1] : E[t] > 0);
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
      const whole = E[T[k - 1]] === 2;
      const list = gaps > TWIN_GAP.length ? modern : out, had = list.get(sid);
      if (!had || (whole && !had.whole)) list.set(sid, { at: i - a, whole, on, kjv: had ? had.kjv : gaps > 0 });
      if (whole) break;
    }
  }
  return out.size ? out : modern;
}
