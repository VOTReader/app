/* CachedStore: the one cache every store is built on (localStorage, or IndexedDB with { idb: true }). A store adds its
   methods with extendStore(CachedStore(key, default, opts), {...}). In bundle-b, through _entry-b.js; imports no store.

   An IndexedDB store is 'pending' until its record is read, then 'loaded', or 'degraded' when that took too long or
   failed. Writes made before 'loaded' wait in _queue and show from _pendingCache; on loading they are replayed on top
   of what was read. Never the other way round (the cache wins): that loses data. */

import { IDBAdapter } from './idb-adapter.js';
import { DiagnosticLog } from '../utils/diagnostic-log.js';
import { StorageHealth } from '../utils/storage-health.js';
import { dropForRoom } from '../search/cache.js';

/**
 * Every IndexedDB store, for hydrateAllStores().
 * @type {Set<CachedStoreBase<any>>}
 */
const _idbStoreRegistry = new Set();

/**
 * While up, no store saves anything. Clear All raises it before it deletes the databases and holds it through the
 * reload: a write after deleteDatabase() would make 'votreader' again and put the old data back. Lowered only where no
 * reload follows (a delete that failed).
 */
let _writeFence = false;
/** Whether this page's own fence also closes the adapter's door (not for the snapshot restore's storesOnly). */
let _writeFenceAtAdapter = false;

/**
 * The fence another tab raised (utils/other-tabs.js): its Clear All, Import or Restore made the database the library,
 * and this page's memory is the old one. Apart from this page's own, so neither tab lowers the other's.
 */
let _remoteFence = false;

/** Is any save held? */
function _fenced() { return _writeFence || _remoteFence; }

/** @type {((name: string) => void) | null} */
let _tellSaved = null;
/** Who hears of each merge save that landed (utils/other-tabs.js, for the other windows). @param {typeof _tellSaved} fn */
export function onMergeSaved(fn) { _tellSaved = fn; }

/** The stores whose save the fence skipped: saved as soon as it comes down. */
/** @type {Set<any>} */
const _fencedDirty = new Set();

/* After its retries a failed save waits for a sign of room: another store's landed save (at most every 30 s a store,
   and not while its own retry is pending: a store too big for the room left must not try at every page turn) or the
   reader coming back to the app (always, at once). */
const SAVE_AGAIN_EVERY_MS = 30000;
/** @param {any} except the store whose save just landed (null: the reader came back to the app) */
/* Once a session, when a save has spent its retries on a full disk: the search index (~21 MB, rebuilt offline in ~10 s;
   search/cache.js dropForRoom) gives way, and every failed store is saved again. Not the meaning files nor the reader's
   downloads: those need the network to come back. */
let _gaveWayForRoom = false;
function _giveWayForRoom() {
  if (_gaveWayForRoom) return;
  const r = StorageHealth.getReport();
  // Chrome's UnknownError, then its close, can be a full disk too.
  const mayHelp = StorageHealth.roomMayHelp();
  if (!r || (r.writeFailKind !== 'full' && !mayHelp)) return;
  _gaveWayForRoom = true;
  dropForRoom().then(function (had) {
    if (!had) return;
    try { DiagnosticLog.warn('data-health', 'disk full: search index dropped, failed saves tried again'); } catch (_e) { /* logging never stops a save */ }
    // A fresh retry chain each: in Chrome the freed room counts a moment later.
    for (const s of _idbStoreRegistry) if (s._lastWriteFailed && s._writeRetryTimer == null) s._writeRetryAttempt = 0;
    _saveFailedAgain(null);
  }, function () { /* nothing freed */ });
}

function _saveFailedAgain(except) {
  const now = Date.now();
  for (const s of _idbStoreRegistry) {
    if (s === except || !s._lastWriteFailed) continue;
    if (except && (s._writeRetryTimer != null || now - (s._savedAgainAt || 0) < SAVE_AGAIN_EVERY_MS)) continue;
    s._savedAgainAt = now;
    try { s._save(); } catch (_e) { /* one store never stops the next */ }
  }
}
let _listeningForReturn = false;
/** From the first failed save on. */
function _listenForReturn() {
  if (_listeningForReturn || typeof document === 'undefined') return;
  _listeningForReturn = true;
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') _saveFailedAgain(null);
  });
}

/**
 * What a merge save returns when the fence stopped it: it settles, but is no landed write, so it tells StorageHealth
 * nothing and cancels no retry.
 */
const _NOT_WRITTEN = /** @type {any} */ (Object.freeze({ notWritten: true }));

/**
 * Raise or lower this page's fence, the adapter's with it (for the writers that bypass the stores). Lowered means the
 * wipe did not happen: every save it skipped runs now, or that edit would be lost.
 * `storesOnly` (the snapshot restore): the adapter stays open, so the restore's own puts land while no store can write
 * over them.
 * @param {boolean} on
 * @param {{ storesOnly?: boolean }} [opts]
 */
export function setStoreWriteFence(on, opts) {
  _writeFence = !!on;
  _writeFenceAtAdapter = _writeFence && !(opts && opts.storesOnly);
  _applyFences();
}

/**
 * Raise or lower the other tab's fence. While it is up the adapter refuses every write.
 * @param {boolean} on
 */
export function setRemoteWriteFence(on) {
  _remoteFence = !!on;
  _applyFences();
}

/* The writers that bypass the stores are refused (WriteFenced), never resolved as if written. */
IDBAdapter.setHoldCheck(function () { return _remoteFence; });

/** @type {Record<string, boolean>} store names already warned about (ds5 s10.3) */
const _unlistedWarned = {};

/** This page's fence onto the adapter; once neither holds, every save they skipped runs. */
function _applyFences() {
  IDBAdapter.setWriteFence(_writeFenceAtAdapter);
  if (_fenced()) return;
  const skipped = Array.from(_fencedDirty);
  _fencedDirty.clear();
  for (const store of skipped) {
    try { store._save(); } catch (e) { console.warn('save after the write fence failed', e); }
  }
}

/** Is any save held (this page's fence or another tab's)? @returns {boolean} */
export function isStoreWriteFenced() { return _fenced(); }

/**
 * A newer VOTReader upgraded the database (IDB VersionError): StorageHealth's banner says so, traced once a store.
 * @param {string} storageKey
 */
function _reportNewerDatabase(storageKey) {
  StorageHealth.setVersionTooNew(true);
  if (_toldNewer.has(storageKey)) return;
  _toldNewer.add(storageKey);
  DiagnosticLog.warn('hydration', storageKey + ': the database was saved by a newer VOTReader (IDB VersionError); no retry');
}
/** The stores already traced for a newer database (W8: a save meets it on every edit). */
const _toldNewer = new Set();

/**
 * No retry can ever land then.
 * @param {unknown} err
 */
function _isNewerDatabase(err) {
  return IDBAdapter.isVersionError(err);
}

/**
 * Without the Web Locks API a merge store writes blind (the last writer wins).
 * @returns {boolean}
 */
function _locksAvailable() {
  return typeof navigator !== 'undefined' && !!navigator.locks && typeof navigator.locks.request === 'function';
}

/**
 * An independent deep copy, for the merge's ancestor: the stores change `_cache` in place.
 * @param {any} v
 * @returns {any}
 */
function _cloneSnapshot(v) {
  if (v === null || typeof v !== 'object') return v;
  if (typeof structuredClone === 'function') {
    try { return structuredClone(v); } catch (_e) { /* fall through to JSON */ }
  }
  try { return JSON.parse(JSON.stringify(v)); } catch (_e) { return v; }
}

/**
 * Configuration object accepted by the third arg of CachedStore().
 *
 * @typedef {{
 *   idb?: boolean,
 *   storeName?: string,
 *   lsShim?: (full: any) => any,
 *   hydrationTimeoutMs?: number,
 *   legacyLsKey?: string | null,
 *   crossTabMerge?: (base: any, ours: any, theirs: any) => any,
 *   discardQueueOnRebase?: boolean,
 *   baseIsOurs?: boolean,
 * }} CachedStoreOpts
 */

/**
 * LS-only stores stay 'loaded' for life.
 * @typedef {'pending' | 'loaded' | 'degraded'} StoreState
 */

/**
 * What CachedStore() returns. `_cache`, `_load` and `_save` are for the stores' own methods.
 *
 * After a change: `this._save()`, then `this._bump()`, which tells the subscribers. `subscribe` and `getVersion` are
 * what useSyncExternalStore reads. A method of an IndexedDB store begins with `if (this._shouldDefer(opName, ...args))
 * return;`.
 * @template T
 * @typedef {{
 * _cache: T | null,
 * _pendingCache: T | null,
 * _defaultRef: T | null,
 * _idb: boolean,
 * _idbStoreName: string,
 * _idbLsShim: ((full: T | null) => any) | null,
 * _backgroundRetryDelays: number[],
 * _unreadable: boolean,
 * isUnreadable(): boolean,
 * _state: StoreState,
 * _queue: Array<{ op: string, args: any[] }>,
 * _replaying: boolean,
 * _applyingPending: boolean,
 * _hydratePromise: Promise<void> | null,
 * _load(): T,
 * _save(): void,
 * _saveMerged(): void,
 * _takeIn(): Promise<void>,
 * _crossTabMerge: ((base: T | null, ours: T | null, theirs: T | null) => T) | null,
 * _discardQueueOnRebase: boolean,
 * _warnedNoLocks: boolean,
 * _exactNextSave: boolean,
 * replaceExact(method: string, data: any): void,
 * exportValue(disk: T | null | undefined, opts?: { noDisk?: boolean }): T,
 * _base: T | null,
 * _lastWrite: Promise<any> | null,
 * raw(): T,
 * _version: number,
 * _keyVersions: Record<string, number>,
 * _crossKeyVersion: number,
 * _listeners: Set<() => void> | null,
 * _bump(): void,
 * _bumpKey(key: string): void,
 * _notifySubscribers(): void,
 * subscribe(callback: () => void): () => void,
 * getVersion(): number,
 * getVersionForKey(key: string): number,
 * isReady(): boolean,
 * getState(): StoreState,
 * whenSaved(): Promise<boolean>,
 * _shouldDefer(opName: string, ...args: any[]): boolean,
 * _hydrate(): Promise<void>,
 * _replayQueueOnto(): void,
 * _rebaseAndPromote(loadedData: T | undefined | null): void,
 * _applyToPendingCache(opName: string, args: any[]): void,
 * _backgroundRetry(): void,
 * _scheduleWriteRetry(): void,
 * _clearWriteRetry(): void,
 * _writeRetryTimer: any,
 * _writeRetryAttempt: number,
 * _mergeQueued: object | null,
 * _taking: boolean,
 * _foldedSaves: number,
 * _lastWriteFailed: boolean,
 * _savedAgainAt?: number,
 * _resetForTests(opts?: { forceLoaded?: boolean }): void,
 * }} CachedStoreBase
 */

/**
 * The cache for one storage key.
 * `_load()` returns the live cache (read once); `raw()` a frozen shallow copy. Before 'loaded', `_load()` returns the
 * overlay `_pendingCache`; on loading `_cache` is the record, the queued changes are replayed onto it with `_save` and
 * `_bump` held back, and one of each follows.
 * @template T
 * @param {string} storageKey   storage key (e.g. 'vot-annotations')
 * @param {T} defaultVal        value used when the key is unset or unparseable
 * @param {CachedStoreOpts} [opts]  optional W2.2 config
 * @returns {CachedStoreBase<T>}
 */
export function CachedStore(storageKey, defaultVal, opts) {
  opts = opts || {};
  const useIdb = opts.idb === true;
  const idbStoreName = opts.storeName || storageKey;
  // A name missing from STORE_NAMES has no object store: the store would stay degraded. Said once.
  if (useIdb && Array.isArray(IDBAdapter.STORE_NAMES) && IDBAdapter.STORE_NAMES.indexOf(idbStoreName) < 0 && !_unlistedWarned[idbStoreName]) {
    _unlistedWarned[idbStoreName] = true;
    try { DiagnosticLog.warn('store', idbStoreName + ' is not in STORE_NAMES: it cannot load or save'); } catch (_e) { /* logging must never break a store */ }
  }
  const lsShim = opts.lsShim || null;
  const hydrationTimeoutMs = (opts.hydrationTimeoutMs != null) ? opts.hydrationTimeoutMs : 3000;
  /** The localStorage key read once when IndexedDB has nothing (data from before IndexedDB); null for none. */
  const legacyLsKey = (opts.legacyLsKey === null) ? null : (opts.legacyLsKey || storageKey);
  /**
   * `(base, ours, theirs) => merged`: before it saves, the store reads what is on disk and merges under a lock, so
   * another tab's records survive. Without it the whole cache is written. See store-merge.js.
   * @type {((base: any, ours: any, theirs: any) => any) | null}
   */
  const crossTabMerge = (typeof opts.crossTabMerge === 'function') ? opts.crossTabMerge : null;
  /**
   * For a store whose writer keeps its own copy and never reads the merge back (StateStore): the next ancestor must be
   * what this tab wrote. With the merge as ancestor, a key only another tab added would be missing from ours, and be
   * deleted by the next write. `_cache` stays this tab's copy too. Its writer must hand set() the whole copy each time.
   * @type {boolean}
   */
  const baseIsOurs = opts.baseIsOurs === true;
  /**
   * For a store that is replaced whole (StateStore.set): what was queued before the first load was built from defaults,
   * so replaying it would put defaults over the reader's record. Discarded then, if there was a record.
   * @type {boolean}
   */
  const discardQueueOnRebase = opts.discardQueueOnRebase === true;
  const backgroundRetryDelays = [5000, 10000, 30000, 60000];

  /**
   * A fresh copy, so no two callers share the default.
   * @returns {T}
   */
  function copyDefault() {
    if (Array.isArray(defaultVal)) return /** @type {any} */ ([]);
    if (defaultVal !== null && typeof defaultVal === 'object') return /** @type {any} */ ({});
    return defaultVal;
  }

  /**
   * The few boot fields index.html reads before React (theme, face, size).
   * @param {any} value the cache value being persisted
   * @returns {void}
   */
  function writeLsShim(value) {
    if (!lsShim) return;
    try { localStorage.setItem(storageKey, JSON.stringify(lsShim(value))); }
    catch (e) { console.warn('LS shim write failed for', storageKey, e); }
  }

  /**
   * Before the merge: only the boot fields this window changed since its last sync (`base`) go in, for another window
   * may have changed the rest. The merge's own write brings those.
   * @param {any} value this window's cache @param {any} base its merge ancestor
   * @returns {void}
   */
  function writeLsShimOwnChanges(value, base) {
    if (!lsShim) return;
    const prev = lastOwnShim;
    rememberOwnShim(value);
    /** @type {any} */ let there = null;
    try { there = JSON.parse(localStorage.getItem(storageKey) || 'null'); } catch (_e) { there = null; }
    if (!there || typeof there !== 'object' || !base) { writeLsShim(value); return; }
    const sub = (/** @type {any} */ o, /** @type {string} */ k) => (o && typeof o === 'object' ? o[k] : undefined);
    const same = (/** @type {any} */ x, /** @type {any} */ y) => JSON.stringify(x) === JSON.stringify(y);
    // This window's own change: differs from the base, or from its own last early write (flipped and flipped back).
    /** @param {any} ours @param {any} was @param {any} disk @param {any} before @returns {any} */
    const pick = (ours, was, disk, before) => {
      if (ours && typeof ours === 'object' && !Array.isArray(ours) && disk && typeof disk === 'object' && !Array.isArray(disk)) {
        /** @type {Record<string, any>} */ const out = {};
        for (const k of Object.keys(ours)) out[k] = pick(ours[k], sub(was, k), disk[k], sub(before, k));
        return out;
      }
      const untouched = same(ours, was) && (before === undefined || same(ours, before));
      return untouched && disk !== undefined ? disk : ours;
    };
    try { localStorage.setItem(storageKey, JSON.stringify(pick(lsShim(value), lsShim(base), there, prev))); }
    catch (e) { console.warn('LS shim write failed for', storageKey, e); }
  }
  /** This window's own boot fields as of its last early write. */
  /** @type {any} */ let lastOwnShim;
  /** @param {any} value */
  function rememberOwnShim(value) {
    if (!lsShim) return;
    try { lastOwnShim = JSON.parse(JSON.stringify(lsShim(value))); } catch (_e) { lastOwnShim = undefined; }
  }

  /** @type {CachedStoreBase<T>} */
  const inst = {
    _cache: null,
    _pendingCache: null,
    /**
     * The default handed out while nothing is loaded; see _load.
     * @type {T | null}
     */
    _defaultRef: null,
    _idb: useIdb,
    _idbStoreName: idbStoreName,
    _idbLsShim: lsShim,
    _backgroundRetryDelays: backgroundRetryDelays,
    /** The record is broken (its pieces are gone), not slow. */
    _unreadable: false,
    isUnreadable() { return this._state !== 'loaded' && this._unreadable; },
    _crossTabMerge: crossTabMerge,
    _discardQueueOnRebase: discardQueueOnRebase,
    _warnedNoLocks: false,   // said once
    /** True only while replaceExact runs: that save is written as given, no merge. */
    _exactNextSave: false,
    /** What this tab last synced with: the merge's ancestor. */
    _base: /** @type {any} */ (null),
    _state: /** @type {StoreState} */ (useIdb ? 'pending' : 'loaded'),
    _queue: [],
    _replaying: false,
    _applyingPending: false,
    _hydratePromise: /** @type {Promise<void> | null} */ (null),
    _lastWrite: /** @type {Promise<any> | null} */ (null),
    /** One retry pending at a time, and its count. */
    _writeRetryTimer: /** @type {any} */ (null),
    _writeRetryAttempt: 0,
    /** The merge save that waits for its lock and has not read `_cache` yet: later edits ride on it. */
    _mergeQueued: /** @type {object | null} */ (null),
    /** A reading of another window's save waits for the lock (_takeIn). */
    _taking: false,
    /** How many saves rode on it: usePersistedState counts one as a write begun. */
    _foldedSaves: 0,
    /**
     * The last write failed, so the disk may lack what `_cache` holds: a method that skips an unchanged save must save
     * anyway.
     */
    _lastWriteFailed: false,

    _load() {
      if (this._cache !== null) return this._cache;
      if (useIdb && this._state !== 'loaded') {
        if (this._pendingCache !== null) return /** @type {T} */ (this._pendingCache);
        // The same object every time: useSyncExternalStore would otherwise see a change at each read and render without
        // end.
        if (!this._defaultRef) this._defaultRef = /** @type {any} */ (copyDefault());
        return /** @type {T} */ (this._defaultRef);
      }
      try { this._cache = JSON.parse(localStorage.getItem(storageKey) || JSON.stringify(defaultVal)); }
      catch (_e) { this._cache = /** @type {any} */ (copyDefault()); }
      return /** @type {T} */ (this._cache);
    },

    /**
     * Import & Overwrite: this store's own replace method, written as it is. Through the merge the newer of two copies
     * would win, and a restore could not undo an edit made after the backup.
     * @param {string} method
     * @param {any} data
     */
    replaceExact(method, data) {
      this._exactNextSave = true;
      try { /** @type {any} */ (this)[method](data); }
      finally { this._exactNextSave = false; }
    },

    /**
     * Write the cache: localStorage, or IndexedDB without waiting (a merge store through _saveMerged). Held back while
     * queued changes are replayed or shown from the overlay.
     */
    _save() {
      if (_fenced()) { _fencedDirty.add(this); return; }   // nothing lands between Clear All's deletes and its reload
      if (this._replaying || this._applyingPending) return;
      if (useIdb) {
        // At once, before the flush: a theme changed just before closing must not flash the old one at the next start.
        if (this._crossTabMerge && this._base && !this._exactNextSave) writeLsShimOwnChanges(this._cache, this._base);
        else { rememberOwnShim(this._cache); writeLsShim(this._cache); }
        if (this._crossTabMerge) {
          if (_locksAvailable()) { this._saveMerged(); return; }
          // Traced once: without locks a second tab can write over this one.
          if (!this._warnedNoLocks) {
            this._warnedNoLocks = true;
            try { DiagnosticLog.warn('store', 'no navigator.locks: no cross-tab merge'); } catch (_e) { /* logging must never break a save */ }
          }
        }
        const cacheToWrite = this._cache;
        if (cacheToWrite !== null) {
          // Kept for whenSaved(); the .catch below does not consume it.
          const writePromise = IDBAdapter.put(idbStoreName, 'v', cacheToWrite);
          this._lastWrite = writePromise;
          const self = this;
          writePromise.then(function () {
            self._clearWriteRetry();
            self._lastWriteFailed = false;
            // By name: it lifts only this store's failure.
            StorageHealth.onWriteSuccess(storageKey);
            _saveFailedAgain(self);   // there is room: what failed elsewhere is saved again
          }, function (err) {
            // It waited in the adapter's queue until the fence rose: not a storage failure, and saved when the fence
            // comes down.
            if (err && err.name === 'WriteFenced') { _fencedDirty.add(self); return; }
            // No retry, and no "storage is full".
            if (_isNewerDatabase(err)) { _reportNewerDatabase(storageKey); return; }
            console.error('IDB write failed for', idbStoreName, err);
            DiagnosticLog.warn('store', 'IDB write failed: ' + idbStoreName + ' — ' + ((err && err.name) || err));
            StorageHealth.onWriteFailure(err, storageKey);
            self._lastWriteFailed = true;
            _listenForReturn();
            // Written again from the cache as it is then.
            self._scheduleWriteRetry();
          });
        }
        return;
      }
      try { localStorage.setItem(storageKey, JSON.stringify(this._cache)); }
      catch (e) {
        console.warn('localStorage write failed for', storageKey, e);
        DiagnosticLog.warn('store', 'localStorage write failed: ' + storageKey + ' — ' + ((e && e.name) || e));
      }
    },

    /**
     * The save of a merge store: read what is on disk, merge onto it, write, all under one lock for the store. `_base`
     * tells a record deleted here from one another tab added. If the merge throws, this tab's cache is written.
     */
    _saveMerged() {
      // Read now: the lock's callback runs later.
      const exact = this._exactNextSave;
      this._exactNextSave = false;
      if (_fenced()) { if (exact) this._exactNextSave = true; _fencedDirty.add(this); return; }
      // A waiting save reads `_cache` when its turn comes, so many edits in one tick are one write. Never with an exact
      // save: it writes what it took here.
      if (!exact && this._mergeQueued) { this._foldedSaves += 1; return; }
      // Taken now: a save already waiting may replace `_cache` before this one's turn.
      const exactData = exact ? _cloneSnapshot(this._cache) : null;
      const self = this;
      const name = idbStoreName;
      // An edit after an exact save gets a save of its own.
      const ticket = exact ? null : {};
      this._mergeQueued = ticket;
      /** It carries no later edits any more. */
      const begun = function () { if (ticket && self._mergeQueued === ticket) self._mergeQueued = null; };
      const p = navigator.locks.request('vot-store:' + name, function () {
        begun();
        // The fence may have risen while this waited: its read would make the deleted database again.
        if (_fenced()) { _fencedDirty.add(self); return _NOT_WRITTEN; }
        // Its pieces are gone: what this tab last knew to be there stands for it, and all this tab holds is written.
        return IDBAdapter.get(name, 'v').catch(function (err) {
          if (!_isBrokenRecord(err)) throw err;
          return _cloneSnapshot(self._base);
        }).then(function (theirsRaw) {
          if (_fenced()) { _fencedDirty.add(self); return _NOT_WRITTEN; }
          const theirs = (theirsRaw === undefined) ? null : theirsRaw;
          // No `await` from reading `_cache` to setting it, or an edit made in between would be lost.
          const ours = self._cache;
          let merged;
          try {
            merged = exact ? exactData : /** @type {NonNullable<typeof self._crossTabMerge>} */ (self._crossTabMerge)(self._base, ours, theirs);
          } catch (e) {
            console.warn('cross-tab merge failed for', name, '— writing local cache', e);
            merged = ours;
          }
          // `_cache` stays this tab's own: a save waiting behind this one must merge what this tab wrote, not this
          // merge's result.
          const ownCopy = baseIsOurs && !exact;
          if (!ownCopy) self._cache = /** @type {any} */ (merged);
          // The boot fields follow what goes to disk.
          if (merged !== ours) writeLsShim(merged);
          // The disk gets this merge as it is now, never the live cache: the put waits its turn while the stores edit
          // `_cache` in place, and the ancestor must be exactly what was written, or an edit would count twice (a
          // total) or be dropped as unchanged.
          const written = ownCopy ? merged : _cloneSnapshot(merged);
          const nextBase = /** @type {any} */ (ownCopy ? _cloneSnapshot(ours) : written);
          // No bump: another tab's records show at the next ordinary one.
          // The ancestor moves only once the put has landed: after a failed one the next merge would take a record just
          // added for another tab's delete. The disk then still holds `theirs`, which becomes the ancestor of a store
          // whose cache took the merge.
          return IDBAdapter.put(name, 'v', written).then(function (r) { self._base = nextBase; return r; }, function (err) {
            if (!ownCopy) self._base = /** @type {any} */ (_cloneSnapshot(theirs));
            throw err;
          });
        });
      });
      this._lastWrite = p;
      p.then(function (r) {
        begun();   // settled without running: later edits need a save of their own
        if (r === _NOT_WRITTEN) { if (exact && self._lastWrite === p) self._exactNextSave = true; return; }   // the fence stopped it: saved again when the fence comes down
        self._clearWriteRetry();
        self._lastWriteFailed = false;
        StorageHealth.onWriteSuccess(storageKey);
        _saveFailedAgain(self);   // see _save
        if (_tellSaved) _tellSaved(name);
      }, function (err) {
        begun();   // the edits it carried are saved by the retry below
        if (err && err.name === 'WriteFenced') { if (exact && self._lastWrite === p) self._exactNextSave = true; _fencedDirty.add(self); return; }   // see _save
        if (_isNewerDatabase(err)) { _reportNewerDatabase(storageKey); return; }        // see _save
        console.error('IDB merged write failed for', name, err);
        DiagnosticLog.warn('store', 'IDB merged write failed: ' + name + ' — ' + ((err && err.name) || err));
        StorageHealth.onWriteFailure(err, storageKey);
        if (exact && self._lastWrite === p) self._exactNextSave = true;
        self._lastWriteFailed = true;
        _listenForReturn();
        self._scheduleWriteRetry();
      });
    },

    /**
     * Another window saved this store: its records join this window's as they would at the next save, and show now.
     * Writes nothing.
     */
    _takeIn() {
      const merge = this._crossTabMerge, self = this;
      if (!merge || baseIsOurs || this._taking || this._state !== 'loaded' || !_locksAvailable()) return Promise.resolve();
      this._taking = true;
      return navigator.locks.request('vot-store:' + idbStoreName, function () {
        self._taking = false;   // what is saved from here on asks for a reading of its own
        return _fenced() ? undefined : IDBAdapter.get(idbStoreName, 'v').then(function (theirs) {
          if (_fenced() || !theirs || JSON.stringify(theirs) === JSON.stringify(self._base)) return;
          self._cache = merge(self._base, self._cache, theirs);
          self._base = _cloneSnapshot(theirs);
          self._bump();
        });
      }).catch(function () { self._taking = false; });   // the next save merges it
    },

    /**
     * A frozen shallow copy for reading; the store's methods are the only way to write. Not the live cache: the stores
     * change that in place.
     */
    raw() {
      const d = this._load();
      if (d === null || typeof d !== 'object') return d;
      const anyD = /** @type {any} */ (d);
      const copy = Array.isArray(anyD) ? anyD.slice() : { ...anyD };
      return /** @type {T} */ (Object.freeze(copy));
    },

    _version: 0,
    /* A verse renders again only when its own key changed (_bumpKey) or the whole store did (_bump). */
    _keyVersions: /** @type {Record<string, number>} */ ({}),
    _crossKeyVersion: 0,
    _listeners: /** @type {Set<() => void> | null} */ (null),

    /** A change for everybody. Held back during a replay, not while the overlay is shown. */
    _bump() {
      if (this._replaying) return;
      this._version += 1;
      this._crossKeyVersion += 1;
      this._notifySubscribers();
    },

    /** Call every subscriber, each on its own; the caller bumps the version. */
    _notifySubscribers() {
      if (!this._listeners) return;
      for (const cb of this._listeners) {
        try { cb(); } catch (e) { console.warn('store subscriber threw for', storageKey, e); }
      }
    },

    subscribe(callback) {
      if (!this._listeners) this._listeners = new Set();
      this._listeners.add(callback);
      return () => { if (this._listeners) this._listeners.delete(callback); };
    },

    getVersion() { return this._version; },

    getVersionForKey(key) { return (this._keyVersions[key] || 0) + this._crossKeyVersion; },

    /* A change of one key: leaves _crossKeyVersion alone, and that keeps the other verses still. No replay bumps. */
    _bumpKey(key) {
      if (this._replaying) return;
      this._keyVersions[key] = (this._keyVersions[key] || 0) + 1;
      this._version += 1;
      this._notifySubscribers();
    },

    isReady() { return this._state === 'loaded'; },

    getState() { return this._state; },

    /**
     * True once the last write has landed, false if it failed; never rejects. The import waits for it before it
     * reloads.
     * @returns {Promise<boolean>}
     */
    whenSaved() {
      if (!this._lastWrite) return Promise.resolve(true);
      return this._lastWrite.then(function () { return true; }, function () { return false; });
    },

    /**
     * The first line of every method that writes. True when the change was queued (and shown from the overlay): the
     * caller stops there.
     */
    _shouldDefer(opName, ...args) {
      if (!useIdb) return false;
      if (this._replaying || this._applyingPending) return false;
      if (this._state === 'loaded') return false;
      // A record that cannot be read takes no changes: queued, one would show and be gone at the next start. The reader
      // is told.
      if (this._unreadable) { _refuseUnreadableWrite(this._idbStoreName || storageKey); return true; }
      this._queue.push({ op: opName, args: args });
      this._applyToPendingCache(opName, args);
      return true;
    },

    /** The store's own method runs with `_cache` pointed at the overlay. */
    _applyToPendingCache(opName, args) {
      const method = /** @type {any} */ (this)[opName];
      if (typeof method !== 'function') return;
      if (this._pendingCache === null) this._pendingCache = /** @type {any} */ (copyDefault());
      const savedCache = this._cache;
      this._cache = this._pendingCache;
      this._applyingPending = true;
      try {
        method.apply(this, args);
      } catch (e) {
        console.warn('pending-overlay apply failed for', storageKey, opName, e);
      } finally {
        this._pendingCache = this._cache;
        this._cache = savedCache;
        this._applyingPending = false;
      }
    },

    /**
     * Read the record. The same promise for every caller. After `hydrationTimeoutMs` the store is degraded and retries
     * run, while the first read goes on: whichever succeeds first loads it.
     */
    _hydrate() {
      if (!useIdb) return Promise.resolve();
      if (this._hydratePromise) return this._hydratePromise;
      const self = this;
      this._hydratePromise = new Promise(function (resolve) {
        let settled = false;
        const settle = function () {
          if (settled) return;
          settled = true;
          resolve();
        };
        const timeoutId = setTimeout(function () {
          if (settled) return;
          if (self._state !== 'loaded') {
            self._state = 'degraded';
            // The diagnostic log is the only trace of it.
            DiagnosticLog.warn('hydration', storageKey + ' degraded (hydration timed out @' + hydrationTimeoutMs + 'ms)');
            StorageHealth.setStoresDegraded(true);
            // The state changed, not the data: so not _bump().
            self._version += 1;
            self._crossKeyVersion += 1;
            self._notifySubscribers();
            self._backgroundRetry();
          }
          settle();
        }, hydrationTimeoutMs);
        IDBAdapter.get(idbStoreName, 'v').then(function (loadedData) {
          clearTimeout(timeoutId);
          if (self._state === 'loaded') { settle(); return; }
          // IndexedDB has nothing and localStorage has: the data of a build from before IndexedDB, taken over once.
          if ((loadedData === undefined || loadedData === null) && legacyLsKey) {
            try {
              const lsRaw = localStorage.getItem(legacyLsKey);
              if (lsRaw) {
                const parsed = JSON.parse(lsRaw);
                IDBAdapter.put(idbStoreName, 'v', parsed).catch(function (e) {
                  console.warn('IDB legacy-LS seed failed for', storageKey, e);
                });
                loadedData = parsed;
              }
            } catch (e) { console.warn('legacy LS parse failed for', storageKey, e); }
          }
          self._rebaseAndPromote(/** @type {any} */ (loadedData));
          settle();
        }).catch(function (err) {
          clearTimeout(timeoutId);
          if (self._state === 'loaded') { settle(); return; }
          console.warn('IDB hydration failed for', storageKey, err);
          // A newer VOTReader upgraded the database: this build can never open it, so no retry.
          const newerDb = IDBAdapter.isVersionError(err);
          if (newerDb) _reportNewerDatabase(storageKey);
          if (_isBrokenRecord(err)) _markUnreadable(self);
          // Refused, not slow: only this lets the banner say that a full phone's library cannot open.
          StorageHealth.noteStoreOpenRefused();
          if (self._state !== 'degraded') {
            self._state = 'degraded';
            DiagnosticLog.warn('hydration', storageKey + ' degraded (IDB hydration rejected: ' + ((err && err.name) || err) + ')');
            StorageHealth.setStoresDegraded(true);
            self._version += 1;
            self._crossKeyVersion += 1;
            self._notifySubscribers();
            if (!newerDb) self._backgroundRetry();
          }
          settle();
        });
      });
      return this._hydratePromise;
    },

    /** Loaded: the record, with the queued changes replayed on top. */
    _rebaseAndPromote(loadedData) {
      const hadRealData = (loadedData !== undefined && loadedData !== null);
      this._cache = /** @type {any} */ (hadRealData ? loadedData : copyDefault());
      // The ancestor is what was read, before the replay changes the cache.
      if (this._crossTabMerge) {
        this._base = _cloneSnapshot(this._cache);
        lastOwnShim = undefined;   // the base alone says what this window changes from here
      }
      this._state = 'loaded';
      if (this._unreadable) { this._unreadable = false; _reportUnreadable(); }
      // Cleared only when no store is degraded any more.
      StorageHealth.setStoresDegraded(_anyStoreDegraded());
      this._pendingCache = null;
      this._defaultRef = null;
      // What was queued was built from defaults (discardQueueOnRebase above). On a fresh install there is nothing to
      // protect, and the queue holds the first real write.
      if (this._discardQueueOnRebase && hadRealData) {
        this._queue = [];
      } else {
        this._replayQueueOnto();
      }
      // Needed even with nothing queued: a store never written gets its record, which a backup carries.
      this._save();
      this._version += 1;
      this._crossKeyVersion += 1;
      this._notifySubscribers();
    },

    /** The caller saves and bumps once afterwards. */
    _replayQueueOnto() {
      const queue = this._queue;
      this._queue = [];
      this._replaying = true;
      try {
        for (const entry of queue) {
          const method = /** @type {any} */ (this)[entry.op];
          if (typeof method !== 'function') {
            console.warn('no replay handler for op', entry.op, 'in store', storageKey);
            continue;
          }
          try { method.apply(this, entry.args); }
          catch (e) { console.warn('replay handler failed for', storageKey, entry.op, e); }
        }
      } finally {
        this._replaying = false;
      }
    },

    /**
     * For tests only: the whole state back to the start.
     * @param {{ forceLoaded?: boolean }} [opts]
     * `forceLoaded: true` skips the IDB-mode 'pending' default and
     * sets state to 'loaded' — used by store tests that exercise
     * LS-side fallback migration paths synchronously (e.g.
     * link-store.test's legacy {a,b} → {source,target} cases),
     * bypassing the async _hydrate roundtrip.
     */
    _resetForTests(opts) {
      this._cache = null;
      this._pendingCache = null;
      this._defaultRef = null;
      this._queue = [];
      this._replaying = false;
      this._applyingPending = false;
      this._hydratePromise = null;
      this._base = null;
      if (this._writeRetryTimer != null) { clearTimeout(this._writeRetryTimer); this._writeRetryTimer = null; }
      this._writeRetryAttempt = 0;
      this._mergeQueued = null;
      this._lastWriteFailed = false;
      const forceLoaded = opts && opts.forceLoaded === true;
      this._state = (forceLoaded || !useIdb) ? 'loaded' : 'pending';
    },

    /** Read again until it works, in growing steps. */
    _backgroundRetry() {
      if (!this._backgroundRetryDelays.length) return;
      const self = this;
      let attempt = 0;
      const tick = function () {
        if (self._state === 'loaded') return;
        IDBAdapter.get(idbStoreName, 'v').then(function (loadedData) {
          if (self._state === 'loaded') return;
          if ((loadedData === undefined || loadedData === null) && legacyLsKey) {
            try {
              const lsRaw = localStorage.getItem(legacyLsKey);
              if (lsRaw) {
                const parsed = JSON.parse(lsRaw);
                IDBAdapter.put(idbStoreName, 'v', parsed).catch(function () { /* best-effort */ });
                loadedData = parsed;
              }
            } catch (_e) { /* unparseable — fall through with empty data */ }
          }
          self._rebaseAndPromote(/** @type {any} */ (loadedData));
        }).catch(function (err) {
          if (IDBAdapter.isVersionError(err)) {
            _reportNewerDatabase(storageKey);
            return;
          }
          if (_isBrokenRecord(err)) _markUnreadable(self);
          attempt += 1;
          var idx = Math.min(attempt, self._backgroundRetryDelays.length - 1);
          if (idx < 0) return;
          setTimeout(tick, self._backgroundRetryDelays[idx]);
        });
      };
      setTimeout(tick, this._backgroundRetryDelays[0]);
    },

    /**
     * Save again after a failed write, a few times in growing steps, always the cache as it is then. StorageHealth
     * reports one that goes on failing.
     */
    _scheduleWriteRetry() {
      if (!useIdb) return;
      if (this._writeRetryTimer != null) return;
      const delays = this._backgroundRetryDelays;
      if (!delays.length) return;
      const attempt = this._writeRetryAttempt || 0;
      if (attempt >= delays.length) { _giveWayForRoom(); return; }   // enough: caches give way
      const self = this;
      this._writeRetryTimer = setTimeout(function () {
        self._writeRetryTimer = null;
        self._writeRetryAttempt = attempt + 1;
        self._save();   // its outcome clears this or comes back here
      }, delays[attempt]);
    },

    /**
     * What this store's save would write now, for a backup taken while its saves fail. A merge store's is merged with
     * the disk's, so another tab's work stays. A copy.
     * @param {any} disk the store's value as read from disk (undefined when it has none)
     */
    exportValue(disk, opts) {
      const ours = this._load();
      let out = ours;
      // The disk could not be read at all: unmerged, or every record missing there would read as another tab's delete.
      if (this._crossTabMerge && !(opts && opts.noDisk)) {
        try { out = this._crossTabMerge(this._base, ours, disk === undefined ? null : disk); } catch (_e) { out = ours; }
      }
      return /** @type {any} */ (_cloneSnapshot(out));
    },

    _clearWriteRetry() {
      if (this._writeRetryTimer != null) { clearTimeout(this._writeRetryTimer); this._writeRetryTimer = null; }
      this._writeRetryAttempt = 0;
    },
  };
  if (useIdb) _idbStoreRegistry.add(inst);
  return inst;
}

/**
 * Read every IndexedDB store; resolves when each is loaded or degraded. HydrationGate waits for it once.
 * @returns {Promise<void>}
 */
export function hydrateAllStores() {
  const stores = Array.from(_idbStoreRegistry);
  if (stores.length === 0) return Promise.resolve();
  return Promise.allSettled(stores.map(function (s) { return s._hydrate(); })).then(function () { /* drop the settled-result array */ });
}

/**
 * For tests: is a store still being read?
 * @returns {boolean}
 */
export function hasAnyPendingStores() {
  for (const s of _idbStoreRegistry) {
    if (s._state === 'pending') return true;
  }
  return false;
}

/**
 * Every IndexedDB store (utils/data-safety.js copies each one's record).
 * @returns {any[]}
 */
export function registeredStores() {
  return Array.from(_idbStoreRegistry);
}

/**
 * The stores not loaded yet. HydrationGate mounts App again when they are, after it let it in on a slow start.
 * @returns {any[]}
 */
export function storesNotLoaded() {
  return Array.from(_idbStoreRegistry).filter(function (s) { return s._state !== 'loaded'; });
}

/**
 * The stores whose record could not be read at all. Waiting does not help, so export and the snapshot go on without
 * them and say so.
 * @returns {Array<any>}
 */
export function storesUnreadable() {
  return Array.from(_idbStoreRegistry).filter(function (s) { return s._state !== 'loaded' && s._unreadable; });
}

/** Waiting will not mend it. @param {any} err */
function _isBrokenRecord(err) {
  return !!err && err.name === 'DataError';
}

/**
 * Said once. Its subscribers are told too: HydrationGate stops waiting for it only when it hears.
 * @param {any} self
 */
function _markUnreadable(self) {
  if (self._unreadable) return;
  self._unreadable = true;
  _reportUnreadable();
  if (self._state === 'degraded') { self._version += 1; self._notifySubscribers(); }
}

/** lw-data-7: a change was refused because its store cannot be read; StorageHealth tells the reader. @param {string} name */
function _refuseUnreadableWrite(name) {
  try { StorageHealth.noteUnreadableWrite(name); } catch (_e) { /* the refusal stands without its toast */ }
}

function _reportUnreadable() {
  StorageHealth.setStoresUnreadable(storesUnreadable().map(function (s) { return s._idbStoreName; }));
}

/**
 * One store recovering must not hide another that is still broken.
 * @returns {boolean}
 */
function _anyStoreDegraded() {
  for (const s of _idbStoreRegistry) {
    if (s._state === 'degraded') return true;
  }
  return false;
}

/** For tests only. */
export function _resetStoreRegistry() {
  _idbStoreRegistry.clear();
  _gaveWayForRoom = false;
}

/* The one clean-up of the old localStorage keys: what the stores have taken over into IndexedDB goes, whatever else
   begins with vot- and is not in LS_SKIP_LIST too. After hydrateAllStores(): the stores read those keys while they
   load. */

/** The keys that live in localStorage for good. Every live vot-* key belongs here, or a late clean-up deletes it. */
export const LS_SKIP_LIST = Object.freeze([
  'vot-state',
  'vot-audio-pos',
  'vot-recent-searches',          // search/recent-searches.js
  'vot-journal-draft',            // utils/journal-drafts.js
  'vot-journal-cut',              // utils/edit-history.js — parts deleted from an entry left in the background
  'vot-note-draft',               // utils/note-draft.js — a note's words typed before a kill (dl4)
  'vot-song-refresh-tried',       // utils/song-keep.js — a kept song's new copy that failed, by catalog size (lw-data-24b)
  'vot-song-queue',               // utils/song-keep.js — the songs still to be downloaded when the page was closed
  'vot-sung-letters',             // utils/song-catalog.js — which letters are sung, so "Hear it sung" is there when one opens
  'vot-journal-new-entry-stats',  // use-journal-mutations → JournalEditorScreen
  'vot-restore-inflight',         // use-restore-guard
  'vot-last-seen-build',          // utils/update-toast.js — the last build this profile saw
  'vot-whats-new-seen',           // utils/whats-new.js — the newest change this profile was told about
  'vot-diag-ring',                // utils/diagnostic-log.js — storage-health warnings kept across reloads
  'vot-health-skip',              // utils/data-safety.js — an import / Clear All's reload is not a data loss
  'vot-health-progress',          // utils/data-safety.js PROGRESS_RESET_KEY — a progress reset's read marks (W9)
  'vot-last-export',              // utils/backup-flow.js LAST_EXPORT_KEY — Your Data's "Last backup" line
  // These must outlive a WebView that throws the database away (the clean-up's mark goes with it and it runs again):
  // without the hourly guard a store that comes back empty would restore and reload for ever.
  'vot-weekly-copy-off',          // utils/data-safety.js WEEKLY_OFF_KEY
  'vot-auto-restore',             // utils/data-safety.js AUTO_RESTORE_KEY
  'vot-media-orphans-seen',       // hooks/use-journal-media-sweep.js ORPHANS_SEEN_KEY (data-1)
  'vot-media-kept',               // stores/kept-step.js: since when photos may stand where a clearing does not reach
  'vot-restored-note',            // utils/data-safety.js RESTORED_NOTE_KEY
  'vot-merge-result',             // utils/merge-undo.js MERGE_RESULT_KEY — a merge's result, shown on the boot after
  'vot-merge-undone',             // utils/merge-undo.js MERGE_UNDONE_KEY — "Merge undone", said once
  'vot-ls-cleanup-done',          // LS_CLEANUP_DONE_KEY below
  // The Answers reading path and recent searches.
  'vot-answers-path',
  'vot-answers-recent',
  'vot-notes-tab',                // NotesIndexScreen: the Notes tab the reader last chose
  'vot-list-orders',              // LibraryList.jsx: the order the reader last gave each list
  'vot-answers-fold',             // AnswersTopic: the sections the reader folded
  'vot-install-offer',            // InstallCard: the reader's answer to the install offer
  'vot-offline-told',             // utils/offline-library.js: when the strip last said the library is not all saved
  'vot-ios-pwa-welcomed',         // the Home Screen app's first card, gone since; an older phone still has the key
  'vot-safari-7day',              // utils/storage-health.js: the reader's answer to "Keep what you save here"
  'vot-weekly-copy-fail',         // utils/data-safety.js WEEKLY_FAIL_KEY: the weekly copy's last failure
  'vot-scrollheal-1',             // use-saved-state: the one-time scroll heal ran (again = every saved place cleared)
  'vot-at',                       // use-page-address.js: the address he left, for index.html's head
  'vot-sw-spot',                  // ScriptureWebScreen: where the web was left (the Scripture Web lane's key)
  'vot-auto-downloads',           // utils/auto-download.js (the offline downloads lane's keys)
  'vot-auto-gone',
  'vot-meaning-looked',           // utils/sw-register.js: when a phone never known to be on Wi-Fi last looked for newer meaning files
  // The mark ?nostats=1 leaves (index.html).
  'vot-no-stats',
]);

const LS_MIGRATION_FLAG_KEY = 'migrated-v1';
/** The same mark in localStorage, which outlives a WebView that throws the database away. */
export const LS_CLEANUP_DONE_KEY = 'vot-ls-cleanup-done';

function _markLsCleanupDone() {
  try { localStorage.setItem(LS_CLEANUP_DONE_KEY, '1'); } catch (_e) { /* the meta flag still guards */ }
}

/**
 * Runs once. After hydrateAllStores(). Nothing in it throws; one that never swept runs at the next start.
 * @returns {Promise<void>}
 */
export async function clearLegacyLs() {
  try { if (localStorage.getItem(LS_CLEANUP_DONE_KEY)) return; } catch (_e) { /* no storage: the meta flag decides */ }
  // Not while any store is unread, 'degraded' included: it reads its old key when a retry succeeds, and would find it
  // gone. Asked before the database is: one that never answers would hold the opening screen for good.
  const notLoaded = storesNotLoaded();
  if (notLoaded.length > 0) {
    console.warn('clearLegacyLs: ' + notLoaded.length + ' store(s) not loaded yet; deferring cleanup to next boot');
    return;
  }
  let alreadyDone;
  try {
    alreadyDone = await IDBAdapter.get('meta', LS_MIGRATION_FLAG_KEY);
  } catch (e) {
    console.warn('clearLegacyLs: meta read failed; deferring to next boot', e);
    return;
  }
  if (alreadyDone) { _markLsCleanupDone(); return; }

  /** @type {string[]} */
  const toClear = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.indexOf('vot-') === 0 && !LS_SKIP_LIST.includes(k)) {
        toClear.push(k);
      }
    }
  } catch (e) {
    console.warn('clearLegacyLs: LS iteration failed', e);
    return;
  }
  for (const k of toClear) {
    try { localStorage.removeItem(k); }
    catch (_e) { /* per-key non-fatal */ }
  }
  // Swept is done, whatever the write below does: a second sweep would meet only live keys.
  _markLsCleanupDone();

  try {
    await IDBAdapter.put('meta', LS_MIGRATION_FLAG_KEY, true);
  } catch (e) {
    console.warn('clearLegacyLs: meta write failed; the localStorage flag still records the sweep', e);
  }
}

/**
 * Object.assign(base, methods), with the types: `this` in the methods is the base and the methods.
 * @template B, M
 * @param {B} base
 * @param {M & ThisType<B & M>} methods
 * @returns {B & M}
 */
export function extendStore(base, methods) {
  return /** @type {B & M} */ (Object.assign(/** @type {any} */ (base), methods));
}
