/* ═══════════════════════════════════════════════════════════════
   BOOKMARK STORE — saved passage anchors
   ═══════════════════════════════════════════════════════════════
   Global-scope module. Bundled into bundle-b via _entry-b.js.
   Depends on: CachedStore (defined earlier in the main script block).

   Data model:
     vot-bookmarks: Array<{
       id:      string,    // bkmId()
       hlKey:   string,    // container hlKey, with optional ":start-end" suffix
       label:   string,    // user-provided OR auto-derived from selection text
       thought: string,    // optional free-text — the user's reason WHY they
                           //   bookmarked this passage. Empty by default;
                           //   editable from the BookmarkPopover and
                           //   BookmarksScreen rows. Deliberately not called
                           //   "note" — notes are a separate feature.
       text?:   string,    // the words a ranged bookmark was made on, in
                           //   hlDisplayText's form (W48, 2026-10-13; older
                           //   records have none): its icon follows them
                           //   when text in front of it is edited.
                           //   A place (feat-audit 2, 11-28: the top bar's
                           //   bookmark on a paragraph key) keeps its
                           //   paragraph's opening words here: the
                           //   "Opens at '...'" line. Read only for ranged
                           //   keys by the icon re-finder.
       created: number,    // Date.now() at creation
       updated: number     // Date.now() at last edit
     }>

   Schema notes:
     - hlKey follows the same convention as LinkStore endpoint keys:
         "letter:the-wide-path:2"             (whole block)
         "letter:the-wide-path:2:10-40"       (selection range within block)
         "bible:genesis:1:3"                  (verse)
         "wtlb:matters-of-the-heart:0:5-20"   (range within WTLB paragraph)
     - Tags are deliberately out of scope for this version. The schema
       is tag-free so tags can be added as an additive follow-up.
     - label is required — on creation, auto-derive from snapped selection
       text if the user doesn't provide one.
═══════════════════════════════════════════════════════════════ */

import { CachedStore, extendStore } from './cached-store.js';
import { mergeArrayStore } from './store-merge.js';
import { recordsAtOrBelow } from './key-prefix-index.js';

/**
 * A bookmark record — see the file header schema for field semantics.
 *
 * @typedef {{
 *   id: string,
 *   hlKey: string,
 *   label: string,
 *   thought?: string,
 *   text?: string,
 *   created: number,
 *   updated: number
 * }} Bookmark
 */

/**
 * Generate a fresh bookmark id. Parallel to lnkId in link-store.js;
 * timestamp + random suffix gives microsecond-level uniqueness even
 * across rapid-fire creates.
 *
 * @returns {string}
 */
export function bkmId() { return 'bkm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6); }

/**
 * W10: what add() accepts (an id and a hlKey), with the hlKey a string the
 * lookups can split. An import arrived unchecked, and one null or hlKey-less
 * entry made getForKey throw while a letter, chapter, study or WTLB screen
 * rendered; the lookups step over any such entry an earlier import stored.
 * @param {any} b
 * @returns {boolean}
 */
function _isBookmark(b) {
  return !!b && typeof b === 'object' && !!b.id && typeof b.hlKey === 'string' && b.hlKey !== '';
}


/** A bookmark's key; none for a malformed record (it never matches a prefix). @param {any} b */
function _bookmarkKeys(b) { return _isBookmark(b) ? [b.hlKey] : []; }
export const BookmarkStore = extendStore(
  CachedStore('vot-bookmarks', /** @type {Bookmark[]} */ ([]), { idb: true, crossTabMerge: mergeArrayStore }),
  {
    /**
     * Look up a bookmark by id.
     * @param {string} id
     * @returns {Bookmark | null}
     */
    get(id) {
      return this._load().find(function(b) { return !!b && b.id === id; }) || null;
    },

    /**
     * The full bookmark list (mutation through it persists on _save()).
     * @returns {Bookmark[]}
     */
    all() { return this._load(); },

    /**
     * Total bookmark count.
     * @returns {number}
     */
    count() { return this._load().length; },

    /**
     * Get all bookmarks whose hlKey exactly matches `key`, OR is `key`
     * plus a `:start-end` selection range — that second branch lets a
     * verse-level key match a bookmark stored on part of the verse. Only
     * a range is stripped: a bare verse or paragraph key ("bible:genesis:1:3",
     * stored when a selection spans two blocks) is NOT a match for its
     * chapter key ("bible:genesis:1"), or the chapter header button
     * (ChapterBookmarkBtn) lit up for it and opened its popover (sweep v101).
     * @param {string} key
     * @returns {Bookmark[]}
     */
    getForKey(key) {
      return this._load().filter(function(b) {
        if (!_isBookmark(b)) return false;
        var k = b.hlKey;
        return k === key || (k.indexOf(key + ':') === 0 && /^\d+-\d+$/.test(k.slice(key.length + 1)));
      });
    },

    /**
     * Get all bookmarks whose hlKey shares a block-level prefix with
     * `prefix`, OR whose stored key is itself a prefix of `prefix`.
     * Mirrors the LinkStore.getForKeyPrefix() convention used by inline
     * icon scanners.
     * @param {string} prefix
     * @returns {Bookmark[]}
     */
    getForKeyPrefix(prefix) {
      // Exact key or a DESCENDANT (finer) key only. The old reverse branch
      // (stored key coarser than the query) made one chapter-level bookmark
      // match every verse container beneath it, flooding the reading view
      // with a flag icon per verse (owner report 2026-08-09). Coarse
      // bookmarks surface at their own level: the chapter header button
      // (getForKey) and the chapter index indicator. Answered from an index
      // rebuilt once per store version (key-prefix-index.js): the reading
      // view asks once per paragraph on every page turn (sweep W69).
      return recordsAtOrBelow(this, _bookmarkKeys, prefix);
    },

    /**
     * Append a bookmark. No-op when bookmark is null or missing id/hlKey.
     * Stamps created/updated if absent.
     * @param {Bookmark | null | undefined} bookmark
     * @returns {void}
     */
    add(bookmark) {
      if (!bookmark || !bookmark.id || !bookmark.hlKey) return;
      if (this._shouldDefer('add', bookmark)) return;
      // Default-stamping happens AFTER the defer guard so the deferred
      // queue entry isn't pre-mutated. Symmetric with annotation-store.
      var ts = Date.now();
      if (!bookmark.created) bookmark.created = ts;
      if (!bookmark.updated) bookmark.updated = ts;
      this._load().push(bookmark);
      this._save();
      this._bump();
    },

    /**
     * Patch an existing bookmark — typically used to update label/thought.
     * No-op when id is unknown. A bookmark moved to another place is dated now; a new name or thought
     * keeps its date and its place in the list (the stamp moves 1 ms, to win the save-time merge).
     * @param {string} id
     * @param {Partial<Bookmark>} patch
     * @returns {void}
     */
    update(id, patch) {
      if (this._shouldDefer('update', id, patch)) return;
      var data = this._load();
      var idx = data.findIndex(function(b) { return !!b && b.id === id; });
      if (idx < 0) return;
      var was = data[idx];
      data[idx] = Object.assign({}, was, patch, { updated: patch && patch.hlKey ? Date.now() : (was.updated || was.created || 0) + 1 });
      this._save();
      this._bump();
    },

    /**
     * Delete a bookmark by id. Idempotent.
     * @param {string} id
     * @returns {void}
     */
    remove(id) {
      if (this._shouldDefer('remove', id)) return;
      this._cache = this._load().filter(function(b) { return !b || b.id !== id; });
      this._save();
      this._bump();
    },

    /**
     * Put a deleted bookmark back, the same record at its old index (0610: Undo after a delete).
     * No-op when the record is invalid or its id is already in the list.
     * @param {Bookmark | null | undefined} bookmark
     * @param {number} index
     * @returns {void}
     */
    restore(bookmark, index) {
      if (!bookmark || !bookmark.id || !bookmark.hlKey) return;
      if (this._shouldDefer('restore', bookmark, index)) return;
      var data = this._load();
      if (data.some(function(b) { return !!b && b.id === bookmark.id; })) return;
      var at = Math.max(0, Math.min(Number.isFinite(index) ? index : data.length, data.length));
      data.splice(at, 0, bookmark);
      this._save();
      this._bump();
    },

    /**
     * Replace the entire bookmark list (W2.6 import path).
     * @param {Bookmark[] | null | undefined} data
     * @returns {void}
     */
    replaceAll(data) {
      if (this._shouldDefer('replaceAll', data)) return;
      this._cache = Array.isArray(data) ? data.filter(_isBookmark) : [];
      this._save();
      this._bump();
    }
  }
);
