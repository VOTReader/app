/* ═══════════════════════════════════════════════════════════════════════
   useOneReadMark — a letter that stands twice in the app is read once
   ═══════════════════════════════════════════════════════════════════════
   Regarding The Holy Days gathers sixteen letters that stand in the other
   collections: "Unleavened" read in Volume Three was "Not read yet" there
   (12-25). The marks stay stored as they were made, each under the page it
   was made on (useReadProgress, vot-state); what the app shows, asks and
   counts is the two together, and a mark taken off is taken off both.

   A reading plan may hold both copies. It is told of the other one as of any
   page read outside it, so the plan's own switch decides whether that counts
   (reading-plan-store.js noteRead). A plan the letter was read in is not told
   "You read this on your own" of its other copy. "Undo" beside "Read" is told
   to them of both, and the read detector does not mark the page again while he
   stays where he said it; clearing a collection's marks leaves the plans as
   they are.

   In bundle-d, since it needs the reading order (reading-order.js twinKeys);
   App wraps useReadProgress's answer in it, and persists the marks as made.
   ═══════════════════════════════════════════════════════════════════════ */

import { COL_BY_KEY } from '../data/scripture-resolution.js';
import { twinKeys } from '../utils/reading-order.js';
import { itemRef, notReadHeld, planStore, rememberGiven, saidNotRead, saidRead, takeBack } from '../utils/plan-mode.js';

const VERSION = 'v1:';

/** The marks with each such letter's under both its keys, the times it was read in either added up. @param {Record<string, number | true>} items */
export function withTwins(items) {
  /** @type {Record<string, number | true> | null} */
  let out = null;
  for (const [a, b] of twinKeys()) {
    const n = (Number(items[VERSION + a]) || 0) + (Number(items[VERSION + b]) || 0);
    if (n) (out = out || { ...items })[VERSION + a] = n;
  }
  return out || items;
}

/** Whether a letter of this collection that also stands in another is read: clearing the one clears it there. @param {Record<string, any>} items @param {string} bid */
export const twinRead = (items, bid) => [...twinKeys().keys()].some((k) => k.startsWith(bid + ':') && items[VERSION + k]);

/** The other copy is read too: no part-read place stays on it, and the plans hear of it. @param {string} bid @param {any} cid */
function alsoRead(bid, cid) {
  const twin = twinKeys().get(bid + ':' + cid);
  if (!twin) return;
  const at = itemRef(twin), plans = planStore(), stats = /** @type {any} */ (globalThis).ReadingStatsStore;
  if (plans) plans.noteRead(at.bid, at.cid, undefined, { twin: bid + ':' + cid });
  if (stats) stats.clearProgress(VERSION + twin);
}

/** @template {ReturnType<typeof import('./useMarkAsRead.js').useReadProgress>} T @param {T} own @returns {T} */
export function useOneReadMark(own) {
  const { readItems, markRead, unmarkRead, clearReadForBook, getReadKey } = own;
  const shown = React.useMemo(() => withTwins(readItems), [readItems]);
  // A recording heard to its end counts as read by the bridge useReadProgress puts up (and takes down).
  React.useEffect(() => {
    const heard = window.__votAudioListened;
    if (!heard) return;
    window.__votAudioListened = (/** @type {string} */ volKey, /** @type {string} */ id, /** @type {any} */ chapter, /** @type {any} */ planRun) => rememberGiven(() => {
      heard(volKey, id, chapter, planRun);
      const col = COL_BY_KEY.get(volKey);
      if (col) alsoRead(col.readKey, id);
    }, planRun, volKey === 'bible-tsot-matthew' ? id + ':' + chapter : '');
  }, []);
  const unmark = (/** @type {string} */ key) => { const at = itemRef(key); unmarkRead(at.bid, at.cid); };
  return {
    ...own,
    readItems: shown,
    isRead: (bid, cid) => !!shown[getReadKey(bid, cid)],
    markRead: (bid, cid, payload) => {
      if (!payload) saidRead(bid + ':' + cid);
      else if (notReadHeld(bid + ':' + cid)) return;   // the read detector's
      rememberGiven(() => { markRead(bid, cid, payload); alsoRead(bid, cid); }, '', bid + ':' + cid);
    },
    unmarkRead: (bid, cid) => {
      unmarkRead(bid, cid);
      takeBack(bid + ':' + cid);
      const twin = twinKeys().get(bid + ':' + cid);
      if (twin) { unmark(twin); takeBack(twin); }
      saidNotRead(bid + ':' + cid);
    },
    clearReadForBook: (bid) => {
      clearReadForBook(bid);
      // Only a mark: a copy that is part-read elsewhere and marked nowhere keeps its place.
      for (const [a, b] of twinKeys()) if (a.startsWith(bid + ':') && readItems[VERSION + b]) unmark(b);
    },
  };
}
