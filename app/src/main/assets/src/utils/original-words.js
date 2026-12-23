// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   original-words — the Hebrew or Greek of a passage, word by word (bundle-b)
   ═══════════════════════════════════════════════════════════════════════
   tools/gen-original-words.py writes a file of words for each book of the
   Bible (src/data/words-<book>.js) and Strong's dictionary for each tongue
   (src/data/strongs-hebrew.js, strongs-greek.js). A book's file and its
   dictionary are put on the page the first time somebody asks for a verse of
   that book. Verses have the KJV's numbers, like every edition here.

   In bundle-b for its room (_entry-b.js puts it on window as OriginalText);
   what draws it is ui/components/OriginalWords.jsx.
   ═══════════════════════════════════════════════════════════════════════ */

import { addScript } from './add-script.js';
import { tongueOf } from './book-category.js';

/** @typedef {{ text: string, sound: string, english: string, no: string, grammar: string, root?: string, said?: string,
 *   entry?: string, kjv?: string, count?: string }} OriginalWord  `no`: Strong's number ("G25"), '' for a word he gives
 *   none, as "to him" in Hebrew; from `root` on, his entry for it */

/** The Study Bible's Matthew has the plain Matthew's words. @param {string} id */
const wordsOf = (id) => (id === 'matthew' ? 'matthew-plain' : id);

export const OriginalText = {
  /** Put a book's words and its dictionary on the page, once. @param {string} bookId @returns {Promise<any>} */
  load(bookId) {
    const w = /** @type {any} */ (window), id = wordsOf(bookId), tongue = tongueOf(id);
    return Promise.all([
      (w.ORIGINAL_WORDS || {})[id] || new Promise((done, fail) => addScript('src/data/words-' + id + '.js', () => done(id), () => fail(id))),
      (w.STRONGS || {})[tongue[0]] || new Promise((done, fail) => addScript('src/data/strongs-' + tongue.toLowerCase() + '.js', () => done(id), () => fail(id))),
    ]);
  },

  /**
   * The verses of a passage, each with its words in the order they stand; [] until `load` has brought the book.
   * @param {import('./verse-about.js').VersePart} part @returns {{ n: number, words: OriginalWord[] }[]}
   */
  verses({ bookId, chapter, verse, verseEnd }) {
    const w = /** @type {any} */ (window), id = wordsOf(bookId), tongue = tongueOf(id)[0];
    const book = (w.ORIGINAL_WORDS || {})[id], dict = (w.STRONGS || {})[tongue];
    if (!book || !dict) return [];
    const words = book.words || (book.words = book.w.split('\n'));
    const entries = dict.entries || (dict.entries = dict.e.split('\n'));
    return book.c[chapter - 1].split(';').slice(verse - 1, verseEnd).map((/** @type {string} */ line, /** @type {number} */ i) => ({
      n: verse + i,
      words: line.split(' ').map((k) => {
        const [text, sound, english, no, g] = words[parseInt(k, 36)].split('|');
        const [root, said, entry, kjv, count] = no ? entries[no].split('|') : [];
        return { text, sound, english, no: no && tongue + no, grammar: dict.g[g], root, said, entry, kjv, count };
      }),
    }));
  },

  /** Which word a place in the verse's text is on: they lie one after another, a space between them unless a hyphen (maqqef) ends one.
   *  @param {OriginalWord[]} words @param {number} offset */
  wordAt(words, offset) {
    let end = 0;
    return Math.max(0, words.findIndex((w) => (end += w.text.length + (w.text.endsWith('\u05be') ? 0 : 1)) > offset));
  },
};
