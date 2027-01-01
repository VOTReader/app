/* ═══════════════════════════════════════════════════════════════════════
   written-refs: the places of Scripture in a reader's own words
   ═══════════════════════════════════════════════════════════════════════
   "Compare with Isa. 40:31" in a note, "read Psalm 23 this morning" in the
   journal: found where they stand, so they open as a cite in a letter does.
   His words are not touched. Known from the canon alone (canon-books.js), so
   a page is drawn the same before the Bible has loaded as after.

   Sure rather than clever: a name written whole, or a usual short one with a
   verse ("Rom 8:28"), and "Ps 23". "Mark 7 boxes" is a chapter to it; "mark 7" and
   "my job 2" are not, and neither is a chapter the book does not have.
   ═══════════════════════════════════════════════════════════════════════ */

import { BIBLE_BOOKS } from '../data/canon-books.js';
import { BOOK_ALIASES } from '../data/scripture-resolution.js';

/** Every book by its name with no spaces ("1john"): its id for a link, and its chapters. @type {Map<string, { id: string, chapters: number }>} */
const BOOKS = new Map(BIBLE_BOOKS.map(([id, title, chapters]) => [title.toLowerCase().replace(/ /g, ''), { id: id.replace('-plain', ''), chapters }]));
const WHOLE = /** @type {Record<string, string>} */ ({ psalm: 'psalms', songofsongs: 'songofsolomon' });
const TWO_LETTERS = /^(?:ps|mt|mk|lk|jn)$/;

const REF = /(^|[^\w:])((?:([123]) ?|(I{1,3}) )?(song of (?:solomon|songs)|[a-z]{2,15})(\.?) (\d{1,3})(?::(\d{1,3})(?:ff?\b|[a-c]\b)?(?: ?[-–] ?(\d{1,3})(:\d{1,3})?[a-c]?)?| ?[-–] ?\d{1,3})?)(?![\d\w:])/gi;

/**
 * @param {string} text
 * @returns {{ at: number, to: number, go: { type: 'bible', bookId: string, chapter: number, verse?: number, verseEnd?: number } }[]}
 */
export function writtenRefs(text) {
  /** @type {ReturnType<typeof writtenRefs>} */
  const out = [];
  if (!text || !/\d/.test(text)) return out;
  REF.lastIndex = 0;
  for (let m = REF.exec(text); m; m = REF.exec(text)) {
    const [, before, whole, nth, roman, word, dot, ch, v, end, far] = m;
    const name = (roman ? roman.length : nth || '') + word.toLowerCase().replace(/ /g, '');
    const written = BOOKS.get(WHOLE[name] || name);
    const short = !written && (v || word === 'Ps') && /^[A-Z]/.test(word) && (dot || word.length > 2 || TWO_LETTERS.test(name)) ? BOOKS.get(BOOK_ALIASES[name]) : undefined;
    const book = written || short;
    // "Jude 3" is its verse 3: the book has one chapter.
    const only = book && book.chapters === 1 && !v;
    const chapter = only ? 1 : +ch, verse = only ? +ch : +(v || 0);
    if (!book || !chapter || chapter > book.chapters || verse > 176 || !(v || /^[A-Z]/.test(word) || /^psalms?$/.test(name))) {
      REF.lastIndex = m.index + before.length + 1;   // "verse 1 Genesis 3:4": the 1 was not the book's
      continue;
    }
    const at = m.index + before.length;
    out.push({ at, to: at + whole.length, go: { type: 'bible', bookId: book.id, chapter, ...(verse ? { verse } : {}), ...(end && !far && +end > verse ? { verseEnd: +end } : {}) } });
  }
  return out;
}
