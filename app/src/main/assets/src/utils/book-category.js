/* ===================================================================
   bookCategory — classifies a bookId into OT/NT/Other (Matthew study) categories
   ===================================================================
   Bundled into bundle-b via _entry-b.js.
   Bundled helpers (P5e):
   - bookCategory
   - tongueOf, tongueAt
   =================================================================== */

import { BIBLE_BOOKS } from '../data/canon-books.js';

/**
 * Classify a Bible book by canon, whether the Bible's text is on the page or not (index.html's OT_BOOK_IDS is
 * empty until then). Unknown bookIds fall through to "New Testament".
 *
 * @param {string} bookId  e.g. 'genesis', 'matthew', 'revelation'
 * @returns {'Old Testament' | 'New Testament'}
 */
export function bookCategory(bookId) {
  return tongueOf(bookId) === 'Hebrew' ? 'Old Testament' : 'New Testament';
}

/** The language a book was written in: the first 39 are the Old Testament. Known before the Bible's text is on the page.
 *  @param {string} bookId @returns {'Hebrew' | 'Greek'} */
export const tongueOf = (bookId) => (BIBLE_BOOKS.findIndex(([id]) => id === bookId) >>> 0 < 39 ? 'Hebrew' : 'Greek');

/** The chapters of the Old Testament that are in Aramaic, from verse to verse (408 is 4:8). Genesis 31:47 and Daniel 2:4 are partly so,
 *  and stay Hebrew. @type {Record<string, number[]>} */
const ARAMAIC = { ezra: [408, 618, 712, 726], jeremiah: [1011, 1011], daniel: [205, 728] };

/** The language a verse was written in; of a chapter named without a verse, the one it begins in.
 *  @param {{ bookId: string, chapter: any, verse?: any }} place @returns {'Hebrew' | 'Greek' | 'Aramaic'} */
export const tongueAt = ({ bookId, chapter, verse }) => {
  const at = chapter * 100 + (verse | 0), [from, to, again, last] = ARAMAIC[bookId] || [];
  return (at >= from && at <= to) || (at >= again && at <= last) ? 'Aramaic' : tongueOf(bookId);
};
