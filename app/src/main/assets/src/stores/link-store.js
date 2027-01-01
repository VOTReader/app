/* The links between two passages. In bundle-b, through _entry-b.js.

   vot-links: [{ id, source, target, created }], where an end (LinkEndpoint) is
   { type: 'bible' | 'study' | 'letter' | 'wtlb' | 'blessed' | 'holy-days' | 'study-letter' | 'journal',
     key ("bible:genesis:1:3-7", "letter:the-wide-path:2:10-40"), label, and as the type needs:
     bookId, chapter, verse, verseEnd, collection, letterId, entryId, start, end (offsets), text (the words), preview } */

import { CachedStore, extendStore } from './cached-store.js';
import { mergeArrayStore } from './store-merge.js';
import { HOLY_DAYS_LETTER_IDS, verseKeyParts, endTouchesVerse } from '../utils/hl-keys.js';
import { recordsAlongKey, recordsAtOrBelow } from './key-prefix-index.js';
import { keepListMembers } from './list-members.js';
import { StorageHealth } from '../utils/storage-health.js';

/**
 * One end. `key` is as in bookmark-store.js; which other fields there are depends on `type`.
 * @typedef {{
 * type: 'bible' | 'study' | 'letter' | 'wtlb' | 'blessed' | 'holy-days' | 'study-letter' | 'journal',
 * key: string,
 * label: string,
 * bookId?: string,
 * chapter?: number,
 * verse?: number,
 * verseEnd?: number,
 * collection?: string,
 * letterId?: string,
 * entryId?: string,
 * start?: number,
 * end?: number,
 * text?: string,
 * preview?: string
 * }} LinkEndpoint
 */

/**
 * A link reads both ways; source and target only say where the reader began it.
 * @typedef {{
 * id: string,
 * source: LinkEndpoint,
 * target: LinkEndpoint,
 * created: number,
 * updated?: number   // set by a rekey (here, journal-mark-rekey.js) so the cross-tab merge keeps it
 * }} Link
 */

/**
 * A fresh id for a mark (AnnotationStore's too).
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
     * The cache when there is one; before the library has loaded the overlay or the defaults, never localStorage, for
     * reading that is CachedStore's (_hydrate). With localStorage only: read and _normalize.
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
     * Drop what is no link (no `source.key` or `target.key`) and put Holy Days ends on the key their reader paints
     * (rekeyHolyDaysEndpoint). Changes nothing in clean data, and saves only when it changed something.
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
        // Half a millisecond later, as journal-mark-rekey.js: in the merge between tabs a tie would put the old keys
        // back.
        const was = typeof lnk.updated === 'number' ? lnk.updated : typeof lnk.created === 'number' ? lnk.created : 0;
        return { ...lnk, source, target, updated: was + 0.5 };
      });
      if (this._cache.length !== before || rekeyed) {
        this._save();
        this._bump();
      }
    },

    /**
     * The links with an end at `prefix` or under it, from an index built once a store version (key-prefix-index.js):
     * the page asks for every paragraph.
     * @param {string} prefix
     * @returns {Link[]}
     */
    getForKeyPrefix(prefix) {
      return recordsAlongKey(this, _linkKeys, prefix);
    },

    /**
     * The links a verse or block shows. A verse key ("bible:john:3:16") takes the whole verse, a part of it
     * ("...:16:12-40") and a span over it ("...:15-17"); not a link of the chapter. Any other key: getForKeyPrefix.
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
     * Put a deleted link back where it was (Undo). Nothing when it is there, or has no id.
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
     * For an import; cleaned at once.
     * @param {Link[] | null | undefined} data
     * @returns {void}
     */
    replaceAll(data) {
      if (this._shouldDefer('replaceAll', data)) return;
      // A link without an id gets a new one; what is no record is dropped and reported.
      this._cache = keepListMembers(data, lnkId, 'vot-links').list;
      this._normalize();
      this._save();
      this._bump();
    }
  }
);

/* Clean the cache once after it has loaded: at the first bump with the state 'loaded'. */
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
 * An old Holy Days end, keyed wtlb: although its entry is drawn in LetterView (hl-keys HOLY_DAYS_LETTER_IDS), as
 * letter:; any other as it is. At every load, for a restore or an older tab can bring the old keys again. The type
 * decides, or the screen in links without one: "devotion" is an entry of WTLB One too, and there wtlb: is right.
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
 * The same words of one passage, or one of them a whole verse: that has a range when chosen in the text and none when
 * chosen as the other end.
 * @param {any} a @param {any} b
 */
function samePlace(a, b) {
  const [x, m] = placeOf(a), [y, n] = placeOf(b);
  return x === y && (a.start === b.start && a.end === b.end
    || !(a.end && b.end) && !a.start && !b.start && Math.min(m, n) > 0.8 * Math.max(m, n));
}

/**
 * Keep a link, once for each pair of places, whichever side came first. Other words of one paragraph are another place.
 * Returns the new link; for a pair already linked the same ends without an id, so that Undo leaves the older link
 * alone. Null only without a source key.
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
