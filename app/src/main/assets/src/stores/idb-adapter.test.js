// @ts-nocheck
/* The database itself: what was written is read back whole or not at all, also when a save is cut short, the browser ends the
   connection, another tab holds the library, or the database belongs to a newer version. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Blob as NodeBlob } from 'node:buffer';
import { IDBAdapter } from './idb-adapter.js';
import { DiagnosticLog } from '../utils/diagnostic-log.js';
import { CHUNK_CHARS, PIECES_PER_TX, INLINE_MAX_CHARS, isChunkKey, chunkOwner, isManifest, jsonExact, commitNow, writeValue, deleteValue, getValue, foldRows, writeQueue } from './idb-chunks.js';
import { newDoor, onLive } from './storage-door.js';
import { OfflineSongsStore } from './offline-songs-store.js';
import { THUMB_DB, THUMB_STORE, openThumbDB, idbPut, idbDelete, idbReadAll, idbAllKeys } from './thumb-store.js';

describe('the database', () => {
  // Reset module-private state + delete the test DB between every test
  // so each spec sees a clean schema.
  async function resetIdb() {
    IDBAdapter._resetForTests();
    await new Promise((resolve) => {
      const req = indexedDB.deleteDatabase(IDBAdapter.DB_NAME);
      req.onsuccess = () => resolve(undefined);
      req.onerror = () => resolve(undefined);
      req.onblocked = () => resolve(undefined);
    });
  }

  beforeEach(async () => {
    await resetIdb();
  });

  afterEach(async () => {
    await resetIdb();
  });

  describe('IDBAdapter — open + schema', () => {
    it('reopening after _resetForTests creates a fresh promise', async () => {
      const db1 = await IDBAdapter.open();
      IDBAdapter._resetForTests();
      const db2 = await IDBAdapter.open();
      expect(db2).toBeDefined();
      expect(db1).not.toBe(db2);
    });
  });

  describe('IDBAdapter — get/put/delete round-trips', () => {
    it('put + get round-trips a nested object (vot-state shape)', async () => {
      const state = {
        theme: 'light',
        settings: { fontStyle: 'modern', showSurpriseButton: true },
        tabs: [{ id: 't1', screen: 'home' }],
      };
      await IDBAdapter.put('vot-state', 'v', state);
      const got = await IDBAdapter.get('vot-state', 'v');
      expect(got).toEqual(state);
    });

    it('get on a missing key resolves to undefined', async () => {
      const v = await IDBAdapter.get('vot-bookmarks', 'never-existed');
      expect(v).toBeUndefined();
    });
  });

  describe('IDBAdapter — getAll', () => {
    it('returns the full key→value map for a populated store', async () => {
      await IDBAdapter.put('vot-notes', 'k1', { v: 1 });
      await IDBAdapter.put('vot-notes', 'k2', { v: 2 });
      await IDBAdapter.put('vot-notes', 'k3', { v: 3 });
      const all = await IDBAdapter.getAll('vot-notes');
      expect(all).toEqual({ k1: { v: 1 }, k2: { v: 2 }, k3: { v: 3 } });
    });
  });

  describe('IDBAdapter — versionchange handling', () => {
    it('versionchange handler closes the connection and invalidates the cached promise', async () => {
      const db = await IDBAdapter.open();
      expect(typeof db.onversionchange).toBe('function');

      // Simulate a sibling tab opening with a higher version: the IDB
      // implementation would dispatch 'versionchange' on this connection.
      // Invoke the handler directly (the spec-event has no other state we
      // depend on).
      db.onversionchange(/** @type {any} */ ({ oldVersion: 1, newVersion: 2 }));

      // After versionchange, the next open() must produce a fresh promise.
      const db2 = await IDBAdapter.open();
      expect(db2).toBeDefined();
      // db is closed; db2 is a fresh connection. Both are IDBDatabase
      // instances but not the same object.
      expect(db2).not.toBe(db);
    });
  });

  describe('IDBAdapter — open failure', () => {
    it('open failure does NOT leave the cached promise in a rejected state', async () => {
      // After a rejected open(), the next open() must retry — not return
      // the already-rejected promise forever.
      IDBAdapter._resetForTests();
      const original = globalThis.indexedDB;
      /** @type {any} */ (globalThis).indexedDB = undefined;
      await expect(IDBAdapter.open()).rejects.toThrow();
      /** @type {any} */ (globalThis).indexedDB = original;
      // Now it should succeed.
      await expect(IDBAdapter.open()).resolves.toBeDefined();
    });
  });

  describe('IDBAdapter - a database saved by a newer VOTReader (v04-03)', () => {
    it('open() rejects with a VersionError that isVersionError names', async () => {
      // What an older build meets after a newer one bumped DB_VERSION: an APK installed
      // over a newer one with adb install -r -d, or a stale PWA tab across a schema bump.
      await new Promise((resolve, reject) => {
        const req = indexedDB.open(IDBAdapter.DB_NAME, IDBAdapter.DB_VERSION + 1);
        req.onsuccess = () => { req.result.close(); resolve(undefined); };
        req.onerror = () => reject(req.error);
      });
      let err = null;
      try { await IDBAdapter.open(); } catch (e) { err = e; }
      expect(err, 'an older app cannot open a newer database').not.toBeNull();
      expect(IDBAdapter.isVersionError(err)).toBe(true);
    });
  });

  describe('IDBAdapter — put retry on AbortError', () => {
    it('AbortError on first attempt → put retries and succeeds on second', async () => {
      // Spy on _putOnce: first call rejects with AbortError, second
      // delegates to the real implementation (which uses fake-indexeddb).
      const realPutOnce = IDBAdapter._putOnce.bind(IDBAdapter);
      let calls = 0;
      const spy = vi.spyOn(IDBAdapter, '_putOnce').mockImplementation(function (storeName, key, value) {
        calls += 1;
        if (calls === 1) {
          const e = new Error('Transaction aborted');
          /** @type {any} */ (e).name = 'AbortError';
          return Promise.reject(e);
        }
        return realPutOnce(storeName, key, value);
      });
      try {
        await IDBAdapter.put('vot-notes', 'k', { v: 'retry-ok' });
        expect(calls).toBe(2);
        const got = await IDBAdapter.get('vot-notes', 'k');
        expect(got).toEqual({ v: 'retry-ok' });
      } finally {
        spy.mockRestore();
      }
    });

    it('QuotaExceededError is NOT retried (quota does not improve)', async () => {
      let calls = 0;
      const spy = vi.spyOn(IDBAdapter, '_putOnce').mockImplementation(function () {
        calls += 1;
        const e = (() => {
          if (typeof DOMException === 'function') {
            try { return new DOMException('quota', 'QuotaExceededError'); } catch (_e) { /* fall through */ }
          }
          const x = new Error('quota'); /** @type {any} */ (x).name = 'QuotaExceededError'; return x;
        })();
        return Promise.reject(e);
      });
      try {
        await expect(IDBAdapter.put('vot-notes', 'k', { v: 'q' })).rejects.toMatchObject({ name: 'QuotaExceededError' });
        expect(calls).toBe(1); // no retry
      } finally {
        spy.mockRestore();
      }
    });
  });

  /* 2026-10-11: the owner's WebView threw the database away a second time and nothing on the
     device said why. Chromium tells the page on the upgradeneeded of the open that recreated the
     store (dataLoss / dataLossMessage, non-standard); a store it finds corrupt mid-session is
     force-closed (IDBDatabase close event). Both now reach the persisted data-health ring. */
  describe('a database the browser created fresh, or closed', () => {
    /* An iPhone ends Safari's storage process while the app is in the background: the connection is dead, the database whole.
       The app went on without saving until it was opened again, and what was made in between was lost. */
    describe('a connection the browser ended (storage-door.js)', () => {
      const told = vi.fn();
      let off, warn, note;
      beforeEach(() => { told.mockClear(); off = IDBAdapter.onBrowserClose(told); warn = vi.spyOn(DiagnosticLog, 'warn'); note = vi.spyOn(DiagnosticLog, 'note'); });
      afterEach(() => { off(); vi.restoreAllMocks(); document.querySelectorAll('iframe').forEach((f) => f.remove()); });
      const names = async () => (await indexedDB.databases()).map((d) => d.name);
      const end = (db) => { db.close(); db.onclose(new Event('close')); };
      const drop = () => new Promise((res, rej) => { const r = indexedDB.deleteDatabase(IDBAdapter.DB_NAME); r.onsuccess = () => res(undefined); r.onerror = rej; r.onblocked = rej; });

      it('the database is whole: it is opened again, what was there is there, and saves land', async () => {
        await IDBAdapter.put('vot-notes', 'v', { a: 1 });
        const db = await IDBAdapter.open();
        end(db);
        const save = IDBAdapter.put('vot-bookmarks', 'v', [{ id: 'b' }]);        // made while it opens
        await save;
        expect(await IDBAdapter.open()).not.toBe(db);
        expect(await IDBAdapter.get('vot-notes', 'v')).toEqual({ a: 1 });
        expect((await IDBAdapter.getAll('vot-bookmarks')).v).toEqual([{ id: 'b' }]);
        expect(told).not.toHaveBeenCalled();
        expect(warn).not.toHaveBeenCalled();
        expect(note).toHaveBeenCalledWith('data-health', expect.stringMatching(/closed the database; it opened again, whole/));
      });

      it('a dead connection that never said so: the next save, read and delete each find their way', async () => {
        await IDBAdapter.put('vot-notes', 'v', { a: 1 });
        for (const work of [() => IDBAdapter.get('vot-notes', 'v'), () => IDBAdapter.getAll('vot-notes'), () => IDBAdapter.put('vot-notes', 'v', { a: 1 }),
          () => IDBAdapter.delete('vot-links', 'v')]) {
          (await IDBAdapter.open()).close();
          await work();
        }
        expect(await IDBAdapter.get('vot-notes', 'v')).toEqual({ a: 1 });
        expect(told).not.toHaveBeenCalled();
      });

      /** The page's first open, refused with `name` and `message` by its own way in; a frame's way in is whole. */
      const refusedFirst = async (name, message) => {
        await IDBAdapter.put('vot-notes', 'v', { a: 1 });
        IDBAdapter._resetForTests();
        const whole = indexedDB, dead = { open: vi.fn(() => { const r = {}; setTimeout(() => r.onerror({ target: { error: new DOMException(message, name) } }), 0); return r; }) };
        vi.spyOn(HTMLIFrameElement.prototype, 'contentWindow', 'get').mockImplementation(() => /** @type {any} */ ({ indexedDB: whole }));
        Object.defineProperty(window, 'indexedDB', { value: dead, configurable: true, writable: true });
        const got = await IDBAdapter.get('vot-notes', 'v').catch((e) => e.name);
        Object.defineProperty(window, 'indexedDB', { value: whole, configurable: true, writable: true });
        return { got, asked: dead.open.mock.calls.length, frames: document.querySelectorAll('iframe').length };
      };

      it('it ends while the very first open is unanswered (opened and put away at once): the library loads all the same', async () => {
        expect(await refusedFirst('UnknownError', 'An internal error was encountered in the Indexed Database server')).toEqual({ got: { a: 1 }, asked: 1, frames: 1 });
      });

      it('a browser that keeps no database for this page (a private window) is asked twice, and gets no frame', async () => {
        expect(await refusedFirst('InvalidStateError', 'A mutation operation was attempted on a database that did not allow mutations.')).toEqual({ got: 'InvalidStateError', asked: 2, frames: 0 });
      });

      it('it ends between the two requests of a big value’s read: the read says so, and is not waited for forever', async () => {
        const big = Object.fromEntries(Array.from({ length: 900 }, (_, i) => ['k' + i, 'some words, so that it is kept in pieces']));
        await IDBAdapter.put('vot-notes', 'v', big);
        const all = IDBObjectStore.prototype.getAll;
        vi.spyOn(IDBObjectStore.prototype, 'getAll').mockImplementationOnce(function (...a) { this.transaction.abort(); return all.apply(this, a); });
        const quiet = (e) => e.preventDefault(); window.addEventListener('error', quiet);
        const read = IDBAdapter.get('vot-notes', 'v').then(() => 'read', (e) => e.name);
        expect(await Promise.race([read, new Promise((r) => setTimeout(() => r('never answered'), 500))])).toBe('AbortError');
        window.removeEventListener('error', quiet);
        expect(await IDBAdapter.get('vot-notes', 'v')).toEqual(big);
      });

      it('the database is gone: no new one is made under the page, saves are refused, and it is said once', async () => {
        await IDBAdapter.put('vot-notes', 'v', { a: 1 });
        const met = IDBAdapter.openInfo();
        const db = await IDBAdapter.open();
        db.close();
        await drop();
        db.onclose(new Event('close'));
        db.onclose(new Event('close'));
        await vi.waitFor(() => expect(told).toHaveBeenCalledTimes(1));
        await expect(IDBAdapter.put('vot-notes', 'v', { b: 2 })).rejects.toBeTruthy();
        await expect(IDBAdapter.get('vot-notes', 'v')).rejects.toBeTruthy();
        expect(await names()).not.toContain(IDBAdapter.DB_NAME);                 // a store's merge would read every record there as deleted
        expect(warn).toHaveBeenCalledWith('data-health', expect.stringMatching(/saves fail until it opens/));
        expect(IDBAdapter.openInfo()).toBe(met);                                 // what this boot met stands
        expect(told).toHaveBeenCalledTimes(1);
      });

      it('another tab made a new one meanwhile: it is not taken for this page’s, and stays as it is', async () => {
        await IDBAdapter.put('vot-notes', 'v', { a: 1 });
        const db = await IDBAdapter.open();
        db.close();
        await drop();
        vi.resetModules();
        vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 5000);
        const other = (await import('./idb-adapter.js')).IDBAdapter;              // the other tab, on its empty library
        await other.put('vot-notes', 'v', {});
        db.onclose(new Event('close'));
        await vi.waitFor(() => expect(told).toHaveBeenCalledTimes(1));
        await expect(IDBAdapter.put('vot-notes', 'v', { b: 2 })).rejects.toThrow('another database');
        expect(await other.get('vot-notes', 'v')).toEqual({});
        other._resetForTests();
      });

      it('another tab closes it while it opens again: nobody is handed the dead connection, and the next save opens its own', async () => {
        await IDBAdapter.put('vot-notes', 'v', { a: 1 });
        const db = await IDBAdapter.open();
        const real = indexedDB.open.bind(indexedDB);
        vi.spyOn(indexedDB, 'open').mockImplementationOnce((...a) => {
          const r = real(...a);
          r.addEventListener('success', () => queueMicrotask(() => r.result.onversionchange({})));
          return r;
        });
        end(db);
        await expect(IDBAdapter.open()).rejects.toThrow('closed meanwhile');
        await IDBAdapter.put('vot-notes', 'v', { a: 2 });
        expect(await IDBAdapter.get('vot-notes', 'v')).toEqual({ a: 2 });
      });
    });
  });

  /* 2026-10-11, the trigger reproduced: two readwrite transactions over LevelDBScopes'
     1 MiB flush line, killed before they commit, make the next open fail "Unknown
     corruption" and Chromium destroys the origin's whole store (vot_api34: 7 wipes in 10
     kills, the owner's exact message). So through the adapter: values in pieces far under
     the 64 KiB wrap threshold, no transaction over PIECES_PER_TX pieces, one write at a
     time, every write committed explicitly (stores/idb-chunks.js). */
  describe('IDBAdapter - small values, small transactions, one write at a time (idb-chunks)', () => {
    const history = (n) => Array.from({ length: n }, (_, i) => ({ key: 'bible:john:' + i, ts: 1791749447996 + i, title: 'John ' + i + ' — “In the beginning”' }));

    async function rawRows(store) {
      const db = await IDBAdapter.open();
      return new Promise((res) => {
        const out = [];
        const rq = db.transaction(store).objectStore(store).openCursor();
        rq.onsuccess = () => { const c = rq.result; if (!c) { res(out); return; } out.push([c.key, c.value]); c.continue(); };
      });
    }
    async function rawPut(store, key, value) {
      const db = await IDBAdapter.open();
      await new Promise((res) => { const tx = db.transaction(store, 'readwrite'); tx.objectStore(store).put(value, key); tx.oncomplete = res; });
    }

    it('a big store value round-trips, and every record IndexedDB holds is a small piece or a manifest', async () => {
      const v = history(3000);
      await IDBAdapter.put('vot-history', 'v', v);
      expect(await IDBAdapter.get('vot-history', 'v')).toEqual(v);
      const rows = await rawRows('vot-history');
      expect(rows.length).toBeGreaterThan(PIECES_PER_TX);
      expect(rows[0][1]).toMatchObject({ __votChunks: 1 });
      for (const [, val] of rows.slice(1)) expect(typeof val === 'string' && val.length <= CHUNK_CHARS).toBe(true);
    });

    it('delete removes the pieces with the key', async () => {
      await IDBAdapter.put('vot-history', 'v', history(3000));
      await IDBAdapter.delete('vot-history', 'v');
      expect(await rawRows('vot-history')).toEqual([]);
    });

    it('a record written before this change (one big value) still reads, and its next write splits it', async () => {
      await rawPut('vot-history', 'v', history(3000));
      expect(await IDBAdapter.get('vot-history', 'v')).toEqual(history(3000));
      await IDBAdapter.put('vot-history', 'v', history(3001));
      const rows = await rawRows('vot-history');
      expect(rows[0][1]).toMatchObject({ __votChunks: 1 });
      expect(await IDBAdapter.get('vot-history', 'v')).toEqual(history(3001));
    });

    it('pieces that do not add up are never read as a value: get rejects with a DataError', async () => {
      await IDBAdapter.put('vot-history', 'v', history(3000));
      const db = await IDBAdapter.open();
      await new Promise((res) => { const tx = db.transaction('vot-history', 'readwrite'); tx.objectStore('vot-history').delete(IDBKeyRange.bound('v#chunk:', 'v#chunk:￿')); tx.oncomplete = res; });
      await expect(IDBAdapter.get('vot-history', 'v')).rejects.toMatchObject({ name: 'DataError' });
    });

    it('runs one readwrite transaction at a time, however many saves arrive together', async () => {
      const db = await IDBAdapter.open();
      const orig = db.transaction.bind(db);
      let active = 0;
      let maxActive = 0;
      vi.spyOn(db, 'transaction').mockImplementation((stores, mode) => {
        const tx = orig(stores, mode);
        if (mode === 'readwrite') {
          active++; maxActive = Math.max(maxActive, active);
          const done = () => { active--; };
          tx.addEventListener('complete', done);
          tx.addEventListener('abort', done);
        }
        return tx;
      });
      await Promise.all([
        IDBAdapter.put('vot-history', 'v', history(3000)),
        IDBAdapter.put('vot-state', 'v', { readItems: { a: 1 } }),
        IDBAdapter.put('vot-notes', 'v', { n1: { body: 'x' } }),
        IDBAdapter.delete('vot-links', 'v'),
        IDBAdapter.put('vot-bookmarks', 'v', []),
      ]);
      vi.restoreAllMocks();
      expect(maxActive).toBe(1);
      expect(await IDBAdapter.get('vot-history', 'v')).toEqual(history(3000));
    });

    it('a write still waiting in the queue when the fence rises says WriteFenced, and lands nothing', async () => {
      const first = IDBAdapter.put('vot-history', 'v', history(3000));     // long: several transactions
      const second = IDBAdapter.put('vot-state', 'v', { readItems: { a: 1 } });
      IDBAdapter.setWriteFence(true);
      try {
        await first.catch(() => {});
        await expect(second).rejects.toMatchObject({ name: 'WriteFenced' });
      } finally { IDBAdapter.setWriteFence(false); }
      expect(await IDBAdapter.get('vot-state', 'v')).toBeUndefined();
    });

    it('a write queued behind Clear All\'s fence never reopens the database', async () => {
      IDBAdapter.setWriteFence(true);
      try {
        await IDBAdapter.put('vot-history', 'v', history(3000));
        await IDBAdapter.put('vot-state', 'v', { a: 1 });
      } finally { IDBAdapter.setWriteFence(false); }
      expect(await IDBAdapter.get('vot-history', 'v')).toBeUndefined();
    });
  });

  /* W8 refuter round 1 (2026-10-13): a write that passed the queue's fence check could still be
     waiting on open() when a fence rose (another tab's Clear All closed the connection, so the
     next open recreates the deleted database), and then wrote anyway. And under ANOTHER tab's
     hold (setHoldCheck), a write that bypasses the stores (offline songs, size samples) resolved
     as if saved: it must be refused, so its caller knows. */
  describe('IDBAdapter W8 - the fences are checked again right before the transaction', () => {
    afterEach(() => { IDBAdapter.setWriteFence(false); if (typeof IDBAdapter.setHoldCheck === 'function') IDBAdapter.setHoldCheck(null); });

    it('a write already waiting on open() when Clear All\'s fence rises lands nothing', async () => {
      IDBAdapter._resetForTests();                       // the connection is gone: open() has to reopen
      const p = IDBAdapter._putOnce('vot-state', 'v', { stale: true });
      IDBAdapter.setWriteFence(true);                    // rises while that open is pending
      await expect(p).rejects.toMatchObject({ name: 'WriteFenced' });
      IDBAdapter.setWriteFence(false);
      expect(await IDBAdapter.get('vot-state', 'v')).toBeUndefined();
    });

    it('under another tab\'s hold a direct write or delete is refused, not silently dropped', async () => {
      IDBAdapter.setHoldCheck(() => true);
      await expect(IDBAdapter.put('offline-songs', 's1', { id: 's1' })).rejects.toMatchObject({ name: 'WriteFenced' });
      await expect(IDBAdapter.delete('vot-notes', 'v')).rejects.toMatchObject({ name: 'WriteFenced' });
      IDBAdapter.setHoldCheck(null);
      expect(await IDBAdapter.get('offline-songs', 's1')).toBeUndefined();
    });
  });

  /* votreader-tests-7 item 9: the branches the suites above never reached — describeUpgrade's reset
     wording, the engine line's fallbacks, versionchange listeners, open() failing three ways, an
     upgrade over stores that already exist, delete under the fences (at the door and
     again in the queue), and getAll's cursor/abort failures. */
  describe('IDBAdapter — item 9 branches (votreader-tests-7)', () => {
    afterEach(() => { IDBAdapter.setWriteFence(false); IDBAdapter.setHoldCheck(null); vi.restoreAllMocks(); });

    it('an upgrade over a store that already exists keeps it and creates the rest, quietly', async () => {
      await new Promise((resolve, reject) => {
        const r = indexedDB.open(IDBAdapter.DB_NAME, 1);
        r.onupgradeneeded = () => { r.result.createObjectStore('vot-state'); };
        r.onsuccess = () => { r.result.close(); resolve(undefined); };
        r.onerror = () => reject(r.error);
      });
      const warn = vi.spyOn(DiagnosticLog, 'warn');
      const db = await IDBAdapter.open();
      expect(IDBAdapter.openInfo()).toMatchObject({ oldVersion: 1, newVersion: IDBAdapter.DB_VERSION });
      expect(warn).not.toHaveBeenCalled();
      for (const name of IDBAdapter.STORE_NAMES) {
        expect(db.objectStoreNames.contains(name)).toBe(true);
      }
      warn.mockRestore();
    });
  });
});

describe('big values in pieces', () => {
  // Static, so the spy below is on the copy idb-chunks.js logs through: a test further down calls vi.resetModules(),
  // after which a dynamic import would hand back a fresh copy that no write uses.

  const DB = 'idb-chunks-test';
  let db;

  beforeEach(async () => {
    await new Promise((r) => { const q = indexedDB.deleteDatabase(DB); q.onsuccess = q.onerror = q.onblocked = () => r(); });
    db = await new Promise((res, rej) => {
      const rq = indexedDB.open(DB, 1);
      rq.onupgradeneeded = () => { rq.result.createObjectStore('s'); rq.result.createObjectStore('meta'); };
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => rej(rq.error);
    });
  });
  afterEach(() => { vi.restoreAllMocks(); db.close(); });

  /** The records as IndexedDB holds them. */
  function rows(store = 's') {
    return new Promise((res) => {
      const out = [];
      const rq = db.transaction(store).objectStore(store).openCursor();
      rq.onsuccess = () => { const c = rq.result; if (!c) { res(out); return; } out.push([c.key, c.value]); c.continue(); };
    });
  }
  const read = (key, store = 's') => getValue(db.transaction(store).objectStore(store), key);

  /** A history-shaped value: ~`n` entries with a two-byte character in each (as real titles have). */
  const history = (n) => Array.from({ length: n }, (_, i) => ({ key: 'bible:john:' + i, ts: 1791749447996 + i, title: 'John ' + i + ' — “In the beginning was the Word”', volumeScreen: null }));

  describe('writeValue / getValue', () => {
    it('a big value round-trips, and every record is a piece far under the wrap threshold', async () => {
      const v = history(500);
      await writeValue(db, 's', 'v', v);
      expect(await read('v')).toEqual(v);
      const r = await rows();
      expect(isManifest(r[0][1])).toBe(true);
      const gen = r[0][1].gen;
      expect(r.length).toBe(1 + r[0][1].n);
      for (const [k, val] of r.slice(1)) {
        expect(isChunkKey(k) && chunkOwner(k) === 'v' && k.includes(':' + gen + ':')).toBe(true);
        expect(typeof val).toBe('string');
        expect(val.length).toBeLessThanOrEqual(CHUNK_CHARS);         // <= 32,000 bytes even two-byte
      }
    });

    it('a value over PIECES_PER_TX pieces is written across transactions, none carrying more', async () => {
      const v = history(4000);                                          // ~ 330,000 chars of JSON
      const n = Math.ceil(JSON.stringify(v).length / CHUNK_CHARS);
      expect(n).toBeGreaterThan(PIECES_PER_TX * 1.5);
      const puts = [];
      const orig = db.transaction.bind(db);
      vi.spyOn(db, 'transaction').mockImplementation((stores, mode) => {
        const tx = orig(stores, mode);
        if (mode === 'readwrite') {
          const os = tx.objectStore('s');
          const put = os.put.bind(os);
          let count = 0;
          os.put = (...a) => { count++; return put(...a); };
          puts.push(() => count);
        }
        return tx;
      });
      await writeValue(db, 's', 'v', v);
      expect(puts.length).toBe(Math.ceil(n / PIECES_PER_TX));
      for (const c of puts) expect(c()).toBeLessThanOrEqual(PIECES_PER_TX + 1);   // + the manifest
      vi.restoreAllMocks();
      expect(await read('v')).toEqual(v);
    });

    it('rewriting leaves exactly one generation; shrinking back under the line leaves no pieces', async () => {
      await writeValue(db, 's', 'v', history(4000));
      await writeValue(db, 's', 'v', history(600));
      const r = await rows();
      expect(r.length).toBe(1 + r[0][1].n);                           // the old generation is gone
      expect(await read('v')).toEqual(history(600));
      await writeValue(db, 's', 'v', { a: 1 });
      expect(await rows()).toEqual([['v', { a: 1 }]]);
    });

    it('pieces a kill left behind (another generation) are never read and go with the next write', async () => {
      await writeValue(db, 's', 'v', history(600));
      await new Promise((res) => { const tx = db.transaction('s', 'readwrite'); tx.objectStore('s').put('stray', 'v#chunk:0zzzzzzz:00000'); tx.oncomplete = res; });
      expect(await read('v')).toEqual(history(600));
      expect(Object.keys(foldRows(await rows()))).toEqual(['v']);
      await writeValue(db, 's', 'v', history(700));
      expect((await rows()).some(([k]) => k.includes('0zzzzzzz'))).toBe(false);
    });

    it('a final transaction that finds its own generation incomplete aborts, and the old value stays', async () => {
      await writeValue(db, 's', 'v', { old: true });
      const orig = db.transaction.bind(db);
      let rw = 0;
      vi.spyOn(db, 'transaction').mockImplementation((stores, mode) => {
        if (mode === 'readwrite' && ++rw === 2) {                      // before the final one: another tab sweeps the pieces
          const t = orig(['s'], 'readwrite');
          t.objectStore('s').delete(IDBKeyRange.bound('v#chunk:', 'v#chunk:￿'));
        }
        return orig(stores, mode);
      });
      await expect(writeValue(db, 's', 'v', history(4000))).rejects.toMatchObject({ name: 'AbortError' });
      vi.restoreAllMocks();
      expect(await read('v')).toEqual({ old: true });
    });

    it('a write the database refuses fails by the name of its cause: Safari with its quota full gives it to the request alone', async () => {
      await writeValue(db, 's', 'v', { old: true });
      const orig = db.transaction.bind(db);
      vi.spyOn(db, 'transaction').mockImplementation((stores, mode) => {
        const tx = orig(stores, mode), open = tx.objectStore.bind(tx);
        tx.objectStore = (name) => {
          const os = open(name);
          os.put = (value) => Object.defineProperty(os.add(value, 'v'), 'error', { get: () => new DOMException('full', 'QuotaExceededError'), set: () => {} });   // refused: the key is taken
          return os;
        };
        return tx;
      });
      await expect(writeValue(db, 's', 'v', { a: 1 })).rejects.toMatchObject({ name: 'QuotaExceededError' });
      await expect(writeValue(db, 's', 'v', history(4000))).rejects.toMatchObject({ name: 'QuotaExceededError' });
      vi.restoreAllMocks();
      expect(await read('v')).toEqual({ old: true });
    });

    it('a value JSON would not carry exactly is stored as it is, even when big', async () => {
      const v = { big: 'x'.repeat(INLINE_MAX_CHARS * 2), when: new Date(5) };
      await writeValue(db, 's', 'v', v);
      expect((await rows()).length).toBe(1);
      const back = await read('v');
      expect(Object.prototype.toString.call(back.when)).toBe('[object Date]');   // realm-safe (the fast pool's VM)
      expect(back.big.length).toBe(INLINE_MAX_CHARS * 2);
    });
  });

  describe('refuter findings (10-11)', () => {
    it('an undefined property (a merge can leave one) does not keep a big value whole', async () => {
      const v = history(600).map((e, i) => (i === 3 ? { ...e, stray: undefined } : e));
      expect(jsonExact(v)).toBe(true);
      await writeValue(db, 's', 'v', v);
      const r = await rows();
      expect(isManifest(r[0][1])).toBe(true);
      expect(await read('v')).toEqual(JSON.parse(JSON.stringify(v)));    // the property reads as absent
      expect(jsonExact([1, undefined])).toBe(false);                     // in an array it would be null
    });

    it('two pages writing the same key in the same millisecond never share a generation', async () => {
      vi.spyOn(Date, 'now').mockReturnValue(1791749447996);
      vi.resetModules();
      const a = await import('./idb-chunks.js');
      vi.resetModules();
      const b = await import('./idb-chunks.js');
      await a.writeValue(db, 's', 'v', history(600));
      const genA = (await rows())[0][1].gen;
      await b.writeValue(db, 's', 'v', history(601));
      const genB = (await rows())[0][1].gen;
      expect(genA).not.toBe(genB);
    });
  });

  describe('a save the page is taken from under (Safari, 12-26)', () => {
    /** Every readwrite transaction from here on, as the list of what it asked for. `drop`: the puts are taken and never carried out. */
    const watch = (drop) => {
      const orig = db.transaction.bind(db), seen = [];
      vi.spyOn(db, 'transaction').mockImplementation((stores, mode) => {
        const tx = orig(stores, mode);
        if (mode !== 'readwrite') return tx;
        const list = [], os = tx.objectStore('s');
        seen.push(list);
        for (const m of ['put', 'delete']) { const f = os[m].bind(os); os[m] = (...x) => { list.push(m); return drop && m === 'put' ? undefined : f(...x); }; }
        return tx;
      });
      return seen;
    };
    const values = { whole: { a: 1 }, 'a few pieces': history(600), 'pieces over several transactions': history(4000) };

    for (const [was, old] of Object.entries(values)) for (const [is, now] of Object.entries(values)) {
      it(`${was}, then ${is}: nothing goes in the transaction that writes, and with every put dropped the old value stands`, async () => {
        await writeValue(db, 's', 'v', old);
        const seen = watch(true);
        await writeValue(db, 's', 'v', now).catch(() => {});             // its own count of the pieces may call it off
        expect(seen.flat().filter((m) => m === 'put').length).toBeGreaterThan(0);
        vi.restoreAllMocks();
        expect(await read('v')).toEqual(old);
        const then = watch();
        await writeValue(db, 's', 'v', now);
        for (const list of seen.concat(then)) {
          expect(list.includes('put') && list.includes('delete')).toBe(false);
          expect(list.length).toBeLessThanOrEqual(PIECES_PER_TX + 1);
        }
        expect(await read('v')).toEqual(now);
        expect((await rows()).length).toBe(is === 'whole' ? 1 : 1 + (await rows())[0][1].n);   // nothing left over
      });
    }

    it('what another tab wrote in between is left alone, whole', async () => {
      const theirs = history(650), orig = db.transaction.bind(db);
      for (const mine of [history(600), { a: 1 }]) for (const when of ['readonly', 'readwrite']) {   // before the sweep looks, and between its look and its delete
        await writeValue(db, 's', 'v', history(500));
        let n = 0;
        vi.spyOn(db, 'transaction').mockImplementation((stores, mode) => {
          if (mode === when && ++n === (when === 'readonly' ? 1 : 2)) {
            const t = JSON.stringify(theirs), os = orig('s', 'readwrite').objectStore('s');
            for (let i = 0; i * CHUNK_CHARS < t.length; i++) os.put(t.slice(i * CHUNK_CHARS, (i + 1) * CHUNK_CHARS), 'v#chunk:theirs:' + String(i).padStart(5, '0'));
            os.put({ __votChunks: 1, gen: 'theirs', n: Math.ceil(t.length / CHUNK_CHARS), len: t.length }, 'v');
          }
          return orig(stores, mode);
        });
        await writeValue(db, 's', 'v', mine);
        vi.restoreAllMocks();
        expect(n).toBeGreaterThan(0);
        expect(await read('v')).toEqual(theirs);
        await deleteValue(db, 's', 'v');
      }
    });

    it('a sweep that fails is no failed save, and the next write sweeps', async () => {
      await writeValue(db, 's', 'v', history(600));
      const orig = db.transaction.bind(db);
      let n = 0;
      vi.spyOn(db, 'transaction').mockImplementation((stores, mode) => {
        if (mode === 'readwrite' && ++n === 2) throw new DOMException('the connection is closing', 'InvalidStateError');
        return orig(stores, mode);
      });
      await writeValue(db, 's', 'v', history(700));
      vi.restoreAllMocks();
      expect(await read('v')).toEqual(history(700));
      expect((await rows()).length).toBeGreaterThan(1 + (await rows())[0][1].n);
      await writeValue(db, 's', 'v', history(701));
      expect((await rows()).length).toBe(1 + (await rows())[0][1].n);
    });

    it('a small value looks for pieces until it finds none, and again after pieces were written', async () => {
      const orig = db.transaction.bind(db), looks = [];
      vi.spyOn(db, 'transaction').mockImplementation((stores, mode) => { if (mode === 'readonly') looks.push(1); return orig(stores, mode); });
      const looked = async (v) => { looks.length = 0; await writeValue(db, 's', 'small', v); return looks.length; };
      expect(await looked({ a: 1 })).toBe(1);
      expect(await looked({ a: 2 })).toBe(0);
      expect(await looked(history(600))).toBe(1);
      expect(await looked({ a: 3 })).toBe(1);
      expect(await rows()).toEqual([['small', { a: 3 }]]);
      expect(await looked({ a: 4 })).toBe(1);
      expect(await looked({ a: 5 })).toBe(0);
    });
  });

  describe('reading what does not add up', () => {
    it('getValue rejects a manifest whose pieces are gone, never resolving to nothing', async () => {
      await writeValue(db, 's', 'v', history(600));
      await new Promise((res) => { const tx = db.transaction('s', 'readwrite'); tx.objectStore('s').delete(IDBKeyRange.bound('v#chunk:', 'v#chunk:￿')); tx.oncomplete = res; });
      await expect(read('v')).rejects.toMatchObject({ name: 'DataError' });
    });
  });

  describe('writeQueue', () => {
    it('runs one task at a time, in order, and a failure does not stop it', async () => {
      const q = writeQueue();
      const seen = [];
      let active = 0;
      let maxActive = 0;
      const task = (name, fail) => async () => {
        active++; maxActive = Math.max(maxActive, active);
        await new Promise((r) => setTimeout(r, 5));
        seen.push(name);
        active--;
        if (fail) throw new Error(name);
      };
      const all = [q(task('a')), q(task('b', true)), q(task('c'))];
      await expect(all[1]).rejects.toThrow('b');
      await Promise.allSettled(all);
      expect(seen).toEqual(['a', 'b', 'c']);
      expect(maxActive).toBe(1);
    });

    it('cleans up written chunk pieces when a multi-tx write fails before commit', async () => {
      const realTx = db.transaction.bind(db);
      let txNum = 0;
      vi.spyOn(db, 'transaction').mockImplementation((stores, mode) => {
        txNum++;
        const tx = realTx(stores, mode);
        if (txNum === 2) {
          const origPut = tx.objectStore.bind(tx);
          tx.objectStore = (name) => {
            const os = origPut(name);
            os.put = () => { throw new DOMException('Simulated write failure', 'AbortError'); };
            return os;
          };
        }
        return tx;
      });
      await expect(writeValue(db, 's', 'v', history(4000))).rejects.toThrow();
      vi.restoreAllMocks();
      expect(await rows()).toEqual([]);
    });
  });
});

describe('a storage the browser ended', () => {
  const own = globalThis.indexedDB, ownCaches = Object.getOwnPropertyDescriptor(window, 'caches');
  const frames = () => document.querySelectorAll('iframe');
  const conn = () => ({ close: vi.fn() });
  /** A frame with a storage of its own, as a browser's has (jsdom's has none). */
  const giveFrames = (made) => {
    const of = new Map();
    vi.spyOn(HTMLIFrameElement.prototype, 'contentWindow', 'get').mockImplementation(function () {
      if (!of.has(this)) { of.set(this, { indexedDB: { n: of.size }, caches: { n: of.size } }); made.push(of.get(this)); }
      return of.get(this);
    });
  };

  afterEach(async () => {
    await onLive(async () => conn(), () => {}, () => 0);           // the storage answers: the count of frames begins anew
    vi.restoreAllMocks();
    Object.defineProperty(window, 'indexedDB', { value: own, configurable: true, writable: true });
    if (ownCaches) Object.defineProperty(window, 'caches', ownCaches); else delete window.caches;
    frames().forEach((f) => f.remove());
  });

  it('a save committed when the browser closes the database hears its end, once; one that is through hears nothing', () => {
    const under = () => { const tx = Object.assign(new EventTarget(), { db: new EventTarget(), commit() {}, ends: 0 }); tx.addEventListener('abort', () => { tx.ends += 1; }); commitNow(tx); return tx; };
    const cut = under(), through = under();
    through.dispatchEvent(new Event('complete'));
    for (const tx of [cut, cut, through]) tx.db.dispatchEvent(new Event('close'));
    expect([cut.ends, through.ends]).toEqual([1, 0]);
  });

  describe('newDoor', () => {
    it('databases that ended together share one frame; the next end makes another', () => {
      const made = [];
      giveFrames(made);
      newDoor(conn(), own);
      newDoor(conn(), own);                                        // the journal's photos, a moment later
      expect(frames().length).toBe(1);
      newDoor(conn(), made[0].indexedDB);                          // the storage process ended a second time
      expect(frames().length).toBe(2);
      expect(window.indexedDB).toBe(made[1].indexedDB);
    });

    it('a storage that is broken refuses every way in: a few frames, then one a minute, until it answers again', async () => {
      const made = [];
      giveFrames(made);
      for (let i = 0; i < 30; i++) newDoor(conn(), window.indexedDB);
      expect(frames().length).toBe(8);
      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61000);
      for (let i = 0; i < 30; i++) newDoor(conn(), window.indexedDB);
      expect(frames().length).toBe(9);
      await onLive(async () => conn(), () => {}, () => 0);
      newDoor(conn(), window.indexedDB);
      newDoor(conn(), window.indexedDB);
      expect(frames().length).toBe(11);
    });
  });

  describe('onLive', () => {
    const named = (name, message = 'x') => Object.assign(new Error(message), { name });
    it('a connection found ended is given up, and the work runs once more on the next', async () => {
      for (const err of [named('InvalidStateError'), named('UnknownError', 'Connection to Indexed Database server lost. Refresh the page to try again')]) {
        const open = vi.fn().mockResolvedValueOnce('old').mockResolvedValueOnce('new'), ended = vi.fn();
        const run = vi.fn((db) => { if (db === 'old') throw err; return db; });
        expect(await onLive(open, ended, run)).toBe('new');
        expect(ended).toHaveBeenCalledWith('old');
        expect(run).toHaveBeenCalledTimes(2);
      }
    });
    it('a refusal is a refusal: a full disk, an aborted transaction, an unknown error run once', async () => {
      for (const err of [named('QuotaExceededError'), named('AbortError'), named('UnknownError', 'Internal error.'), null]) {
        const ended = vi.fn(), run = vi.fn(() => Promise.reject(err));
        await expect(onLive(async () => 'db', ended, run)).rejects.toBe(err);
        expect(run).toHaveBeenCalledTimes(1);
        expect(ended).not.toHaveBeenCalled();
      }
    });
  });
});

describe('kept songs', () => {
  // Node's Blob, so fake-indexeddb's structured clone keeps the bytes (journal-media-store.test.js).
  /** @type {any} */ (globalThis).Blob = NodeBlob;


  async function resetIdb() {
    IDBAdapter._resetForTests();
    await new Promise((resolve) => {
      const req = indexedDB.deleteDatabase(IDBAdapter.DB_NAME);
      req.onsuccess = () => resolve(undefined);
      req.onerror = () => resolve(undefined);
      req.onblocked = () => resolve(undefined);
    });
  }

  beforeEach(resetIdb);
  afterEach(resetIdb);

  const ID_A = '0123456789ab';
  const ID_B = 'ba9876543210';
  const song = (id, text) => {
    const blob = new Blob([text], { type: 'audio/mpeg' });
    return { id, blob, bytes: blob.size, sha256: 'f'.repeat(64), keptAt: 1760000000000 };
  };

  describe('OfflineSongsStore on IndexedDB', () => {
    it('keeps a song and hands back its bytes', async () => {
      await OfflineSongsStore.put(song(ID_A, 'mp3 bytes of A'));
      const got = await OfflineSongsStore.get(ID_A);
      expect(got).toMatchObject({ id: ID_A, bytes: 14, sha256: 'f'.repeat(64), keptAt: 1760000000000 });
      expect(await got.blob.text()).toBe('mp3 bytes of A');
      expect(got.blob.type).toBe('audio/mpeg');
      expect((await OfflineSongsStore.all()).map((s) => s.id)).toEqual([ID_A]);
    });

    it('leaves out records this build did not write, and keeps them on disk', async () => {
      await OfflineSongsStore.put(song(ID_A, 'a'));
      await IDBAdapter.put(OfflineSongsStore.STORE, ID_B, { id: ID_B, bytes: 3 });            // no blob
      await IDBAdapter.put(OfflineSongsStore.STORE, 'not-an-id', { id: 'not-an-id', blob: new Blob(['x']), bytes: 1 });
      expect((await OfflineSongsStore.all()).map((s) => s.id)).toEqual([ID_A]);
      expect(await OfflineSongsStore.get(ID_B)).toBeNull();
      expect(await IDBAdapter.get(OfflineSongsStore.STORE, ID_B)).toEqual({ id: ID_B, bytes: 3 });  // not deleted
    });

    // lw-data-24b (review MED 1): a kept song's new copy is checked under its own key before it goes over the kept one.
    it('a staged new copy is kept apart: not in all(), readable by its key, cleared by dropStaged; the kept copy stands', async () => {
      const staged = OfflineSongsStore.stagedId(ID_A);
      await OfflineSongsStore.put(song(ID_A, 'old'));
      await OfflineSongsStore.put(song(staged, 'new bytes'));
      expect((await OfflineSongsStore.all()).map((s) => s.id)).toEqual([ID_A]);
      expect(await (await OfflineSongsStore.get(staged)).blob.text()).toBe('new bytes');
      expect(await (await OfflineSongsStore.get(ID_A)).blob.text()).toBe('old');
      await OfflineSongsStore.dropStaged();
      expect(await OfflineSongsStore.get(staged)).toBe(null);
      expect(await (await OfflineSongsStore.get(ID_A)).blob.text()).toBe('old');
      await expect(OfflineSongsStore.put(song(ID_A + '.old', 'x'))).rejects.toThrow('not a song id');
    });

    // lw-data-24c (verify N2): a second tab's start cleared the new copy the first tab was still checking.
    it('dropStaged leaves a new copy put in the last minutes; an old, far-dated or unreadable one goes', async () => {
      const now = Date.now();
      const a = OfflineSongsStore.stagedId(ID_A);
      const b = OfflineSongsStore.stagedId(ID_B);
      await OfflineSongsStore.put({ ...song(a, 'fresh'), keptAt: now - 60_000 });
      await OfflineSongsStore.put({ ...song(b, 'old'), keptAt: now - 11 * 60_000 });
      await OfflineSongsStore.dropStaged();
      expect(await (await OfflineSongsStore.get(a)).blob.text()).toBe('fresh');
      expect(await OfflineSongsStore.get(b)).toBe(null);
      await OfflineSongsStore.put({ ...song(a, 'fresh'), keptAt: now + 60 * 60_000 });   // the clock was set back since
      await IDBAdapter.put(OfflineSongsStore.STORE, b, { id: b, bytes: 3 });            // no blob: not a record this build wrote
      await OfflineSongsStore.dropStaged();
      expect(await OfflineSongsStore.get(a)).toBe(null);
      expect(await IDBAdapter.get(OfflineSongsStore.STORE, b)).toBeFalsy();
    });
  });
});

describe('pictures of the tabs', () => {
  beforeEach(async () => {
    const db = await openThumbDB();
    if (!db) return;
    await new Promise((resolve) => {
      const tx = db.transaction(THUMB_STORE, 'readwrite');
      tx.objectStore(THUMB_STORE).clear();
      tx.oncomplete = () => resolve(undefined);
      tx.onerror = () => resolve(undefined);
    });
  });

  describe('ThumbStore — idbPut + idbReadAll', () => {
    it('stores and reads a single entry', async () => {
      await idbPut('tab-1', 'data:image/png;base64,abc');
      const all = await idbReadAll();
      expect(all['tab-1']).toBe('data:image/png;base64,abc');
    });
  });

  /* boot-performance-5 follow-up (Verifier, 2026-09-04). The live-key filter was
     deleting every non-matching row inline, in a readwrite cursor pass, on the
     MOUNT path. `liveKeys` is derived from `tabs`, which comes from the persisted
     `vot-state` — and storage-backup-3 proves that store can mount on boot
     defaults: a 3 s hydration timeout drops it to 'degraded' and the app renders
     a single synthetic tab. On that path the filter's key set is one key and the
     pass deletes every real thumbnail, committed, before the true state arrives.
     Thumbnails regenerate, so it is not data loss in the .votbak sense, but it is
     silent, it is on the boot path, and nothing about `tabsEnabled` prevents it.

     The filter is now a READ filter: non-live rows are skipped, never deleted.
     Deleting dead rows stays the debounced GC effect's job — it depends on
     `[tabs, tabThumbnails]`, so it re-runs once the real tabs hydrate, which is
     exactly the correctness the mount pass could not have. */
  describe('ThumbStore — idbReadAll(liveKeys) filters without deleting (boot-performance-5)', () => {
    it('skips a non-live row from the result but leaves it in the store', async () => {
      await idbPut('tab:live', 'x'.repeat(1200));
      await idbPut('tab:other', 'y'.repeat(1200));

      const filtered = await idbReadAll(['tab:live']);
      expect(Object.keys(filtered)).toEqual(['tab:live']);

      // The row the filter passed over must still be there — a later read with a
      // wider key set (the real tabs, once hydrated) has to find it.
      const all = await idbReadAll();
      expect(Object.keys(all).sort()).toEqual(['tab:live', 'tab:other']);
    });
  });

  /** Settings -> Clear All My Data's exact call, isolated from the screen. */
  function deleteThumbDatabase() {
    return new Promise((resolve) => {
      const req = indexedDB.deleteDatabase(THUMB_DB);
      req.onsuccess = () => resolve('success');
      req.onblocked = () => resolve('blocked');
      req.onerror = () => resolve('error');
    });
  }

  describe('ThumbStore — storage-backup-4: Clear All My Data must actually delete vot-thumbs', () => {
    it('REPRO: deleteDatabase succeeds (not blocked) while a connection from openThumbDB is still live', async () => {
      const db = await openThumbDB();
      expect(db).not.toBeNull();
      // Without an onversionchange handler, this open connection blocks the
      // delete exactly the way SettingsScreen's Clear All does in production —
      // openThumbDB's promise is cached for the life of the page, so by the
      // time the owner taps Clear All a connection is always still open.
      expect(await deleteThumbDatabase()).toBe('success');
    });
  });

  describe('ThumbStore — a connection the browser ended (storage-door.js)', () => {
    it('the next picture opens it again', async () => {
      const db = await openThumbDB();
      db.close();
      db.onclose(new Event('close'));
      await idbPut('later', 'kept');
      expect((await idbReadAll()).later).toBe('kept');
    });
  });

  /* Best-effort contract, failure side: every helper resolves (never rejects) when
     IDB misbehaves — a blank tab card beats a crashed Tabs overview. The live
     connection is real (fake-indexeddb); only its transaction() is made to fail. */
  describe('ThumbStore — transaction failures resolve quietly', () => {
    afterEach(() => { vi.restoreAllMocks(); });

    it('a throwing transaction() resolves every helper to its empty value', async () => {
      const db = await openThumbDB();
      vi.spyOn(db, 'transaction').mockImplementation(() => { throw new Error('InvalidStateError'); });
      await expect(idbPut('k', 'v')).resolves.toBeUndefined();
      await expect(idbDelete('k')).resolves.toBeUndefined();
      await expect(idbAllKeys()).resolves.toEqual([]);
      await expect(idbReadAll()).resolves.toEqual({});
    });
  });

  /* 2026-10-11: a tab thumbnail is a 150-400 KB JPEG data URL, two per tab, rewritten on
     every capture - each one a blob file in the store the WebView kept destroying. Now in
     pieces through idb-chunks.js (small records, small committed transactions, one write
     at a time), invisible to every caller and to the GC sweep. */
  describe('ThumbStore — big thumbnails in pieces (idb-chunks)', () => {
    const dataUrl = (seed) => 'data:image/jpeg;base64,' + Array.from({ length: 30000 }, (_, i) => ((i * 7 + seed) % 64).toString(36)).join('');
    const entry = () => ({ dark: dataUrl(1), light: dataUrl(2) });

    async function rawRows() {
      const db = await openThumbDB();
      return new Promise((res) => {
        const out = [];
        const rq = db.transaction(THUMB_STORE).objectStore(THUMB_STORE).openCursor();
        rq.onsuccess = () => { const c = rq.result; if (!c) { res(out); return; } out.push([c.key, c.value]); c.continue(); };
      });
    }

    it('a big entry round-trips, and no record is over a piece', async () => {
      await idbPut('bible:mark', entry());
      expect(await idbReadAll()).toEqual({ 'bible:mark': entry() });
      expect(await idbReadAll(['bible:mark'])).toEqual({ 'bible:mark': entry() });
      const rows = await rawRows();
      expect(rows.length).toBeGreaterThan(2);
      for (const [, v] of rows.slice(1)) expect(typeof v === 'string' && v.length <= 16000).toBe(true);
    });

    it('pieces a kill left with no entry are named by their tab, so the GC sweeps them', async () => {
      const db = await openThumbDB();
      await new Promise((res) => { const tx = db.transaction(THUMB_STORE, 'readwrite'); tx.objectStore(THUMB_STORE).put('stray', 'closed-tab#chunk:0abc:00000'); tx.oncomplete = res; });
      expect(await idbAllKeys()).toEqual(['closed-tab']);
      await idbDelete('closed-tab');
      expect(await rawRows()).toEqual([]);
    });
  });
});
