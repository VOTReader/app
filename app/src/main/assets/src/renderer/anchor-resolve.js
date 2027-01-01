/* Where a stored mark stands in the text on the screen NOW. In bundle-c.

   A Bible mark's key names the verse and not the translation, and its offsets count in the text it was made in: in
   another they are other words. But it also keeps the words themselves (`text`), and by them it is found:

   1. VERIFY the text at the offsets is the stored one: use them. A line break where the record has a space is the same.
   2. EXACT search the words; of several places the one NEAREST the stored offset.
   3. LOOSE again without case, punctuation and runs of spaces; then with no spaces at all ("for ever" and "forever").
   2 and 3 only on whole words, and "LORD" is never the title "Lord" in a verse that has the Name itself.

   None fits: null. The wording differs, and the caller keeps the mark on its verse (annotation-engine.jsx), never on
   the wrong words.

   NEVER WRITTEN BACK: the offsets are right for the translation they were made in, and back there the mark stands
   exactly. */

import { isLetterOrDigit, wordsIn } from './word-char.js';

/** What differs between translations of one sentence, and what a text set right changes at its ends. */
const SIGNS = '.,;:!?"“”‘’\'()[]—–-…';

/**
 * Small letters, without SIGNS, runs of spaces as one (`bare`: none), and a map from there back to the raw index.
 * @param {string} src @param {boolean} bare
 * @returns {{ folded: string, map: number[] }}
 */
function fold(src, bare) {
  var out = '';
  /** @type {number[]} */
  var map = [];
  var lastWasSpace = true;   // leading whitespace never emits; `bare`, none does
  for (var i = 0; i < src.length; i++) {
    var ch = src[i], space = !ch.trim();
    if (space ? lastWasSpace : SIGNS.includes(ch)) continue;
    out += space ? ' ' : ch.toLowerCase();
    map.push(i);
    lastWasSpace = space || bare;
  }
  return { folded: out, map: map };
}

/**
 * -1 for none; in a tie the earlier one. One search each way from the target, so that none is missed.
 * @param {string} hay @param {string} needle @param {number} target
 * @param {(at: number) => boolean} [ok] skip an occurrence this refuses (the word-boundary test)
 * @returns {number}
 */
function nearestIndex(hay, needle, target, ok) {
  if (!needle) return -1;
  var t = Math.max(0, Math.min(target, hay.length));
  var after = hay.indexOf(needle, t);
  while (after >= 0 && ok && !ok(after)) after = hay.indexOf(needle, after + 1);
  var before = t > 0 ? hay.lastIndexOf(needle, t - 1) : -1;
  while (before >= 0 && ok && !ok(before)) before = before > 0 ? hay.lastIndexOf(needle, before - 1) : -1;
  if (before < 0) return after;
  if (after < 0) return before;
  return t - before <= after - t ? before : after;
}

/**
 * A mark is found on whole words: "the" never in "there". A side is held to that only where the stored text has a
 * letter or digit at it.
 * @param {string} text @param {string} stored
 * @returns {(rawStart: number, rawEnd: number) => boolean}
 */
function wordBounded(text, stored) {
  const inWord = (/** @type {string} */ one, /** @type {string} */ next) => isLetterOrDigit(one) && isLetterOrDigit(next);   // no letter past an end: false
  return (rawStart, rawEnd) => !inWord(stored[0], text[rawStart - 1]) && !inWord(stored[stored.length - 1], text[rawEnd]);
}

/** Every gap between words as one space. @param {string} t */
const oneSpace = (t) => t.replace(/\s+/g, ' ');

/**
 * @param {string} text  the text rendered RIGHT NOW for this hlKey
 * @param {{ start?: number, end?: number, text?: string }} ann  stored record
 * @returns {{ start: number, end: number, exact: boolean } | null}
 * null ⇒ this mark cannot be placed in this rendering; do not paint it.
 */
export function resolveAnchor(text, ann) {
  if (!text || !ann) return null;
  var inText = (/** @type {any} */ n) => Math.max(0, Math.min(Number(n) || 0, text.length)), s = inText(ann.start), e = inText(ann.end);
  var stored = ann.text || '';

  // Tier 1 — the offsets still describe the recorded words.
  if (stored && oneSpace(text.slice(s, e)) === oneSpace(stored)) return { start: s, end: e, exact: true };

  // An old record without its words: its offsets, within the text, are all there is.
  if (!stored) return s < e ? { start: s, end: e, exact: false } : null;

  // Tier 2. The first letter without its case, for a phrase can begin a sentence in one place and not in another.
  var bounded = wordBounded(text, stored), len = stored.length, k = / /.test(stored) ? 1 : 0;
  var at = nearestIndex(text, stored.slice(k), s + k, (i) => bounded(i -= k, i + len) && (!k || text[i]?.toLowerCase() === stored[0].toLowerCase())) - k;
  if (at >= 0) return { start: at, end: at + len, exact: true };

  // Tier 3 — punctuation/case/whitespace-insensitive search.
  return loose(text, stored, s, bounded, false) || loose(text, stored, s, bounded, true);
}

/**
 * Tier 3.
 * @param {string} text @param {string} stored @param {number} s @param {(rawStart: number, rawEnd: number) => boolean} bounded
 * @param {boolean} bare
 * @returns {{ start: number, end: number, exact: false } | null}
 */
function loose(text, stored, s, bounded, bare) {
  var ft = fold(text, bare);
  var fs = fold(stored, bare);
  if (!fs.folded) return null;
  // The stored offset in the folded text. Past the last letter it is the END, not 0.
  var foldedTarget = ft.map.filter((at) => at < s).length;
  var fLen = fs.folded.length;
  var f = nearestIndex(ft.folded, fs.folded, foldedTarget, (i) => i + fLen <= ft.map.length && bounded(ft.map[i], ft.map[i + fLen - 1] + 1));
  if (f < 0) return null;
  var start = ft.map[f], end = ft.map[f + fLen - 1] + 1;
  // The Name is not the title "Lord" beside it ("O Jehovah, our Lord" for "O LORD, our Lord").
  const name = /LORD|GOD/;
  if (name.test(stored) && !name.test(text.slice(start, end)) && /LORD|GOD|Jeh|Yahw|YH/.test(text)) return null;
  return withSigns(text, stored, start, end);
}

/**
 * With the signs that were taken at its ends, as many as there were, whatever they are now: a quotation mark can be
 * curly, "--" a dash.
 * @param {string} text @param {string} stored his words @param {number} start @param {number} end
 * @returns {{ start: number, end: number, exact: false }}
 */
function withSigns(text, stored, start, end) {
  for (var i = 0; SIGNS.includes(stored[i]) && SIGNS.includes(text[start - 1]); i++) start--;
  for (var j = stored.length; SIGNS.includes(stored[j - 1]) && SIGNS.includes(text[end]); j--) end++;
  return { start: start, end: end, exact: false };
}

/** A word as it is compared: lowercase, one kind of apostrophe. @param {RegExpMatchArray} m */
const plain = (m) => m[0].toLowerCase().replace(/’/g, "'");

/**
 * For a passage whose own words were edited (a letter its author corrected, a journal entry), when resolveAnchor found
 * nothing: the stretch that differs by the fewest words, the nearest of equals, from its first word to its last. Null
 * when more than half are gone. Never for another translation, where a near match is another sentence.
 * @param {string} text
 * @param {{ start?: number, text?: string }} ann
 * @returns {{ start: number, end: number, exact: false } | null}
 */
export function resolveEdited(text, ann) {
  const mine = wordsIn(ann.text || '').map(plain), all = wordsIn(text), theirs = all.map(plain), n = mine.length;
  if (n < 2 || !all.length) return null;
  // A row for each recorded word: for each word j of the text, the cost of ending there, and where that way began. An
  // edit costs `edit`, a word kept takes one off, so of two ways with as many edits the one that keeps more words wins.
  const edit = n + 1;
  let row = all.map((_w, j) => [0, j]);
  mine.forEach((word, i) => {
    /** @type {number[][]} */ const next = [];
    theirs.forEach((w, j) => {
      // This word for that one (the same, or changed); a word the edit put in; a word it took out.
      const was = j && i ? row[j - 1] : [i * edit, j];
      let best = [was[0] + (word === w ? -1 : edit), was[1]];
      for (const way of [i < n - 1 && next[j - 1], i && row[j]]) if (way && way[0] + edit < best[0]) best = [way[0] + edit, way[1]];
      next.push(best);
    });
    row = next;
  });
  const at = (/** @type {number} */ j) => Number(all[j].index);
  // The fewest edits, then the nearest to where the mark was.
  let hit = [Infinity, 0, 0, 0];
  row.forEach(([cost, from], j) => {
    const far = Math.abs(at(from) - (ann.start || 0));
    if (cost < hit[0] || (cost === hit[0] && far <= hit[1])) hit = [cost, far, from, j];
  });
  if (Math.ceil(hit[0] / edit) * 2 > n) return null;
  return withSigns(text, ann.text || '', at(hit[2]), at(hit[3]) + all[hit[3]][0].length);
}
