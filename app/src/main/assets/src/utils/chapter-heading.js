/* What a chapter of the Bible is called where it is named outside its own page (Listen, Up next, Saved, History, a shared
   link's card, search): the heading its page shows, with the Names restored unless that is off in Settings, and the
   apostrophe of the verses under it. Each of those places read the plain heading by itself, so "YahuShua Greater Than
   Moses" was "Jesus Greater Than Moses" in Listen and on the card (12-25). */

/** The headings are kept with a typewriter's apostrophe; they show the one the verses under them have. @param {string} t */
export const apostrophes = (t) => t.replace(/'/g, '’');

const namesOn = () => { const s = typeof StateStore !== 'undefined' ? StateStore.get() : null; return !(s && s.settings && s.settings.restoredNames === false); };

/** A book's headings with the Names restored (books-restored.js), or null: it has none, or the reader wants none. @param {any} on @param {string} bookId */
export const restoredBook = (on, bookId) => (on && typeof BOOKS_RESTORED !== 'undefined' && BOOKS_RESTORED[bookId]) || null;

/** @param {any} books @param {string} bookId @param {any} num */
const chapterIn = (books, bookId, num) => {
  const book = books && (bookId === 'matthew' ? books.MATTHEW : books.BOOKS && books.BOOKS[bookId]);
  return (book && (book.chapters || []).find((/** @type {any} */ c) => c.num === Number(num))) || null;
};

/**
 * A chapter's heading, or, given `own`, one of those inside it. '' (or `own` as it is) while the Bible is not in memory.
 * @param {string} bookId the app's own: 'matthew-plain' is the Bible's Matthew, 'matthew' the Study Bible's, whose headings are Timothy's
 * @param {any} num @param {string} [own] a heading inside the chapter, as books.js has it @param {any} [from] where the books are (tools/link-pages.mjs)
 */
export function chapterHeading(bookId, num, own = '', from = globalThis) {
  const plain = chapterIn(from, bookId, num);
  const named = namesOn() && bookId !== 'matthew' ? chapterIn({ BOOKS: from.BOOKS_RESTORED }, bookId, num) : null;
  if (!own) return apostrophes((named && named.title) || (plain && plain.title) || '');
  const at = plain && named ? (plain.sections || []).findIndex((/** @type {any} */ s) => s.heading === own) : -1;
  return apostrophes((at >= 0 && ((named.sections || [])[at] || {}).heading) || own);
}
