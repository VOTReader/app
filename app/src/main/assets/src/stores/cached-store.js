/* ══════════════════════════════════════════════════════════════════════
   CachedStore — shared cache factory (localStorage or IndexedDB)
   ══════════════════════════════════════════════════════════════════════
   Global-scope module. Bundled into bundle-b via _entry-b.js.
   No dependencies — IDBAdapter is imported on demand from inside _save()
   and _hydrate() so the cycle of "store imports adapter imports nothing"
   stays clean for esbuild.

   Q4 TYPE ROOT — this is the type seed for the entire store layer. All
   11 stores extend it via Object.assign. The CachedStoreBase<T> type below
   is the canonical interface; individual stores layer their methods on
   top via extendStore(CachedStore(...), {...}).

   W2.2 ADDITIONS — opt-in IndexedDB backing:

     CachedStore(key, defaultVal, { idb: true, storeName, lsShim,
                                    hydrationTimeoutMs })

   When opts.idb is true, the store goes through a per-store state
   machine: 'pending' → 'loaded' (hydration succeeded) OR 'degraded'
   (hydration timed out). The pending/degraded states preserve user
   writes in a separate _queue + _pendingCache; on transition to
   'loaded', the queue is REBASED on top of IDB-loaded data — current-
   session writes apply atop previous-session truth. NEVER "cache wins
   on conflict" (that's the documented data-loss vector). See
   [[w2-hydration-data-loss]] for the full rationale.

   When opts.idb is false (default), behavior is byte-identical to the
   pre-W2.2 localStorage-only implementation. ALL existing call sites
   are 2-arg `CachedStore(key, default)` — they pay zero cost from
   the W2.2 additions until W2.3 opts them in tier by tier.
   ═══════════════════════════════════════════════════════════════════════ */

import { IDBAdapter } from './idb-adapter.js';
import { DiagnosticLog } from '../utils/diagnostic-log.js';
import { StorageHealth } from '../utils/storage-health.js';
import { dropForRoom } from '../search/cache.js';

/**
 * Module-private registry of IDB-backed stores. Populated automatically
 * when CachedStore() is called with opts.idb=true. Read by
 * hydrateAllStores() so App's HydrationGate can await every IDB store
 * with one Promise.allSettled.
 *
 * @type {Set<CachedStoreBase<any>>}
 */
const _idbStoreRegistry = new Set();

/**
 * v04-02 (improvement sweep 2026-09-22): the Clear-All write fence. While it is
 * up, every store's `_save()` / `_saveMerged()` is a no-op — no localStorage
 * write (LS mode or the vot-state boot shim), no IDB put, no STORE-4 retry.
 * Clear All raises it BEFORE deleting the databases and holds it through the
 * reload: a write after deleteDatabase() reopens 'votreader', recreates every
 * store and puts whatever was still in memory back, so a wiped device came back
 * with its old data. Lowered only by the path that does not reload (a delete
 * that failed). Bundle-d reaches it through the window global _entry-b.js
 * publishes; the flag itself lives here, in the one bundle that has stores.
 */
let _writeFence = false;
/** Whether this page's own fence also closes the adapter's door (not for the snapshot restore's storesOnly). */
let _writeFenceAtAdapter = false;

/**
 * W8 (sweep 2026-10-13): the fence ANOTHER tab raised. Its Clear All, Import or snapshot Restore
 * made the database the library, and this page's memory is the old one: a whole-value save
 * from here recreated a deleted database or wrote the old copy over the import.
 * utils/other-tabs.js raises it (and lowers it when that operation wrote nothing). It is held
 * apart from this page's own fence, so neither page's operation can lower the other's.
 */
let _remoteFence = false;

/** Is any save held: this page's Clear All / Restore, or another tab's change? */
function _fenced() { return _writeFence || _remoteFence; }

/** Stores whose save the fence skipped: each is saved again the moment the fence comes down. */
/** @type {Set<any>} */
const _fencedDirty = new Set();

/* lw-engine-16: a failed save is retried on STORE-4's schedule (5 s to 60 s), then given up, and the change lived only in
   memory until that same store changed again, even after the reader freed space (Make room, or photos deleted in the
   phone's settings): the banner went on saying it would not be kept, and closing the app lost it. A landed save of
   another store proves there is room, and the reader coming back to the app is when space freed outside it shows:
   each saves once more every store whose last save failed and whose own retry is not pending. Once, not a new
   chain, and on another store's save at most every 30 s per store: a store too big for the room left (a long note
   on a nearly full phone) must not re-put itself at every page turn's place save. The return to the app always tries. */
const SAVE_AGAIN_EVERY_MS = 30000;
/** @param {any} except the store whose save just landed (null: the reader came back to the app) */
/* lw-engine-17: a save the full disk refused has spent its retries. What the app can rebuild by itself gives way to
   what it cannot: the search index (~21 MB, rebuilt offline from the corpus in ~10 s; search/cache.js dropForRoom),
   once a session, then every failed store is saved again. A full disk only: room does nothing for a closed database.
   The meaning files (vot-semantic-v1) need a download to come back, and the reader's own downloads are theirs to
   remove (the banner's Make room): neither is touched. */
let _gaveWayForRoom = false;
function _giveWayForRoom() {
  if (_gaveWayForRoom) return;
  const r = typeof StorageHealth !== 'undefined' && typeof StorageHealth.getReport === 'function' ? StorageHealth.getReport() : null;
  // lw-engine-20: or room may help though the kind does not say full (Chrome's UnknownError, then its close).
  const mayHelp = typeof StorageHealth !== 'undefined' && typeof StorageHealth.roomMayHelp === 'function' && StorageHealth.roomMayHelp();
  if (!r || (r.writeFailKind !== 'full' && !mayHelp)) return;
  _gaveWayForRoom = true;
  dropForRoom().then(function (had) {
    if (!had) return;
    try { DiagnosticLog.warn('data-health', 'the disk was full: the search index gave way (it rebuilds offline) and failed saves are tried again'); } catch (_e) { /* logging never stops a save */ }
    // A fresh retry chain each: in Chrome the freed room counted a moment after the drop, not at once (walk G1).
    for (const s of _idbStoreRegistry) if (s._lastWriteFailed && s._writeRetryTimer == null) s._writeRetryAttempt = 0;
    _saveFailedAgain(null);
  }, function () { /* nothing freed */ });
}

function _saveFailedAgain(except) {
  const now = Date.now();
  for (const s of _idbStoreRegistry) {
    if (s === except || !s._lastWriteFailed || s._writeRetryTimer != null) continue;
    if (except && now - (s._savedAgainAt || 0) < SAVE_AGAIN_EVERY_MS) continue;
    s._savedAgainAt = now;
    try { s._save(); } catch (_e) { /* one store never stops the next */ }
  }
}
let _listeningForReturn = false;
/** From the first failed save on: the reader coming back to the app saves the failed ones again. */
function _listenForReturn() {
  if (_listeningForReturn || typeof document === 'undefined') return;
  _listeningForReturn = true;
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') _saveFailedAgain(null);
  });
}

/** W11 refuter: what a merge save's lock callback returns when the fence stopped it - the save
 *  settles (whenSaved stays true, as before) but is no landed write, so it never tells
 *  StorageHealth it succeeded or cancels the STORE-4 retry. */
const _NOT_WRITTEN = /** @type {any} */ (Object.freeze({ notWritten: true }));

/**
 * Raise or lower the Clear-All write fence - this module's and IDBAdapter's together (the adapter's
 * stops the writers that bypass the stores). Lowered means the wipe did NOT happen (a delete failed,
 * no reload): an edit made while the fence was up is still only in memory, so every store whose
 * save was skipped is saved now, or that edit would be lost at the next launch (the rs23
 * refutation's HIGH finding).
 * `storesOnly` (datasafe 10-05, the snapshot restore): fence the stores but leave the adapter open,
 * so the restore's own IDBAdapter.put calls land while no store can write over them.
 * @param {boolean} on
 * @param {{ storesOnly?: boolean }} [opts]
 */
export function setStoreWriteFence(on, opts) {
  _writeFence = !!on;
  _writeFenceAtAdapter = _writeFence && !(opts && opts.storesOnly);
  _applyFences();
}

/**
 * W8: raise or lower the other tab's fence (see _remoteFence). The adapter refuses every write
 * while it is up (its hold check, above): nothing on this page may write into a library another
 * tab is making.
 * @param {boolean} on
 */
export function setRemoteWriteFence(on) {
  _remoteFence = !!on;
  _applyFences();
}

/* The other tab's fence reaches the writers that bypass the stores through the adapter's hold
   check: they are REFUSED (WriteFenced), never resolved unwritten like behind Clear All's door. */
if (typeof IDBAdapter.setHoldCheck === 'function') IDBAdapter.setHoldCheck(function () { return _remoteFence; });

/** @type {Record<string, boolean>} store names already warned about (ds5 s10.3) */
const _unlistedWarned = {};

/** This page's fence onto the adapter's door; once neither fence holds, every save they skipped runs now. */
function _applyFences() {
  if (typeof IDBAdapter.setWriteFence === 'function') IDBAdapter.setWriteFence(_writeFenceAtAdapter);
  if (_fenced()) return;
  const skipped = Array.from(_fencedDirty);
  _fencedDirty.clear();
  for (const store of skipped) {
    try { store._save(); } catch (e) { console.warn('re-save after the write fence came down failed', e); }
  }
}

/** Is any save held (this page's fence or another tab's)? @returns {boolean} */
export function isStoreWriteFenced() { return _fenced(); }

/**
 * v04-03: a store met a database that a NEWER VOTReader upgraded (IDB VersionError).
 * Tell StorageHealth - its banner says so plainly: nothing on the device is lost,
 * install the latest build, changes here cannot be saved - and trace it once per
 * store for the diagnostic export. Bare, typeof-guarded globals, as elsewhere here.
 * @param {string} storageKey
 */
function _reportNewerDatabase(storageKey) {
  if (typeof StorageHealth !== 'undefined' && typeof StorageHealth.setVersionTooNew === 'function') StorageHealth.setVersionTooNew(true);
  if (_toldNewer.has(storageKey)) return;
  _toldNewer.add(storageKey);
  if (typeof DiagnosticLog !== 'undefined') DiagnosticLog.warn('hydration', storageKey + ': the database was saved by a newer VOTReader (IDB VersionError); no retry');
}
/** The stores already traced for a newer database (W8: a save meets it on every edit). */
const _toldNewer = new Set();

/**
 * W8: did this write meet a database a newer VOTReader upgraded? That is not full storage
 * and a retry can never land (v04-03), so a save says so once and stops.
 * @param {unknown} err
 */
function _isNewerDatabase(err) {
  return typeof IDBAdapter.isVersionError === 'function' && IDBAdapter.isVersionError(err);
}

/**
 * STORE-1: is the Web Locks API present? The cross-tab-safe flush serializes
 * its read-merge-write through `navigator.locks`. Native on the chrome108
 * floor; if a host lacks it (very old PWA browser, or a bare test env without
 * the shim), merge stores fall back to the blob write — no crash, just the
 * pre-STORE-1 last-writer-wins on that host.
 * @returns {boolean}
 */
function _locksAvailable() {
  return typeof navigator !== 'undefined' && !!navigator.locks && typeof navigator.locks.request === 'function';
}

/**
 * STORE-1: a deep, independent snapshot of a store value, used for the 3-way
 * merge `_base` ancestor (which must NOT alias the live `_cache`, since stores
 * mutate it in place). Prefers structuredClone (native on the chrome108 floor,
 * one pass, no string intermediary) over a JSON round-trip. Store values are
 * IDB-persisted, so they are structured-cloneable by construction.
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
 *   schemaVersion?: number,
 *   migrations?: Record<number, (old: any) => any>,
 *   crossTabMerge?: (base: any, ours: any, theirs: any) => any,
 *   discardQueueOnRebase?: boolean,
 *   baseIsOurs?: boolean,
 * }} CachedStoreOpts
 */

/**
 * State machine value for an IDB-backed store. LS-only stores stay at
 * 'loaded' for life.
 *
 * @typedef {'pending' | 'loaded' | 'degraded'} StoreState
 */

/**
 * The shape returned by CachedStore(). Internal `_cache`/`_load`/`_save`
 * are exposed deliberately — stores invoke them from their methods via
 * `this._load()` / `this._save()`. The `_` prefix is convention, not
 * access modifier; treat as the load-on-first-call lazy cache contract.
 *
 * Mutation signaling: each store mutation should call `this._bump()` AFTER
 * `this._save()`. `_bump` increments `_version` and notifies subscribers.
 * `subscribe(cb)` + `getVersion()` together form the React 18 reactivity
 * contract for `useSyncExternalStore`.
 *
 * W2.2 extensions: when opts.idb is true, the store gains a state
 * machine (`_state`), a write queue (`_queue`), a pending overlay
 * (`_pendingCache`), and async hydration (`_hydrate()`). Store mutation
 * methods opt in to deferred-replay semantics by gating with
 * `_shouldDefer(opName, ...args)`.
 *
 * @template T
 * @typedef {{
 *   _cache: T | null,
 *   _pendingCache: T | null,
 *   _defaultRef: T | null,
 *   _idb: boolean,
 *   _idbStoreName: string,
 *   _idbLsShim: ((full: T | null) => any) | null,
 *   _idbHydrationTimeoutMs: number,
 *   _backgroundRetryDelays: number[],
 *   _unreadable: boolean,
 *   isUnreadable(): boolean,
 *   _schemaVersion: number,
 *   _migrations: Record<number, (old: any) => any>,
 *   _schemaMetaKey: string,
 *   _state: StoreState,
 *   _queue: Array<{ op: string, args: any[] }>,
 *   _replaying: boolean,
 *   _applyingPending: boolean,
 *   _hydratePromise: Promise<void> | null,
 *   _load(): T,
 *   _save(): void,
 *   _saveMerged(): void,
 *   _crossTabMerge: ((base: T | null, ours: T | null, theirs: T | null) => T) | null,
 *   _discardQueueOnRebase: boolean,
 *   _warnedNoLocks: boolean,
 *   _exactNextSave: boolean,
 *   replaceExact(method: string, data: any): void,
 *   exportValue(disk: T | null | undefined, opts?: { noDisk?: boolean }): T,
 *   _base: T | null,
 *   _lastWrite: Promise<any> | null,
 *   raw(): T,
 *   _version: number,
 *   _keyVersions: Record<string, number>,
 *   _crossKeyVersion: number,
 *   _listeners: Set<() => void> | null,
 *   _bump(): void,
 *   _bumpKey(key: string): void,
 *   _notifySubscribers(): void,
 *   subscribe(callback: () => void): () => void,
 *   getVersion(): number,
 *   getVersionForKey(key: string): number,
 *   isReady(): boolean,
 *   getState(): StoreState,
 *   whenSaved(): Promise<boolean>,
 *   _shouldDefer(opName: string, ...args: any[]): boolean,
 *   _migrateIfNeeded(loadedData: T | null | undefined): Promise<T | null | undefined>,
 *   _hydrate(): Promise<void>,
 *   _replayQueueOnto(): void,
 *   _rebaseAndPromote(loadedData: T | undefined | null): void,
 *   _applyToPendingCache(opName: string, args: any[]): void,
 *   _backgroundRetry(): void,
 *   _scheduleWriteRetry(): void,
 *   _clearWriteRetry(): void,
 *   _writeRetryTimer: any,
 *   _writeRetryAttempt: number,
 *   _mergeQueued: object | null,
 *   _foldedSaves: number,
 *   _lastWriteFailed: boolean,
 *   _savedAgainAt?: number,
 *   _resetForTests(opts?: { forceLoaded?: boolean }): void,
 * }} CachedStoreBase
 */

/**
 * Build a cache for a single storage key. Default mode (no opts or
 * `opts.idb === false`) is localStorage-backed exactly as before.
 * Opt-in IDB mode (`opts.idb === true`) adds the W2.2 state machine.
 *
 * Internal invariants (LS mode):
 *   - `_cache` is `null` until first `_load()` (lazy init).
 *   - `_load()` writes `_cache` then returns it; subsequent calls return
 *     the cached object directly (no re-parse).
 *   - `_save()` JSON-stringifies `_cache` and writes to localStorage;
 *     quota-exceeded errors are caught and logged, not thrown.
 *   - `raw()` returns a shallow-FROZEN COPY of the cache (W7.2) — a
 *     point-in-time snapshot for inspection/export. Mutating it throws;
 *     the write path is the store's named methods. It is NOT the live
 *     object (freezing the live `_cache` would break in-place mutations).
 *
 * Internal invariants (IDB mode):
 *   - `_state` starts at 'pending'. Transitions to 'loaded' on
 *     successful hydration within `hydrationTimeoutMs`, or 'degraded'
 *     on timeout / IDB rejection.
 *   - During 'pending' and 'degraded': `_load()` returns a session-
 *     local overlay (`_pendingCache`) seeded by `_shouldDefer` — so the
 *     UI keeps showing user-added items even if IDB is slow.
 *   - During 'pending' and 'degraded': store mutation methods call
 *     `this._shouldDefer(opName, ...args)`. The op is recorded on
 *     `_queue` (for rebase) AND applied to `_pendingCache` (for UI).
 *   - On transition to 'loaded': `_cache = idbLoaded`; `_queue` ops
 *     replay onto `_cache` with `_save()`+`_bump()` SUPPRESSED;
 *     finally ONE `_save()` (flush rebased state) and ONE `_bump()`.
 *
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
  // ds5 s10.3: a name missing from STORE_NAMES has no object store, so the
  // store degrades at the timeout and queues every write for the session.
  // Say so once (store-names-parity.test.js holds every real store to the list).
  if (useIdb && Array.isArray(IDBAdapter.STORE_NAMES) && IDBAdapter.STORE_NAMES.indexOf(idbStoreName) < 0 && !_unlistedWarned[idbStoreName]) {
    _unlistedWarned[idbStoreName] = true;
    try { if (typeof DiagnosticLog !== 'undefined') DiagnosticLog.warn('store', idbStoreName + ' is not in IDBAdapter.STORE_NAMES: it cannot load or save'); } catch (_e) { /* logging must never break a store */ }
  }
  const lsShim = opts.lsShim || null;
  const hydrationTimeoutMs = (opts.hydrationTimeoutMs != null) ? opts.hydrationTimeoutMs : 3000;
  /**
   * Legacy localStorage key to consult on first hydration when IDB
   * returns empty. Defaults to `storageKey` (the existing LS key has
   * the same name as the new IDB store). Set to `null` to disable —
   * e.g. for stores that have no pre-W2 LS data. This is the
   * transparent per-store migration path: each IDB-backed store
   * self-migrates its previous-deploy data on first hydration so the
   * Tier commit ships safely without waiting for the explicit W2.4
   * bulk-migration step.
   */
  const legacyLsKey = (opts.legacyLsKey === null) ? null : (opts.legacyLsKey || storageKey);
  /**
   * Per-store data schema version (W7.1b). Default 1. When a store's persisted
   * data shape changes, bump this and register a transform under `migrations`
   * keyed by the NEW version. The framework is fully DORMANT while this stays
   * 1 — `_migrateIfNeeded` short-circuits before any IDB read.
   */
  const schemaVersion = (typeof opts.schemaVersion === 'number' && opts.schemaVersion >= 1) ? opts.schemaVersion : 1;
  /**
   * Migration chain: `{ <toVersion>: (oldData) => newData, ... }`. Each entry
   * is a PURE transform, run once and in ascending order during hydration when
   * the persisted version trails `schemaVersion`. See `_migrateIfNeeded`.
   */
  const migrations = (opts.migrations && typeof opts.migrations === 'object') ? opts.migrations : {};
  /**
   * STORE-1 cross-tab-safe flush strategy. When set (precious stores only),
   * `_save()` re-reads the freshly-committed IDB value and 3-way-merges the
   * local cache onto it under a per-store navigator.locks mutex, instead of
   * blind whole-cache last-writer-wins (which silently clobbers a sibling
   * tab's committed records). Signature `(base, ours, theirs) => merged`,
   * returning the store's native cache shape. Absent ⇒ today's exact blob
   * write (zero behavior change for the low-stakes stores). See store-merge.js.
   * @type {((base: any, ours: any, theirs: any) => any) | null}
   */
  const crossTabMerge = (typeof opts.crossTabMerge === 'function') ? opts.crossTabMerge : null;
  /**
   * 2nd-tab stale merge (sweep 2): for a store whose writer keeps its OWN copy and
   * never reads the merged value back (StateStore: usePersistedState writes the
   * React union, which never absorbs a sibling's keys), the next merge's ancestor
   * must be what this tab wrote, not the merged result. Otherwise a key only a
   * sibling added sits in the base, is missing from ours, and this tab's next
   * write deletes it. With `ours` as the ancestor, the merge applies exactly this
   * tab's own changes since its last write onto the committed value. `_cache`
   * stays the tab's own copy too (not the merge), so overlapping saves and the
   * STORE-4 retry merge what the tab wrote. The store's writer must hand set()
   * its WHOLE copy each time: a partial write would become the next ancestor.
   * @type {boolean}
   */
  const baseIsOurs = opts.baseIsOurs === true;
  /**
   * storage-backup-3: opt-in for stores whose mutation contract is
   * FULL-REPLACEMENT (StateStore.set(fullState) is the only example today),
   * not incremental (add/remove/update). For those, a queue accumulated
   * before the FIRST successful hydration can never be safely replayed onto
   * real loaded data: every queued op was built from the pending/degraded
   * overlay's synthetic defaults (useSavedState returns {} while this store
   * isn't 'loaded' yet — see use-saved-state.js), never from the record
   * _rebaseAndPromote just loaded. "Replaying" it is really "overwrite the
   * just-recovered truth with stale defaults" (the degraded-then-recovered
   * data-loss finding). See _rebaseAndPromote for the discard condition —
   * it only applies when real prior data was actually loaded, so a fresh
   * install (nothing to protect) keeps today's replay-on-top behavior.
   * Default false/unset: every other store keeps replaying its queue
   * exactly as before (Vector 1 — late-stomp prevention — is untouched).
   * @type {boolean}
   */
  const discardQueueOnRebase = opts.discardQueueOnRebase === true;
  /** Meta-store key holding this store's persisted schema version. */
  const schemaMetaKey = 'schema:' + idbStoreName;
  /** Linear-backoff schedule (ms) for background IDB retries when
   *  degraded. Exposed via `_backgroundRetryDelays` for test control. */
  const backgroundRetryDelays = [5000, 10000, 30000, 60000];

  /**
   * Fresh, mutation-safe copy of the default value. Returned from
   * `_load()` when the store has no real data yet — keeps consumers
   * from accidentally cross-contaminating defaults via shared refs.
   * @returns {T}
   */
  function copyDefault() {
    if (Array.isArray(defaultVal)) return /** @type {any} */ ([]);
    if (defaultVal !== null && typeof defaultVal === 'object') return /** @type {any} */ ({});
    return defaultVal;
  }

  /**
   * Write the reduced boot-script copy to localStorage, if this store has an
   * `lsShim`. Hoisted out of `_save`'s IDB branch in C2-D [D4]: that branch
   * returned early for merge stores on the documented assumption that "no
   * merge store uses lsShim", and vot-state then became both. Leaving it
   * inside would have skipped the LS write on every vot-state flush —
   * invisible to every store assertion and loud on the next cold boot, since
   * index.html reads theme + fontStyle + fontScale from this key BEFORE
   * React mounts and a stale copy is a wrong-theme flash.
   * @param {any} value the cache value being persisted
   * @returns {void}
   */
  function writeLsShim(value) {
    if (!lsShim) return;
    try { localStorage.setItem(storageKey, JSON.stringify(lsShim(value))); }
    catch (e) { console.warn('LS shim write failed for', storageKey, e); }
  }

  /**
   * review 12-03 data #4: the boot copy written BEFORE a merge store's merge. A boot field this window has not
   * changed since its last sync (`base`) keeps the copy already there (another window may have changed it since);
   * only the fields this window changed go in at once. The merge's own write (_saveMerged) brings the rest.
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
    // A field is this window's own change when it differs from the base OR from this window's own value at its last
    // early write (refuter 15b: flipped and flipped back before the merge, it equals the base but not what went in).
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
  /** This window's own boot fields as of its last early write (never the other window's, never the merge's). */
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
     * Stable defaults reference used during pending/degraded states.
     * Lazy-allocated on first _load(); cleared by _rebaseAndPromote +
     * _resetForTests so a re-entered pending state allocates fresh.
     * @type {T | null}
     */
    _defaultRef: null,
    /** Internal mirror of useIdb so tests / consumers can ask. */
    _idb: useIdb,
    _idbStoreName: idbStoreName,
    _idbLsShim: lsShim,
    _idbHydrationTimeoutMs: hydrationTimeoutMs,
    _backgroundRetryDelays: backgroundRetryDelays,
    /** data-3: hydration met a DataError (a record whose pieces are gone): not slow, unreadable. */
    _unreadable: false,
    /** data-3: true while this store could not be read because its record is broken. */
    isUnreadable() { return this._state !== 'loaded' && this._unreadable; },
    _schemaVersion: schemaVersion,
    _migrations: migrations,
    _schemaMetaKey: schemaMetaKey,
    _crossTabMerge: crossTabMerge,
    _discardQueueOnRebase: discardQueueOnRebase,
    _warnedNoLocks: false,   // STOR5: one-shot guard for the locks-unavailable trace
    /** n4-01: true only while replaceExact runs its replace method; the one
     *  _saveMerged that method makes writes the data as given, no merge. */
    _exactNextSave: false,
    /** STORE-1: the IDB snapshot this tab last synced with — the common
     *  ancestor for the 3-way cross-tab merge (set at hydrate + after each
     *  merge-flush, via _cloneSnapshot). Null until first hydrate, and forever
     *  for non-merge stores. */
    _base: /** @type {any} */ (null),
    _state: /** @type {StoreState} */ (useIdb ? 'pending' : 'loaded'),
    _queue: [],
    _replaying: false,
    _applyingPending: false,
    _hydratePromise: /** @type {Promise<void> | null} */ (null),
    _lastWrite: /** @type {Promise<any> | null} */ (null),
    /** STORE-4: a single pending write-retry timer + its attempt counter. A
     *  failed fire-and-forget write schedules a bounded re-flush; a success
     *  clears it. Null when no retry is pending. */
    _writeRetryTimer: /** @type {any} */ (null),
    _writeRetryAttempt: 0,
    /** W70: the ordinary merge save of this store that is waiting for its lock
     *  and has not begun, or null. That save reads `_cache` when its turn comes,
     *  so every edit until then rides on it (see _saveMerged). */
    _mergeQueued: /** @type {object | null} */ (null),
    /** W70: how many saves were folded into that queued save. A caller that asks
     *  whether its edit started a write (usePersistedState) counts a fold as one:
     *  the queued save, which `_lastWrite` already is, carries the edit. */
    _foldedSaves: 0,
    /** W70: the last write of this store that settled failed (a storage error, not
     *  the fence), so IndexedDB may lack what `_cache` holds. A method that skips
     *  an unchanged save must save anyway while this is set, as every call did
     *  before W70; once the STORE-4 retries are spent, nothing else will. */
    _lastWriteFailed: false,

    /**
     * Sync read. LS-mode: lazy init from localStorage. IDB-mode loaded:
     * return `_cache`. IDB-mode pending/degraded: return `_pendingCache`
     * if populated (so UI shows current-session writes even while IDB
     * is slow), else a fresh defaults copy.
     */
    _load() {
      if (this._cache !== null) return this._cache;
      if (useIdb && this._state !== 'loaded') {
        // Pending or degraded — surface the queue overlay if any.
        if (this._pendingCache !== null) return /** @type {T} */ (this._pendingCache);
        // Memoize the default reference so `useSyncExternalStore`
        // consumers don't see a fresh `[]` / `{}` per getSnapshot call.
        // Without this, a degraded-state store (hydration timeout, no
        // user writes yet → _pendingCache null) returns a new
        // reference on every render, and `Object.is` comparison in
        // useSyncExternalStore triggers an infinite re-render loop on
        // any subscribing component (reachable in production on a
        // budget device where IDB is slow enough to time out). Cleared
        // in `_rebaseAndPromote` once the real cache takes over.
        if (!this._defaultRef) this._defaultRef = /** @type {any} */ (copyDefault());
        return /** @type {T} */ (this._defaultRef);
      }
      try { this._cache = JSON.parse(localStorage.getItem(storageKey) || JSON.stringify(defaultVal)); }
      catch (_e) { this._cache = /** @type {any} */ (copyDefault()); }
      return /** @type {T} */ (this._cache);
    },

    /**
     * n4-01: Import & Overwrite. Call this store's own replace method
     * (`replaceAll` / `setAll` / `set`, so its shape rules still apply) and
     * write the result AS IS. A plain replace on a merge store goes through
     * the cross-tab merge with the device's copy as `theirs`, and that merge
     * keeps the NEWER of two copies of a record: a restore could not undo an
     * edit made after the backup. Here the backup is the truth; the merge
     * ancestor becomes the written data, so the next ordinary save merges
     * from it. A store with no merge writes blind already, so the flag is
     * never read there.
     * @param {string} method
     * @param {any} data
     */
    replaceExact(method, data) {
      this._exactNextSave = true;
      try { /** @type {any} */ (this)[method](data); }
      finally { this._exactNextSave = false; }
    },

    /**
     * Persist the current cache. LS-mode: write JSON to localStorage.
     * IDB-mode: write to IDB (async, fire-and-forget; QuotaExceededError
     * is logged but not thrown — W2.7 will route to StorageHealth). If
     * `lsShim` is configured (vot-state), also writes a reduced copy to
     * localStorage for the synchronous boot-script read at index.html.
     *
     * Suppressed during `_replaying` (batched single flush at end of
     * replay) and during `_applyingPending` (pending-mode writes are
     * not durable until the eventual rebase).
     *
     * STORE-1: a store with `crossTabMerge` set routes through `_saveMerged`
     * (serialized read-merge-write) instead of this blind blob write, so a
     * second PWA tab can't clobber committed records. Both paths call
     * `writeLsShim` — vot-state is now both a merge store AND the one lsShim
     * store ([D4]), so the LS branch is no longer exclusive to this one.
     */
    _save() {
      if (_fenced()) { _fencedDirty.add(this); return; }   // v04-02 + W8: nothing may land between Clear All's deletes and its reload, or over another tab's
      if (this._replaying || this._applyingPending) return;
      if (useIdb) {
        // The boot-script copy is written SYNCHRONOUSLY here, before either
        // flush path, because that is the timing it has always had: a reader
        // who flips the theme and immediately closes the tab must not reopen
        // into the old one. lw-data-8: `ours` and the merge no longer agree on
        // the fields it reads (a session field this window did not change takes
        // the other window's copy), so _saveMerged writes it again from the
        // merge it puts; this early copy only covers a close before that.
        if (this._crossTabMerge && this._base && !this._exactNextSave) writeLsShimOwnChanges(this._cache, this._base);
        else { rememberOwnShim(this._cache); writeLsShim(this._cache); }
        if (this._crossTabMerge) {
          if (_locksAvailable()) { this._saveMerged(); return; }
          // STOR5: navigator.locks missing → this merge store silently degrades to
          // the pre-STORE-1 blind blob write (a 2nd tab can clobber). Native on the
          // chrome108 floor, so unreachable today; trace it ONCE per store if a
          // sub-floor host ever hits it, instead of degrading with no record.
          if (!this._warnedNoLocks) {
            this._warnedNoLocks = true;
            try { if (typeof DiagnosticLog !== 'undefined') DiagnosticLog.warn('store', 'navigator.locks unavailable — cross-tab merge off (blind blob write)'); } catch (_e) { /* logging must never break a save */ }
          }
        }
        const cacheToWrite = this._cache;
        if (cacheToWrite !== null) {
          // U1: keep the raw put promise so whenSaved() can await durability
          // before the import path reloads. The .catch below is a separate
          // branch for health/logging — it does NOT consume `_lastWrite`, so an
          // awaiter still observes whether the write succeeded or failed.
          const writePromise = IDBAdapter.put(idbStoreName, 'v', cacheToWrite);
          this._lastWrite = writePromise;
          const self = this;
          writePromise.then(function () {
            // STORE-4: the latest cache is durable — cancel any pending failure-retry.
            self._clearWriteRetry();
            self._lastWriteFailed = false;
            // A landed write lifts StorageHealth's READONLY override from an
            // earlier failure — nothing else ever reports a success to it.
            // W11: named, so it lifts only this store's failure, never another's.
            if (typeof StorageHealth !== 'undefined') StorageHealth.onWriteSuccess(storageKey);
            _saveFailedAgain(self);   // lw-engine-16: room proven - what failed elsewhere is saved again
          }, function (err) {
            // Waited in the adapter's write queue until Clear All's fence rose (refuter
            // 10-11): not saved, not a storage failure. Saved again if the fence comes
            // down without a reload, exactly like a save the fence stopped up front.
            if (err && err.name === 'WriteFenced') { _fencedDirty.add(self); return; }
            // W8: a newer build upgraded the database under this tab: its banner, no "storage is full", no retry.
            if (_isNewerDatabase(err)) { _reportNewerDatabase(storageKey); return; }
            console.error('IDB write failed for', idbStoreName, err);
            // W7.4: bare-global (typeof) guard mirrors the StorageHealth line
            // below — cached-store deliberately holds no imports (see header).
            if (typeof DiagnosticLog !== 'undefined') DiagnosticLog.warn('store', 'IDB write failed: ' + idbStoreName + ' — ' + ((err && err.name) || err));
            if (typeof StorageHealth !== 'undefined') StorageHealth.onWriteFailure(err, storageKey);
            self._lastWriteFailed = true;   // W70
            _listenForReturn();             // lw-engine-16
            // STORE-4: a fire-and-forget write that fails used to drop the edit
            // silently if no later mutation re-flushed it. Schedule a bounded
            // re-flush of the LATEST cache so a transient quota/abort blip recovers.
            self._scheduleWriteRetry();
          });
        }
        return;
      }
      try { localStorage.setItem(storageKey, JSON.stringify(this._cache)); }
      catch (e) {
        console.warn('localStorage write failed for', storageKey, e);
        if (typeof DiagnosticLog !== 'undefined') DiagnosticLog.warn('store', 'localStorage write failed: ' + storageKey + ' — ' + ((e && e.name) || e));
      }
    },

    /**
     * STORE-1: cross-tab-safe IDB flush for stores with a `crossTabMerge`
     * strategy. Serializes a read-merge-write under a per-store
     * navigator.locks mutex (so two PWA tabs can't interleave a
     * read-modify-write) and 3-way-merges the local cache onto the FRESHLY
     * committed IDB value (so a sibling tab's records survive instead of being
     * clobbered by this tab's stale whole-cache). `_base` is the common
     * ancestor that lets the merge tell a delete apart from a never-seen add.
     *
     * Reached only in the 'loaded' state (pending/degraded writes are queued by
     * `_shouldDefer` and never call `_save`), so `_base` is always set first by
     * `_rebaseAndPromote`. Worst case (merge throws) degrades to writing the
     * local cache — identical to the pre-STORE-1 behavior, never worse.
     */
    _saveMerged() {
      // n4-01: read (and spend) the exact-write flag NOW, synchronously inside
      // replaceExact, not in the lock callback that runs later.
      const exact = this._exactNextSave;
      this._exactNextSave = false;
      if (_fenced()) { if (exact) this._exactNextSave = true; _fencedDirty.add(this); return; }
      // W70 (sweep 2026-10-13): an ordinary save of this store already waiting
      // for the lock has not read `_cache` yet; it reads it when its turn comes,
      // so it carries this edit too. N edits in one tick (a highlight across N
      // verses, a journal entry's delete cascade) are one read-merge-write of
      // the whole store, not N. Never an exact save: it writes the snapshot it
      // takes here, so nothing may ride on it, and it is never absorbed.
      if (!exact && this._mergeQueued) { this._foldedSaves += 1; return; }
      // ...and take the data NOW: a save already waiting on the lock merges
      // into `_cache` (and replaces it) before this callback gets its turn.
      const exactData = exact ? _cloneSnapshot(this._cache) : null;
      const self = this;
      const name = idbStoreName;
      // An exact save leaves nothing queued to ride on: an edit after it gets a
      // save of its own, queued behind it.
      const ticket = exact ? null : {};
      this._mergeQueued = ticket;
      /** This save no longer carries later edits: it has begun, or it settled without running. */
      const begun = function () { if (ticket && self._mergeQueued === ticket) self._mergeQueued = null; };
      const p = navigator.locks.request('vot-store:' + name, function () {
        // From here the merge below may already have read `_cache`: an edit made
        // now needs a save of its own (W70).
        begun();
        // v04-02: a merge queued behind this lock may run after the fence went
        // up; its get would reopen the deleted database and its put refill it.
        if (_fenced()) { _fencedDirty.add(self); return _NOT_WRITTEN; }
        return IDBAdapter.get(name, 'v').then(function (theirsRaw) {
          if (_fenced()) { _fencedDirty.add(self); return _NOT_WRITTEN; }
          const theirs = (theirsRaw === undefined) ? null : theirsRaw;
          // ── synchronous merge + adopt: no `await` between reading `_cache`
          //    and reassigning it, so a concurrent in-place mutation of the old
          //    cache object is captured by this merge, never silently dropped.
          const ours = self._cache;
          let merged;
          try {
            // _saveMerged runs only for a store that has a merge (both callers check).
            merged = exact ? exactData : /** @type {NonNullable<typeof self._crossTabMerge>} */ (self._crossTabMerge)(self._base, ours, theirs);
          } catch (e) {
            console.warn('cross-tab merge failed for', name, '— writing local cache', e);
            merged = ours;
          }
          // baseIsOurs (a writer that never reads the merge back): `_cache` stays the
          // tab's own copy, so a second save already waiting on the lock, and the
          // STORE-4 retry, merge what this tab wrote, never this merge's result
          // (the n4-05 refuter's R2-1: sibling keys leaked into the ancestor).
          const ownCopy = baseIsOurs && !exact;
          if (!ownCopy) self._cache = /** @type {any} */ (merged);
          // lw-data-8: the boot copy follows what goes to disk (see _save): a stale window that wrote must not
          // leave its old theme or text size for the next cold boot to flash.
          if (merged !== ours) writeLsShim(merged);
          // dl3: the disk gets THIS merge, taken now, never the live cache. The put waits
          // its turn in the adapter's write queue (a busy boot queues every store's), and
          // the stores edit `_cache` in place meanwhile, so the disk got edits the
          // ancestor below lacked: harmless for records (both sides then hold the same
          // copy), but a total merged as "the stored figure plus what this tab added"
          // counted such an edit twice. The ancestor is exactly what was written, and never
          // the cache itself: an exact save's data has just become `_cache` above, so taking
          // it uncloned made `_base === _cache`, and the first in-place edit after an Import
          // & Overwrite went into the ancestor too and was dropped as unchanged (review,
          // 2026-11-04). An own-copy store's ancestor is not the merge at all, so its write
          // keeps the merge as it is.
          const written = ownCopy ? merged : _cloneSnapshot(merged);
          // the next merge's ancestor: what this tab wrote (ownCopy), else the merge
          const nextBase = /** @type {any} */ (ownCopy ? _cloneSnapshot(ours) : written);
          // ── end synchronous section
          // No subscriber re-render here: STORE-1 is LOSS-PREVENTION, not live
          // cross-tab sync. A sibling's pulled-in records are now in `_cache`
          // (consistent + safe) and surface on the next ordinary bump / reload.
          // Skipping the bump keeps the hot path cheap — no per-save full-store
          // serialization, and the F1+F2 keyed-annotation isolation is preserved.
          // The ancestor moves only once the put has landed (R2-2): after a failed
          // put the disk lacks this write, and an ancestor holding it would read a
          // record this tab just added as a sibling's delete on the next merge.
          // The lock is held until this promise settles, so no merge sees it early.
          // On a failed put the disk still holds exactly `theirs`: a store whose
          // cache took the merge adopts it as the ancestor (R3-1: else a record a
          // sibling deleted next sat in ours but in neither base nor theirs, and came
          // back as 'our add'); an own-copy store keeps its ancestor (`theirs` would
          // hand it sibling keys it never had, R2-1).
          return IDBAdapter.put(name, 'v', written).then(function (r) { self._base = nextBase; return r; }, function (err) {
            if (!ownCopy) self._base = /** @type {any} */ (_cloneSnapshot(theirs));
            throw err;
          });
        });
      });
      this._lastWrite = p;
      p.then(function (r) {
        begun();   // a request the lock settled without running its callback must not keep absorbing edits
        if (r === _NOT_WRITTEN) { if (exact && self._lastWrite === p) self._exactNextSave = true; return; }   // the fence stopped it: saved again when the fence comes down
        self._clearWriteRetry();   // STORE-4: merged write durable — cancel any pending retry
        self._lastWriteFailed = false;
        if (typeof StorageHealth !== 'undefined') StorageHealth.onWriteSuccess(storageKey);   // W11: this store's only
        _saveFailedAgain(self);   // lw-engine-16, see _save
      }, function (err) {
        begun();   // W70: e.g. an aborted lock request - the edits it absorbed are saved by the retry below
        if (err && err.name === 'WriteFenced') { if (exact && self._lastWrite === p) self._exactNextSave = true; _fencedDirty.add(self); return; }   // see _save
        if (_isNewerDatabase(err)) { _reportNewerDatabase(storageKey); return; }        // W8, see _save
        console.error('IDB merged write failed for', name, err);
        if (typeof DiagnosticLog !== 'undefined') DiagnosticLog.warn('store', 'IDB merged write failed: ' + name + ' — ' + ((err && err.name) || err));
        if (typeof StorageHealth !== 'undefined') StorageHealth.onWriteFailure(err, storageKey);
        if (exact && self._lastWrite === p) self._exactNextSave = true;
        self._lastWriteFailed = true;   // W70
        _listenForReturn();             // lw-engine-16
        self._scheduleWriteRetry();   // STORE-4: bounded re-flush on a transient failure
      });
    },

    /**
     * Public read accessor — returns a shallow-FROZEN COPY of the cache,
     * NOT the live object (W7.2 mutation safety). Attempting to mutate the
     * result throws a TypeError (ES modules run in strict mode), so the only
     * write path is the store's named methods (add/remove/update/set), which
     * call `_save()` + `_bump()`.
     *
     * Why a copy, not `Object.freeze(this._load())`: `_load()` returns the
     * LIVE `_cache`, and stores mutate it in place (`this._load().push(...)`,
     * etc.). Freezing it directly would freeze the working object and break
     * every subsequent mutation. Freezing a *copy* isolates the guard from
     * the live cache. Shallow only — nested objects/arrays are shared refs
     * (named methods are the write path; deep-freeze is unnecessary cost).
     * Primitive-valued stores return the value as-is.
     *
     * Cost: O(top-level keys), not O(bytes) — and raw() has no render-path
     * callers (reactive reads go through subscribe()+getVersion() + named
     * getters). Treat the result as a snapshot, not a live reactive view.
     */
    raw() {
      const d = this._load();
      if (d === null || typeof d !== 'object') return d;
      const anyD = /** @type {any} */ (d);
      const copy = Array.isArray(anyD) ? anyD.slice() : { ...anyD };
      return /** @type {T} */ (Object.freeze(copy));
    },

    /* ─── React 18 reactivity contract (subscribe + getSnapshot) ─── */
    _version: 0,
    /* F1+F2: per-hlKey version map + a cross-key "generation" counter. A keyed
       getSnapshot (getVersionForKey) lets a verse re-render ONLY when ITS key
       changed, or on a whole-data op — instead of every verse re-rendering on
       any store mutation (176 re-renders on Psalm 119 → ~1). */
    _keyVersions: /** @type {Record<string, number>} */ ({}),
    _crossKeyVersion: 0,
    _listeners: /** @type {Set<() => void> | null} */ (null),

    /**
     * Increment version + notify all subscribers. Suppressed during
     * `_replaying` (the single end-of-replay `_bump` covers the batch).
     * Fires during `_applyingPending` so the UI updates immediately
     * when a user adds a bookmark / note / etc during pending or
     * degraded states.
     */
    _bump() {
      if (this._replaying) return;
      this._version += 1;
      this._crossKeyVersion += 1; // F1+F2: a whole-store bump re-renders every keyed verse
      this._notifySubscribers();
    },

    /**
     * Iterate `_listeners` with try/catch isolation. Shared by `_bump`
     * (data-change notification) and the state-transition notification
     * sites in `_hydrate` (timeout → degraded, error → degraded) and
     * `_rebaseAndPromote` (post-replay). All three sites need the
     * same "increment + iterate with isolated try/catch" sequence; this
     * helper is the single place to maintain that loop.
     *
     * Does NOT touch `_version` — the caller decides when to bump.
     * Does NOT respect `_replaying` — state-transition callers need to
     * fire notifications even when an immediately-preceding replay
     * suppressed bumps; the replaying flag is reset before they call in.
     */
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

    /* F1+F2: keyed reactivity. getVersionForKey(key) changes when key's own
       records change (via _bumpKey) OR on any whole-data op (_crossKeyVersion,
       bumped by _bump + the rebase/degraded transitions). So a verse subscribed
       to its hlKey re-renders on its own edits + bulk ops, but NOT on a single-
       key edit to a DIFFERENT verse. */
    getVersionForKey(key) { return (this._keyVersions[key] || 0) + this._crossKeyVersion; },

    /* Single-key sibling of _bump: bumps the per-key counter + the global
       _version (so whole-store getVersion() consumers still update), but NOT
       _crossKeyVersion — that omission is what isolates other keys. Respects
       _replaying like _bump (the end-of-replay _bump covers the batch). */
    _bumpKey(key) {
      if (this._replaying) return;
      this._keyVersions[key] = (this._keyVersions[key] || 0) + 1;
      this._version += 1;
      this._notifySubscribers();
    },

    /* ─── W2.2 IDB-backing API ─── */

    /** True iff the store has successfully hydrated. */
    isReady() { return this._state === 'loaded'; },

    /** Current state-machine state. */
    getState() { return this._state; },

    /**
     * Resolves `true` once this store's most recent IDB write has durably
     * landed, `false` if that write failed. localStorage-mode and a
     * never-written store both resolve `true` immediately. NEVER rejects (so a
     * stray caller can't trip an unhandled rejection). The import path awaits
     * this across every store before reloading, so a fire-and-forget `_save()`
     * can't be torn down mid-transaction and silently drop the imported data
     * (U1 — Export/Import is the only backup).
     * @returns {Promise<boolean>}
     */
    whenSaved() {
      if (!this._lastWrite) return Promise.resolve(true);
      return this._lastWrite.then(function () { return true; }, function () { return false; });
    },

    /**
     * Deferred-write guard called by mutation methods as their first
     * line in IDB-backed stores:
     *
     *   add(item) {
     *     if (this._shouldDefer('add', item)) return;
     *     this._load().push(item); this._save(); this._bump();
     *   }
     *
     * Returns `true` when the op is queued (caller exits early).
     * Returns `false` when the caller should proceed normally
     * (LS-mode, loaded state, or already inside a replay / pending
     * application).
     *
     * Side effect when returning true: pushes onto `_queue` (for
     * future rebase) AND applies the op to `_pendingCache` (for
     * UI continuity).
     */
    _shouldDefer(opName, ...args) {
      // Never defer in LS-only mode.
      if (!useIdb) return false;
      // While replaying queued ops or already applying a pending op
      // (recursive re-entry from _applyToPendingCache), pass through.
      if (this._replaying || this._applyingPending) return false;
      // Loaded state: normal write-through.
      if (this._state === 'loaded') return false;
      // lw-data-7 (data-3): a store whose record cannot be read takes no changes. Queued, a change showed on screen
      // and was gone at the next reload (the audit's journal entry: count 1, then 0). Refused here instead: nothing
      // appears that will vanish, and the reader is told which part cannot take changes (StorageHealth's toast).
      if (this._unreadable) { _refuseUnreadableWrite(this._idbStoreName || storageKey); return true; }
      // Pending or degraded: queue + apply to overlay.
      this._queue.push({ op: opName, args: args });
      this._applyToPendingCache(opName, args);
      return true;
    },

    /**
     * Apply an op to `_pendingCache` by re-invoking the store's own
     * method with the swap trick: temporarily point `_cache` at
     * `_pendingCache` so the method's normal `this._load()` /
     * `this._cache = ...` semantics work, then restore. `_save()` is
     * suppressed during this (pending writes aren't durable until
     * rebase) but `_bump()` fires so subscribers re-render with the
     * overlay.
     */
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
        // Capture any reassignment of _cache from inside the method
        // (e.g. `this._cache = filtered` in remove() patterns).
        this._pendingCache = this._cache;
        this._cache = savedCache;
        this._applyingPending = false;
      }
    },

    /**
     * Schema-migration gate (W7.1b), run during hydration BEFORE the loaded
     * blob is promoted to the live cache. Reads the store's recorded schema
     * version from `meta` (absent ⇒ 1 = oldest); if it trails the declared
     * `_schemaVersion`, runs the registered chain (`_migrations[from+1] …
     * [target]`) and commits the result.
     *
     * Failure-safe by construction:
     *   - DORMANT short-circuit: `_schemaVersion <= 1` returns immediately
     *     with NO IDB read — the framework costs nothing until a real
     *     migration is declared.
     *   - The chain runs on a deep CLONE, so a migration that mutates its
     *     input and then throws cannot corrupt the original blob.
     *   - Any throw (or a missing step) ABORTS: the original blob is returned
     *     unchanged and the version is NOT advanced, so the next boot retries.
     *     Half-migrated data is never promoted or persisted.
     *   - On success, data + new version commit in ONE atomic transaction
     *     (`IDBAdapter.commitMigration`) — never data-advanced-but-version-
     *     stale (would re-run a migration on migrated data) nor the inverse.
     *   - A version NEWER than the app's (downgrade) is left as-is + warned.
     *
     * @param {T | null | undefined} loadedData
     * @returns {Promise<T | null | undefined>} the data to promote
     */
    async _migrateIfNeeded(loadedData) {
      if (!useIdb) return loadedData;
      const target = this._schemaVersion;
      if (target <= 1) return loadedData;   // dormant — no migration possible
      let persisted;
      try { persisted = await IDBAdapter.get('meta', this._schemaMetaKey); }
      catch (e) { console.warn('schema-version read failed for', storageKey, e); return loadedData; }
      const from = (typeof persisted === 'number' && persisted >= 1) ? persisted : 1;
      if (from >= target) {
        if (from > target) {
          console.warn('store', storageKey, 'has schema v' + from + ' > app v' + target + '; using as-is (no downgrade)');
        }
        return loadedData;
      }
      // A migration is due (from < target).
      if (loadedData === undefined || loadedData === null) {
        // No data to transform — stamp the current version so a later write
        // (already in the current shape) isn't later mistaken for old data.
        try { await IDBAdapter.put('meta', this._schemaMetaKey, target); }
        catch (e) { console.warn('schema-version stamp failed for', storageKey, e); }
        return loadedData;
      }
      // Clone so a throwing/mutating migration can't corrupt the original.
      let working;
      try { working = JSON.parse(JSON.stringify(loadedData)); }
      catch (e) {
        console.warn('schema migration clone failed for', storageKey, '— keeping data at v' + from, e);
        return loadedData;
      }
      try {
        for (let v = from + 1; v <= target; v++) {
          const fn = this._migrations[v];
          if (typeof fn !== 'function') throw new Error('no migration registered for v' + v);
          working = fn(working);
        }
      } catch (e) {
        console.warn('schema migration v' + from + '->v' + target + ' failed for', storageKey, '— data left at v' + from + ', will retry next boot', e);
        return loadedData;   // original untouched; version NOT advanced
      }
      // Success — commit migrated data + new version atomically.
      try {
        await IDBAdapter.commitMigration(idbStoreName, working, target);
      } catch (e) {
        console.warn('schema migration commit failed for', storageKey, '— data left at v' + from + ', will retry next boot', e);
        return loadedData;   // atomic: neither data nor version advanced
      }
      return working;
    },

    /**
     * Begin async hydration. Idempotent — returns the same in-flight
     * promise if already running. Resolves when state transitions to
     * 'loaded' or 'degraded'. No-op for LS-only stores (resolves
     * immediately).
     *
     * Times out per `hydrationTimeoutMs` (default 3000ms). On timeout,
     * state transitions to 'degraded' and a background retry chain
     * kicks off; the original IDB request continues, and whichever
     * succeeds first promotes the store back to 'loaded'.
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
        // Race: IDB.get vs hydration timeout.
        const timeoutId = setTimeout(function () {
          if (settled) return;
          if (self._state !== 'loaded') {
            self._state = 'degraded';
            // E5: trace the degraded transition. Under the no-telemetry policy
            // the exported diagnostic log is the ONLY signal that a store's
            // hydration timed out (and is now serving copyDefault snapshots).
            if (typeof DiagnosticLog !== 'undefined') DiagnosticLog.warn('hydration', storageKey + ' degraded (hydration timed out @' + hydrationTimeoutMs + 'ms)');
            // E5: surface a low-key "storage is slow" banner via StorageHealth
            // (the banner subscribes to StorageHealth, not to the stores).
            if (typeof StorageHealth !== 'undefined') StorageHealth.setStoresDegraded(true);
            // Wake subscribers so any "Storage temporarily unavailable"
            // UI mounts. Increment _version manually + notify — _bump()
            // would semantically mean "data changed" but really only the
            // state-machine state changed (no cache write).
            self._version += 1;
            self._crossKeyVersion += 1; // F1+F2: keyed verses re-render on a degraded transition too
            self._notifySubscribers();
            self._backgroundRetry();
          }
          settle();
        }, hydrationTimeoutMs);
        IDBAdapter.get(idbStoreName, 'v').then(function (loadedData) {
          clearTimeout(timeoutId);
          if (self._state === 'loaded') { settle(); return; }
          // Transparent per-store migration: if IDB is empty AND the
          // legacy LS key has data from a pre-W2 deploy, seed cache
          // from LS AND flush to IDB so subsequent boots read from
          // IDB. W2.4 will eventually clear the LS keys; until then
          // this preserves user data across the W2.3 → W2.4 deploy
          // window without a separate one-time migration step.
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
          self._migrateIfNeeded(/** @type {any} */ (loadedData)).then(function (finalData) {
            if (self._state === 'loaded') { settle(); return; }
            self._rebaseAndPromote(/** @type {any} */ (finalData));
            settle();
          }, function (err) {
            // _migrateIfNeeded resolves on all internal failures; this guards
            // an unexpected rejection — promote the un-migrated data.
            console.warn('schema migration rejected unexpectedly for', storageKey, err);
            if (self._state !== 'loaded') self._rebaseAndPromote(/** @type {any} */ (loadedData));
            settle();
          });
        }).catch(function (err) {
          clearTimeout(timeoutId);
          if (self._state === 'loaded') { settle(); return; }
          console.warn('IDB hydration failed for', storageKey, err);
          // v04-03: a database a NEWER VOTReader upgraded can never be opened by this
          // build, so retrying only loops (5/10/30/60 s, then every minute, forever)
          // behind a banner promising the edits "will be saved automatically". It is
          // terminal: degraded once, StorageHealth told (its own banner), no retry.
          const newerDb = typeof IDBAdapter.isVersionError === 'function' && IDBAdapter.isVersionError(err);
          if (newerDb) _reportNewerDatabase(storageKey);
          if (_isBrokenRecord(err)) _markUnreadable(self);
          // review 12-03 data #5: refused, not slow (also after the timeout already marked it degraded): only this
          // lets the banner say a full phone's library cannot open.
          if (typeof StorageHealth !== 'undefined' && typeof StorageHealth.noteStoreOpenRefused === 'function') StorageHealth.noteStoreOpenRefused();
          if (self._state !== 'degraded') {
            self._state = 'degraded';
            // E5: trace the degraded transition (see the timeout path above).
            if (typeof DiagnosticLog !== 'undefined') DiagnosticLog.warn('hydration', storageKey + ' degraded (IDB hydration rejected: ' + ((err && err.name) || err) + ')');
            // E5: surface the "storage is slow" banner (see the timeout path).
            if (typeof StorageHealth !== 'undefined') StorageHealth.setStoresDegraded(true);
            self._version += 1;
            self._crossKeyVersion += 1; // F1+F2: keyed verses re-render on a degraded transition too
            self._notifySubscribers();
            if (!newerDb) self._backgroundRetry();
          }
          settle();
        });
      });
      return this._hydratePromise;
    },

    /**
     * Promote from any pre-loaded state to 'loaded' by rebasing the
     * queue on top of `loadedData` (the IDB snapshot). Discards
     * `_pendingCache` because the real cache is now authoritative.
     */
    _rebaseAndPromote(loadedData) {
      const hadRealData = (loadedData !== undefined && loadedData !== null);
      this._cache = /** @type {any} */ (hadRealData ? loadedData : copyDefault());
      // STORE-1: snapshot the just-synced IDB state as the 3-way merge base
      // BEFORE the queue replays onto _cache (a CLONE, so replay's in-place
      // mutation of _cache can't bleed into base). For non-merge stores this
      // is a no-op. From here every flush merges its delta onto fresh IDB.
      if (this._crossTabMerge) {
        this._base = _cloneSnapshot(this._cache);
        lastOwnShim = undefined;   // synced: the base alone says what this window changes from here
      }
      this._state = 'loaded';
      if (this._unreadable) { this._unreadable = false; _reportUnreadable(); }
      // E5: this store recovered — clear the degraded banner ONLY if no other
      // store is still degraded (the setter no-ops when unchanged).
      if (typeof StorageHealth !== 'undefined') StorageHealth.setStoresDegraded(_anyStoreDegraded());
      this._pendingCache = null;
      this._defaultRef = null;
      // storage-backup-3: a full-replacement store (_discardQueueOnRebase)
      // discards rather than replays when there is real prior data to
      // protect — every queued op predates this store's FIRST successful
      // load, so it was built from synthetic pending/degraded defaults, not
      // from `loadedData`. Replaying it would overwrite the just-recovered
      // record with those defaults (the data-loss this finding is about).
      // A fresh install (hadRealData false) has nothing to protect, so it
      // keeps the ordinary replay-on-top path — the queue there holds the
      // FIRST real write, not a stale echo. Every other store (the flag is
      // unset) is completely unaffected: Vector 1 late-stomp prevention
      // (cached-store.test.js) still replays incremental ops on top of a
      // freshly-loaded record exactly as before.
      if (this._discardQueueOnRebase && hadRealData) {
        this._queue = [];
      } else {
        this._replayQueueOnto();
      }
      // Flush the rebased state (single batched save). Even with nothing queued
      // it is load-bearing (W70 refuter r3): it gives a store never written its
      // IndexedDB record, which a backup needs to carry the blank store, and it
      // goes through _save's write fence, the boot-script copy included.
      this._save();
      // Single batched bump. _replayQueueOnto already cleared _replaying,
      // so a plain _bump() would work, but we go through the manual
      // increment + _notifySubscribers split here for symmetry with the
      // degraded-transition sites and to make the "one bump per rebase"
      // intent explicit at the call site.
      this._version += 1;
      this._crossKeyVersion += 1; // F1+F2: keyed verses re-render after a rebase
      this._notifySubscribers();
    },

    /**
     * Replay every queued op on top of `_cache`. `_save()` and
     * `_bump()` are suppressed during the loop (via `_replaying`); the
     * caller is responsible for the single end-of-replay save + bump.
     */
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
     * TEST-ONLY: reset the full state machine. Tests that assign
     * `_cache = null` need to also clear `_pendingCache`, `_queue`,
     * `_state`, and `_hydratePromise` — otherwise stale overlay data
     * leaks between cases. Use this helper instead of poking fields
     * directly so the reset stays consistent with future state
     * additions. Do NOT call from production code.
     *
     * @param {{ forceLoaded?: boolean }} [opts]
     *   `forceLoaded: true` skips the IDB-mode 'pending' default and
     *   sets state to 'loaded' — used by store tests that exercise
     *   LS-side fallback migration paths synchronously (e.g.
     *   link-store.test's legacy {a,b} → {source,target} cases),
     *   bypassing the async _hydrate roundtrip.
     */
    _resetForTests(opts) {
      this._cache = null;
      this._pendingCache = null;
      this._defaultRef = null;
      this._queue = [];
      this._replaying = false;
      this._applyingPending = false;
      this._hydratePromise = null;
      this._base = null;          // STORE-1: clear the merge ancestor
      if (this._writeRetryTimer != null) { clearTimeout(this._writeRetryTimer); this._writeRetryTimer = null; }  // STORE-4
      this._writeRetryAttempt = 0;
      this._mergeQueued = null;   // W70
      this._lastWriteFailed = false;
      const forceLoaded = opts && opts.forceLoaded === true;
      this._state = (forceLoaded || !useIdb) ? 'loaded' : 'pending';
    },

    /**
     * Schedule a chain of background IDB retries while in 'degraded'
     * state. Each tick attempts `IDBAdapter.get`; on success, promotes
     * to 'loaded' via rebase. On failure, schedules the next tick from
     * `_backgroundRetryDelays`. Idempotent — bails early if already
     * loaded.
     */
    _backgroundRetry() {
      if (!this._backgroundRetryDelays.length) return;
      const self = this;
      let attempt = 0;
      const tick = function () {
        if (self._state === 'loaded') return;
        IDBAdapter.get(idbStoreName, 'v').then(function (loadedData) {
          if (self._state === 'loaded') return;
          // Same legacy-LS seed as initial hydration — every retry
          // attempt checks for pre-W2 LS data so data isn't lost if
          // the first hydration fired before IDB came up.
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
          self._migrateIfNeeded(/** @type {any} */ (loadedData)).then(function (finalData) {
            if (self._state === 'loaded') return;
            self._rebaseAndPromote(/** @type {any} */ (finalData));
          });
        }).catch(function (err) {
          // v04-03: a newer app's database never becomes openable; stop, do not loop.
          if (typeof IDBAdapter.isVersionError === 'function' && IDBAdapter.isVersionError(err)) {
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
     * STORE-4: schedule a bounded re-flush after a failed IDB write. A
     * fire-and-forget `_save()` that rejects used to drop the edit silently
     * unless a LATER mutation happened to re-flush the whole cache; a transient
     * quota/abort blip that then cleared lost that edit. This re-runs `_save()`
     * (which re-flushes the CURRENT cache, not the failed snapshot) on the linear-
     * backoff schedule, deduped to one chain and capped at the schedule length.
     * A successful write clears it (`_clearWriteRetry`). After the cap we give up;
     * StorageHealth (READONLY tier + toast) and whenSaved() at export still report
     * a persistent failure. No-op for LS-only stores.
     */
    _scheduleWriteRetry() {
      if (!useIdb) return;
      if (this._writeRetryTimer != null) return;   // a retry chain is already pending
      const delays = this._backgroundRetryDelays;
      if (!delays.length) return;
      const attempt = this._writeRetryAttempt || 0;
      if (attempt >= delays.length) { _giveWayForRoom(); return; }   // bounded — stop after the schedule (lw-engine-17: caches give way)
      const self = this;
      this._writeRetryTimer = setTimeout(function () {
        self._writeRetryTimer = null;
        self._writeRetryAttempt = attempt + 1;
        self._save();   // re-flush latest cache; its success/failure clears or re-schedules
      }, delays[attempt]);
    },

    /**
     * lw-engine-16: what this store's save would write now - for a backup taken while its saves fail (a full disk).
     * The export reads stores from disk, so it carried everything except the work the banner says is "still on
     * screen" and offers Back up now to keep. A merge store's copy is merged with the disk's (`disk`: another tab's
     * work stays), exactly as its save would; a plain store's is its own. A copy, never the live cache.
     * @param {any} disk the store's value as read from disk (undefined when it has none)
     */
    exportValue(disk, opts) {
      const ours = this._load();
      let out = ours;
      // lw-engine-17: the disk could not be read at all (the browser closed the database): this page's copy, unmerged.
      // Merging with an absent copy would read every record missing there as another tab's delete.
      if (this._crossTabMerge && !(opts && opts.noDisk)) {
        try { out = this._crossTabMerge(this._base, ours, disk === undefined ? null : disk); } catch (_e) { out = ours; }
      }
      return /** @type {any} */ (_cloneSnapshot(out));
    },

    /** STORE-4: a durable write cancels the pending retry + resets the counter. */
    _clearWriteRetry() {
      if (this._writeRetryTimer != null) { clearTimeout(this._writeRetryTimer); this._writeRetryTimer = null; }
      this._writeRetryAttempt = 0;
    },
  };
  // Auto-register IDB-backed stores so HydrationGate / hydrateAllStores
  // can await them. LS-only stores don't participate.
  if (useIdb) _idbStoreRegistry.add(inst);
  return inst;
}

/**
 * Kick off async hydration on every IDB-backed store registered to
 * date. Returns a Promise that resolves when every store has
 * transitioned to either 'loaded' or 'degraded' (i.e., its hydration
 * settled — successful or timed out into background retry).
 *
 * Uses Promise.allSettled so one degraded store doesn't block the
 * others — a store whose IDB is broken stays in degraded mode while
 * the others fully load. HydrationGate awaits this exactly once at
 * mount; the resolved promise unlocks the loading screen.
 *
 * For LS-only stores (opts.idb !== true), this is a no-op — they
 * aren't in the registry.
 *
 * @returns {Promise<void>}
 */
export function hydrateAllStores() {
  const stores = Array.from(_idbStoreRegistry);
  if (stores.length === 0) return Promise.resolve();
  return Promise.allSettled(stores.map(function (s) { return s._hydrate(); })).then(function () { /* drop the settled-result array */ });
}

/**
 * True iff at least one IDB-backed store is still in 'pending' state
 * (hydration in flight or not yet started). Useful as a sync test
 * helper / a synchronous read for components that want to skip the
 * loading screen when nothing's pending (the registry happens to be
 * empty at mount time, e.g. in test environments with no IDB stores).
 *
 * @returns {boolean}
 */
export function hasAnyPendingStores() {
  for (const s of _idbStoreRegistry) {
    if (s._state === 'pending') return true;
  }
  return false;
}

/**
 * Every registered IDB store (utils/data-safety.js snapshots each one's record).
 *
 * @returns {any[]}
 */
export function registeredStores() {
  return Array.from(_idbStoreRegistry);
}

/**
 * The registered IDB stores that have not loaded their real data yet
 * ('pending' or 'degraded'). HydrationGate watches these after it lets App in
 * on a slow start, and remounts App when they load (datasafe 2026-10-05).
 *
 * @returns {any[]}
 */
export function storesNotLoaded() {
  return Array.from(_idbStoreRegistry).filter(function (s) { return s._state !== 'loaded'; });
}

/**
 * data-3: the registered stores whose record could not be read at all (a chunk manifest
 * whose pieces are gone: idb-chunks throws a DataError). Unlike a slow store they will
 * not load by waiting, so export and the snapshot pass go on without them and say so.
 * @returns {Array<any>}
 */
export function storesUnreadable() {
  return Array.from(_idbStoreRegistry).filter(function (s) { return s._state !== 'loaded' && s._unreadable; });
}

/** data-3: a read error that waiting will not fix: the record is broken. @param {any} err */
function _isBrokenRecord(err) {
  return !!err && err.name === 'DataError';
}

/**
 * data-3: this store's record is broken. Said once. A store the hydration timeout already
 * degraded has told its subscribers nothing new since, and HydrationGate stops waiting on a
 * store (so the safety pass runs) only when it hears from it: tell them (refute b2, 11-26).
 * @param {any} self
 */
function _markUnreadable(self) {
  if (self._unreadable) return;
  self._unreadable = true;
  _reportUnreadable();
  if (self._state === 'degraded') { self._version += 1; self._notifySubscribers(); }
}

/** data-3: tell StorageHealth (its banner names them) which stores cannot be read. */
/** lw-data-7: a change was refused because its store cannot be read; StorageHealth tells the reader. @param {string} name */
function _refuseUnreadableWrite(name) {
  if (typeof StorageHealth === 'undefined' || typeof StorageHealth.noteUnreadableWrite !== 'function') return;
  try { StorageHealth.noteUnreadableWrite(name); } catch (_e) { /* the refusal stands without its toast */ }
}

function _reportUnreadable() {
  if (typeof StorageHealth === 'undefined' || typeof StorageHealth.setStoresUnreadable !== 'function') return;
  StorageHealth.setStoresUnreadable(storesUnreadable().map(function (s) { return s._idbStoreName; }));
}

/**
 * E5: true iff any registered IDB store is currently in the degraded tier.
 * Used to clear the "storage is slow" banner only once NO store remains
 * degraded (a single store recovering must not hide a still-broken one).
 *
 * @returns {boolean}
 */
function _anyStoreDegraded() {
  for (const s of _idbStoreRegistry) {
    if (s._state === 'degraded') return true;
  }
  return false;
}

/**
 * TEST-ONLY: clear the module-private IDB-store registry. Used by
 * tests that construct fresh stores per case to avoid cross-test
 * pollution. Do NOT call from production code.
 */
export function _resetStoreRegistry() {
  _idbStoreRegistry.clear();
  _gaveWayForRoom = false;
}

/* ═══════════════════════════════════════════════════════════════════
   W2.4 — One-time legacy localStorage cleanup
   ═══════════════════════════════════════════════════════════════════
   By the time `hydrateAllStores()` resolves, every IDB-backed store
   has self-seeded from its legacy LS key (per the W2.2 legacy-LS-
   fallback path inside `_hydrate`). The original `vot-*` LS payloads
   are now wasted quota — IDB owns the truth.

   `clearLegacyLs()` removes them on first post-W2.4 boot. It is a
   CLEANUP function, not a migration function (W2.3+W2.3b already
   did the data move). Idempotent via a flag in the meta store; safe
   to call on every boot.

   ORDERING: must run AFTER `hydrateAllStores()` resolves. The
   per-store self-seed reads the legacy LS key; clearing LS first
   would null those reads and produce empty IDB stores for pre-W2.4
   users (catastrophic — looks like a wipe).

   SKIP_LIST: keys that stay in LS permanently — they are LIVE storage,
   not pre-W2.4 leftovers, so "legacy cleanup" must never see them:
     'vot-state'             — reduced theme+fontStyle shim for the sync
                               boot-script read at index.html:73. Cannot
                               wait on async IDB.
     'vot-audio-pos'         — the audio player's resume snapshot
                               (utils/audio-player.js PERSIST_KEY): current
                               track, position, queue, forward-only horizon.
                               Written every few seconds while playing.
   Both audio keys post-date W2.4 and are deliberately LS (sync reads on the
   player's hot path). A sweep can still meet them: one deferred past a
   session (a store not loaded at the first boot), or the boot after Clear
   All. Without the skip it would eat the reader's place in a 90-minute
   recording. (A failed meta write no longer means a second sweep: the
   localStorage flag records the sweep once it has swept, 2026-11-04.)
   Every live vot-* key belongs on the list; ls-skip-list.gate.test.js finds
   them in the source and fails on one that is missing.
   (W7.1 retired an earlier exception, 'vot-ann-migrated' — its only reader,
   the pre-W2 annotation bootstrap migration, was deleted, so W2.4 now
   clears the orphaned flag like any other legacy vot-* key.)
   ═══════════════════════════════════════════════════════════════════ */

/** localStorage keys NOT cleared by W2.4. Frozen + exported so tests
 *  + the Settings export path can reference the canonical list. */
export const LS_SKIP_LIST = Object.freeze([
  'vot-state',
  'vot-audio-pos',
  'vot-recent-searches',          // search/recent-searches.js
  'vot-journal-draft',            // JournalEditorScreen
  'vot-note-draft',               // utils/note-draft.js — a note's words typed before a kill (dl4)
  'vot-song-refresh-tried',       // utils/song-keep.js — a kept song's new copy that failed, by catalog size (lw-data-24b)
  'vot-journal-new-entry-stats',  // use-journal-mutations → JournalEditorScreen
  'vot-restore-inflight',         // use-restore-guard
  'vot-last-seen-build',          // utils/update-toast.js — the last build this profile saw
  'vot-whats-new-seen',           // utils/whats-new.js — the newest change this profile was told about
  'vot-diag-ring',                // utils/diagnostic-log.js — storage-health warnings kept across reloads
  'vot-health-skip',              // utils/data-safety.js — an import / Clear All's reload is not a data loss
  'vot-health-progress',          // utils/data-safety.js PROGRESS_RESET_KEY — a progress reset's read marks (W9)
  'vot-last-export',              // utils/backup-flow.js LAST_EXPORT_KEY — Your Data's "Last backup" line
  // 2026-10-11: the cleanup's done-flag lives in IndexedDB, so a WebView that throws the
  // database away runs this cleanup again. These must survive that: the reader's weekly-copy
  // choice, the once-an-hour auto-restore guard (without it a store that keeps coming back
  // empty would restore and reload forever) and the note that says what was restored.
  'vot-weekly-copy-off',          // utils/data-safety.js WEEKLY_OFF_KEY
  'vot-auto-restore',             // utils/data-safety.js AUTO_RESTORE_KEY
  'vot-media-orphans-seen',       // hooks/use-journal-media-sweep.js ORPHANS_SEEN_KEY (data-1)
  'vot-restored-note',            // utils/data-safety.js RESTORED_NOTE_KEY
  'vot-merge-result',             // utils/merge-undo.js MERGE_RESULT_KEY — a merge's result, shown on the boot after
  'vot-merge-undone',             // utils/merge-undo.js MERGE_UNDONE_KEY — "Merge undone", said once
  'vot-ls-cleanup-done',          // LS_CLEANUP_DONE_KEY below
  // AOGCG (2026-10-22): the Answers landing's reading path (the topic finished last) and its
  // recent searches, both kept on this device only (ui/components/AnswersParts.jsx, AnswersHome.jsx).
  'vot-answers-path',
  'vot-answers-recent',
  // Settings hunt (2026-11-04): every live key this list did not name. A sweep that runs late (a
  // fresh profile whose first boot had a store not loaded, the boot after Clear All) met them and
  // deleted them; ls-skip-list.gate.test.js now finds each live key in the source and fails here.
  'vot-notes-tab',                // NotesIndexScreen: the Notes tab the reader last chose
  'vot-answers-fold',             // AnswersTopic: the sections the reader folded
  'vot-plans-offer-hidden',       // HomeScreen: the reading-plan offer dismissed
  'vot-plan-quiet-asked',         // PlanPage: the plans already asked about going quiet
  'vot-install-offer',            // InstallCard: the reader's answer to the install offer
  'vot-ios-pwa-welcomed',         // SafariFlows: the Home Screen app's welcome, shown once
  'vot-safari-7day',              // utils/storage-health.js: the reader's answer to "Before you start saving"
  'vot-tabs-hint-seen',           // TabsNavBtn: the tabs hint, shown once
  'vot-tour-later-at',            // utils/tour-controller.js: "Later" on the tour, and when
  'vot-weekly-copy-fail',         // utils/data-safety.js WEEKLY_FAIL_KEY: the weekly copy's last failure
  'vot-scrollheal-1',             // use-saved-state: the one-time scroll heal ran (again = every saved place cleared)
  'vot-sw-spot',                  // ScriptureWebScreen: where the web was left (the Scripture Web lane's key)
  'vot-auto-downloads',           // utils/auto-download.js (the offline downloads lane's keys)
  'vot-auto-gone',
  'vot-plan-session',             // utils/plan-session.js PLAN_SESSION_KEY: today's paused plan sitting (same-day, not backed up)
  // data-rest-n3 (audit 2026-11-23): the website's analytics opt-out, set by index.html's beacon script
  // (?nostats=1). Swept, a marked browser started counting as a visitor again.
  'vot-no-stats',
]);

/** Meta-store key holding the W2.4 cleanup-complete flag. */
const LS_MIGRATION_FLAG_KEY = 'migrated-v1';
/** The same flag in localStorage (2026-10-11): the meta flag goes with a database the
 *  WebView throws away, and the cleanup it then re-ran deleted live keys (the reader's
 *  weekly-copy choice, hint and tour flags). localStorage survives that wipe. */
const LS_CLEANUP_DONE_KEY = 'vot-ls-cleanup-done';

function _markLsCleanupDone() {
  try { localStorage.setItem(LS_CLEANUP_DONE_KEY, '1'); } catch (_e) { /* the meta flag still guards */ }
}

/**
 * One-time legacy LS cleanup. Idempotent — checks the meta-store
 * flag; if already set, returns immediately. Otherwise iterates
 * `localStorage`, removes every `vot-*` key not in `LS_SKIP_LIST`,
 * then writes the flag.
 *
 * MUST run after `hydrateAllStores()` resolves so the per-store
 * legacy-LS-fallback path has read the LS keys it needs.
 *
 * Best-effort: any individual error (meta read, LS iteration, LS
 * removeItem, meta write) is logged but does not throw. A cleanup
 * that never swept (a deferral, a meta read or LS iteration that
 * failed) runs at the next boot; one that swept is done, and says so
 * in localStorage even when the meta write fails.
 *
 * @returns {Promise<void>}
 */
export async function clearLegacyLs() {
  try { if (localStorage.getItem(LS_CLEANUP_DONE_KEY)) return; } catch (_e) { /* no storage: the meta flag decides */ }
  let alreadyDone;
  try {
    alreadyDone = await IDBAdapter.get('meta', LS_MIGRATION_FLAG_KEY);
  } catch (e) {
    console.warn('clearLegacyLs: meta read failed; deferring to next boot', e);
    return;
  }
  if (alreadyDone) { _markLsCleanupDone(); return; }

  // SAFETY (U19): never wipe legacy LS while any IDB store has not loaded.
  // The per-store legacy-LS fallback reads these vot-* keys DURING hydration to
  // migrate pre-W2.4 data into IDB — clearing them first would destroy it.
  // HydrationGate already awaits hydrateAllStores() before calling us; this
  // turns the "MUST run after hydration" comment into a real guard, so a future
  // reorder fails SAFE (defers to next boot) instead of wiping un-migrated data.
  // W11 (sweep 2026-10-13): 'degraded' counts too. hydrateAllStores() resolves
  // with a store degraded when its first read failed or timed out; that store
  // seeds from its legacy key only when a background retry reads it later, so
  // the old 'pending'-only guard deleted its one copy and it stayed empty.
  const notLoaded = storesNotLoaded();
  if (notLoaded.length > 0) {
    console.warn('clearLegacyLs: ' + notLoaded.length + ' store(s) not loaded yet; deferring cleanup to next boot');
    return;
  }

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
  // Swept: that is done whatever the meta write below does (settings hunt, 2026-11-04). The retry a
  // failed meta write used to leave found only the keys written since, all of them live, and deleted
  // every one this list did not name. Without localStorage the meta flag still decides.
  _markLsCleanupDone();

  try {
    await IDBAdapter.put('meta', LS_MIGRATION_FLAG_KEY, true);
  } catch (e) {
    console.warn('clearLegacyLs: meta write failed; the localStorage flag still records the sweep', e);
  }
}

/**
 * TEST-ONLY: clear the W2.4 cleanup flag so the next clearLegacyLs()
 * call performs the cleanup again. Used by tests to exercise both
 * the first-run and idempotent paths.
 * @returns {Promise<void>}
 */
export function _resetLegacyLsFlag() {
  try { localStorage.removeItem(LS_CLEANUP_DONE_KEY); } catch (_e) { /* test helper — best effort */ }
  return IDBAdapter.delete('meta', LS_MIGRATION_FLAG_KEY).catch(function (_e) { /* test helper — best effort */ });
}

/**
 * Compose a CachedStore base with store-specific methods. Identical at
 * runtime to `Object.assign(base, methods)` — the only purpose is to give
 * TypeScript a `ThisType<B & M>` annotation so `this` inside the methods
 * literal correctly resolves to BOTH the base (with `_load`/`_save`/`_cache`)
 * AND the sibling methods. Without this helper, plain `Object.assign` loses
 * the base type through TS's narrow inference of object-literal methods.
 *
 * All 11 stores import + use this instead of `Object.assign`.
 *
 * @template B, M
 * @param {B} base
 * @param {M & ThisType<B & M>} methods
 * @returns {B & M}
 */
export function extendStore(base, methods) {
  return /** @type {B & M} */ (Object.assign(/** @type {any} */ (base), methods));
}
