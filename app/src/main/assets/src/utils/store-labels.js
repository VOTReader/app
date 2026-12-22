// @ts-check
/* store-labels — a store's name in the reader's words (data-3: the backup toast and the
   storage banner name a store this device could not read). Stateless; any bundle. */

/** data-3: a store's name in the reader's words (the store id when it has none). */
const STORE_LABELS = /** @type {Record<string, string>} */ ({
  'journal media': 'journal photos and voice notes',
  'song-votes': 'liked songs',
  'vot-history': 'reading history', 'vot-journal': 'journal', 'vot-annotations': 'highlights', 'vot-notes': 'notes',
  'vot-links': 'links', 'vot-bookmarks': 'bookmarks', 'vot-notebooks': 'notebooks', 'vot-journal-notebooks': 'journal notebooks',
  'vot-state': 'settings and your place', 'vot-reading-plans': 'reading plans', 'vot-audio-library': 'saved recordings',
});
/** @param {string} name */
export const storeLabel = (name) => STORE_LABELS[name] || name;

/** Several stores in one phrase, "notes, links and journal"; one without a name of its own is "other data", said once.
 * @param {string[]} names @returns {string} */
export function storeNames(names) {
  const words = names.map((n) => STORE_LABELS[n] || 'other data').filter((w, i, all) => all.indexOf(w) === i);
  return words.length > 1 ? words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1] : words[0] || '';
}
