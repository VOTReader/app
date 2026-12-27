/* ══════════════════════════════════════════════════════════════════════
   ProphecyCardsStore — prophecy card expand/collapse state
   ══════════════════════════════════════════════════════════════════════
   ES module. Bundled into bundle-b via _entry-b.js.

   Data shape: `Record<string, boolean>` where the key is
   "chapterId:blockIndex:cardType" and the value is true (expanded) or
   false (collapsed by hand). Absent = expanded: ProphecyCard opens a
   card with nothing saved, so a collapse must be kept as `false`
   (W2.3b.1 dropped it, and every closed card reopened after a reload).

   API:
     ProphecyCardsStore.getAll()    → Record<string, boolean>
     ProphecyCardsStore.setAll(m)   → void  (the whole map: use-reading-position-nav.js batches changes in a
                                              ref, then saves it once per gesture)
   ═══════════════════════════════════════════════════════════════════════ */

import { CachedStore, extendStore } from './cached-store.js';
import { mergeMapStore } from './store-merge.js';

/** @typedef {Record<string, boolean>} ProphecyCardsData */

export const ProphecyCardsStore = extendStore(
  // lw-data-8: setAll wrote the whole map from the window's own copy, so a card collapsed in one window opened
  // again when the other saved. Merged key by key; baseIsOurs because the consumer (use-reading-position-nav's ref)
  // holds its own map and never takes in the other window's keys, so the ancestor must be what this window wrote.
  CachedStore('vot-prophecy-cards', /** @type {ProphecyCardsData} */ ({}), { idb: true, crossTabMerge: mergeMapStore, baseIsOurs: true }),
  {
    /**
     * Full state map (defensive copy — callers may mutate without
     * affecting the cache; flush via setAll when done).
     * @returns {ProphecyCardsData}
     */
    getAll() {
      const data = this._load();
      return Object.assign(/** @type {ProphecyCardsData} */ ({}), data || {});
    },

    /**
     * Replace the full map. Used by the consumer that batches changes
     * into a ref, then flushes via this method on commit (e.g. tap
     * commit), and by backup restore. Keeps false (collapsed) and
     * true (any truthy value); drops the other falsy values.
     * @param {ProphecyCardsData | null | undefined} map
     * @returns {void}
     */
    setAll(map) {
      if (this._shouldDefer('setAll', map)) return;
      /** @type {ProphecyCardsData} */
      const next = {};
      if (map && typeof map === 'object') {
        for (const k of Object.keys(map)) {
          if (map[k] === false) next[k] = false;
          else if (map[k]) next[k] = true;
        }
      }
      this._cache = next;
      this._save();
      this._bump();
    },
  }
);
