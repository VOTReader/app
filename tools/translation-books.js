/* The books a translation has, by its line in TRANSLATION_OPTIONS. Apart from translation-lines.js, which sync-sw-version.js reads: that one
   needs nothing but index.html. */
import { BIBLE_BOOKS } from '../app/src/main/assets/src/data/canon-books.js';

/** All 66, or the Old Testament's 39 where the line says `ot`. @param {{ ot?: boolean }} line @returns {string[]} */
export const booksOf = (line) => BIBLE_BOOKS.map(([id]) => id).slice(0, line.ot ? 39 : 66);
