/* ══════════════════════════════════════════════════════════════════════
   HomeOrderStore — home-screen tile-order persistence
   ══════════════════════════════════════════════════════════════════════
   IDB key 'vot-home-order': Home's card ids in the order they stand. What
   get() does with a save from another version: order-store.js. A card the save
   is missing is placed beside its default neighbor (placeMissing), so a new
   one arrives where it belongs, not at the bottom of a hand-arranged screen.
   ═══════════════════════════════════════════════════════════════════════ */

import { orderStore } from './order-store.js';

/** Canonical default home-tile order. 'listening' joined 2026-08-09 (the
 *  Listening Library moved home from the Library + Volumes entry points);
 *  'answers' (Answers Only God Can Give) joined 2026-09-22; 'songs' (Songs of
 *  the Letters) joined 2026-09-25, right after 'listening'. An existing
 *  saved order keeps its arrangement and gains each beside its neighbour.
 *  2026-12-22: every card on Home can be carried, so the ones that stood fixed
 *  joined: 'web', 'garden' and 'surprise' under the four doors, and 'resume'
 *  (Continue reading and the plan, one row) between. For some hours of that day
 *  those two were cards of their own on top, 'now' and 'plan': retired ids. */
export const DEFAULT_HOME_ORDER = Object.freeze([
  'volumes', 'scriptures', 'answers', 'studies', 'resume', 'web', 'garden', 'surprise', 'listening', 'songs', 'library', 'settings', 'history',
]);
/** The cards that stood fixed under the four doors: an order made while they did keeps them there. */
const UNDER = ['web', 'garden', 'surprise'];
const DOORS = ['volumes', 'scriptures', 'answers', 'studies'];

/**
 * Merge a saved order (known string ids only, deduped) with the defaults:
 * each missing default id goes after the nearest present id that precedes it
 * in DEFAULT_HOME_ORDER, else before the nearest present one that follows it.
 * @param {string[]} clean
 * @returns {string[]}
 */
function placeMissing(clean) {
  const out = clean.slice();
  if (DOORS.some((id) => out.includes(id))) {
    // whatever the order of the doors, the reader's own row joins under the last of them
    const join = out.includes('resume') ? [] : ['resume'];
    if (!UNDER.some((id) => out.includes(id))) join.push(...UNDER);
    out.splice(Math.max(...DOORS.map((id) => out.indexOf(id))) + 1, 0, ...join);
  }
  DEFAULT_HOME_ORDER.forEach((id, d) => {
    if (out.includes(id)) return;
    for (let p = d - 1; p >= 0; p--) {
      const at = out.indexOf(DEFAULT_HOME_ORDER[p]);
      if (at >= 0) { out.splice(at + 1, 0, id); return; }
    }
    for (let n = d + 1; n < DEFAULT_HOME_ORDER.length; n++) {
      const at = out.indexOf(DEFAULT_HOME_ORDER[n]);
      if (at >= 0) { out.splice(at, 0, id); return; }
    }
    out.push(id);
  });
  return out;
}

export const HomeOrderStore = orderStore('vot-home-order', DEFAULT_HOME_ORDER, placeMissing);
