/* ═══════════════════════════════════════════════════════════════════════
   orderStore — how a reader arranged a set of tiles (bundle-b)
   ═══════════════════════════════════════════════════════════════════════
   Home's cards (HomeOrderStore) and the rows of Yours (LibraryOrderStore).
   Stored in IndexedDB: string[], the ids in the order they stand.

   A change of the set must never cost a reader the arrangement, so get()
   merges what was saved with today's defaults, both ways: an id that is no
   longer one of them (a retired tile, a foreign id from an import) is dropped
   where it stood, and a default the save is missing (a tile that came after
   it) is put in. The result never holds an unknown id and never leaves out a
   real tile. Only a value that is no array of strings falls back to the
   defaults whole.
   ═══════════════════════════════════════════════════════════════════════ */

import { CachedStore, extendStore } from './cached-store.js';

/**
 * @param {string} key
 * @param {readonly string[]} defaults
 * @param {(clean: string[]) => string[]} withMissing puts the missing defaults into a saved order of known ids, each once
 */
export function orderStore(key, defaults, withMissing) {
  return extendStore(CachedStore(key, /** @type {string[]} */ ([]), { idb: true }), {
    /** A defensive read: callers must not change the array. @returns {string[]} */
    get() {
      const saved = this._load();
      if (!Array.isArray(saved) || !saved.every((id) => typeof id === 'string')) {
        return /** @type {string[]} */ (defaults);
      }
      return withMissing([...new Set(saved)].filter((id) => defaults.includes(id)));
    },

    /** Kept as given, empty or partial too: the next get() merges it. @param {string[]} order @returns {void} */
    set(order) {
      if (this._shouldDefer('set', order)) return;
      this._cache = Array.isArray(order) ? order.slice() : [];
      this._save();
      this._bump();
    },
  });
}
