// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   whole-verse — whether a mark was made on a whole verse (2026-12-24)
   ═══════════════════════════════════════════════════════════════════════
   A mark is kept by its words, and another Bible has other words: a verse marked in the NKJV was bare in the KJV. A mark on the
   whole verse is on that verse in every Bible, so the page draws it there too (annotation-engine.jsx); one on some of its
   words is a dotted line under it.

   A mark made since says so itself (`whole`, SelectionToolbar.jsx). An older one is held against the verse in the NKJV, which is
   always at hand: it is whole when it has the same words, the names as they are or restored. Nothing nearer than that will do:
   "about as long, with the same end" took a mark that stopped a few words early for the whole in one of 200, and painted words
   nobody had marked (measured on every verse of thirteen Bibles). In doubt it is not whole, and gets the dotted line.
   ═══════════════════════════════════════════════════════════════════════ */

import { resolveVerseText } from '../data/scripture-resolution.js';
import { wordsIn } from '../renderer/word-char.js';

/** These two change places in the ASV, the BSB and the NET. Every other verse has the same number in all the Bibles here. */
const SWAPPED = /^bible:philippians:1:1[67]$/;
/** @param {string} text */
const words = (text) => wordsIn(text.toLowerCase().replace(/[’']/g, '')).join(' ').replace(/(the )?(jesus|christ|yahushua|(ha)?mashiach)/g, '*');

/** @param {string} key a verse's @param {{ start: number, text?: string, whole?: number }} ann a mark on it @returns {boolean} */
export function marksWholeVerse(key, ann) {
  if (SWAPPED.test(key)) return false;
  if (ann.whole) return true;
  const [type, bookId, chapter, verse] = key.split(':');
  const all = type === 'bible' && ann.start < 3 && words(resolveVerseText({ type, bookId, chapter: +chapter, verse: +verse }));
  return !!all && all === words(ann.text || '');
}
