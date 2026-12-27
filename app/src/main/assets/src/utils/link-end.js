/* link-end: what one end of a link says of itself wherever a link is shown (the card in "Links here", the row in
   Yours > Links): its name, where it is, and its words. */

import { psalmName } from './chapter-name.js';
import { bookCategory } from './book-category.js';
import { normalizeExcerptDisplay } from './excerpt-display.js';
import { resolveVerseText } from '../data/scripture-resolution.js';
import { inReadersBible } from '../data/translations.js';

/** @param {any} ep @returns {string} */
export const endName = (ep) => psalmName(ep && ep.label) || '(no longer here)';

/** Where it is, beside its name; nothing for a journal entry, whose name says it. @param {any} ep @returns {string} */
export function endPlace(ep) {
  if (!ep) return '';
  if (ep.type === 'bible') return bookCategory(ep.bookId);
  if (ep.type === 'study') return 'Matthew Study Bible';
  if (ep.type === 'study-letter') return ep.collection || 'Bible Study';
  if (ep.type === 'letter') return ep.collection || 'Letter';
  if (ep.type === 'wtlb') return ep.collection || 'Words To Live By';
  if (ep.type === 'blessed') return 'The Blessed';
  if (ep.type === 'holy-days') return 'Holy Days';
  return '';
}

const bare = (/** @type {any} */ s) => String(s || '').replace(/\s+/g, '');

/**
 * Its words: those chosen in a text, as they were chosen; a whole verse or several in the reader's own Bible, whichever
 * they read when the link was made. Of a verse they were chosen in the verse picker, whose key says from where to where
 * ("bible:john:3:16:12-40"), or on the page (`start`), where a verse taken by its number is all the NKJV has of it.
 * @param {any} ep @returns {string}
 */
export function endWords(ep) {
  if (!ep) return '';
  const nkjv = resolveVerseText(ep);
  const whole = ep.type === 'bible' && (ep.start == null ? String(ep.key).split(':').length < 5 : bare(ep.text) === bare(nkjv));
  return normalizeExcerptDisplay((whole ? resolveVerseText(ep, inReadersBible(ep.bookId, ep.chapter)) || ep.text : ep.text || nkjv) || '');
}
