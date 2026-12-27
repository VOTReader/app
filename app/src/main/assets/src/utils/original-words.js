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

/** Its letters alone: no points, accents, stops or spaces. @param {string} text */
const letters = (text) => text.normalize('NFD').replace(/[^\u0391-\u03c9\u05d0-\u05ea]/g, '');
/** The Study Bible's Matthew has the plain Matthew's words. @param {string} id */
const wordsOf = (id) => (id === 'matthew' ? 'matthew-plain' : id);
const w = /** @type {any} */ (window);
/** @param {(done: () => void, fail: () => void) => void} put @returns {Promise<void>} */
const once = (put) => new Promise((done, fail) => put(/** @type {any} */ (done), fail));

export const OriginalText = {
  /** Put a book's words and its dictionary on the page, once. @param {string} bookId @returns {Promise<any>} */
  load(bookId) {
    const id = wordsOf(bookId);
    return Promise.all([w.ORIGINAL_WORDS?.[id] || once((done, fail) => addScript('src/data/words-' + id + '.js', done, fail)), OriginalText.loadEntry(tongueOf(id))]);
  },

  /** Put the dictionary a word is in on the page, once. @param {string} no its number, or its tongue's name @returns {Promise<any>} */
  loadEntry: (no) => Promise.resolve(w.STRONGS?.[no[0]] || once((done, fail) => addScript('src/data/strongs-' + (no[0] === 'G' ? 'greek' : 'hebrew') + '.js', done, fail))),

  /** Strong's entry for a number ("G25"): null when he has none, undefined until its dictionary is on the page.
   *  @param {string} no @returns {any} */
  entry(no) {
    const dict = w.STRONGS?.[no[0]];
    if (!dict) return undefined;
    const [root, said, entry, kjv, count] = ((dict.entries ||= dict.e.split('\n'))[no.slice(1)] || '').split('|');
    return root ? { no, root, said, entry, kjv, count } : null;
  },

  /**
   * The verses of a passage, each with its words in the order they stand; [] until `load` has brought the book.
   * @param {import('./verse-about.js').VersePart} part @returns {{ n: number, words: OriginalWord[] }[]}
   */
  verses({ bookId, chapter, verse, verseEnd }) {
    const id = wordsOf(bookId), tongue = tongueOf(id)[0], book = w.ORIGINAL_WORDS?.[id], dict = w.STRONGS?.[tongue];
    if (!book || !dict) return [];
    const words = (book.words ||= book.w.split('\n'));
    return book.c[chapter - 1].split(';').slice(verse - 1, verseEnd).map((/** @type {string} */ line, /** @type {number} */ i) => ({
      n: verse + i,
      words: line.split(' ').map((k) => {
        const [text, sound, english, no, g] = words[parseInt(k, 36)].split('|');
        return { text, sound, english, no, grammar: dict.g[g], ...(no && OriginalText.entry(tongue + no)) };
      }),
    }));
  },

  /** Which of a passage's words a place in `run` is on: some or all of its words, as they stand where they were tapped (a mark's, or
   *  unpointed). They are found by their letters; -1 when the passage does not have them.
   *  @param {OriginalWord[]} words @param {number} offset @param {string} run */
  wordAt(words, offset, run) {
    let all = '';
    const ends = words.map((w) => (all += letters(w.text)).length), said = letters(run);
    const wordOf = (/** @type {number} */ at) => ends.findIndex((e) => e > at);
    const found = [];
    for (let at = all.indexOf(said); at >= 0; at = all.indexOf(said, at + 1)) found.push(at);
    const whole = found.filter((at) => (!at || ends.includes(at)) && ends.includes(at + said.length));   // not the end of a longer word
    const from = whole.find((at) => words[wordOf(at)].text.includes(run)) ?? whole[0] ?? found[0];
    const before = letters(run.slice(0, offset)).length;
    return from >= 0 ? wordOf(from + (letters(run.charAt(offset)) ? before : Math.max(0, before - 1))) : -1;
  },
};
