/* link-end: what one end of a link says of itself wherever a link is shown (the card in "Links here", the row in
   Yours > Links): its name, where it is, and its words. */

import { psalmName } from './chapter-name.js';
import { bookCategory } from './book-category.js';
import { normalizeExcerptDisplay } from './excerpt-display.js';
import { resolveVerseText } from '../data/scripture-resolution.js';
import { bibleFor, gapsIn, inReadersBible, readersBible, translationLabel } from '../data/translations.js';

/** @param {any} ep @returns {string} */
export const endName = (ep) => psalmName(ep && ep.label) || '(no longer here)';

/** A whole verse, or several: no words chosen in one. @param {any} ep */
const isWhole = (ep) => ep.type === 'bible' && ep.start == null && String(ep.key).split(':').length < 5;

/** Where it is, beside its name (and the Bible its words are read from, where the reader's own has no New Testament); nothing for a
 * journal entry, whose name says it. @param {any} ep @returns {string} */
export function endPlace(ep) {
  if (!ep) return '';
  if (ep.type === 'bible') {
    const own = readersBible(), read = bibleFor(own, ep.bookId);
    return bookCategory(ep.bookId) + (read !== own && ep.verse && isWhole(ep) ? ' · ' + translationLabel(read) : '');
  }
  if (ep.type === 'study') return 'Matthew Study Bible';
  if (ep.type === 'study-letter') return ep.collection || 'Bible Study';
  if (ep.type === 'letter') return ep.collection || 'Letter';
  if (ep.type === 'wtlb') return ep.collection || 'Words To Live By';
  if (ep.type === 'blessed') return 'The Blessed';
  if (ep.type === 'holy-days') return 'Holy Days';
  return '';
}

/**
 * Its words: those chosen in a text, as they were chosen; a whole verse or several in the reader's own Bible, whichever
 * they read when the link was made. Of a verse they were chosen on the page (`start`) or in the verse picker, whose key
 * says from where to where ("bible:john:3:16:12-40"). Of a verse that Bible has not (data/translations.js wordsAt), what its page says.
 * @param {any} ep @returns {string}
 */
export function endWords(ep) {
  if (!ep) return '';
  const whole = isWhole(ep);
  if (whole && ep.verse) {
    const ns = [+ep.verse];
    while (ns[ns.length - 1] < ep.verseEnd) ns.push(ns[ns.length - 1] + 1);
    const gaps = gapsIn(ep.bookId, ep.chapter, ns, readersBible());
    if (ns.every((n) => gaps[n])) return gaps[ns[0]].words;
  }
  return normalizeExcerptDisplay((!whole && ep.text) || resolveVerseText(ep, whole ? inReadersBible(ep.bookId, ep.chapter) : undefined) || ep.text);
}
