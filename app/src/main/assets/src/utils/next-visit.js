/* ═══════════════════════════════════════════════════════════════════════
   next-visit — the page after a visit he has finished
   ═══════════════════════════════════════════════════════════════════════
   Continue goes on with the newest page in the reader's History. Read to its
   end, that page has nothing left to go on with: he who read John 15 this
   morning wants John 16. A History row says so of itself (`done`, HistoryStore
   finish); this names the page after it, in the reading order, as a History
   row, so Continue says it and opens it as it does any other.
   ═══════════════════════════════════════════════════════════════════════ */

import { COL_BY_INDEX_SC, COL_BY_KEY } from '../data/scripture-resolution.js';
import { MATTHEW_STUDY, indexOfPlace, nextPlace, placeKey, placeName, sectionOf } from './reading-order.js';

/** The page a History row names, or null. @param {any} e @returns {import('./reading-order.js').Place | null} */
function placeOfVisit(e) {
  if (e.type === 'chapter') {
    return e.bookId === 'matthew' ? { kind: 'study', studyId: MATTHEW_STUDY, chapterId: Number(e.chapterNum) }
      : { kind: 'bible', bookId: e.bookId, chapter: Number(e.chapterNum) };
  }
  if (e.type === 'study-chapter') return { kind: 'study', studyId: e.studyId, chapterId: e.studyChapterId };
  const col = COL_BY_INDEX_SC.get(e.volumeScreen);
  return col ? { kind: 'letter', col: col.volKey, id: e.letterId } : null;
}

/** The read record's key for the page a History row names, a study's part too ("v1:genesis:17"), or null. @param {any} e */
export function recordOf(e) {
  const key = placeKey(placeOfVisit(e));
  return key && 'v1:' + key;
}

/** A visit to a page the app has no more (a letter the author took back): History keeps it, and there is nothing in it to go on
 *  with. @param {any} e */
export function isGone(e) {
  const place = placeOfVisit(e);
  return !!place && indexOfPlace(place) < 0;
}

/**
 * A page as a History row would hold it. null for a page in no order, and for one that is not to be read (the Garden's door).
 * @param {import('./reading-order.js').Place | null} place @returns {any}
 */
export function visitOf(place) {
  const shelf = sectionOf(place);
  if (!place || !shelf) return null;
  const { title } = placeName(place);
  if (place.kind === 'bible') return { type: 'chapter', bookId: place.bookId, bookTitle: shelf.label, chapterNum: place.chapter };
  if (place.kind === 'letter') return { type: 'letter', letterId: place.id, letterTitle: title, volumeScreen: COL_BY_KEY.get(place.col).indexScreen };
  if (place.kind !== 'study') return null;
  if (place.studyId === MATTHEW_STUDY) return { type: 'chapter', bookId: 'matthew', bookTitle: 'Matthew', chapterNum: place.chapterId };
  return { type: 'study-chapter', studyId: place.studyId, studySlug: place.studyId, studyTitle: shelf.label, studyChapterId: place.chapterId, chapterTitle: title };
}

/**
 * The page after a visit, as such a row; `next`: not one he comes back to, so it opens to be read. null at the end of the order too.
 * @param {any} entry @returns {any}
 */
export function nextVisit(entry) {
  const row = visitOf(nextPlace(placeOfVisit(entry)));
  return row && { ...row, next: true };
}
