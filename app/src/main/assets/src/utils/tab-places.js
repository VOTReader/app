// @ts-check
/* Where the reader was in a page, over all his tabs. Each tab keeps its own places (use-scroll-memory.js), and they went with
   it: a letter half read last night, its tab closed, opened at its beginning under a "29% read" (12-23).
     withPlacesOf  tabs that are closed leave what was read in them to one that stays (use-tab-actions.js)
     lastPlace     a page opened any way but Back, another tab or the app opened again opens where he was in it last
   In bundle-d, and called from bundle-b by name, as tabLabel is. */

/** As many as a tab keeps of its own (SCROLL_POSITIONS_MAX). */
const MOST = 100;

const seen = (/** @type {any} */ rec) => (rec && rec.at) || 0;

/** Is this the scroll key of a page that is read (a chapter, a letter, an entry, a part of a study, a journal entry; in a plan
 *  or not)? The rest are lists and the app's own pages, which are each tab's own. @param {string} key */
export function isReadingKey(key) {
  return /^(?!answers-|.*-index$)(?:(?:letter|wtlb2?|blessed|holyday|entry|study|journal-viewer)-|.+-\d+$)/.test(key.slice(key.lastIndexOf('/') + 1));
}

/** Where he was last in a page, in whichever tab that was, one since closed too. @param {any} own this tab's place in it
 *  @param {any[]} tabs @param {string} key */
export function lastPlace(own, tabs, key) {
  let best = own;
  if (!isReadingKey(key)) return best;
  for (const t of tabs) {
    for (const map of [t.scrollPositions, t.placesLeft]) {
      const rec = map && map[key];
      if (rec && (!best || seen(rec) > seen(best))) best = rec;
    }
  }
  return best;
}

/**
 * A tab that stays, with the places of the pages read in the ones that go. They are kept beside its own (`placesLeft`),
 * which the way back goes by. The same tab when there is nothing to leave.
 * @template {any} T @param {T} tab @param {any[]} gone @returns {T}
 */
export function withPlacesOf(tab, gone) {
  const t = /** @type {any} */ (tab);
  const left = { ...(t.placesLeft || {}) };
  let more = false;
  for (const g of gone) {
    for (const map of [g.scrollPositions, g.placesLeft]) {
      for (const key of Object.keys(map || {})) {
        if (!isReadingKey(key) || left[key] && seen(left[key]) >= seen(map[key])) continue;
        left[key] = map[key]; more = true;
      }
    }
  }
  if (!more) return tab;
  const keys = Object.keys(left).sort((a, b) => seen(left[a]) - seen(left[b])).slice(-MOST);
  return { ...t, placesLeft: Object.fromEntries(keys.map((k) => [k, left[k]])) };
}
