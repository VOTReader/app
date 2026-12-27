/* ═══════════════════════════════════════════════════════════════
   LINK STORE — bidirectional link persistence
   ═══════════════════════════════════════════════════════════════
   Bundled into bundle-b via _entry-b.js.
   Depends on: CachedStore (defined earlier in the main script block).

   Data model:
     vot-links: Array<{
       id:      string,
       source:  LinkEndpoint,   // passage where the user originated the link
       target:  LinkEndpoint,   // destination the user picked
       created: number          // Date.now()
     }>

     LinkEndpoint: {
       type:    'bible' | 'study' | 'letter' | 'wtlb' | 'blessed' | 'holy-days' | 'study-letter' | 'journal',
       key:     string,   // e.g. "bible:genesis:1:3-7" or "letter:the-wide-path:2:10-40"
       label:   string,
       // Optional:
       bookId?, chapter?, verse?, verseEnd?, collection?, letterId?, entryId?,
       start?,  end?,   // char offsets within the container (source endpoints)
       text?,           // captured text of the linked range
       preview?         // resolved verse / excerpt text for LinkCard display
     }

   Migration: legacy {a, b} records are automatically rewritten to
   {source, target} on first load (one-time per user).
═══════════════════════════════════════════════════════════════ */

import { CachedStore, extendStore } from './cached-store.js';
import { mergeArrayStore } from './store-merge.js';
import { HOLY_DAYS_LETTER_IDS, verseKeyParts, endTouchesVerse } from '../utils/hl-keys.js';
import { recordsAlongKey, recordsAtOrBelow } from './key-prefix-index.js';
import { keepListMembers } from './list-members.js';
import { StorageHealth } from '../utils/storage-health.js';

/**
 * A link endpoint (either source or target). The `key` is the hlKey
 * convention shared with BookmarkStore (see bookmark-store.js header for
 * the full grammar). All optional fields are kind-specific; consumers
 * branch on `type` and read what they need.
 *
 * @typedef {{
 *   type: 'bible' | 'study' | 'letter' | 'wtlb' | 'blessed' | 'holy-days' | 'study-letter' | 'journal',
 *   key: string,
 *   label: string,
 *   bookId?: string,
 *   chapter?: number,
 *   verse?: number,
 *   verseEnd?: number,
 *   collection?: string,
 *   letterId?: string,
 *   entryId?: string,
 *   start?: number,
 *   end?: number,
 *   text?: string,
 *   preview?: string
 * }} LinkEndpoint
 */

/**
 * A link record. Bidirectional in spirit (either endpoint can be "source"
 * depending on which side the user originated from) but stored with a
 * directional source/target so the UI knows which to default to.
 *
 * @typedef {{
 *   id: string,
 *   source: LinkEndpoint,
 *   target: LinkEndpoint,
 *   created: number,
 *   updated?: number   // set by a rekey (here, journal-mark-rekey.js) so the cross-tab merge keeps it
 * }} Link
 */

/**
 * Generate a fresh annotation id. (Lives here for historical reasons —
 * AnnotationStore uses it via the bundle-b graph.)
 * @returns {string}
 */
export function hlId() { return 'hl_' + Date.now() + '_' + Math.random().toString(36).slice(2,6); }

/**
 * Generate a fresh link id.
 * @returns {string}
 */
export function lnkId() { return 'lnk_' + Date.now() + '_' + Math.random().toString(36).slice(2,6); }


/** A link's two endpoint keys; none for a link missing either (it never matches a prefix). @param {any} lnk */
function _linkKeys(lnk) {
  const s = lnk && lnk.source, t = lnk && lnk.target;
  return s && s.key && t && t.key ? [s.key, t.key] : [];
}
export const LinkStore = extendStore(
  CachedStore('vot-links', /** @type {Link[]} */ ([]), { idb: true, crossTabMerge: mergeArrayStore }),
  {
    /**
     * State-aware load. Three branches:
     *
     *   1. _cache already populated → return it (fast path; covers both
     *      LS-mode lazy-init and IDB-mode post-hydration).
     *   2. IDB-mode pending/degraded → return overlay or fresh defaults.
     *      DO NOT read localStorage here; the CachedStore base owns the
     *      legacy-LS-fallback path inside _hydrate, and reading LS
     *      directly here would side-channel the W2.2 state machine.
     *   3. LS-mode initial load → read LS + _normalize (drop malformed
     *      records). _normalize flushes via _save only if it dropped any.
     *
     * The post-hydration normalization for IDB mode is wired below the
     * extendStore call via a one-shot subscribe — when the store
     * transitions to 'loaded' the first time, _normalize runs against
     * the IDB-loaded cache to drop any malformed records.
     *
     * @returns {Link[]}
     */
    _load() {
      if (this._cache) return this._cache;
      if (this._idb && this._state !== 'loaded') {
        return /** @type {Link[]} */ (this._pendingCache !== null ? this._pendingCache : []);
      }
      try { this._cache = JSON.parse(localStorage.getItem('vot-links') || '[]'); }
      catch (_e) { this._cache = []; }
      this._normalize();
      return /** @type {Link[]} */ (this._cache);
    },

    /**
     * Validate `this._cache`, dropping malformed records — any non-object, or
     * any link missing a `source.key` or `target.key` — and rekey Holy Days
     * endpoints to the space their reader paints (rekeyHolyDaysEndpoint).
     * Idempotent: clean data passes through untouched. Persists + bumps only
     * when a record was dropped or rekeyed.
     *
     * (W7.1 retired the legacy {a,b} → {source,target} conversion this method
     * used to also perform. Live data is already in the {source,target} shape;
     * any ancient {a,b}-only record that surfaced via an old import now lacks
     * source/target keys and is simply dropped as malformed. This guard is the
     * real-data protection that survives the retirement — it is NOT a legacy
     * shim.)
     *
     * @returns {void}
     */
    _normalize() {
      if (!Array.isArray(this._cache)) return;
      const before = this._cache.length;
      this._cache = this._cache.filter(function (/** @type {any} */ lnk) {
        if (!lnk || typeof lnk !== 'object') return false;
        if (!lnk.source || !lnk.source.key || !lnk.target || !lnk.target.key) {
          console.warn('[LinkStore] dropping malformed record (incomplete endpoints):', lnk && lnk.id);
          return false;
        }
        return true;
      });
      let rekeyed = false;
      this._cache = this._cache.map(function (/** @type {any} */ lnk) {
        const source = rekeyHolyDaysEndpoint(lnk.source);
        const target = rekeyHolyDaysEndpoint(lnk.target);
        if (source === lnk.source && target === lnk.target) return lnk;
        rekeyed = true;
        // Stamped a half-step newer (as journal-mark-rekey.js does): the
        // cross-tab merge in _save keeps the newer copy of an id and hands a
        // tie to the one on disk, which would put the old keys back. A real
        // edit made later (Date.now() is whole) still wins.
        const was = typeof lnk.updated === 'number' ? lnk.updated : typeof lnk.created === 'number' ? lnk.created : 0;
        return { ...lnk, source, target, updated: was + 0.5 };
      });
      if (this._cache.length !== before || rekeyed) {
        this._save();
        this._bump();
      }
    },

    /**
     * All links touching `prefix` (or having `prefix` as a key prefix)
     * on either endpoint. Bidirectional prefix-match — useful for the
     * inline link icon scan in LetterView/WtlbEntryView where block-
     * level keys may have selection-range suffixes. Answered from an index
     * rebuilt once per store version (key-prefix-index.js): the reading view
     * asks once per paragraph on every page turn (sweep W69).
     * @param {string} prefix
     * @returns {Link[]}
     */
    getForKeyPrefix(prefix) {
      return recordsAlongKey(this, _linkKeys, prefix);
    },

    /**
     * The links a verse or block's icon and Links sidebar show (mw17 s29.4).
     * A Bible or study verse key ("bible:john:3:16") takes the whole verse,
     * a partial verse the verse picker stored ("...:16:12-40") and a span
     * covering it ("...:15-17", "...:16-18:0-9", verseEnd); a chapter-level key is not
     * the verse's. Any other key (a letter block) keeps getForKeyPrefix.
     * @param {string} hlKey
     * @returns {Link[]}
     */
    getTouching(hlKey) {
      if (!verseKeyParts(hlKey)) return this.getForKeyPrefix(hlKey);
      const parent = hlKey.slice(0, hlKey.lastIndexOf(':'));
      return recordsAtOrBelow(this, _linkKeys, parent).filter((lnk) =>
        endTouchesVerse(lnk.source, hlKey) || endTouchesVerse(lnk.target, hlKey));
    },

    /**
     * Every link in the store.
     * @returns {Link[]}
     */
    all() { return this._load(); },

    /**
     * Append a link record.
     * @param {Link} link
     * @returns {void}
     */
    add(link) {
      if (this._shouldDefer('add', link)) return;
      this._load().push(link);
      this._save();
      this._bump();
    },

    /**
     * Put a deleted link back, the same record at its old index (0610: Undo after a delete).
     * No-op when the record has no id or its id is already in the list.
     * @param {Link} link
     * @param {number} index
     * @returns {void}
     */
    restore(link, index) {
      if (!link || !link.id) return;
      if (this._shouldDefer('restore', link, index)) return;
      const data = this._load();
      if (data.some(l => l && l.id === link.id)) return;
      const at = Math.max(0, Math.min(Number.isFinite(index) ? index : data.length, data.length));
      data.splice(at, 0, link);
      this._save();
      this._bump();
    },

    /**
     * Delete a link by id. Idempotent.
     * @param {string} linkId
     * @returns {void}
     */
    remove(linkId) {
      if (this._shouldDefer('remove', linkId)) return;
      this._cache = this._load().filter(l => l.id !== linkId);
      this._save();
      this._bump();
    },

    /**
     * Replace the entire link list (W2.6 import path). Imported data
     * is presumed to be in the post-migration {source, target} shape;
     * any half-migrated records get repaired by _normalize on the
     * next read (the post-hydration subscriber doesn't re-fire on
     * replaceAll, so we run normalize inline after the write).
     * @param {Link[] | null | undefined} data
     * @returns {void}
     */
    replaceAll(data) {
      if (this._shouldDefer('replaceAll', data)) return;
      // data-6: a link with no id is kept under a new one; a member that is no record is dropped and reported
      // (_normalize below still drops a record whose endpoints are incomplete, as it always has)
      this._cache = keepListMembers(data, lnkId, 'vot-links').list;
      this._normalize();
      this._save();
      this._bump();
    }
  }
);

/* Post-hydration normalize: when IDB-mode LinkStore transitions to
   'loaded' (from a fresh IDB read or the legacy-LS-seed fallback path
   in CachedStore._hydrate), run _normalize against the rebased cache
   once to drop any malformed records.

   Semantics nuance: subscribe() fires on every _bump(), not just on
   state transitions. The implementation reads as "run _normalize on
   the next bump WHERE state === 'loaded', then unsubscribe." In
   production this lines up with state transitions because the only
   bumps after hydration are write-through writes — and the first
   such bump is the one from _rebaseAndPromote itself. In tests that
   force state to 'loaded' before calling _bump() manually, the
   subscriber will fire on that next bump; that's harmless because
   _normalize is idempotent on clean data, but worth knowing if a
   future test wonders why a write triggered a normalize. */
(function () {
  if (!LinkStore._idb) return;
  /** @type {(() => void) | null} */
  let unsub = null;
  unsub = LinkStore.subscribe(function () {
    if (LinkStore.getState() === 'loaded') {
      LinkStore._normalize();
      try { if (unsub) unsub(); } catch (_e) { /* idempotent */ }
    }
  });
})();

/**
 * A Holy Days endpoint saved before 2026-09-26 in the wtlb: space although its
 * entry renders in LetterView (hl-keys HOLY_DAYS_LETTER_IDS), returned rekeyed
 * to letter:, excerpt suffix kept; any other endpoint is returned as it is. The
 * picker and the Scripture Web keyed every Holy Days target wtlb:, so links into
 * 11 of the 16 entries never showed a chain icon or scrolled to their block.
 * _normalize runs this on every load, not as a versioned migration, because a
 * backup restore or an older tab's merge can deliver the old keys again.
 * The type (or, for links older than the holy-days type, the screen) decides:
 * "devotion" is also a WTLB One entry, whose wtlb: links are right.
 *
 * @param {any} ep
 * @returns {any}
 */
function rekeyHolyDaysEndpoint(ep) {
  if (!ep || typeof ep.key !== 'string' || !ep.key.startsWith('wtlb:')) return ep;
  if (ep.type !== 'holy-days' && ep.screen !== 'holy-days-entry') return ep;
  const id = ep.key.split(':')[1];
  if (!HOLY_DAYS_LETTER_IDS.has(id)) return ep;
  return { ...ep, key: 'letter:' + ep.key.slice('wtlb:'.length) };
}

/** An end's passage, less the range or the last verse its key may carry, and how much of it was chosen. @param {any} ep */
const placeOf = (ep) => [ep.key.replace(`:${ep.start}-${ep.end}`, '').replace(new RegExp('-' + ep.verseEnd + '$'), '') + '-' + ep.verseEnd, (ep.text || ep.preview || '').length];

/**
 * Are two ends one place? The same words of one passage; or one of them a whole verse, which keeps its
 * range when it is chosen in the text and none when it is chosen as the other end (its preview is as long,
 * or nearly: another translation's).
 * @param {any} a @param {any} b
 */
function samePlace(a, b) {
  const [x, m] = placeOf(a), [y, n] = placeOf(b);
  return x === y && (a.start === b.start && a.end === b.end
    || !(a.end && b.end) && !a.start && !b.start && Math.min(m, n) > 0.8 * Math.max(m, n));
}

/**
 * Persist a link, once per pair of places, whichever side was "source" the
 * first time. A place is its words, not its paragraph: other words of one
 * paragraph make a link of their own.
 *
 * Returns the new link. For a pair that is linked already, the same ends with
 * no id: the sheet says what is linked, and its Undo finds nothing to remove,
 * so the reader's older link stays. Null only when sourceEndpoint.key is missing.
 *
 * @param {LinkEndpoint | null | undefined} source
 * @param {LinkEndpoint} target
 * @returns {Link | null}
 */
export function persistLink(source, target) {
  if (!source || !source.key) return null;
  /** @type {Link} */
  const link = { id: '', source, target, created: Date.now() };
  const joins = (/** @type {any} */ a, /** @type {any} */ b) => samePlace(a, source) && samePlace(b, target);
  if (LinkStore.all().some((l) => joins(l.source, l.target) || joins(l.target, l.source))) return link;
  link.id = lnkId();
  LinkStore.add(link);
  StorageHealth.checkFirstDataCreation();   // a tab in Safari: after a week away it is gone
  return link;
}
