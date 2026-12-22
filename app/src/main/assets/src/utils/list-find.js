/* What a search typed over one of the reader's own lists finds (Notes, Highlights, Bookmarks, Links, the Journal, History).
   ───────────────────────────────────────────────────────────────────────
   The words as typed, as one piece: "still waters" finds the row that says it. A keyboard types ' and " where the text has
   ’ and “ ”, and nobody types an accent to find a word: foldLower takes both off. The Bible's book is named "Psalms" and a
   reader writes "Psalm 23". Where no row holds the whole of what was typed, every word of it on its own does ("shepherd
   lord", a sentence half remembered): an empty list is the wrong answer to somebody who knows he marked it. */
import { foldLower } from './fold-accents.js';

/** A letter or digit of any language. */
const WORD = /[\p{L}\p{N}]/u;

/** `word` stands in `text` at the start of a word: "23" is in "Psalms 23:1", not in "Psalms 123:1". @param {string} text @param {string} word */
function startsAWord(text, word) {
  for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + 1)) if (at === 0 || !WORD.test(text[at - 1])) return true;
  return false;
}

/** The typed words as they are compared; '' for nothing typed. @param {string} typed @returns {string} */
export function typedWords(typed) {
  return foldLower(typed).replace(/\s+/g, ' ').trim().replace(/\bpsalm (?=\d)/g, 'psalms ');
}

/**
 * The rows a typed search finds, in the order they came; every row for an empty search.
 * @template T
 * @param {T[]} rows @param {string} typed
 * @param {(row: T) => string} textOf the row's searchable text, already through foldLower
 * @returns {T[]}
 */
export function findInList(rows, typed, textOf) {
  const q = typedWords(typed);
  if (!q) return rows;
  const whole = rows.filter((r) => textOf(r).includes(q));
  if (whole.length || !q.includes(' ')) return whole;
  const words = q.split(' ').filter((w) => WORD.test(w));
  return words.length ? rows.filter((r) => { const t = textOf(r); return words.every((w) => startsAWord(t, w)); }) : whole;
}
