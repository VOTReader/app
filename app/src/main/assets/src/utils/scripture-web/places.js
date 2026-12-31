/* ═══════════════════════════════════════════════════════════════════════
   scripture-web/places — what a place of the web is called and where it opens
   in the reader: a verse, a stretch of them, a chapter, a link's end. Below
   describe.js, shelves.js and panel-model.js, which all name places
   (Cluster F, bundle-d).
   ═══════════════════════════════════════════════════════════════════════ */

import { chapterName, psalmName } from '../chapter-name.js';

/** A LinkEndpoint's own label, falling back to its key. */
export function endpointLabel(ep) {
  return ep ? psalmName(ep.label || ep.key) : '';
}

/**
 * The reader endpoint of a Bible verse the graph knows (the panel's "Open in reader ›" and a row's
 * Open), or of a passage, that verse and `more` after it: the jump flashes every one.
 * @param {{bookId:string, chapter:number, verse:number, label:string}} ref @param {number} [more]  none for undefined or NaN
 */
export function verseEndpoint(ref, more) {
  return {
    type: 'bible',
    key: 'bible:' + ref.bookId + ':' + ref.chapter + ':' + ref.verse,
    bookId: ref.bookId, chapter: ref.chapter, verse: ref.verse, verseEnd: more ? ref.verse + more : undefined, label: ref.label,
  };
}

/**
 * A verse range's name from its first and last refs, with the ASCII hyphen (Permanent Rule 1):
 * "John 3:16-18", "John 3:16-4:2", and across books "Ruth 4:22-1 Samuel 1:1" (panel-model.js
 * passageLabel names a letter's passages the same way).
 * @param {any} a  the first verse's ref (pick.js refOfVerse)
 * @param {any} b  the last verse's ref
 * @param {any} [g]  the web: with it whole chapters are named by their numbers, as the go-to names them ("Matthew 5-7")
 * @returns {string}
 */
export function rangeLabel(a, b, g) {
  if (!b || (b.bookId === a.bookId && b.chapter === a.chapter && b.verse === a.verse)) return a.label;
  if (b.bookId !== a.bookId) return a.label + '-' + b.label;
  if (g && b.chapter > a.chapter && a.verse === 1 && b.verse === g.chapters[b.chapterIndex][3]) return chapterName(g.books[g.chapters[a.chapterIndex][0]].title, a.chapter + '-' + b.chapter);
  return a.label + '-' + (b.chapter === a.chapter ? String(b.verse) : b.chapter + ':' + b.verse);
}

/** Where "Open in reader" goes for a whole chapter: it covers every verse, so arriving flashes the
 * chapter and not one line. @param {any} book @param {number} chapter @param {number} verses */
export function chapterEndpoint(book, chapter, verses) {
  return {
    type: 'bible', key: 'bible:' + book.id + ':' + chapter + ':1',
    bookId: book.id, chapter, verse: 1, verseEnd: verses, label: chapterName(book.title, chapter),
  };
}
