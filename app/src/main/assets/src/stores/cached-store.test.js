// @ts-nocheck
/* How a change reaches the disk: the start of a store (loading, slow, broken, newer database), what is written before it has
   loaded, a save the disk refused, Clear All's fence, the move out of localStorage, and that a burst of edits is one write. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { CachedStore, extendStore, hydrateAllStores, hasAnyPendingStores, _resetStoreRegistry, clearLegacyLs, setStoreWriteFence, isStoreWriteFenced, setRemoteWriteFence, storesUnreadable } from './cached-store.js';
import { IDBAdapter } from './idb-adapter.js';
import { StorageHealth } from '../utils/storage-health.js';

vi.mock('../utils/storage-health.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get StorageHealth() { return 'StorageHealth' in globalThis ? /** @type {any} */ (globalThis).StorageHealth : real.StorageHealth; } }; });
vi.mock('../utils/diagnostic-log.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get DiagnosticLog() { return 'DiagnosticLog' in globalThis ? /** @type {any} */ (globalThis).DiagnosticLog : real.DiagnosticLog; } }; });

describe('a store, from the start of the app to its save', () => {
  // The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).

  /** What a store asks of StorageHealth, as spies: no failure told, nothing full. */
  const healthStub = (over = {}) => ({
    onWriteFailure: vi.fn(), onWriteSuccess: vi.fn(), setStoresDegraded: vi.fn(), setVersionTooNew: vi.fn(),
    setStoresUnreadable: vi.fn(), noteStoreOpenRefused: vi.fn(), noteUnreadableWrite: vi.fn(),
    getReport: () => ({ writeFailKind: null }), roomMayHelp: () => false, ...over,
  });

  /* ═══════════════════════════════════════════════════════════════════
     PART 1 — Original reactivity contract (LS-only mode, unchanged).
     ═══════════════════════════════════════════════════════════════════ */

  /* ═══════════════════════════════════════════════════════════════════
     PART 2 — W2.2 IDB-backing + write-queue REBASE.

     Test fixture: `createTestStore(opts)` builds a store with add/remove
     mutation methods that gate on `_shouldDefer`. This mimics what a real
     store's W2.3 migration will look like.
     ═══════════════════════════════════════════════════════════════════ */

  /**
   * Build a test store that behaves like BookmarkStore (array of items
   * keyed by .id) but with IDB-backed semantics. add/remove use the
   * `_shouldDefer` guard pattern that real stores will adopt in W2.3.
   */
  function createTestStore(key, opts) {
    return extendStore(
      CachedStore(key, /** @type {Array<{id: string, label: string}>} */ ([]), opts),
      {
        add(item) {
          if (this._shouldDefer('add', item)) return;
          this._load().push(item);
          this._save();
          this._bump();
        },
        remove(id) {
          if (this._shouldDefer('remove', id)) return;
          this._cache = this._load().filter(function (it) { return it.id !== id; });
          this._save();
          this._bump();
        },
        all() {
          return this._load();
        },
      }
    );
  }

  describe('CachedStore W2.2 — happy-path hydration (pending → loaded fast)', () => {
    beforeEach(() => {
      localStorage.clear?.();
      _resetStoreRegistry();
      vi.restoreAllMocks();
    });
    afterEach(() => { vi.restoreAllMocks(); });

    it('hydration <100ms transitions to loaded with IDB data', async () => {
      vi.spyOn(IDBAdapter, 'get').mockResolvedValue([
        { id: 'b1', label: 'Book 1' },
        { id: 'b2', label: 'Book 2' },
      ]);
      vi.spyOn(IDBAdapter, 'put').mockResolvedValue(undefined);
      const store = createTestStore('vot-test-w22-fast', { idb: true });
      await store._hydrate();
      expect(store.getState()).toBe('loaded');
      expect(store.isReady()).toBe(true);
      expect(store.all()).toEqual([
        { id: 'b1', label: 'Book 1' },
        { id: 'b2', label: 'Book 2' },
      ]);
    });

    it('post-load mutations write through to IDB', async () => {
      vi.spyOn(IDBAdapter, 'get').mockResolvedValue([]);
      const putSpy = vi.spyOn(IDBAdapter, 'put').mockResolvedValue(undefined);
      const store = createTestStore('vot-test-w22-write', { idb: true });
      await store._hydrate();
      putSpy.mockClear();
      store.add({ id: 'b1', label: 'fresh' });
      expect(store.all()).toEqual([{ id: 'b1', label: 'fresh' }]);
      expect(putSpy).toHaveBeenCalledWith('vot-test-w22-write', 'v', [{ id: 'b1', label: 'fresh' }]);
    });
  });

  describe('CachedStore W2.2 — writes during pending (Vector 1: late stomp prevention)', () => {
    beforeEach(() => { localStorage.clear?.(); _resetStoreRegistry(); vi.restoreAllMocks(); });
    afterEach(() => { vi.restoreAllMocks(); });

    it('_load() during pending returns the _pendingCache overlay (UI sees user writes)', () => {
      vi.spyOn(IDBAdapter, 'get').mockReturnValue(new Promise(() => {}));
      vi.spyOn(IDBAdapter, 'put').mockResolvedValue(undefined);
      const store = createTestStore('vot-test-w22-vec1-load', { idb: true });
      store._hydrate();
      store.add({ id: 'A', label: 'visible-during-pending' });
      expect(store.all()).toEqual([{ id: 'A', label: 'visible-during-pending' }]);
    });

    it('IDB.put is NOT called for pending writes (no premature persistence)', () => {
      vi.spyOn(IDBAdapter, 'get').mockReturnValue(new Promise(() => {}));
      const putSpy = vi.spyOn(IDBAdapter, 'put').mockResolvedValue(undefined);
      const store = createTestStore('vot-test-w22-vec1-noput', { idb: true });
      store._hydrate();
      store.add({ id: 'A', label: 'x' });
      expect(putSpy).not.toHaveBeenCalled();
    });

    it('REBASE on hydration: previous-session IDB data + current-session writes BOTH survive', async () => {
      // Pre-populate IDB with previous-session data {B, C, D}.
      // Simulate slow IDB: get() resolves after writes have happened.
      /** @type {(v: any) => void} */
      let resolveGet = () => {};
      const slowGet = new Promise((r) => { resolveGet = r; });
      vi.spyOn(IDBAdapter, 'get').mockReturnValue(slowGet);
      const putSpy = vi.spyOn(IDBAdapter, 'put').mockResolvedValue(undefined);

      const store = createTestStore('vot-test-w22-rebase', { idb: true });
      const hydratePromise = store._hydrate();

      // During pending, user writes {A}.
      store.add({ id: 'A', label: 'current-session-A' });
      expect(store.all()).toEqual([{ id: 'A', label: 'current-session-A' }]);

      // IDB finally resolves with {B, C, D}.
      resolveGet([
        { id: 'B', label: 'prev-B' },
        { id: 'C', label: 'prev-C' },
        { id: 'D', label: 'prev-D' },
      ]);
      await hydratePromise;

      // After rebase, cache contains {B, C, D} (IDB base) PLUS replayed
      // queue ops applied on top → {B, C, D, A}.
      const final = store.all();
      const ids = final.map((x) => x.id).sort();
      expect(ids).toEqual(['A', 'B', 'C', 'D']);
      expect(final.find((x) => x.id === 'A').label).toBe('current-session-A');

      // The rebased state was flushed to IDB ONCE (batched, single save).
      // Filter to the post-rebase calls only.
      expect(putSpy).toHaveBeenCalledTimes(1);
      expect(putSpy.mock.calls[0][0]).toBe('vot-test-w22-rebase');
      expect(putSpy.mock.calls[0][1]).toBe('v');
      const persistedIds = putSpy.mock.calls[0][2].map((x) => x.id).sort();
      expect(persistedIds).toEqual(['A', 'B', 'C', 'D']);

      expect(store.getState()).toBe('loaded');
      expect(store._pendingCache).toBeNull(); // dropped on rebase
      expect(store._queue).toEqual([]);
    });
  });

  describe('CachedStore W2.2 — hydration timeout → degraded → recovery (Vector 2 prevention)', () => {
    beforeEach(() => {
      localStorage.clear?.();
      _resetStoreRegistry();
      vi.restoreAllMocks();
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
      delete window.DiagnosticLog;
    });

    it('background retry promotes degraded → loaded with rebased queue', async () => {
      // First two IDB.get calls hang (initial + first background retry).
      // Third (second background retry) succeeds with previous-session data.
      let getCallCount = 0;
      /** @type {(v: any) => void} */
      let resolveSecondRetry = () => {};
      const getSpy = vi.spyOn(IDBAdapter, 'get').mockImplementation(function () {
        getCallCount += 1;
        if (getCallCount === 1) return new Promise(() => {}); // initial: hangs forever
        if (getCallCount === 2) return Promise.reject(new Error('still down'));
        // Third call (and beyond) resolves with {B, C}.
        return new Promise(function (r) {
          resolveSecondRetry = r;
        });
      });
      const putSpy = vi.spyOn(IDBAdapter, 'put').mockResolvedValue(undefined);

      const store = createTestStore('vot-test-w22-recovery', { idb: true });
      const hydratePromise = store._hydrate();

      // 3s hydration timeout → degraded.
      vi.advanceTimersByTime(3000);
      await hydratePromise;
      expect(store.getState()).toBe('degraded');

      // User writes during degraded.
      store.add({ id: 'A', label: 'session-A' });

      // First background retry (5s after degraded) — rejects.
      await vi.advanceTimersByTimeAsync(5000);
      expect(store.getState()).toBe('degraded');

      // Second background retry (10s after the first reject).
      await vi.advanceTimersByTimeAsync(10000);
      // Third get call is queued — resolve it with previous-session data.
      resolveSecondRetry([{ id: 'B', label: 'prev-B' }, { id: 'C', label: 'prev-C' }]);
      // Flush microtasks.
      await vi.advanceTimersByTimeAsync(0);

      // Now rebased: {B, C} from IDB + {A} from queue.
      expect(store.getState()).toBe('loaded');
      const ids = store.all().map((x) => x.id).sort();
      expect(ids).toEqual(['A', 'B', 'C']);
      expect(store._pendingCache).toBeNull();
      expect(store._queue).toEqual([]);

      // One batched put on rebase.
      expect(putSpy).toHaveBeenCalledTimes(1);
      getSpy.mockRestore();
    });

    it('IDB rejection on initial hydration → degraded + background retry', async () => {
      let getCallCount = 0;
      vi.spyOn(IDBAdapter, 'get').mockImplementation(function () {
        getCallCount += 1;
        if (getCallCount === 1) return Promise.reject(new Error('IDB unavailable'));
        return Promise.resolve([{ id: 'recovered', label: 'X' }]);
      });
      vi.spyOn(IDBAdapter, 'put').mockResolvedValue(undefined);
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const store = createTestStore('vot-test-w22-rej', { idb: true });
      const hydratePromise = store._hydrate();
      await hydratePromise;

      expect(store.getState()).toBe('degraded');
      expect(consoleSpy).toHaveBeenCalled();

      // Background retry kicks in at 5s.
      await vi.advanceTimersByTimeAsync(5000);

      expect(store.getState()).toBe('loaded');
      expect(store.all()).toEqual([{ id: 'recovered', label: 'X' }]);

      consoleSpy.mockRestore();
    });
  });

  describe('CachedStore STORE-4 — bounded write-retry on a transient failure', () => {
    beforeEach(() => {
      localStorage.clear?.();
      _resetStoreRegistry();
      vi.restoreAllMocks();
      vi.useFakeTimers();
      vi.spyOn(console, 'error').mockImplementation(() => {});
      window.StorageHealth = healthStub();   // swallow the health hook
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
      delete window.StorageHealth;
    });

    it('a failed write schedules a retry that re-flushes + clears on recovery', async () => {
      const putSpy = vi.spyOn(IDBAdapter, 'put')
        .mockRejectedValueOnce(new Error('quota'))  // the first write fails
        .mockResolvedValue(undefined);              // the retry succeeds
      const store = createTestStore('vot-test-store4', { idb: true });
      store._resetForTests({ forceLoaded: true });
      store.add({ id: 'a', label: 'A' });           // _save → put rejects
      await Promise.resolve(); await Promise.resolve();   // flush the rejection → onErr → schedule
      expect(putSpy).toHaveBeenCalledTimes(1);
      expect(store._writeRetryTimer).not.toBeNull();       // retry pending
      await vi.advanceTimersByTimeAsync(5000);             // first backoff slot → retry fires + succeeds
      expect(putSpy).toHaveBeenCalledTimes(2);
      expect(store._writeRetryTimer).toBeNull();           // cleared on success
      expect(store._writeRetryAttempt).toBe(0);
      // The landed retry must also lift StorageHealth's READONLY override that
      // the failure set — nothing else ever reports a write success to it.
      expect(window.StorageHealth.onWriteSuccess).toHaveBeenCalledTimes(1);
    });

    /* lw-engine-16: after the retries ran out, the change lived only in memory until that same store changed again,
       even once the reader had freed space (Make room, or deleting photos in the phone's own settings): the banner went
       on saying it would not be kept, and closing the app lost it. Another store's landed save proves there is room,
       and so does the reader coming back to the app: each saves again what failed. */
    it("lw-engine-16: once the retries ran out, another store's landed save writes the stuck change", async () => {
      let full = true;
      const putSpy = vi.spyOn(IDBAdapter, 'put').mockImplementation(async () => { if (full) throw new Error('quota'); });
      const notes = createTestStore('vot-test-e16-notes', { idb: true });
      const place = createTestStore('vot-test-e16-place', { idb: true });
      notes._resetForTests({ forceLoaded: true });
      place._resetForTests({ forceLoaded: true });
      notes.add({ id: 'n1', label: 'words' });
      await vi.advanceTimersByTimeAsync(120000);           // every retry spent
      expect(notes._lastWriteFailed).toBe(true);
      full = false;                                        // the reader made room
      place.add({ id: 'p1', label: 'a page turn' });       // lands
      await vi.advanceTimersByTimeAsync(0);
      expect(putSpy.mock.calls.filter((c) => c[0] === 'vot-test-e16-notes').length).toBe(6);
      expect(notes._lastWriteFailed).toBe(false);
      expect(window.StorageHealth.onWriteSuccess).toHaveBeenCalledWith('vot-test-e16-notes');
    });

    /* lw-engine-17: the search index (~21 MB, Cache API) is rebuilt from the app's own corpus with no network in ~10 s;
       a reader's words are not. When a save the full disk refused has spent its retries, the index gives way once and
       the save is tried again. Only for a full disk: a closed database or another cause gains nothing from room. */
    const fakeCaches = (onDrop = () => {}) => {
      const entries = new Map([['/__vot/search-index', 'x'.repeat(10)]]);
      const cache = {
        match: async (u) => (entries.has(u) ? new Response(entries.get(u), { headers: { 'x-vot-held-at': entries.get(u + '#at') || '' } }) : undefined),
        put: async (u, res) => { entries.set(u, await res.text()); entries.set(u + '#at', res.headers.get('x-vot-held-at') || ''); },
        delete: async (u) => { onDrop(); return entries.delete(u); },
      };
      globalThis.caches = /** @type {any} */ ({ open: async () => cache, delete: async () => true });
      return entries;
    };
    afterEach(() => { delete globalThis.caches; });

    it('lw-engine-17: a save the full disk refused, retries spent: the search index gives way and the save lands', async () => {
      let full = true;
      const entries = fakeCaches(() => { full = false; });   // what the dropped index frees
      const putSpy = vi.spyOn(IDBAdapter, 'put').mockImplementation(async () => { if (full) throw new Error('quota'); });
      window.StorageHealth = healthStub({ getReport: () => ({ writeFailKind: 'full' }) });
      const notes = createTestStore('vot-test-e17-notes', { idb: true });
      notes._resetForTests({ forceLoaded: true });
      notes.add({ id: 'n1', label: 'a note on a full phone' });
      await vi.advanceTimersByTimeAsync(104000);           // three retries refused (5 s, 10 s, 30 s); the 60 s one not yet due
      expect(entries.has('/__vot/search-index')).toBe(true);
      await vi.advanceTimersByTimeAsync(2000);             // the last retry is refused too: the index gives way
      expect(entries.has('/__vot/search-index')).toBe(false);
      expect(putSpy.mock.calls.length).toBe(6);            // the save, four retries, and one more after the index went
      expect(window.StorageHealth.onWriteSuccess).toHaveBeenCalledWith('vot-test-e17-notes');
    });

    it('lw-engine-16: the reader coming back to the app saves again what failed', async () => {
      let full = true;
      vi.spyOn(IDBAdapter, 'put').mockImplementation(async () => { if (full) throw new Error('quota'); });
      const notes = createTestStore('vot-test-e16-back', { idb: true });
      notes._resetForTests({ forceLoaded: true });
      notes.add({ id: 'n1', label: 'words' });
      await vi.advanceTimersByTimeAsync(120000);
      expect(notes._lastWriteFailed).toBe(true);
      full = false;                                        // space freed outside the app
      document.dispatchEvent(new Event('visibilitychange'));   // jsdom: visibilityState is 'visible'
      await vi.advanceTimersByTimeAsync(0);
      expect(notes._lastWriteFailed).toBe(false);
    });
  });

  /* W11 (sweep 2026-10-13): StorageHealth kept one write-failed flag, so any store's landed save
     lifted the "won't be kept" banner while another store's failed write was still only in
     memory. Each save now names its store; only that store's own landed save clears its failure. */
  /* lw-engine-16: what a backup takes from a store whose save failed - what that save would have written. */
  describe('CachedStore exportValue — the copy on screen, for a backup taken while saves fail (lw-engine-16)', () => {
    beforeEach(() => { localStorage.clear?.(); _resetStoreRegistry(); });

    it("a merge store: its copy merged with the disk's (another tab's work stays in the backup)", () => {
      const store = extendStore(
        CachedStore('vot-test-e16-merge', /** @type {Record<string, number>} */ ({}), { idb: true, crossTabMerge: (base, ours, theirs) => ({ ...(theirs || {}), ...ours }) }),
        {}
      );
      store._resetForTests({ forceLoaded: true });
      store._load().mine = 1;
      expect(store.exportValue({ sibling: 2 })).toEqual({ sibling: 2, mine: 1 });
    });
  });

  describe('CachedStore W11 — a store\'s save reports under its own name', () => {
    /** @type {any} */
    let health;
    const storageApi = {
      estimate: async () => ({ quota: 2_000_000_000, usage: 100_000_000 }),
      persisted: async () => true,
      persist: async () => true,
    };
    beforeEach(async () => {
      localStorage.clear?.();
      _resetStoreRegistry();
      vi.restoreAllMocks();
      vi.useFakeTimers();
      vi.spyOn(console, 'error').mockImplementation(() => {});
      window.DiagnosticLog = { warn: vi.fn() };
      health = /** @type {any} */ (await vi.importActual('../utils/storage-health.js')).StorageHealth;
      health._resetForTests({ platform: health.PLATFORM.CHROME, storageApi });
      await health.assess();
      window.StorageHealth = health;
    });
    afterEach(() => {
      setRemoteWriteFence(false);
      health._resetForTests();
      vi.useRealTimers();
      vi.restoreAllMocks();
      delete window.StorageHealth;
      delete window.DiagnosticLog;
    });

    it('another store\'s landed save leaves the failed one on the report until its own retry lands', async () => {
      let failNotes = true;
      vi.spyOn(IDBAdapter, 'put').mockImplementation(async (name) => {
        if (name === 'vot-test-w11-notes' && failNotes) throw new Error('quota');
      });
      const notes = createTestStore('vot-test-w11-notes', { idb: true });
      const history = createTestStore('vot-test-w11-history', { idb: true });
      notes._resetForTests({ forceLoaded: true });
      history._resetForTests({ forceLoaded: true });
      notes.add({ id: 'n1', label: 'a note only in memory' });
      await vi.advanceTimersByTimeAsync(0);
      history.add({ id: 'h1', label: 'a visit that lands' });
      await vi.advanceTimersByTimeAsync(0);
      await health.assess();
      expect(health.getReport().writeFailedThisSession).toBe(true);
      failNotes = false;
      await vi.advanceTimersByTimeAsync(5000);            // STORE-4: the notes retry re-flushes and lands
      await health.assess();
      expect(health.getReport().writeFailedThisSession).toBe(false);
    });
  });

  /* v04-02 (improvement sweep 2026-09-22): Clear All deletes the databases and
     reloads 600 ms later. Any store write in between reopened 'votreader',
     recreated every store and put back whatever was still in memory, so a wiped
     device came back with its data. The fence makes every _save a no-op until
     the reload; the path that does not reload lowers it. */
  describe('CachedStore v04-02 — the Clear-All write fence', () => {
    beforeEach(() => {
      localStorage.clear?.();
      _resetStoreRegistry();
      vi.restoreAllMocks();
      vi.useFakeTimers();
      vi.spyOn(console, 'error').mockImplementation(() => {});
      window.StorageHealth = healthStub();
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
      delete window.StorageHealth;
      if (typeof setRemoteWriteFence === 'function') setRemoteWriteFence(false);
      setStoreWriteFence(false);   // last: nothing after it may be skipped if it throws
    });

    it('while the fence is up a store writes nothing to IDB, and the edit is still in memory', async () => {
      const putSpy = vi.spyOn(IDBAdapter, 'put').mockResolvedValue(undefined);
      const store = createTestStore('vot-test-fence', { idb: true });
      store._resetForTests({ forceLoaded: true });
      setStoreWriteFence(true);
      expect(isStoreWriteFenced()).toBe(true);
      store.add({ id: 'a', label: 'A' });
      await vi.advanceTimersByTimeAsync(120000);            // no write, so no retry chain either
      expect(putSpy).not.toHaveBeenCalled();
      expect(store.all().map((i) => i.id)).toEqual(['a']);  // the session keeps working until the reload
    });

    it('lowered (the wipe failed, no reload), an edit made while it was up is saved at once - no second edit needed', async () => {
      // The rs23 refutation's HIGH finding: lowering only flipped the flag, so an edit made
      // in the fenced window lived in memory alone and was lost at the next launch.
      const putSpy = vi.spyOn(IDBAdapter, 'put').mockResolvedValue(undefined);
      const store = createTestStore('vot-test-fence-lift', { idb: true });
      store._resetForTests({ forceLoaded: true });
      setStoreWriteFence(true);
      store.add({ id: 'a', label: 'A' });
      expect(putSpy).not.toHaveBeenCalled();
      setStoreWriteFence(false);
      await Promise.resolve();
      expect(putSpy).toHaveBeenCalledTimes(1);
      expect(putSpy.mock.calls[0][2].map((i) => i.id)).toEqual(['a']);
    });

    /* W8 (sweep 2026-10-13): another tab's Clear All or Import holds this page's saves through a
       second fence (utils/other-tabs.js). This page's own Clear All and Restore raise and lower
       theirs without ever lowering the other tab's hold, and the other way round. */
    it('W8: the remote fence holds saves on its own; this page\'s fence coming down does not lift it', async () => {
      const putSpy = vi.spyOn(IDBAdapter, 'put').mockResolvedValue(undefined);
      const store = createTestStore('vot-test-remote-fence', { idb: true });
      store._resetForTests({ forceLoaded: true });
      setRemoteWriteFence(true);
      expect(isStoreWriteFenced()).toBe(true);
      store.add({ id: 'a', label: 'A' });
      setStoreWriteFence(true);                              // this page's own Clear All...
      setStoreWriteFence(false);                             // ...that failed
      await Promise.resolve();
      expect(putSpy, 'the other tab still holds it').not.toHaveBeenCalled();
      expect(isStoreWriteFenced()).toBe(true);
      setRemoteWriteFence(false);                            // the other tab's import was cancelled
      await Promise.resolve();
      expect(putSpy).toHaveBeenCalledTimes(1);
      expect(putSpy.mock.calls[0][2].map((i) => i.id)).toEqual(['a']);
    });
  });

  /* v04-03 (improvement sweep 2026-09-22): an older build meeting a database a newer build
     upgraded gets a VersionError at open. Every store degraded and retried every 60 s forever,
     and the banner promised changes "will be saved automatically once it catches up" - they
     never could be. Now the VersionError is terminal: degraded once, StorageHealth told, no retry. */
  describe('CachedStore v04-03 - a database saved by a newer VOTReader is terminal, not a retry loop', () => {
    const versionError = () => Object.assign(new Error('The requested version is less than the existing version.'), { name: 'VersionError' });
    beforeEach(() => {
      localStorage.clear?.();
      _resetStoreRegistry();
      vi.restoreAllMocks();
      vi.useFakeTimers();
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      window.StorageHealth = healthStub();
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
      delete window.StorageHealth;
    });

    it('a VersionError at hydration degrades once, tells StorageHealth, and never retries', async () => {
      const getSpy = vi.spyOn(IDBAdapter, 'get').mockRejectedValue(versionError());
      const store = createTestStore('vot-test-newer-db', { idb: true });
      await store._hydrate();
      expect(store.getState()).toBe('degraded');
      expect(window.StorageHealth.setVersionTooNew).toHaveBeenCalledWith(true);
      await vi.advanceTimersByTimeAsync(600000);   // ten minutes of the old retry schedule
      expect(getSpy).toHaveBeenCalledTimes(1);
    });

    /* W8 (sweep 2026-10-13): the SAVE paths had no VersionError branch. A tab left open on an old
       build after a newer one upgraded the database met a VersionError on every edit; each was a
       failed write (banner: "storage is full", offer: Export) and was retried four times. */
    it('W8: a save that meets a VersionError says "newer version", is no write failure, and is not retried', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const putSpy = vi.spyOn(IDBAdapter, 'put').mockRejectedValue(versionError());
      const store = createTestStore('vot-test-newer-save', { idb: true });
      store._resetForTests({ forceLoaded: true });
      store.add({ id: 'a', label: 'A' });
      await vi.advanceTimersByTimeAsync(120000);             // the whole STORE-4 retry schedule
      expect(window.StorageHealth.setVersionTooNew).toHaveBeenCalledWith(true);
      expect(window.StorageHealth.onWriteFailure).not.toHaveBeenCalled();
      expect(putSpy).toHaveBeenCalledTimes(1);
    });

    it('CONTROL: any other hydration failure keeps retrying (the slow-storage path is unchanged)', async () => {
      const getSpy = vi.spyOn(IDBAdapter, 'get').mockRejectedValue(new Error('transient'));
      const store = createTestStore('vot-test-slow-db', { idb: true });
      await store._hydrate();
      await vi.advanceTimersByTimeAsync(600000);
      expect(getSpy.mock.calls.length).toBeGreaterThan(3);
      expect(window.StorageHealth.setVersionTooNew).not.toHaveBeenCalled();
    });
  });

  describe('CachedStore W2.2 — remove/delete during pending (reassignment safety)', () => {
    beforeEach(() => { localStorage.clear?.(); _resetStoreRegistry(); vi.restoreAllMocks(); });
    afterEach(() => { vi.restoreAllMocks(); });

    it('remove during pending then rebase on hydration: final state is correct', async () => {
      /** @type {(v: any) => void} */
      let resolveGet = () => {};
      vi.spyOn(IDBAdapter, 'get').mockReturnValue(new Promise((r) => { resolveGet = r; }));
      vi.spyOn(IDBAdapter, 'put').mockResolvedValue(undefined);

      const store = createTestStore('vot-test-w22-remove-rebase', { idb: true });
      const hydratePromise = store._hydrate();

      store.add({ id: 'session-A' });
      store.add({ id: 'session-B' });
      store.remove('session-A');

      resolveGet([{ id: 'prev-X' }, { id: 'prev-Y' }]);
      await hydratePromise;

      // Final cache: previous-session {X, Y} + add B + remove A
      // (A was never in IDB, but remove() still runs in replay and
      //  is a no-op on the missing key). Result: {X, Y, B}.
      const ids = store.all().map((x) => x.id).sort();
      expect(ids).toEqual(['prev-X', 'prev-Y', 'session-B']);
    });
  });

  describe('CachedStore W2.3 Tier 1 — registry + hydrateAllStores', () => {
    beforeEach(() => { localStorage.clear?.(); _resetStoreRegistry(); vi.restoreAllMocks(); });
    afterEach(() => { vi.restoreAllMocks(); });

    it('hydrateAllStores resolves even if one store fails (Promise.allSettled)', async () => {
      let getCount = 0;
      vi.spyOn(IDBAdapter, 'get').mockImplementation(function (storeName) {
        getCount += 1;
        if (storeName === 'vot-test-w23-fail-bad') return Promise.reject(new Error('corrupted'));
        return Promise.resolve([]);
      });
      vi.spyOn(IDBAdapter, 'put').mockResolvedValue(undefined);
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const ok = createTestStore('vot-test-w23-fail-ok', { idb: true });
      const bad = createTestStore('vot-test-w23-fail-bad', { idb: true });

      // Must not throw despite one store failing.
      await expect(hydrateAllStores()).resolves.toBeUndefined();
      expect(ok.getState()).toBe('loaded');
      expect(bad.getState()).toBe('degraded');
      expect(getCount).toBe(2);
      consoleSpy.mockRestore();
    });
  });

  describe('CachedStore — _defaultRef stability during pending/degraded', () => {
    beforeEach(() => { localStorage.clear?.(); _resetStoreRegistry(); vi.restoreAllMocks(); });
    afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

    it('_load returns the SAME reference on consecutive calls during degraded (regression for infinite-loop bug)', async () => {
      vi.useFakeTimers();
      vi.spyOn(IDBAdapter, 'get').mockReturnValue(new Promise(() => {}));
      const store = createTestStore('vot-test-defaultref-degraded', { idb: true });
      const p = store._hydrate();
      vi.advanceTimersByTime(3000);
      await p;
      expect(store.getState()).toBe('degraded');
      // Critical invariant: getSnapshot returns stable reference in degraded.
      const r1 = store._load();
      const r2 = store._load();
      const r3 = store._load();
      expect(r1).toBe(r2);
      expect(r2).toBe(r3);
    });
  });

  describe('CachedStore W2.4 — clearLegacyLs (one-time LS cleanup)', () => {
    beforeEach(() => {
      localStorage.clear?.();
      _resetStoreRegistry();
      vi.restoreAllMocks();
    });
    afterEach(() => { vi.restoreAllMocks(); });

    it('LIVE audio LS keys survive the cleanup (resume position + recently-played state)', async () => {
      // These two are not pre-W2.4 leftovers — they are the audio player's live
      // storage, written every few seconds while a recording plays. clearLegacyLs
      // is one-shot via the meta flag, but the flag is only set AFTER a successful
      // meta write; a quota failure leaves it unset and the NEXT boot retries,
      // by which time playback has already written 'vot-audio-pos'. Skipping them
      // is what keeps that retry from eating the reader's place in a 90-minute track.
      const resume = JSON.stringify({ trackId: 'brm-kjv:jeremiah', t: 4211.5, mode: 'collection' });
      localStorage.setItem('vot-audio-pos', resume);
      localStorage.setItem('vot-audio-stale-example', 'legacy');  // control: a vot-* key NOT skipped

      /** @type {Record<string, any>} */
      const idbMeta = {};
      vi.spyOn(IDBAdapter, 'get').mockImplementation(async (_s, k) => idbMeta[String(k)]);
      vi.spyOn(IDBAdapter, 'put').mockImplementation(async (_s, k, v) => { idbMeta[String(k)] = v; });

      await clearLegacyLs();

      expect(localStorage.getItem('vot-audio-pos')).toBe(resume);
      expect(localStorage.getItem('vot-audio-stale-example')).toBeNull();  // control cleared
    });

    it('first run: clears vot-* LS keys except skip-list AND sets the flag', async () => {
      // Seed legacy LS state
      localStorage.setItem('vot-bookmarks', '[]');
      localStorage.setItem('vot-history', '[]');
      localStorage.setItem('vot-home-order', '[]');
      localStorage.setItem('vot-state', '{"theme":"dark"}');           // skip
      localStorage.setItem('vot-ann-migrated', '1');                    // W7.1: no longer skipped → cleared
      localStorage.setItem('other-non-vot-key', 'untouched');           // not vot-* prefix

      // Mock IDB so the flag round-trip works
      /** @type {Record<string, any>} */
      const idbMeta = {};
      vi.spyOn(IDBAdapter, 'get').mockImplementation(async function (_store, key) {
        return idbMeta[String(key)];
      });
      vi.spyOn(IDBAdapter, 'put').mockImplementation(async function (_store, key, value) {
        idbMeta[String(key)] = value;
      });

      await clearLegacyLs();

      // Cleared (incl. vot-ann-migrated — W7.1 removed it from the skip list):
      expect(localStorage.getItem('vot-bookmarks')).toBeNull();
      expect(localStorage.getItem('vot-history')).toBeNull();
      expect(localStorage.getItem('vot-home-order')).toBeNull();
      expect(localStorage.getItem('vot-ann-migrated')).toBeNull();
      // Preserved:
      expect(localStorage.getItem('vot-state')).toBe('{"theme":"dark"}');
      expect(localStorage.getItem('other-non-vot-key')).toBe('untouched');
      // Flag set:
      expect(idbMeta['migrated-v1']).toBe(true);
    });

    it('U19: defers (does NOT wipe) while any IDB store is still pending', async () => {
      // A 'pending' store hasn't run its legacy-LS fallback yet, so wiping the
      // vot-* keys now would destroy pre-W2.4 data. createTestStore(idb) registers
      // in 'pending' until hydrated; leave it un-hydrated to exercise the guard.
      createTestStore('vot-test-pending-guard', { idb: true });
      expect(hasAnyPendingStores()).toBe(true);

      localStorage.setItem('vot-bookmarks', '[{"id":"keep"}]');
      /** @type {Record<string, any>} */
      const idbMeta = {};
      vi.spyOn(IDBAdapter, 'get').mockImplementation(async function (_s, k) { return idbMeta[String(k)]; });
      const putSpy = vi.spyOn(IDBAdapter, 'put').mockImplementation(async function (_s, k, v) { idbMeta[String(k)] = v; });

      await clearLegacyLs();

      // Deferred: LS untouched + the done-flag NOT set (next boot retries).
      expect(localStorage.getItem('vot-bookmarks')).toBe('[{"id":"keep"}]');
      expect(idbMeta['migrated-v1']).toBeUndefined();
      expect(putSpy).not.toHaveBeenCalled();
    });

    // W11 (sweep 2026-10-13): the guard counted only 'pending' stores. A store whose first
    // IndexedDB read failed or timed out is 'degraded' and has NOT seeded from its legacy key yet
    // (its background retry does that later), so the cleanup deleted that store's only copy and
    // it came back empty for good. Any store not loaded now defers the cleanup to the next boot.
    it('W11: defers while a store is degraded, so its background retry can still seed from the legacy key', async () => {
      vi.useFakeTimers();
      try {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        localStorage.setItem('vot-test-w11-legacy', JSON.stringify([{ id: 'pre-W2', label: 'old history' }]));
        /** @type {Record<string, any>} */
        const idb = {};
        let firstRead = true;
        vi.spyOn(IDBAdapter, 'get').mockImplementation(async (s, k) => {
          if (s === 'vot-test-w11-legacy' && firstRead) { firstRead = false; throw new Error('IDB not ready'); }
          return idb[s + '/' + String(k)];
        });
        vi.spyOn(IDBAdapter, 'put').mockImplementation(async (s, k, v) => { idb[s + '/' + String(k)] = v; });

        const store = createTestStore('vot-test-w11-legacy', { idb: true });
        await hydrateAllStores();
        expect(store.getState()).toBe('degraded');
        expect(hasAnyPendingStores()).toBe(false);

        await clearLegacyLs();                              // HydrationGate runs it right after hydration
        expect(localStorage.getItem('vot-test-w11-legacy')).not.toBeNull();
        expect(idb['meta/migrated-v1']).toBeUndefined();    // not done: the next boot tries again

        await vi.advanceTimersByTimeAsync(5000);            // the background retry finds the store empty
        expect(store.getState()).toBe('loaded');
        expect(store.all().map((x) => x.id)).toEqual(['pre-W2']);
      } finally {
        vi.useRealTimers();
      }
    });

    // 2026-10-11: the meta flag lived only in IndexedDB, so a database the WebView threw
    // away re-ran the cleanup and it deleted live keys (the reader's weekly-copy choice,
    // hint and tour flags). The flag now also lives in localStorage, which survives that.
    it('a database the browser threw away does not re-run it (the done-flag also lives in localStorage)', async () => {
      /** @type {Record<string, any>} */
      const idbMeta = { 'migrated-v1': true };
      vi.spyOn(IDBAdapter, 'get').mockImplementation(async (_s, k) => idbMeta[String(k)]);
      vi.spyOn(IDBAdapter, 'put').mockImplementation(async (_s, k, v) => { idbMeta[String(k)] = v; });
      await clearLegacyLs();                             // an install that ran it long ago
      expect(localStorage.getItem('vot-ls-cleanup-done')).toBe('1');
      delete idbMeta['migrated-v1'];                     // the wipe
      localStorage.setItem('vot-weekly-copy-off', '1');
      await clearLegacyLs();
      expect(localStorage.getItem('vot-weekly-copy-off')).toBe('1');
    });
  });

  describe('CachedStore W2.3 — legacy LS fallback on first hydration', () => {
    beforeEach(() => { localStorage.clear?.(); _resetStoreRegistry(); vi.restoreAllMocks(); });
    afterEach(() => { vi.restoreAllMocks(); });

    it('seeds IDB from legacy LS key when IDB returns undefined', async () => {
      // Pre-W2 LS data — what a user upgrading from a pre-W2 deploy has.
      localStorage.setItem('vot-test-w23-legacy', JSON.stringify([
        { id: 'legacy-A', label: 'pre-W2 data' },
        { id: 'legacy-B', label: 'also pre-W2' },
      ]));
      vi.spyOn(IDBAdapter, 'get').mockResolvedValue(undefined); // IDB empty
      const putSpy = vi.spyOn(IDBAdapter, 'put').mockResolvedValue(undefined);

      const store = createTestStore('vot-test-w23-legacy', { idb: true });
      await store._hydrate();

      // Cache contains the legacy data.
      expect(store.all().map((x) => x.id).sort()).toEqual(['legacy-A', 'legacy-B']);
      // IDB was seeded with the migrated data so the next boot reads from IDB.
      expect(putSpy).toHaveBeenCalled();
      const seedCall = putSpy.mock.calls.find((c) => c[0] === 'vot-test-w23-legacy');
      expect(seedCall).toBeDefined();
      expect(seedCall[2].map((x) => x.id).sort()).toEqual(['legacy-A', 'legacy-B']);
    });

    it('does NOT fall back to LS when IDB has data', async () => {
      localStorage.setItem('vot-test-w23-idb-wins', JSON.stringify([{ id: 'LS-stale', label: 'should-not-appear' }]));
      vi.spyOn(IDBAdapter, 'get').mockResolvedValue([{ id: 'idb-current', label: 'idb-wins' }]);
      vi.spyOn(IDBAdapter, 'put').mockResolvedValue(undefined);

      const store = createTestStore('vot-test-w23-idb-wins', { idb: true });
      await store._hydrate();

      expect(store.all()).toEqual([{ id: 'idb-current', label: 'idb-wins' }]);
    });
  });

  /* ═══════════════════════════════════════════════════════════════════
     PART 3 — W7.2 raw() immutability (frozen-copy mutation safety).
     ═══════════════════════════════════════════════════════════════════
     raw() must return a shallow-FROZEN COPY, never the live `_cache`. The
     regression these tests pin: a naive `Object.freeze(this._load())` would
     freeze the live cache (since _load() returns it) and break the store's
     own in-place mutations. Freezing a copy isolates the guard. */

  /* ═══════════════════════════════════════════════════════════════════
     U1 — whenSaved() durability barrier.
     _save() is fire-and-forget; the import path (the ONLY backup) must be
     able to wait for the actual IDB write to land before reloading, or a
     reload races the write and silently drops the just-imported data.
     These tests pin that whenSaved() is a real barrier (resolves AFTER the
     put settles), reports failure as `false` rather than throwing, and
     composes across stores the way the import barrier uses it.
     ═══════════════════════════════════════════════════════════════════ */
  describe('CachedStore U1 — whenSaved() durability barrier', () => {
    beforeEach(() => { localStorage.clear?.(); _resetStoreRegistry(); vi.restoreAllMocks(); });
    afterEach(() => { vi.restoreAllMocks(); });

    it('does NOT resolve until the IDB put settles (the barrier)', async () => {
      vi.spyOn(IDBAdapter, 'get').mockResolvedValue([]);
      let putSettled = false;
      let releasePut = () => {};
      const putGate = new Promise((res) => { releasePut = () => { putSettled = true; res(undefined); }; });
      vi.spyOn(IDBAdapter, 'put').mockReturnValue(putGate);
      const store = createTestStore('vot-test-whensaved-barrier', { idb: true });
      await store._hydrate();

      store.add({ id: 'b1', label: 'fresh' });
      // Write in flight — whenSaved() must still be pending.
      const PENDING = Symbol('pending');
      expect(await Promise.race([store.whenSaved(), Promise.resolve(PENDING)])).toBe(PENDING);
      expect(putSettled).toBe(false);

      releasePut();
      await expect(store.whenSaved()).resolves.toBe(true);
      expect(putSettled).toBe(true);
    });

    it('resolves FALSE (never throws) when the IDB put rejects', async () => {
      vi.spyOn(IDBAdapter, 'get').mockResolvedValue([]);
      vi.spyOn(IDBAdapter, 'put').mockRejectedValue(new Error('QuotaExceededError'));
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const store = createTestStore('vot-test-whensaved-fail', { idb: true });
      await store._hydrate();
      store.add({ id: 'b1', label: 'x' });
      await expect(store.whenSaved()).resolves.toBe(false);
    });
  });

  /* W70 (sweep 2026-10-13): saves were not coalesced. A highlight across N verses
     (SelectionToolbar adds one segment per verse), a journal entry's delete cascade
     and every other loop of store edits ran N full read-merge-writes of the whole
     store under its lock (each one a chunked multi-transaction write since 10-11).
     The sweep also named the cold start's write-back of every store it had just read;
     refuter r3 showed that write is load-bearing (a record for every store, the write
     fence), so it stays. */
  describe('CachedStore W70 — a burst of edits is one write; the cold start still writes back', () => {
    beforeEach(() => { localStorage.clear?.(); _resetStoreRegistry(); vi.restoreAllMocks(); });
    afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

    /** A merge store shaped like the journal ({ list }), with an exact-replace method. */
    function mergeStore(/** @type {string} */ name) {
      return extendStore(
        CachedStore(name, { list: /** @type {string[]} */ ([]) }, { idb: true, legacyLsKey: null, crossTabMerge: (_b, ours) => ours }),
        {
          // `list || (list = [])`, as the real list stores read it: the pending overlay starts as a bare {} (copyDefault),
          // so a bare .list.push threw in the replay test ('pending-overlay apply failed', console-clean).
          add(/** @type {string} */ id) { if (this._shouldDefer('add', id)) return; const d = /** @type {any} */ (this._load()); (d.list || (d.list = [])).push(id); this._save(); this._bump(); },
          replaceAll(/** @type {any} */ data) { if (this._shouldDefer('replaceAll', data)) return; this._cache = data; this._save(); this._bump(); },
        }
      );
    }
    const putsOf = (/** @type {any} */ spy, /** @type {string} */ name) => spy.mock.calls.filter((/** @type {any[]} */ c) => c[0] === name);

    it('five edits in one tick on a merge store are ONE read-merge-write that holds all five', async () => {
      const get = vi.spyOn(IDBAdapter, 'get').mockResolvedValue(undefined);
      const put = vi.spyOn(IDBAdapter, 'put').mockResolvedValue(undefined);
      const s = mergeStore('vot-test-w70-burst');
      s._resetForTests({ forceLoaded: true });
      for (let i = 0; i < 5; i++) s.add('v' + i);
      expect(await s.whenSaved()).toBe(true);
      expect(putsOf(put, 'vot-test-w70-burst')).toHaveLength(1);
      expect(putsOf(put, 'vot-test-w70-burst')[0][2].list).toEqual(['v0', 'v1', 'v2', 'v3', 'v4']);
      expect(putsOf(get, 'vot-test-w70-burst')).toHaveLength(1);
    });

    it('an edit made after the queued save began is never folded into it: it gets a write of its own', async () => {
      /** @type {any} */ let resolveFirstGet;
      let gets = 0;
      vi.spyOn(IDBAdapter, 'get').mockImplementation(() => (gets++ === 0 ? new Promise((r) => { resolveFirstGet = r; }) : Promise.resolve(undefined)));
      const put = vi.spyOn(IDBAdapter, 'put').mockResolvedValue(undefined);
      const s = mergeStore('vot-test-w70-late');
      s._resetForTests({ forceLoaded: true });
      s.add('a');
      await vi.waitFor(() => expect(gets).toBe(1));   // the save holds the lock and is reading
      s.add('b');
      resolveFirstGet(undefined);
      expect(await s.whenSaved()).toBe(true);
      const mine = putsOf(put, 'vot-test-w70-late');
      expect(mine.length).toBeGreaterThanOrEqual(1);
      expect(mine[mine.length - 1][2].list).toEqual(['a', 'b']);
    });

    it('a lock request that fails before it runs does not swallow the saves after it', async () => {
      vi.spyOn(IDBAdapter, 'get').mockResolvedValue(undefined);
      const put = vi.spyOn(IDBAdapter, 'put').mockResolvedValue(undefined);
      const realRequest = navigator.locks.request.bind(navigator.locks);
      let failNext = true;
      vi.spyOn(navigator.locks, 'request').mockImplementation(/** @type {any} */ ((/** @type {any[]} */ ...args) => {
        if (failNext) { failNext = false; return Promise.reject(new DOMException('lock request aborted', 'AbortError')); }
        return /** @type {any} */ (realRequest)(...args);
      }));
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const s = mergeStore('vot-test-w70-abort');
      s._resetForTests({ forceLoaded: true });
      s.add('a');
      expect(await s.whenSaved()).toBe(false);
      s.add('b');
      expect(await s.whenSaved()).toBe(true);
      const mine = putsOf(put, 'vot-test-w70-abort');
      expect(mine[mine.length - 1][2].list).toEqual(['a', 'b']);
    });

    it('an Import & Overwrite (exact) save is never folded into a queued ordinary save', async () => {
      vi.spyOn(IDBAdapter, 'get').mockResolvedValue({ list: ['on-disk'] });
      const put = vi.spyOn(IDBAdapter, 'put').mockResolvedValue(undefined);
      const s = mergeStore('vot-test-w70-exact');
      s._resetForTests({ forceLoaded: true });
      /** @type {any} */ let release;
      /** @type {any} */ let started;
      const holding = new Promise((r) => { started = r; });
      const held = navigator.locks.request('vot-store:vot-test-w70-exact', () => { started(); return new Promise((r) => { release = r; }); });
      await holding;
      s.add('ordinary');                                    // queued behind the sibling
      s.replaceExact('replaceAll', { list: ['restored'] }); // must get its own exact write
      release();
      await held;
      expect(await s.whenSaved()).toBe(true);
      const mine = putsOf(put, 'vot-test-w70-exact');
      expect(mine[mine.length - 1][2]).toEqual({ list: ['restored'] });
    });

    it('an Import & Overwrite whose write fails is still exact when it is tried again: the old library is not merged back in', async () => {
      vi.spyOn(IDBAdapter, 'get').mockResolvedValue({ list: ['on-disk'] });
      let failNext = true;
      const put = vi.spyOn(IDBAdapter, 'put').mockImplementation(async () => { if (failNext) { failNext = false; throw new Error('disk busy'); } });
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const s = mergeStore('vot-test-exact-retry');
      s._resetForTests({ forceLoaded: true });
      s.replaceExact('replaceAll', { list: ['restored'] });
      expect(await s.whenSaved()).toBe(false);
      s.add('after');
      expect(await s.whenSaved()).toBe(true);
      const mine = putsOf(put, 'vot-test-exact-retry');
      expect(mine[mine.length - 1][2]).toEqual({ list: ['restored', 'after'] });
    });

    /* Refuter r3: the boot-script copy written straight from the load went past the write
       fence, so a load ending while another tab imported put the old theme back over it. */
    it('a cold start ending under the write fence writes no boot-script copy', async () => {
      /** @type {any} */ let resolveGet;
      vi.spyOn(IDBAdapter, 'get').mockReturnValue(new Promise((r) => { resolveGet = r; }));
      const put = vi.spyOn(IDBAdapter, 'put').mockResolvedValue(undefined);
      const s = extendStore(CachedStore('vot-state-w70-fence', {}, { idb: true, legacyLsKey: null, lsShim: (/** @type {any} */ full) => ({ theme: full && full.theme }) }), {});
      const hydrated = s._hydrate();
      localStorage.setItem('vot-state-w70-fence', JSON.stringify({ theme: 'imported' }));
      setRemoteWriteFence(true);                         // another tab's import holds this page
      try {
        resolveGet({ theme: 'old' });
        await hydrated;
        expect(JSON.parse(localStorage.getItem('vot-state-w70-fence') || 'null')).toEqual({ theme: 'imported' });
        expect(putsOf(put, 'vot-state-w70-fence')).toHaveLength(0);
      } finally { setRemoteWriteFence(false); }
    });
  });
});

describe('a store whose pieces are gone', () => {
  /** The audit's scen3 record: a manifest whose two pieces were never written. */
  const BROKEN = { __votChunks: 1, gen: 'auditgone', n: 2, len: 20000 };

  beforeEach(async () => {
    globalThis.StorageHealth = StorageHealth;
    StorageHealth._resetForTests && StorageHealth._resetForTests();
    IDBAdapter._resetForTests();
    await new Promise((r) => { const q = indexedDB.deleteDatabase('votreader'); q.onsuccess = q.onerror = q.onblocked = () => r(); });
    _resetStoreRegistry();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => { vi.restoreAllMocks(); });

  describe('data-3: an unreadable store says so', () => {
    it('REPRO: a manifest with no pieces leaves the store unreadable, named to StorageHealth', async () => {
      await IDBAdapter.put('vot-history', 'v', BROKEN);
      await expect(IDBAdapter.get('vot-history', 'v')).rejects.toMatchObject({ name: 'DataError' });
      const s = CachedStore('vot-history', [], { idb: true });
      s._backgroundRetryDelays = [];
      await s._hydrate();
      expect(s.getState()).toBe('degraded');
      expect(s.isUnreadable()).toBe(true);
      expect(storesUnreadable()).toEqual([s]);
      expect(StorageHealth.getStoresUnreadable()).toEqual(['vot-history']);
    });
  });

  /* lw-data-7 (data-3, the safer half): a change made in a store that cannot be read was queued and shown, then gone at
     the next reload (the audit's journal entry: count 1, then 0). Now it is refused where it is made: nothing is queued,
     nothing appears that will vanish, and the reader is told in words which part cannot take changes. */
  describe('data-3: a change to an unreadable store is refused, and said', () => {
    const listStore = (name) => extendStore(CachedStore(name, { list: [] }, { idb: true }), {
      add(item) { if (this._shouldDefer('add', item)) return; const d = this._load(); if (!d.list) d.list = []; d.list.push(item); this._save(); this._bump(); },
      count() { return (this._load().list || []).length; },
    });

    it('REPRO: an entry written to the broken journal is not queued, not shown, and the reader is told', async () => {
      await IDBAdapter.put('vot-journal', 'v', BROKEN);
      const s = listStore('vot-journal');
      s._backgroundRetryDelays = [];
      await s._hydrate();
      expect(s.isUnreadable()).toBe(true);
      const told = vi.spyOn(StorageHealth, 'noteUnreadableWrite');
      s.add({ id: 'e1' });
      expect(s._queue).toEqual([]);
      expect(s.count()).toBe(0);
      expect(told).toHaveBeenCalledWith('vot-journal');
    });

    it('a slow store that is not broken still keeps the change for when it loads', async () => {
      vi.spyOn(IDBAdapter, 'get').mockRejectedValue(Object.assign(new Error('x'), { name: 'AbortError' }));
      const s = listStore('vot-notes');
      s._backgroundRetryDelays = [];
      await s._hydrate();
      expect(s.getState()).toBe('degraded');
      s.add({ id: 'n1' });
      expect(s._queue.length).toBe(1);
      expect(s.count()).toBe(1);
    });

    it('once a good read brings the store back, changes save again', async () => {
      await IDBAdapter.put('vot-journal', 'v', BROKEN);
      const s = listStore('vot-journal');
      s._backgroundRetryDelays = [30];
      await s._hydrate();
      s.add({ id: 'lost' });
      await IDBAdapter.put('vot-journal', 'v', { list: [{ id: 'old' }] });
      await vi.waitFor(() => expect(s.getState()).toBe('loaded'), { timeout: 2000 });
      s.add({ id: 'e2' });
      expect(s.count()).toBe(2);
      expect(s._load().list.map((e) => e.id)).toEqual(['old', 'e2']);
    });
  });
});
