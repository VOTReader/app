/* What the read marks are, so a count can say it in the mock's plain words ("1 letter read") without
   saying something untrue: every mark a letter-like collection's -> 'letter', every mark a chapter ->
   'chapter', a mix (or nothing) -> null. A read key is `${VERSION_ID}:${bid}:${cid}` (useMarkAsRead), and a
   collection's marks use its readKey as the bid; the Bible's use a book id, which no readKey equals. */
import { indexOfPlace, placeOfKey } from './reading-order.js';

/* The read marks a count shows. Settings > Reading progress counts only the books in its table: no Answers topics
   (v1:answers:*; SettingsScreen, sweep v075), and no page the app no longer has: the letters of Hidden Manna, which left it on
   2026-12-25, may still have a reader's marks. The Library's Progress line and the Progress screen count the same marks, so
   one number is said everywhere. */
const UNCOUNTED_READ_BIDS = ['answers', 'holy-days'];   // a Holy Days letter is counted where it comes from
/** Does the app have the page a read mark is on? @param {string} k 'v1:volume-one:chosen-by-god' */
export const isPageHere = (k) => indexOfPlace(placeOfKey(k.slice(k.indexOf(':') + 1))) >= 0;
/** @param {Record<string, any> | null | undefined} readItems @returns {Record<string, any>} */
export function countedReads(readItems) {
  return Object.fromEntries(Object.entries(readItems || {}).filter(([k]) => !UNCOUNTED_READ_BIDS.includes(k.split(':')[1]) && isPageHere(k)));
}

/** @param {Record<string, any> | null | undefined} readItems @returns {'letter' | 'chapter' | null} */
export function readKind(readItems) {
  const keys = Object.keys(readItems || {});
  if (!keys.length) return null;
  const byRead = (typeof COL_BY_READ_KEY !== 'undefined') ? COL_BY_READ_KEY : null;
  if (!byRead) return null;
  let letters = 0;
  for (const k of keys) { if (k.split(':').some((s) => byRead.has(s))) letters++; }
  return letters === keys.length ? 'letter' : letters === 0 ? 'chapter' : null;
}

/** The words after the count: "letter read" / "chapters read", or the mixed form given. */
/** @param {number} n @param {'letter' | 'chapter' | null} kind @param {string} mixedOne @param {string} mixedMany */
export function readWords(n, kind, mixedOne, mixedMany) {
  if (kind) return kind + (n === 1 ? '' : 's') + ' read';
  return n === 1 ? mixedOne : mixedMany;
}
