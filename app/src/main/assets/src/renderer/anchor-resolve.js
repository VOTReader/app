/* ═══════════════════════════════════════════════════════════════════════
   anchor-resolve — re-anchor a stored annotation onto the text actually
   on screen right now
   ═══════════════════════════════════════════════════════════════════════
   Bundled into dist/bundle-c.js (the renderer cluster).

   THE PROBLEM (measured 2026-08-04, live, in the running app):

   Bible verse annotations are anchored by `bibleHlKey(bookId, chapter,
   verse)` — which says nothing about WHICH RENDERING of that verse the
   reader marked. The text under that key changes with
   settings.translation (10 options, including the NKJV-R / KJV-R restored-
   Name editions), while the annotation is stored as character offsets
   {start, end} into whatever text was on screen at the time. Change the
   translation and those offsets describe different words:

     NKJV  John 3:16, reader highlights "should not perish" → offsets 92-109
     KJV   at 92-109 → "him should not pe"   (shifted 4; cut mid-word)
     YLT   at 92-109 → "who is believing "   (unrelated text entirely)

   The subtlest form is the restored-Name editions, which this app's reader
   has every reason to choose: NKJV-R renders 1 Corinthians 12:3 as "…calls
   YahuShua…" instead of "…calls Jesus…", six characters longer and twice in
   the verse, so every mark after it shifts by six or twelve. (The
   settings.restoredNames TOGGLE is a different thing and is NOT affected —
   it swaps chapter titles and section headings only, never verse text.)

   THE FIX: every annotation already stores `text` — the exact string the
   reader selected (SelectionToolbar's hlDisplayText). That is enough to
   find the passage again. This module resolves stored offsets against the
   CURRENT text, in three tiers:

     1. VERIFY   text.slice(start,end) === ann.text → nothing changed, use
                 the stored offsets. This is the common case (same
                 translation) and costs one string compare. A line break
                 or an empty line where the record has a space is the same
                 words: a letter's lines ran together until 2026-12-25.
     2. EXACT    search for ann.text; if it occurs more than once, take the
                 occurrence NEAREST the stored offset so a repeated phrase
                 ("the LORD") stays where the reader put it.
     3. LOOSE    search again ignoring case, punctuation and whitespace
                 runs — this is what absorbs a translation's comma and
                 quote differences — then map back to raw offsets. Then once
                 more with no spaces at all: "for ever" and "forever", and a
                 mark kept before 2026-12-23 over a <br>, whose two lines were
                 recorded as one ("proceedsFrom").
     Tiers 2 and 3 accept only an occurrence on word boundaries
     (i18n-text-n1): "the" never lands inside "there". And "LORD" is never
     the title "Lord" in a verse that has the Name itself.

   No tier matches ⇒ return null: the wording genuinely differs (the YLT
   case) and there is nothing honest to paint. The caller keeps
   the mark on its verse, whole or as a dotted line (annotation-engine.jsx),
   and never paints the wrong words. The stored record is never
   touched, so switching back restores the mark exactly.

   WHY RESOLVE AT RENDER AND NEVER WRITE BACK: the stored offsets are
   correct for the translation they were made in. Rewriting them to match
   whatever is on screen would corrupt the original anchor — and the
   reader's own data is the one thing this app must not lose.
   ═══════════════════════════════════════════════════════════════════════ */

import { isLetterOrDigit, wordsIn } from './word-char.js';

/** Punctuation and quote marks are exactly what differs between translations of the same sentence ("the world that He" vs
 *  "the world, that he"), and what a text set right changes at its ends: the loose tier ignores them. */
const SIGNS = '.,;:!?"“”‘’\'()[]—–-…';

/**
 * Fold text for the LOOSE tier: lowercase, drop punctuation that varies
 * between translations, collapse whitespace runs to one space (`bare`: to
 * none). Returns the folded string plus a map from folded index → raw index,
 * so a match can be mapped back onto the real text.
 *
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
 * The occurrence of `needle` in `hay` nearest `target`, -1 for none: keeps a
 * repeated phrase where the reader put it (a tie keeps the earlier one). One
 * search each way from the target, so a long repeat costs no more than a short
 * one and a far occurrence is never missed (mw14 refuter: a scan capped at 64
 * occurrences missed a later, nearer one).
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
 * i18n-text-n1: a re-anchored mark must sit on whole words, so a stored "the" never paints inside "there" and a cut
 * "l" never paints inside "should". A side is held to the boundary only when the stored text begins (or ends) with a
 * letter or digit there; a mark that starts or ends on punctuation is free on that side.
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
 * Resolve one stored annotation onto `text`.
 *
 * @param {string} text  the text rendered RIGHT NOW for this hlKey
 * @param {{ start?: number, end?: number, text?: string }} ann  stored record
 * @returns {{ start: number, end: number, exact: boolean } | null}
 *   null ⇒ this mark cannot be placed in this rendering; do not paint it.
 */
export function resolveAnchor(text, ann) {
  if (!text || !ann) return null;
  var inText = (/** @type {any} */ n) => Math.max(0, Math.min(Number(n) || 0, text.length)), s = inText(ann.start), e = inText(ann.end);
  var stored = ann.text || '';

  // Tier 1 — the offsets still describe the recorded words.
  if (stored && oneSpace(text.slice(s, e)) === oneSpace(stored)) return { start: s, end: e, exact: true };

  // A record with no stored text predates the text field (or came from an
  // old backup). Clamped offsets are the only information available; keep
  // the historical behavior rather than dropping the reader's mark.
  if (!stored) return s < e ? { start: s, end: e, exact: false } : null;

  // Tier 2 — exact search. A phrase may begin a sentence in one place and not in the other ("Vanity of vanities, saith the
  // Preacher, vanity of vanities"): its first letter is asked without its case, so the nearer one is found.
  var bounded = wordBounded(text, stored), len = stored.length, k = / /.test(stored) ? 1 : 0;
  var at = nearestIndex(text, stored.slice(k), s + k, (i) => bounded(i -= k, i + len) && (!k || text[i]?.toLowerCase() === stored[0].toLowerCase())) - k;
  if (at >= 0) return { start: at, end: at + len, exact: true };

  // Tier 3 — punctuation/case/whitespace-insensitive search.
  return loose(text, stored, s, bounded, false) || loose(text, stored, s, bounded, true);
}

/**
 * Tier 3's search, with one space for each run of them or with none.
 * @param {string} text @param {string} stored @param {number} s @param {(rawStart: number, rawEnd: number) => boolean} bounded
 * @param {boolean} bare
 * @returns {{ start: number, end: number, exact: false } | null}
 */
function loose(text, stored, s, bounded, bare) {
  var ft = fold(text, bare);
  var fs = fold(stored, bare);
  if (!fs.folded) return null;
  // Map the stored offset into folded space so "nearest" stays meaningful. A
  // start past the last letter maps to the END of folded space, not to 0 (sweep
  // mw14: that sent the mark to the first occurrence).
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
 * A place with the signs he took at its ends (a quotation's first, the sentence's last): as many as he took, whatever they
 * are now, for a straight quotation mark can be a curly one, "--" a dash and an exclamation mark a full stop.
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
 * Where a mark stands whose own words were edited, for text that is still the same passage (a letter its author
 * corrected, a journal entry), once resolveAnchor has found nothing: the stretch of `text` that differs from the
 * recorded words by the fewest words put in, taken out or changed, the nearest one when two differ as little. The mark
 * then covers whole words from its first to its last, a word the edit put between them included. Null when more than
 * half of its words are gone. Not for another translation: there a near match is another sentence.
 * @param {string} text
 * @param {{ start?: number, text?: string }} ann
 * @returns {{ start: number, end: number, exact: false } | null}
 */
export function resolveEdited(text, ann) {
  const mine = wordsIn(ann.text || '').map(plain), all = wordsIn(text), theirs = all.map(plain), n = mine.length;
  if (n < 2 || !all.length) return null;
  // One row per recorded word: for each word j of the text, what it costs to end there and the word that way began at.
  // An edit costs `edit` and a word still there takes one off, so of two ways with as many edits the one that keeps
  // more words wins.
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
