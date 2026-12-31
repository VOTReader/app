// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   verse-was: a mark made before its verse got other words (2026-12-24)
   ═══════════════════════════════════════════════════════════════════════
   Every Bible here was held against its publisher, and some 2,400 verses got other words by it (tools/bible-mends.mjs); the
   WEB, the BSB, the NET, the HNV and the LSV have their publishers' text of today, 9,800 more (tools/regen-publishers-text.mjs). A
   mark is kept by its words, so one on a word that was mended would be found no more. Each Bible's file therefore carries
   what stood in those verses (BIBLE_ASV_WAS). The mark is looked for in the old wording, and its place there is its place
   here: "make they name great" (ASV, Genesis 12:2) is "make thy name great" now. Nothing stored is rewritten.
   ═══════════════════════════════════════════════════════════════════════ */

import { resolveAnchor } from '../renderer/anchor-resolve.js';
import { wordsIn } from '../renderer/word-char.js';

/** The app's list of translations (index.html), read here: this module stands in bundle-b, data/translations.js in bundle-d. @returns {any[]} */
const _list = () => (typeof TRANSLATION_OPTIONS !== 'undefined' ? TRANSLATION_OPTIONS : []);
const LETTER = /[\p{L}\p{N}]/u;

/** What stood in a verse before it was mended, and its places. @param {string} edition 'nkjv' @param {string} hlKey @param {string} text the verse now
 *  @returns {{ was: [number, string, string][], then: string } | null} null: never mended, or another Bible's verse */
export function verseWas(edition, hlKey, text) {
  /** @type {[number, string, string][] | undefined} place now, words then, words now */
  const was = /** @type {any} */ (window)['BIBLE_' + edition.toUpperCase() + '_WAS']?.[hlKey.slice(6)];
  // Another Bible's verse of the same number has other words at these places.
  if (!was || was.some(([at, , now]) => text.slice(at, at + now.length) !== now)) return null;
  return { was, then: was.reduceRight((t, [i, then, now]) => t.slice(0, i) + then + t.slice(i + now.length), text) };
}

/**
 * @param {string} text a verse as it is drawn @param {{ start: number, end: number, text?: string }} ann a mark on it
 * @param {string} hlKey 'bible:genesis:4:17'
 * @param {string | null} [page] the Bible on the page ('nkjv'): only its own table is asked, or that of the one it is written over. Without it, any
 *   that fits but the Hebrew and Greek's, which their page alone asks for.
 * @returns {{ start: number, end: number } | null} null: the verse was never mended, or the mark was made since
 */
export function placeInMended(text, ann, hlKey, page) {
  // The same letters, but not half of a mended word: "encourage you hearts" is "encourage your hearts" now.
  if (!ann.text || (text.slice(ann.start, ann.end) === ann.text && !/^\p{L}{2}/u.test(text.slice(ann.end - 1)))) return null;
  // Some verses had more than one wording before, the newest first ('genesis:4:17', 'genesis:4:17~').
  for (const edition of page ? [_list().find((o) => o.id === page)?.base || page] : _list().map((o) => o.id).filter((id) => id !== 'orig')) for (const older of ['', '~', '~~', '~~~']) {
    const old = verseWas(edition, hlKey + older, text), at = old && resolveAnchor(old.then, ann);
    if (!at) continue;
    // On the whole verse then: on the whole of it now, also on a word before its first.
    if (!LETTER.test(old.then.slice(0, at.start) + old.then.slice(at.end))) return { start: 0, end: text.length };
    const here = (/** @type {number} */ i, /** @type {boolean} */ end) => {
      for (const [now, then, words] of old.was) {
        if (i < now || (i === now && (end || then))) break;
        if (i < now + then.length) return end ? now + words.length : now;
        i += words.length - then.length;
      }
      return i;
    };
    const start = here(at.start, false), place = text.slice(start, here(at.end, true)).replace(/[\s“‘([]+$/, '');
    // Never on a sign alone: "the breach city" is not the period its last word left (Rotherham, 1 Kings 11:27).
    if (!LETTER.test(place)) continue;
    // A phrase that stands whole elsewhere in its verse now, and shares no word with what is in its place: there.
    const mine = wordsIn(ann.text), own = mine[1] && !mine.some(([w]) => place.toLowerCase().includes(w.toLowerCase())) && resolveAnchor(text, ann);
    return own || { start, end: start + place.length };
  }
  return null;
}
