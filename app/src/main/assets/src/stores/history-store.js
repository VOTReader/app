/* ══════════════════════════════════════════════════════════════════════
   HistoryStore — vot-history reading-history persistence
   ══════════════════════════════════════════════════════════════════════
   ES module. Bundled into bundle-b via _entry-b.js.

   Owns the reading-history array previously written to
   localStorage['vot-history'] by useHistory. Migrated to IDB under
   W2.3b. No lsShim — history isn't read at boot, so the array lives
   entirely in IDB after the legacy LS migration completes.

   Entry shape — see use-history.js for the full schema:
     { type: 'chapter' | 'letter' | 'study-chapter',
       ...type-specific fields...,
       key: dedup key (used by pruneDay),
       ts: Date.now() at record time,
       done: true once that page was read (or heard) to its end, false
             where that was taken back (Undo),
       aside: a link in the middle of another page opened it: true for a
              look at it, false once he has stayed on it }

   Cap: 2000 entries, newest-first. The cap is enforced on every
   add(); pruneDay() additionally dedupes within one calendar day.

   API:
     HistoryStore.list()                    → HistoryEntry[]
     HistoryStore.add(entry)                → void  (prepend + cap)
     HistoryStore.finish(bid, cid, done)    → void  (its newest visit is read to the end; done false: it is not)
     HistoryStore.clear()                   → void
     HistoryStore.pruneDay(year,month,day)  → void  (dedup within day)
     HistoryStore.setAll(entries)           → void  (full replacement;
                                                    used by import path)

   Granular ops (not just setAll) so the W2.2 rebase queue can replay
   semantic operations rather than full-snapshot replacement. Pre-W2
   the hook held React state and wrote LS as a side-effect; now the
   store IS the source of truth and the hook subscribes via
   useSyncExternalStore.
   ═══════════════════════════════════════════════════════════════════════ */

import { CachedStore, extendStore } from './cached-store.js';
import { mergeHistoryStore } from './store-merge.js';
import { COL_BY_INDEX_SC, COL_BY_READ_KEY } from '../data/scripture-resolution.js';
import { keyIdOf } from '../utils/hl-keys.js';

/**
 * @typedef {{
 *   type: 'chapter' | 'letter' | 'study-chapter',
 *   key?: string,
 *   ts?: number,
 *   [k: string]: any
 * }} HistoryEntry
 */

/** A letter's id as its key has it: two books' "introduction" are two pages (words-3). @param {any} id @param {any} [col] its collection */
const _letterKeyId = (id, col) => keyIdOf(String(id), col && col.volKey);

/**
 * Compute the dedup key for an entry. Study chapters are deliberately
 * identified by their study + chapter ids, never by a chapter number: chapter
 * numbers recur across studies and old `ch:undefined:<num>` keys caused a
 * same-day prune to discard unrelated study visits.
 *
 * @param {HistoryEntry} entry
 * @returns {string}
 */
function _historyKey(entry) {
  if (entry.type === 'letter') return entry.letterId != null ? 'lt:' + _letterKeyId(entry.letterId, COL_BY_INDEX_SC.get(entry.volumeScreen)) : (entry.key || 'lt:');
  if (entry.type === 'study-chapter') {
    return entry.studyId != null && entry.studyChapterId != null
      ? 'st:' + entry.studyId + ':' + entry.studyChapterId
      : (entry.key || 'st:');
  }
  return entry.bookId != null && entry.chapterNum != null
    ? 'ch:' + entry.bookId + ':' + entry.chapterNum
    : (entry.key || 'ch:');
}

/**
 * Stamp imported or legacy entries with the current dedup key. The history
 * payload is intentionally permissive, so retain malformed/unknown rows for
 * display rather than dropping user history; only known entry types are
 * normalized.
 * @param {HistoryEntry[]} entries
 * @returns {HistoryEntry[]}
 */
function _normalizeEntries(entries) {
  if (!Array.isArray(entries)) return [];
  return entries.slice(0, 2000).map((entry) => {
    if (!entry || typeof entry !== 'object') return entry;
    if (entry.type !== 'chapter' && entry.type !== 'letter' && entry.type !== 'study-chapter') return entry;
    // A letter's visit keeps the key it was stored with: a backup joined twice knows it again by it (backup-merge.js visitKey).
    return { ...entry, key: (entry.type === 'letter' && entry.key) || _historyKey(entry) };
  });
}

export const HistoryStore = extendStore(
  // dl2: merged across tabs (store-merge.js mergeHistoryStore). Saved blind, a second
  // tab's save dropped every visit the first had recorded since it loaded.
  CachedStore('vot-history', /** @type {HistoryEntry[]} */ ([]), { idb: true, crossTabMerge: mergeHistoryStore }),
  {
    /**
     * The full history array, newest first. Live cache reference —
     * callers must NOT mutate; use add/clear/pruneDay/setAll for
     * writes.
     * @returns {HistoryEntry[]}
     */
    list() { return this._load(); },

    /**
     * Prepend an entry with stamped key + ts. Caps the result at
     * 2000. Caller is responsible for the historyEnabled gate (the
     * hook does this so the gate isn't tied to the store API).
     * @param {HistoryEntry} entry
     * @param {number} [at] the visit's time; the hook leaves it out (ds5 s10.5:
     *   a visit deferred while the store loads is replayed with the time it
     *   was made, not the time hydration landed, which can be a later day)
     * @param {boolean} [again] the visit last added, told anew (a look that became
     *   reading): one row still, with what it said of the page's end
     * @returns {void}
     */
    add(entry, at, again) {
      if (!entry) return;
      const ts = (typeof at === 'number' && isFinite(at)) ? at : Date.now();
      if (this._shouldDefer('add', entry, ts, again)) return;
      /** @type {HistoryEntry} */
      const stamped = { ...entry, key: _historyKey(entry), ts: ts };
      let list = this._load();
      if (again && list[0] && list[0].key === stamped.key) {
        if (list[0].done != null) stamped.done = list[0].done;
        list = list.slice(1);
      }
      this._cache = [stamped, ...list].slice(0, 2000);
      this._save();
      this._bump();
    },

    /**
     * The page was read to its end, or heard to it: its newest visit says so (`done`), and Continue goes on with the
     * page after it (utils/next-visit.js). Named as the read record names it (reading-order.js readRefOf).
     * @param {string} bid
     * @param {string | number} cid
     * @param {boolean} [done]  false: it was not, after all (Undo)
     * @returns {void}
     */
    finish(bid, cid, done = true) {
      if (this._shouldDefer('finish', bid, cid, done)) return;
      const list = this._load();
      const page = ['ch:' + bid + ':' + cid, bid.replace('bible-study-', 'st:') + ':' + cid, 'lt:' + _letterKeyId(cid, COL_BY_READ_KEY.get(bid))];
      const i = list.findIndex((e) => !!e && page.includes(_historyKey(e)));
      if (i < 0 || list[i].done === done) return;
      this._cache = list.map((e, at) => (at === i ? { ...e, done } : e));
      this._save();
      this._bump();
    },

    /**
     * Wipe the history. Idempotent.
     * @returns {void}
     */
    clear() {
      if (this._shouldDefer('clear')) return;
      this._cache = [];
      this._save();
      this._bump();
    },

    /**
     * Within the calendar day starting at (year, month, day), keep
     * only the most-recent visit per dedup key. Entries outside the
     * day are unaffected. (History is newest-first, so the FIRST
     * occurrence in iteration is the most-recent visit.)
     * @param {number} year
     * @param {number} month
     * @param {number} day
     * @returns {void}
     */
    pruneDay(year, month, day) {
      if (this._shouldDefer('pruneDay', year, month, day)) return;
      const dayStart = new Date(year, month, day).getTime();
      const dayEnd = new Date(year, month, day + 1).getTime();
      const seen = new Set();
      /** @type {HistoryEntry[]} */
      const out = [];
      for (const e of this._load()) {
        const key = (e && typeof e === 'object') ? _historyKey(e) : String(e);
        const ts = e.ts || 0;
        const inDay = ts >= dayStart && ts < dayEnd;
        if (inDay) {
          if (seen.has(key)) continue;
          seen.add(key);
        }
        // This also repairs a legacy `ch:undefined:<num>` key the first time
        // its day is pruned, without requiring a destructive whole-store
        // migration.
        out.push((e && typeof e === 'object') ? { ...e, key } : e);
      }
      this._cache = out;
      this._save();
      this._bump();
    },

    /**
     * Remove one place's visits inside [from, to) (0610: remove one History row, a place on one day).
     * Returns what went, each with its index, for restoreVisits (empty while the store is still loading).
     * @param {string} key
     * @param {number} from
     * @param {number} to
     * @returns {{ index: number, entry: HistoryEntry }[]}
     */
    removeVisits(key, from, to) {
      if (this._shouldDefer('removeVisits', key, from, to)) return [];
      /** @type {{ index: number, entry: HistoryEntry }[]} */
      const gone = [];
      /** @type {HistoryEntry[]} */
      const keep = [];
      this._load().forEach((e, index) => {
        const ts = (e && e.ts) || 0;
        if (e && typeof e === 'object' && (e.key === key || _historyKey(e) === key) && ts >= from && ts < to) gone.push({ index, entry: e });
        else keep.push(e);
      });
      if (!gone.length) return gone;
      this._cache = keep;
      this._save();
      this._bump();
      return gone;
    },

    /**
     * Put back what removeVisits took, each visit at its old index. A visit already there is not doubled.
     * @param {{ index: number, entry: HistoryEntry }[]} gone
     * @returns {void}
     */
    restoreVisits(gone) {
      if (!Array.isArray(gone) || !gone.length) return;
      if (this._shouldDefer('restoreVisits', gone)) return;
      const data = this._load().slice();
      const has = (en) => data.some((e) => e && e.ts === en.ts && _historyKey(e) === _historyKey(en));
      for (const { index, entry } of gone.slice().sort((a, b) => a.index - b.index)) {
        if (!entry || has(entry)) continue;
        data.splice(Math.min(index, data.length), 0, entry);
      }
      this._cache = data.slice(0, 2000);
      this._save();
      this._bump();
    },

    /**
     * Replace the full array. Used by the import path (W2.6).
     * @param {HistoryEntry[]} entries
     * @returns {void}
     */
    setAll(entries) {
      if (this._shouldDefer('setAll', entries)) return;
      this._cache = _normalizeEntries(entries);
      this._save();
      this._bump();
    },
  }
);
