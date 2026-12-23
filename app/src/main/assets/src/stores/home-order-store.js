/* ══════════════════════════════════════════════════════════════════════
   HomeOrderStore — home-screen tile-order persistence
   ══════════════════════════════════════════════════════════════════════
   ES module. Bundled into bundle-b via _entry-b.js.

   Previously lived as direct localStorage access in HomeScreen.jsx:
     read:  JSON.parse(localStorage.getItem("vot-home-order") || "null")
     write: localStorage.setItem("vot-home-order", JSON.stringify(newOrder))

   That key was missed in the original W2.3b key inventory — W2.4's
   LS-clearing pass would silently wipe the user's customized tile
   ordering. Migrated to IDB here under W2.3b.4 alongside the other
   small persistence keys. Requires IDBAdapter DB_VERSION bump 1 → 2
   so existing installs get the new object store via
   onupgradeneeded.

   Shape: string[] (Home's card ids in display order). The validation
   logic used to live in HomeScreen and demanded an exact match —
   "saved array must have exactly DEFAULT_ORDER.length entries AND
   every DEFAULT_ORDER id must appear in saved" — which meant one
   schema move cost every user their hand-arranged home screen. get()
   now MERGES against the current defaults instead, in both
   directions: ids no longer in DEFAULT_ORDER (a retired tile, or a
   foreign id from an import payload) are dropped in place, and every
   default id the save is missing (a tile that shipped after the save)
   is placed beside its default neighbour — after the nearest tile that
   precedes it in DEFAULT_ORDER, else before the nearest that follows —
   so a new tile arrives where it belongs, not under Settings and
   History at the bottom of a hand-arranged screen. The result can never carry
   an unknown id or omit a real tile — the invariant the strict check
   was guarding — while the user's arrangement survives the schema
   change. Only a value that isn't an array of strings is untrustworthy
   enough to fall back to DEFAULT_ORDER wholesale.

   DEFAULT_ORDER is also re-exported so HomeScreen (the one consumer)
   doesn't keep its own copy.

   API:
     HomeOrderStore.get()        → string[]  (merged saved order, or DEFAULT_ORDER)
     HomeOrderStore.set(order)   → void
     HomeOrderStore.DEFAULT_ORDER → readonly string[]
   ═══════════════════════════════════════════════════════════════════════ */

import { CachedStore, extendStore } from './cached-store.js';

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

export const HomeOrderStore = extendStore(
  CachedStore('vot-home-order', /** @type {string[]} */ ([]), { idb: true }),
  {
    /**
     * Saved order merged against the current defaults (deduped, with
     * ids no longer in DEFAULT_HOME_ORDER dropped in place and any
     * default ids the save predates placed beside their default
     * neighbours — placeMissing); a save that
     * isn't an array of strings falls back to DEFAULT_HOME_ORDER.
     * Returns a defensive read — callers must not mutate the returned
     * array.
     * @returns {string[]}
     */
    get() {
      const saved = this._load();
      if (!Array.isArray(saved) || !saved.every((id) => typeof id === 'string')) {
        return /** @type {string[]} */ (DEFAULT_HOME_ORDER);
      }
      const seen = new Set();
      const clean = saved.filter((id) =>
        DEFAULT_HOME_ORDER.includes(id) && !seen.has(id) && seen.add(id));
      return placeMissing(clean);
    },

    /**
     * Replace the saved order. Empty or partial arrays are persisted
     * as-is — the next get() merges them against DEFAULT_HOME_ORDER
     * rather than rejecting them.
     * @param {string[]} order
     * @returns {void}
     */
    set(order) {
      if (this._shouldDefer('set', order)) return;
      this._cache = Array.isArray(order) ? order.slice() : [];
      this._save();
      this._bump();
    },
  }
);
