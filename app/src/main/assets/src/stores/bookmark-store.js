/* ═══════════════════════════════════════════════════════════════
   BOOKMARK STORE — the letters and chapters a reader marked
   ═══════════════════════════════════════════════════════════════
   Bundled into bundle-b via _entry-b.js.
   Depends on: CachedStore (defined earlier in the main script block).

   A bookmark is a whole page: a letter, an entry, a chapter, a study
   chapter, an answers page (Corbin 2026-12-26). It was a line or a
   paragraph of one until then, and a page could hold several. What was
   saved is not rewritten: another device may still run an older version,
   and a journal card names a record by its id. The records stay as they
   were made, and the store shows the ones of a page as one bookmark.

     all, count, get, ofPage   the bookmarks, one for each page
     own                       one record as it is stored, for a journal card
     update, remove            a bookmark: every record of its page
     records                   what is stored, for what carries or moves
                               it (backup, a mark that follows its text);
                               only this may go back in through replaceAll

   Data model:
     vot-bookmarks: Array<{
       id:      string,    // bkmId()
       hlKey:   string,    // the page's key ("letter:the-wide-path",
                           //   "bible:genesis:1"); before 2026-12-26 also
                           //   a block of it, with an optional range
                           //   ("letter:the-wide-path:2:10-40")
       label:   string,    // the page's title, or the name the reader gave it
       named?:  true,      // he gave it since 2026-12-26: no guess is made whether it is a name (_bookmarkWords)
       thought: string,    // what he wrote on it, until 2026-07-12
       text?:   string,    // the words of the line or paragraph it was made on
                           //   (2026-10-13 to 2026-12-26)
       created: number,    // Date.now() at creation
       updated: number     // Date.now() at last edit
     }>
═══════════════════════════════════════════════════════════════ */

import { CachedStore, extendStore } from './cached-store.js';
import { mergeArrayStore } from './store-merge.js';
import { recordsAtOrBelow } from './key-prefix-index.js';
import { pageKeyOf, pagesMarked } from '../utils/hl-keys.js';

/**
 * A record as it is stored — see the file header.
 *
 * @typedef {{
 *   id: string,
 *   hlKey: string,
 *   label: string,
 *   named?: boolean,
 *   thought?: string,
 *   text?: string,
 *   created: number,
 *   updated: number
 * }} Bookmark
 *
 * A page's bookmark: the newest record's id and dates, the page's key, the name to show, what the reader wrote, its records,
 * and the places on the page they were made on (newest first; it opens at the first, so nobody loses where he was), with what
 * he said of each; `whole` is what he said of the page itself.
 * @typedef {{ id: string, hlKey: string, label: string, thought: string, whole?: string, created: number, updated: number, ids: string[],
 *   places: { key: string, text: string, name: string, said: string, his?: string }[] }} PageBookmark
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
 * The page a record is on. W10: an import arrived unchecked, and one null or
 * hlKey-less entry made a lookup throw while a letter, chapter, study or WTLB
 * screen rendered; such an entry is on no page, and the lookups step over it.
 * @param {any} b
 */
const _pageKeys = (b) => [...pagesMarked([b])];
/** @param {any} b */
const _stamp = (b) => b.updated || b.created || 0;

/**
 * The records of one page as its one bookmark. Its name and words are read out of them in bundle-d (utils/bookmark-source.js).
 * @param {any[]} recs
 * @returns {PageBookmark}
 */
function _asOne(recs) {
  const by = recs.slice().sort((a, b) => _stamp(b) - _stamp(a)), last = by[0], hlKey = pageKeyOf(last.hlKey);
  const said = typeof _bookmarkWords === 'function' ? _bookmarkWords(by, hlKey) : last;
  return {
    id: last.id, hlKey, label: said.label || 'Bookmark', thought: said.thought || '', whole: said.whole, places: said.places || [],
    created: last.created, updated: last.updated, ids: recs.map((b) => b.id),
  };
}

export const BookmarkStore = extendStore(
  CachedStore('vot-bookmarks', /** @type {Bookmark[]} */ ([]), { idb: true, crossTabMerge: mergeArrayStore }),
  {
    /**
     * What is stored, the live list (mutation through it persists on _save()).
     * @returns {Bookmark[]}
     */
    records() { return this._load(); },

    /**
     * The page's bookmark, whatever on the page the key names. Answered from an index
     * rebuilt once per store version (key-prefix-index.js).
     * @param {string} key
     * @returns {PageBookmark | null}
     */
    ofPage(key) {
      const recs = recordsAtOrBelow(this, _pageKeys, pageKeyOf(key));
      return recs.length ? _asOne(recs) : null;
    },

    /**
     * The bookmark a record belongs to.
     * @param {string} id
     * @returns {PageBookmark | null}
     */
    get(id) {
      const b = this._load().find((r) => r && r.id === id);
      return b && b.hlKey ? this.ofPage(b.hlKey) : null;
    },

    /**
     * One record as it is stored, not the page's others with it: a journal card names one, and reads as it was written.
     * @param {string} id
     * @returns {Bookmark | null}
     */
    own(id) { return this._load().find((r) => r && r.id === id) || null; },

    /**
     * Every bookmark, one for each page, in the order the pages were first marked.
     * @returns {PageBookmark[]}
     */
    all() { return [...pagesMarked(this._load())].map((k) => /** @type {PageBookmark} */ (this.ofPage(k))); },

    /**
     * How many pages have a bookmark.
     * @returns {number}
     */
    count() { return pagesMarked(this._load()).size; },

    /**
     * Append a record. No-op when bookmark is null or missing id/hlKey.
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
     * Name a bookmark: every record of its page takes the patch, so an older version on another device shows it too.
     * No-op when id is unknown. It keeps its date and its place in the list (the stamp moves 1 ms, to win the
     * save-time merge).
     * @param {string} id  any of its records'
     * @param {Partial<Bookmark>} patch
     * @param {Map<string, Bookmark>} [was]  filled with the records as they were: in the queue too, whenever that is played
     * @returns {() => void}  gives each record its own name back
     */
    update(id, patch, was = new Map()) {
      const bkm = this._shouldDefer('update', id, patch, was) ? null : this.get(id);
      if (bkm) {
        this._cache = this._load().map((b) => {
          if (!b || !bkm.ids.includes(b.id)) return b;
          was.set(b.id, b);
          return { ...b, ...patch, ...(patch.label && { named: true }), updated: _stamp(b) + 1 };
        });
        this._save();
        this._bump();
      }
      return () => this.nameBack(was);
    },

    /**
     * The names records had, given back: one typed into an open sheet is written while it is typed (use-kept-name.js).
     * @param {Map<string, Bookmark>} was  the records as they were, by id
     * @returns {void}
     */
    nameBack(was) {
      if (this._shouldDefer('nameBack', was)) return;
      this._cache = this._load().map((b) => {
        const old = /** @type {any} */ (b && was.get(b.id));
        if (!old) return b;
        const rec = /** @type {any} */ ({ ...b, updated: _stamp(b) + 1 });
        for (const k of ['label', 'named']) { if (k in old) rec[k] = old[k]; else delete rec[k]; }
        return rec;
      });
      this._save();
      this._bump();
    },

    /**
     * Delete a bookmark: every record of its page. Idempotent.
     * @param {string} id  any of its records'
     * @param {boolean} [alone]  this record and no other: the Undo of one just made
     * @returns {void}
     */
    remove(id, alone) {
      if (this._shouldDefer('remove', id, alone)) return;
      const bkm = this.get(id);
      if (!bkm) return;
      this._cache = this._load().filter((b) => !b || (alone ? b.id !== id : !bkm.ids.includes(b.id)));
      this._save();
      this._bump();
    },

    /**
     * Put a deleted record back at its old index (0610: Undo after a delete).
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
     * Replace the stored records (W2.6 import path).
     * @param {Bookmark[] | null | undefined} data
     * @returns {void}
     */
    replaceAll(data) {
      if (this._shouldDefer('replaceAll', data)) return;
      this._cache = Array.isArray(data) ? data.filter((b) => _pageKeys(b).length) : [];
      this._save();
      this._bump();
    }
  }
);
