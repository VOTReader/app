/* What a search typed over one of the reader's own lists finds (Notes, Highlights, Bookmarks, Links, the Journal, History).
   ───────────────────────────────────────────────────────────────────────
   The words as typed, as one piece: "still waters" finds the row that says it. A keyboard types ' and " where the text has
   ’ and “ ”, and nobody types an accent to find a word: foldLower takes both off. The Bible's book is named "Psalms" and a
   reader writes "Psalm 23". Where no row holds the whole of what was typed, every word of it on its own does ("shepherd
   lord", a sentence half remembered): an empty list is the wrong answer to somebody who knows he marked it. */
import { foldLower } from './fold-accents.js';

/** A letter or digit of any language. */
const WORD = /[\p{L}\p{N}]/u;

const SEVEN = ['one', 'two', 'three', 'four', 'five', 'six', 'seven'];

/** `word` stands in `text` at the start of a word: "23" is in "Psalms 23:1", not in "Psalms 123:1". @param {string} text @param {string} word */
function startsAWord(text, word) {
  for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + 1)) if (at === 0 || !WORD.test(text[at - 1])) return true;
  return false;
}

/** The book is "Psalms", one of them "Psalm 23": the two are one, in what is typed and in what he wrote. @param {string} t */
const psalms = (t) => t.replace(/\bpsalm (?=\d)/g, 'psalms ');

/** The typed words as they are compared; '' for nothing typed. @param {string} typed @returns {string} */
export function typedWords(typed) {
  return psalms(foldLower(typed).replace(/\s+/g, ' ').trim());
}

/** Where a place stands whole in `text`, from `i` on, or -1: "isaiah 4" is not in "isaiah 40", nor "john 3" in "1 john 3".
 * @param {string} text @param {string} said @param {number} [i] */
function placeAt(text, said, i = 0) {
  for (let at = text.indexOf(said, i); at >= 0; at = text.indexOf(said, at + 1)) {
    if ((at === 0 || !WORD.test(text[at - 1])) && !/^\d/.test(text.slice(at + said.length)) && !/(?:^|\D)[123] $/.test(text.slice(Math.max(0, at - 3), at))) return at;
  }
  return -1;
}

/**
 * The rows a typed search finds, in the order they came; every row for an empty search.
 * @template T
 * @param {T[]} rows @param {string} typed
 * @param {(row: T) => string} textOf the row's searchable text, already through foldLower
 * @param {{ words: (row: T) => string, is?: ((row: T) => boolean) | null, said?: string }} [place] where the row's words stand:
 *   how the place is said ("volume two letter 5"), asked only by a search of more than one word ("letter" alone is a word to look
 *   for); whether it is the place that was typed ("isa 40", utils/made-place.js); and that place written out, for his own words.
 *   A place typed is a place looked for: none of its words on its own ("1 chronicles 7" is not in 2 Chronicles 1:7)
 * @returns {T[]}
 */
export function findInList(rows, typed, textOf, place) {
  const q = typedWords(typed);
  if (!q) return rows;
  const spaced = q.includes(' '), more = spaced && place ? place.words : () => '', said = (place && place.said) || '';
  const text = (q + said).includes('psalm') ? (/** @type {T} */ r) => psalms(textOf(r)) : textOf;
  const there = q.replace(/\bvol(?:ume|\.)? ?([1-7])\b/g, (_, n) => 'volume ' + SEVEN[n - 1]);   // "vol 2" is Volume Two
  const inWords = (/** @type {string} */ t) => (said ? placeAt(t, q) >= 0 || placeAt(t, said) >= 0 : t.includes(q));
  const whole = rows.filter((r) => inWords(text(r)) || more(r).includes(there) || !!(place && place.is && place.is(r)));
  if (whole.length || !spaced || said) return whole;
  const words = there.split(' ').filter((w) => WORD.test(w));
  return words.length ? rows.filter((r) => { const t = text(r) + '\n' + more(r); return words.every((w) => startsAWord(t, w)); }) : whole;
}

/**
 * Where the typed words stand in a row's own text, to be marked there: the whole phrase, or else each of its words. A place
 * comes as the ways it is written (["isa 40", "isaiah 40"]) and is marked whole or not at all.
 * @param {string} text as it is written @param {string | string[]} typed @param {boolean} [whole] a phrase too as one piece or not at all
 * @returns {[number, number][]} in order, none over another
 */
export function foundSpans(text, typed, whole) {
  const t = foldLower(text || '');
  /** @type {[number, number][]} */
  const out = [];
  if (t.length !== (text || '').length) return out;
  if (Array.isArray(typed)) {
    for (const p of typed.map(typedWords).flatMap((s) => [s, s.replace(/psalms (?=\d)/g, 'psalm ')])) {
      if (p && !out.length) for (let at = placeAt(t, p); at >= 0; at = placeAt(t, p, at + p.length)) out.push([at, at + p.length]);
    }
    return out;
  }
  const q = typedWords(typed);
  if (!q) return out;
  /** @param {string} w @param {boolean} start only at the start of a word */
  const mark = (w, start) => { for (let at = t.indexOf(w); at >= 0; at = t.indexOf(w, at + w.length)) if (!start || at === 0 || !WORD.test(t[at - 1])) out.push([at, at + w.length]); };
  mark(q, false);
  if (!out.length && /psalms( \d|$)/.test(q)) mark(q.replace(/psalms(?= \d|$)/g, 'psalm'), false);
  if (!out.length && !whole && q.includes(' ')) {
    q.split(' ').filter((w) => w.length > 1 && !/^[\d:-]+$/.test(w)).forEach((w) => mark(w, true));   // a lone number is everywhere
    out.sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < out.length; i++) if (out[i][0] < out[i - 1][1]) out.splice(i--, 1);
  }
  return out;
}

/**
 * The piece of a long text around what was found in it, cut between words; a short text whole; '' when it is not in it.
 * @param {string} text @param {string | string[]} typed @param {number} span about how many letters @returns {string}
 */
export function nearFound(text, typed, span) {
  const hit = foundSpans(text, typed)[0];
  if (!hit || text.length <= span) return hit ? text : '';
  const from = hit[0] < span * 0.7 ? 0 : Math.min(hit[0], text.indexOf(' ', hit[0] - span / 3) + 1);
  const to = from + span >= text.length ? text.length : Math.max(hit[1], text.lastIndexOf(' ', from + span));
  return (from ? '… ' : '') + text.slice(from, to) + (to < text.length ? ' …' : '');
}
