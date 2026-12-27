/* ═══════════════════════════════════════════════════════════════
   JOURNAL INDEX STORE — reverse-link index
   ═══════════════════════════════════════════════════════════════
   Bundled into bundle-b via _entry-b.js.
   Depends on: CachedStore (defined earlier in main script block).

   For each external resource a journal entry references, this index stores the list of entry IDs that
   reference it. No screen reads it: journal-store.js keeps it in step on every save, and it goes into a
   backup.

   Reference key format (one entry per kind):
     'letter:<collection-volKey>/<letterId>'   — letter card or inline link
     'chapter:<bookId>:<chapter>'              — Bible chapter card
     'verse:<bookId>:<chapter>:<verse>'        — full verse-block embed
     'study:<studyId>:<chapterId>'             — Matthew/Bible Study chapter
     'bookmark:<bookmarkId>'                   — bookmark card or inline
     'note:<noteGroupId>'                      — note card
     'journal:<entryId>'                       — intra-journal link
     'scripture:<rawRef>'                      — inline {{ref:Book X:Y}} mark

   Data shape:
     vot-journal-index: { [refKey]: Array<journalEntryId> }

   API:
     JournalIndexStore.rebuildForEntry(entryId, refs)  — refs from JournalHelpers.collectRefs(entry)
     JournalIndexStore.removeEntry(entryId)            — strips entryId from every key (an entry deleted)
     JournalIndexStore.entriesReferencing(refKey)      → Array<entryId>; the tests' way in
═══════════════════════════════════════════════════════════════ */

import { CachedStore, extendStore } from './cached-store.js';
import { mergeJournalIndexStore } from './store-merge.js';

/**
 * Reverse-index shape: refKey → array of journal-entry ids that
 * reference that resource. See the file header for the refKey grammar.
 *
 * @typedef {Record<string, string[]>} JournalIndexData
 */

export var JournalIndexStore = extendStore(
  CachedStore('vot-journal-index', /** @type {JournalIndexData} */ ({}), { idb: true, crossTabMerge: mergeJournalIndexStore }),
  {
    /**
     * Journal-entry ids that reference `refKey`. Returns a defensive copy
     * (callers can mutate without affecting the cache). Empty array for
     * unknown keys.
     * @param {string | null | undefined} refKey
     * @returns {string[]}
     */
    entriesReferencing(refKey) {
      if (!refKey) return [];
      var data = this._load();
      return (data[refKey] || []).slice();
    },

    /**
     * Sync the index against one entry's current refs. Removes entryId
     * from every refKey it used to point at but no longer does, then
     * adds it to every new refKey. Net effect: the index is consistent
     * with this entry's current state.
     *
     * Caller computes `refs` via JournalHelpers.collectRefs(entry).
     *
     * @param {string} entryId
     * @param {string[]} refs
     * @returns {void}
     */
    rebuildForEntry(entryId, refs) {
      if (!entryId) return;
      if (this._shouldDefer('rebuildForEntry', entryId, refs)) return;
      var data = this._load();
      /** @type {Record<string, boolean>} */
      var newSet = {};
      (refs || []).forEach(function(r) { newSet[r] = true; });
      var changed = false;
      // Pass 1: remove entryId from any refKey not in newSet
      var keys = Object.keys(data);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        if (newSet[k]) continue;
        var list = data[k];
        if (!Array.isArray(list)) continue;
        var idx = list.indexOf(entryId);
        if (idx >= 0) {
          list.splice(idx, 1);
          changed = true;
          if (list.length === 0) delete data[k];
        }
      }
      // Pass 2: add entryId to every new refKey
      Object.keys(newSet).forEach(function(k) {
        if (!Array.isArray(data[k])) { data[k] = []; changed = true; }
        if (data[k].indexOf(entryId) < 0) { data[k].push(entryId); changed = true; }
      });
      // W70: the journal editor re-syncs an entry's refs on every save; refs
      // that did not move are no reason to rewrite the whole index or wake
      // every subscriber - unless the index's last write failed, when this
      // save is what puts it back on disk.
      if (!changed && !this._lastWriteFailed) return;
      this._save();
      this._bump();
    },

    /**
     * Strip entryId from every refKey list. Called on entry deletion.
     * Prunes empty buckets as it goes.
     * @param {string} entryId
     * @returns {void}
     */
    removeEntry(entryId) {
      if (!entryId) return;
      if (this._shouldDefer('removeEntry', entryId)) return;
      var data = this._load();
      var keys = Object.keys(data);
      var changed = false;
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        var list = data[k];
        if (!Array.isArray(list)) continue;
        var idx = list.indexOf(entryId);
        if (idx >= 0) {
          list.splice(idx, 1);
          changed = true;
          if (list.length === 0) delete data[k];
        }
      }
      if (changed) { this._save(); this._bump(); }
    },

    /**
     * Wipe everything. Used when journal is fully cleared via import or
     * "Clear All Personal Data".
     * @returns {void}
     */
    clear() {
      if (this._shouldDefer('clear')) return;
      this._cache = {};
      this._save();
      this._bump();
    },

    /**
     * Replace the entire reverse-index map (W2.6 import path).
     * @param {JournalIndexData | null | undefined} data
     * @returns {void}
     */
    replaceAll(data) {
      if (this._shouldDefer('replaceAll', data)) return;
      this._cache = (data && typeof data === 'object' && !Array.isArray(data)) ? data : /** @type {any} */ ({});
      this._save();
      this._bump();
    }
  }
);
