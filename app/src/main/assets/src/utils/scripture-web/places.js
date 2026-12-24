/* ═══════════════════════════════════════════════════════════════════════
   scripture-web/places — what a place of the web is called and where it opens
   in the reader: a verse, a stretch of them, a chapter, a link's end. Below
   describe.js, shelves.js and panel-model.js, which all name places
   (Cluster F, bundle-d). resolveVerseText is a free global, asked at call time.
   ═══════════════════════════════════════════════════════════════════════ */

import { chapterName } from '../chapter-name.js';

/** A LinkEndpoint's own label, falling back to its key. */
export function endpointLabel(ep) {
  if (!ep) return '';
  return ep.label || ep.key || '';
}

/** Verse text via the app's own resolver, once the Bible corpus has landed. */
export function verseTextFor(ref) {
  if (typeof resolveVerseText !== 'function') return '';
  try {
    const t = resolveVerseText({ type: 'bible', bookId: ref.bookId, chapter: ref.chapter, verse: ref.verse });
    return t || '';
  } catch (_e) { return ''; }
}

/**
 * The reader endpoint of one Bible verse the graph knows (the panel's "Open in reader ›" and a
 * row's Open): one verse, so the jump flashes that verse.
 * @param {{bookId:string, chapter:number, verse:number, label:string}} ref
 */
export function verseEndpoint(ref) {
  return {
    type: 'bible',
    key: 'bible:' + ref.bookId + ':' + ref.chapter + ':' + ref.verse,
    bookId: ref.bookId, chapter: ref.chapter, verse: ref.verse, label: ref.label,
  };
}

/**
 * A verse range's name from its first and last refs, with the ASCII hyphen (Permanent Rule 1):
 * "John 3:16-18", "John 3:16-4:2", and across books "Ruth 4:22-1 Samuel 1:1" (panel-model.js
 * passageLabel names a letter's passages the same way).
 * @param {any} a  the first verse's ref (pick.js refOfVerse)
 * @param {any} b  the last verse's ref
 * @returns {string}
 */
export function rangeLabel(a, b) {
  if (!b || (b.bookId === a.bookId && b.chapter === a.chapter && b.verse === a.verse)) return a.label;
  if (b.bookId !== a.bookId) return a.label + '-' + b.label;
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
