/* search/compared.js — words as two Bibles are compared by them (2026-12-31).
   HIS NAME IS ONE WORD: "the LORD", "Yahweh", "Jehovah" and "YHWH" stand for the same word of the text, and "the" before it is
   not said with a name: "the lord will keep" is "Yahweh will keep". The rest is as the search reads every text (tokenize.js):
   "thy" is "your", "LORD’s" is "lords". */
import { kjvEncode, spelt } from './tokenize.js';
import { joinApostropheS } from './ranking.js';

/** @type {Record<string, string>} */
export const NAMES = Object.assign(Object.create(null), { yahweh: 'lord', jehovah: 'lord', yhwh: 'lord', yahwehs: 'lords', jehovahs: 'lords', yhwhs: 'lords', jah: 'yah' });
/** @param {string} w */
export const isLord = (w) => w === 'lord' || w === 'lords';

/** The words a printed word is compared as: one mostly, none for a dash, two for "water-brooks". @param {string} w @returns {string[]} */
export const comparedAs = (w) => joinApostropheS(kjvEncode(w)).map((x) => NAMES[x] || x);

/** A typed line's words. @param {string} line @returns {string[]} */
export function lineAsCompared(line) {
  /** @type {string[]} */ const out = [];
  for (const w of comparedAs(line)) {
    if (isLord(w) && out[out.length - 1] === 'the') out.pop();
    out.push(w);
  }
  return out;
}

/** A text's words, and which printed word each is of. @param {string[]} printed @returns {{ toks: string[], at: number[] }} */
export function textAsCompared(printed) {
  /** @type {string[]} */ const toks = [];
  /** @type {number[]} */ const at = [];
  printed.forEach((p, i) => {
    for (const w of comparedAs(p)) {
      if (isLord(w) && toks[toks.length - 1] === 'the') { toks.pop(); at.pop(); }
      toks.push(w); at.push(i);
    }
  });
  return { toks, at };
}

/** A word as it stands, without its marks. @param {string} w */
export const bare = (w) => w.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]+/gu, '');
/** A line's words as they were typed, "honour" and "honor" alike; a "the" tells nothing of that. @param {string} line */
export const asTyped = (line) => line.split(/[\s\u2014-]+/).map((w) => spelt(bare(w))).filter((w) => w && w !== 'the');
/** How many of the typed words are printed as they were typed ("thy", "Yahweh"); all of them when only a space or a hyphen differs.
 *  In his own Bible "the Lord" is the Name as it is written there. @param {string[]} typed asTyped @param {string[]} printed @param {boolean} [own] */
export function printsAs(typed, printed, own) {
  const has = asTyped(printed.join(' ')).map((w) => (own && NAMES[w] && !typed.includes(w) ? NAMES[w] : w));
  return has.join('').includes(typed.join('')) ? typed.length : typed.reduce((n, w) => { const i = has.indexOf(w); if (i < 0) return n; has[i] = ''; return n + 1; }, 0);
}
/** His Name as a text prints it, when the line says it at all: a card marks it beside the typed words. @param {string[]} line lineAsCompared @param {string} text @returns {string[]} */
export const namesIn = (line, text) => (line.some(isLord) ? [...new Set(text.split(/\s+/).map(bare))].filter((w) => isLord(NAMES[w] || w)) : []);
