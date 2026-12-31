/* link-end: what one end of a link says of itself wherever a link is shown (the card in "Links here", the row in
   Yours > Links): its name, where it is, and its words. */

import { psalmName } from './chapter-name.js';
import { bookCategory } from './book-category.js';
import { normalizeExcerptDisplay } from './excerpt-display.js';
import { resolveVerseText } from '../data/scripture-resolution.js';
import { gapsIn, inReadersBible, readersBible, translationLabel, wordsOf } from '../data/translations.js';

/** @param {any} ep @returns {string} */
export const endName = (ep) => psalmName(ep && ep.label) || '(no longer here)';

const bare = (/** @type {any} */ s) => String(s || '').replace(/\s+/g, '');

/** A whole verse, or several, and no words chosen in one (endWords). @param {any} ep @param {any} [nkjv] */
const isWhole = (ep, nkjv = resolveVerseText(ep)) => ep.type === 'bible' && (ep.start == null ? String(ep.key).split(':').length < 5 : bare(ep.text) === bare(nkjv));

/** Where it is, beside its name (and whose words a verse is in, where the reader's own Bible has not that verse, or no New Testament);
 * nothing for a journal entry, whose name says it. @param {any} ep @returns {string} */
export function endPlace(ep) {
  if (!ep) return '';
  if (ep.type === 'bible') {
    const own = readersBible(), read = own === 'orig' ? 'nkjv' : own, name = translationLabel(read);
    const whose = ep.verse && isWhole(ep) ? wordsOf(name, ep.bookId, ep.chapter, +ep.verse, +ep.verseEnd || +ep.verse, read) : name;
    return bookCategory(ep.bookId) + (whose === name ? '' : ' · ' + whose);
  }
  if (ep.type === 'study') return 'Matthew Study Bible';
  if (ep.type === 'study-letter') return ep.collection ? studyShortTitle(ep.collection) : 'Bible Study';
  if (ep.type === 'letter') return ep.collection || 'Letter';
  if (ep.type === 'wtlb') return ep.collection || 'Words To Live By';
  if (ep.type === 'blessed') return 'The Blessed';
  if (ep.type === 'holy-days') return 'Holy Days';
  return '';
}

/**
 * Its words: those chosen in a text, as they were chosen; a whole verse or several in the reader's own Bible, whichever
 * they read when the link was made. Of a verse they were chosen in the verse picker, whose key says from where to where
 * ("bible:john:3:16:12-40"), or on the page (`start`), where a verse taken by its number is all the NKJV has of it. Of a verse
 * that Bible has not (data/translations.js wordsAt), what its page says.
 * @param {any} ep @returns {string}
 */
export function endWords(ep) {
  if (!ep) return '';
  const nkjv = resolveVerseText(ep), whole = isWhole(ep, nkjv);
  if (whole && ep.verse) {
    const ns = [+ep.verse];
    while (ns[ns.length - 1] < ep.verseEnd) ns.push(ns[ns.length - 1] + 1);
    const gaps = gapsIn(ep.bookId, ep.chapter, ns, readersBible());
    if (ns.every((n) => gaps[n])) return gaps[ns[0]].words;
  }
  return normalizeExcerptDisplay((whole ? resolveVerseText(ep, inReadersBible(ep.bookId, ep.chapter)) || ep.text : ep.text || nkjv) || '');
}
