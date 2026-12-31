/* ===================================================================
   day-words: the months, a day written out, a day's key
   ===================================================================
   Both bundles need these (the journal's helpers stand in bundle-b, the
   lists, the plans and the search in bundle-d), so this file remembers
   nothing: tools/check-bundle-state.test.js. How long ago something was
   is utils/dates.js.
   =================================================================== */

/** Full month names, in English whatever the phone's language is. */
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * The reader's own calendar day in words: "July 3, 2026". No stamp gives ''.
 * @param {number | null | undefined} ts  epoch ms
 * @returns {string}
 */
export function dateWords(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return MONTHS[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
}

/**
 * The reader's own calendar day as a key: "2026-07-03". toISOString is UTC: an evening in the Americas is tomorrow
 * there, and a backup made then was named for the day after (lw1).
 * @param {Date} d
 * @returns {string}
 */
export function dayKey(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
