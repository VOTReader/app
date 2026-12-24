/* ===================================================================
   bookCategory — classifies a bookId into OT/NT/Other (Matthew study) categories
   ===================================================================
   Bundled into bundle-b via _entry-b.js.
   Bundled helpers (P5e):
   - bookCategory
   - tongueOf
   =================================================================== */

import { BIBLE_BOOKS } from '../data/canon-books.js';

/**
 * Classify a Bible book by canon. Reads index.html's `OT_BOOK_IDS`, with its
 * `_OT_BOOKS_INLINE` for a caller that runs before that is declared. Unknown
 * bookIds fall through to "New Testament".
 *
 * @param {string} bookId  e.g. 'genesis', 'matthew', 'revelation'
 * @returns {'Old Testament' | 'New Testament'}
 */
export function bookCategory(bookId) {
  var ot = (typeof OT_BOOK_IDS !== 'undefined') ? OT_BOOK_IDS : _OT_BOOKS_INLINE;
  return ot.has(bookId) ? 'Old Testament' : 'New Testament';
}

/** The language a book was written in: the first 39 are the Old Testament. Known before the Bible's text is on the page.
 *  @param {string} bookId @returns {'Hebrew' | 'Greek'} */
export const tongueOf = (bookId) => (BIBLE_BOOKS.findIndex(([id]) => id === bookId) >>> 0 < 39 ? 'Hebrew' : 'Greek');

