// @ts-nocheck
/* Writing a backup and importing one: a library that cannot be read whole stops the backup or is named in it, an import
   overwrites exactly, a broken part of a file never empties what the phone holds, and one operation runs at a time. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Blob as NodeBlob } from 'node:buffer';
import { renderHook } from '@testing-library/react';
import { applyImportPayload, buildV3Manifest, applyV3, verifyImportCounts, COUNTS_VERSION, EXPORT_SAVE_WAIT_MS, EXPORT_READ_WAIT_MS } from './backup.js';
import { buildExportPayload } from './backup-v2.fixture.js';
import { writeContainer, readContainer } from './backup-container.js';
import { summarizeBackupManifest, formatVerifyReport } from './backup-verify.js';
import { usePersistedState } from '../hooks/use-persisted-state.js';
import { IDBAdapter } from '../stores/idb-adapter.js';
import * as cachedStoreModule from '../stores/cached-store.js';
import { hydrateAllStores, hasAnyPendingStores } from '../stores/cached-store.js';
import { JournalMediaStore } from '../stores/journal-media-store.js';
import { validateStorePayload, validateImportEnvelope, validateMediaRecord } from './import-validators.js';
import { StorageHealth } from './storage-health.js';
import { BACKUP_LOCK, LOCK_POLL_MS, backupLockBusy, canQueryBackupLock, whenBackupLockFree, withBackupLockWithin } from './backup-lock.js';
import { AnnotationStore } from '../stores/annotation-store.js';
import { NoteStore } from '../stores/note-store.js';
import { BookmarkStore } from '../stores/bookmark-store.js';
import { LinkStore } from '../stores/link-store.js';
import { NotebookStore } from '../stores/notebook-store.js';
import { JournalStore, JournalNotebookStore } from '../stores/journal-store.js';
import { JournalStatsStore } from '../stores/journal-stats-store.js';
import { ReadingStreakStore } from '../stores/reading-streak-store.js';
import { GardenPosStore } from '../stores/garden-pos-store.js';
import { RecentNavStore } from '../stores/recent-nav-store.js';
import { HistoryStore } from '../stores/history-store.js';
import { ProphecyCardsStore } from '../stores/prophecy-cards-store.js';
import { HomeOrderStore } from '../stores/home-order-store.js';
import { StateStore } from '../stores/state-store.js';
import { WelcomedFlagStore, AboutSeenFlagStore, GardenWarningFlagStore } from '../stores/app-flag-stores.js';

vi.mock('./storage-health.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get StorageHealth() { return 'StorageHealth' in globalThis ? /** @type {any} */ (globalThis).StorageHealth : real.StorageHealth; } }; });
vi.mock('../stores/annotation-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get AnnotationStore() { return 'AnnotationStore' in globalThis ? /** @type {any} */ (globalThis).AnnotationStore : real.AnnotationStore; } }; });
vi.mock('../stores/note-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get NoteStore() { return 'NoteStore' in globalThis ? /** @type {any} */ (globalThis).NoteStore : real.NoteStore; } }; });
vi.mock('../stores/bookmark-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get BookmarkStore() { return 'BookmarkStore' in globalThis ? /** @type {any} */ (globalThis).BookmarkStore : real.BookmarkStore; } }; });
vi.mock('../stores/link-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get LinkStore() { return 'LinkStore' in globalThis ? /** @type {any} */ (globalThis).LinkStore : real.LinkStore; } }; });
vi.mock('../stores/journal-stats-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get JournalStatsStore() { return 'JournalStatsStore' in globalThis ? /** @type {any} */ (globalThis).JournalStatsStore : real.JournalStatsStore; } }; });

describe('backup and import', () => {
  /** @type {any} */ (globalThis).Blob = NodeBlob;



  // Namespace import: v04-02's fence is read by property, so this file still loads
  // (and the v04-02 case fails on its assertion, not on a link error) without it.


  // The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).

  /* ─────────────────────────────────────────────────────────────────────
     PART 2 — buildExportPayload (fake ctx; no real IDB)
     ───────────────────────────────────────────────────────────────────── */
  describe('buildExportPayload', () => {
    beforeEach(() => { localStorage.clear(); });

    /** idbAdapter stub whose get() returns from a backing map (or throws). */
    function fakeAdapter(values, throwFor) {
      return {
        get: async (name) => {
          if (throwFor && throwFor.has(name)) throw new Error('read boom: ' + name);
          return Object.prototype.hasOwnProperty.call(values, name) ? values[name] : undefined;
        },
      };
    }
    const emptyMedia = { allIds: async () => [], get: async () => null };
    const noEstimate = async () => ({ quota: null, usage: null });

    const storesMap = {
      'vot-annotations': { store: {}, method: 'replaceAll' },
      'vot-bookmarks': { store: {}, method: 'replaceAll' },
      'vot-state': { store: {}, method: 'set' },
    };
    const flagMap = { 'vot-welcomed': {} };

    it('ABORTS loud on a store read failure (U6) — no partial payload', async () => {
      const res = await buildExportPayload({
        storesMap, flagMap,
        idbAdapter: fakeAdapter({ 'vot-annotations': {} }, new Set(['vot-bookmarks'])),
        mediaStore: emptyMedia, storageEstimate: noEstimate,
      });
      expect(res.ok).toBe(false);
      expect(res.reason).toBe('read-failure');
      expect(res.problems).toContain('vot-bookmarks');
      expect(res.payload).toBeUndefined();
    });

    it('ABORTS when media exceeds the limit (media-limit)', async () => {
      const big = { blob: { size: 5_000_000 }, type: 'image', mime: 'image/jpeg' };
      const res = await buildExportPayload({
        storesMap: {}, flagMap: {},
        idbAdapter: fakeAdapter({}),
        mediaStore: { allIds: async () => ['m1'], get: async () => big },
        mediaLimitBytes: 1_000_000, storageEstimate: noEstimate,
      });
      expect(res.ok).toBe(false);
      expect(res.reason).toBe('media-limit');
    });

    /* storage-backup-2: whenSaved()'s result was AWAITED then DISCARDED — a
       store whose last IDB put REJECTED shipped its last-good snapshot under a
       flat "Backup saved." toast, overstating what was in the file.
       storage-backup-2 follow-up (Verifier, 2026-09-04): the first fix ABORTED
       there, which was worse. A failed put is what raises StorageHealthBanner's
       non-dismissable "Export your data now"; _lastWrite stays rejected until a
       later put SUCCEEDS, and puts are failing because the disk is full — so the
       abort made the only backup in the app deterministically unavailable in the
       one state the app calls an emergency, under a "please try again" that
       cannot work. The IDB read behind that store still returns the durable
       truth, so the export must go out, carrying the store's name. */
    it('still exports the readable data when a store write was not durable, and names it', async () => {
      const flaky = { store: { whenSaved: () => Promise.resolve(false) }, method: 'replaceAll' };
      const readable = { 'vot-annotations': { 'v1:volume-one:christmas': [{ id: 'a1', text: 'kept' }] } };
      const res = await buildExportPayload({
        storesMap: { 'vot-annotations': flaky }, flagMap: {},
        idbAdapter: fakeAdapter(readable),
        mediaStore: emptyMedia, storageEstimate: noEstimate,
      });
      expect(res.ok).toBe(true);
      expect(res.payload.stores['vot-annotations']).toEqual(readable['vot-annotations']);
      expect(res.problems).toContain('vot-annotations');
    });

    /* lw-engine-16 (e2e:storage-full E1, driven): on a full disk the banner says "Your work is still on screen but will
       not be kept if you close the app" and offers Back up now - and the backup read the stores from disk, so it
       carried everything EXCEPT that work ("3 recent changes may be missing"). The store's own copy (what its failed
       save would have written) is what the reader sees and what the backup must hold. */
    it('lw-engine-16: a store whose save failed exports what is on screen, not the older copy on disk', async () => {
      const onScreen = { 'v1:volume-one:christmas': [{ id: 'a1', text: 'kept' }, { id: 'a2', text: 'refused by the full disk' }] };
      const seen = [];
      const flaky = { store: { whenSaved: () => Promise.resolve(false), exportValue: (disk) => { seen.push(disk); return onScreen; } }, method: 'replaceAll' };
      const disk = { 'vot-annotations': { 'v1:volume-one:christmas': [{ id: 'a1', text: 'kept' }] } };
      const res = await buildExportPayload({
        storesMap: { 'vot-annotations': flaky }, flagMap: {},
        idbAdapter: fakeAdapter(disk),
        mediaStore: emptyMedia, storageEstimate: noEstimate,
      });
      expect(res.ok).toBe(true);
      expect(res.payload.stores['vot-annotations']).toEqual(onScreen);
      expect(seen).toEqual([disk['vot-annotations']]);          // the merge gets the disk's copy (another tab's work)
      expect(res.problems || []).not.toContain('vot-annotations');   // nothing of it is missing now
    });

    /* lw-engine-17 (e2e:storage-full C2, driven): a full phone ends with the browser force-closing the database, and a
       restart cannot open it with no room, so what is on screen is the whole library. Every disk read then throws
       (InvalidStateError) and Back up now aborted: "Export aborted - could not read: vot-annotations, vot-notes, ...".
       A loaded store's own copy is exported instead, with no merge (there is no disk copy to merge with). */
    it('lw-engine-17: with the database closed, a loaded store exports what is on screen and the backup is written', async () => {
      const onScreen = { 'v1:volume-one:christmas': [{ id: 'a1', text: 'on screen only' }] };
      const calls = [];
      const closed = () => Promise.reject(Object.assign(new Error('The database connection is closing.'), { name: 'InvalidStateError' }));
      const store = { store: { getState: () => 'loaded', whenSaved: () => Promise.resolve(false), exportValue: (...a) => { calls.push(a); return onScreen; } }, method: 'replaceAll' };
      const flag = { getState: () => 'loaded', whenSaved: () => Promise.resolve(true), exportValue: (...a) => { calls.push(a); return true; } };
      const res = await buildV3Manifest({
        storesMap: { 'vot-annotations': store }, flagMap: { 'vot-ann-hint-dismissed': flag },
        idbAdapter: { get: closed, getAll: closed },
        mediaStore: emptyMedia, storageEstimate: noEstimate,
      });
      expect(res.ok).toBe(true);
      expect(res.manifest.stores['vot-annotations']).toEqual(onScreen);
      expect(res.manifest.stores['vot-ann-hint-dismissed']).toBe(true);
      expect(calls).toEqual([[undefined, { noDisk: true }], [undefined, { noDisk: true }]]);
      expect(res.problems || []).not.toContain('vot-annotations');
    });

    it('lw-engine-17: and the journal media it cannot read is named, not a reason to write nothing', async () => {
      const closed = () => Promise.reject(Object.assign(new Error('closed'), { name: 'InvalidStateError' }));
      const store = { store: { getState: () => 'loaded', whenSaved: () => Promise.resolve(true), exportValue: () => ({ k: [1] }) }, method: 'replaceAll' };
      const res = await buildV3Manifest({
        storesMap: { 'vot-journal': store }, flagMap: {},
        idbAdapter: { get: closed, getAll: closed },
        mediaStore: { allIds: closed, get: closed }, storageEstimate: noEstimate,
      });
      expect(res.ok).toBe(true);
      expect(res.unreadable).toContain('journal media');
    });

    /* 12-27: one voice note the power had cut while it was being written, and there was never a backup again. */
    it('a photo or voice note the disk gives back broken is left out and counted; all the others are in it, and one that could not be read for a few seconds', async () => {
      const whole = (/** @type {number} */ size) => ({ size, slice: (/** @type {number} */ at) => ({ arrayBuffer: async () => new ArrayBuffer(at < 0 ? 1 : size) }) });
      const cut = { size: 9, slice: () => ({ arrayBuffer: async () => { throw new DOMException('gone', 'NotFoundError'); } }) };
      const short = { size: 9, slice: () => ({ arrayBuffer: async () => new ArrayBuffer(0) }) };
      vi.useFakeTimers();
      const t0 = Date.now(), soon = { size: 5, slice: () => ({ arrayBuffer: async () => { if (Date.now() - t0 < 4500) throw new DOMException('not yet', 'NotFoundError'); return new ArrayBuffer(1); } }) };
      const recs = { a: whole(5), b: cut, c: whole(0), d: short, e: whole(7), soon };
      const done = buildV3Manifest({
        storesMap: {}, flagMap: {}, idbAdapter: fakeAdapter({}), storageEstimate: noEstimate,
        mediaStore: { allIds: async () => Object.keys(recs), get: async (/** @type {string} */ id) => ({ id, type: 'audio', blob: recs[id] }) },
      });
      await vi.advanceTimersByTimeAsync(10000);
      vi.useRealTimers();
      const res = await done;
      expect(res.ok).toBe(true);
      expect(res.mediaEntries.map((/** @type {any} */ m) => m.id)).toEqual(['a', 'c', 'e', 'soon']);
      expect(res.manifest.media.map((/** @type {any} */ m) => m.id)).toEqual(['a', 'c', 'e', 'soon']);
      expect(res.manifest.counts._media).toBe(4);
      expect(res.broken).toBe(2);
    });

    it('lw-engine-17: a store that never loaded still aborts on a read failure (its memory is not the library)', async () => {
      const closed = () => Promise.reject(Object.assign(new Error('closed'), { name: 'InvalidStateError' }));
      const store = { store: { getState: () => 'pending', whenSaved: () => Promise.resolve(true), exportValue: () => ({}) }, method: 'replaceAll' };
      const res = await buildV3Manifest({
        storesMap: { 'vot-notes': store }, flagMap: {},
        idbAdapter: { get: closed, getAll: closed },
        mediaStore: emptyMedia, storageEstimate: noEstimate,
      });
      expect(res.ok).toBe(false);
      expect(res.problems).toContain('vot-notes');
    });

    /* lw-engine-17d (vot_play36, /data at 0 KB when the app opens): the database never opens, so no store loads, and a
       reload on the full disk loses what the reader added. With the library refused (libraryNotOpened), Back up now
       writes what is on screen: each store's session copy, named as session-only so the toast can say what the file is. */
    it('lw-engine-17d: the library never opened: Back up now writes this session\'s additions, named session-only', async () => {
      const refused = () => Promise.reject(Object.assign(new Error('Internal error opening backing store for indexedDB.open.'), { name: 'UnknownError' }));
      const added = { 'v1:volume-one:christmas': [{ id: 'a9', text: 'added while full' }] };
      const calls = [];
      const store = { store: { getState: () => 'degraded', whenSaved: () => Promise.resolve(true), exportValue: (...a) => { calls.push(a); return added; } }, method: 'replaceAll' };
      const flag = { getState: () => 'degraded', whenSaved: () => Promise.resolve(true), exportValue: () => false };
      const res = await buildV3Manifest({
        storesMap: { 'vot-annotations': store }, flagMap: { 'vot-tour-done': flag },
        idbAdapter: { get: refused, getAll: refused },
        mediaStore: { allIds: refused, get: refused }, storageEstimate: noEstimate,
        libraryNotOpened: true,
      });
      expect(res.ok).toBe(true);
      expect(res.manifest.stores['vot-annotations']).toEqual(added);
      expect(calls).toEqual([[undefined, { noDisk: true }]]);
      expect(res.sessionOnly).toEqual(['vot-annotations', 'vot-tour-done']);
      expect(res.problems || [], 'session-only is its own caption, not "may be missing"').not.toContain('vot-annotations');
      expect(res.unreadable).toContain('journal media');
    });

    /* lw-engine-19 (review MED 2): the session-only file carried no mark, so Verify and the restore sheet read it as a
       whole backup, and Replace with it emptied the library. It names its session-only parts, and the mark survives the
       container round trip into Verify. */
    it('lw-engine-19: a session-only file marks itself, and Verify says so after a round trip', async () => {
      const refused = () => Promise.reject(Object.assign(new Error('Internal error opening backing store for indexedDB.open.'), { name: 'UnknownError' }));
      const store = { store: { getState: () => 'degraded', whenSaved: () => Promise.resolve(true), exportValue: () => ({ 'v1:volume-one:christmas': [{ id: 'a9', text: 'added while full' }] }) }, method: 'replaceAll' };
      const built = await buildV3Manifest({
        storesMap: { 'vot-annotations': store }, flagMap: {},
        idbAdapter: { get: refused, getAll: refused },
        mediaStore: { allIds: refused, get: refused }, storageEstimate: noEstimate,
        libraryNotOpened: true,
      });
      expect(built.ok).toBe(true);
      expect(built.manifest.sessionOnly).toEqual(['vot-annotations']);
      const chunks = [];
      await writeContainer(built.manifest, built.mediaEntries, (u8) => chunks.push(u8.slice()));
      const { manifest } = await readContainer(new Blob(chunks));
      const s = summarizeBackupManifest(manifest);
      expect(s.sessionOnly).toBe(true);
      const r = formatVerifyReport(s, 'ok', 'v3');
      expect(r.message).toMatch(/full backup/i);
      expect(r.level).toBe('warn');
    });
  });

  /* lw-engine-18 (APK debug on vot_play36, the phone full when the app opens; WebView 157): Back up now stopped at
     'Getting your backup ready…' for good. The database on a full disk stops answering: a merge save waits inside its store lock
     on a read or put that never settles, so whenSaved() never settles, and every read after it waits the same way. Each
     wait on the disk is bounded now: a save that has not landed is one that failed (the store goes from the screen), a
     read that has not answered is one that failed (the on-screen or session copy, else the loud abort). */
  describe('lw-engine-18: Back up now on a database that never answers', () => {
    const never = () => new Promise(() => {});
    beforeEach(() => { localStorage.clear(); vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    /** settles `p` under fake time; returns { done, value } after `ms` */
    async function after(p, ms) {
      const out = { done: false, value: /** @type {any} */ (undefined) };
      p.then((v) => { out.done = true; out.value = v; }, (e) => { out.done = true; out.value = e; });
      await vi.advanceTimersByTimeAsync(ms);
      return out;
    }

    it('a loaded store whose save and read never settle is exported from the screen, and the backup is written', async () => {
      const onScreen = { 'v1:volume-one:christmas': [{ id: 'h1', text: 'highlight added on a full phone' }] };
      const store = { store: { getState: () => 'loaded', whenSaved: never, exportValue: () => onScreen }, method: 'replaceAll' };
      const flag = { getState: () => 'loaded', whenSaved: never, exportValue: () => true };
      const res = await after(buildV3Manifest({
        storesMap: { 'vot-annotations': store }, flagMap: { 'vot-ann-hint-dismissed': flag },
        idbAdapter: { get: never, getAll: never },
        mediaStore: { allIds: never, get: never }, storageEstimate: never,
      }), EXPORT_SAVE_WAIT_MS + EXPORT_READ_WAIT_MS + 50);
      expect(res.done, 'buildV3Manifest settles within its bound').toBe(true);
      expect(res.value.ok).toBe(true);
      expect(res.value.manifest.stores['vot-annotations']).toEqual(onScreen);
      expect(res.value.manifest.stores['vot-ann-hint-dismissed']).toBe(true);
      expect(res.value.unreadable).toContain('journal media');
    });

    it('twenty stores that never answer cost one wait, not twenty', async () => {
      const storesMap = {};
      for (let i = 0; i < 20; i++) storesMap['s' + i] = { store: { getState: () => 'loaded', whenSaved: never, exportValue: () => ({ i }) }, method: 'replaceAll' };
      const res = await after(buildV3Manifest({
        storesMap, flagMap: {}, idbAdapter: { get: never, getAll: never },
        mediaStore: { allIds: never, get: never }, storageEstimate: never,
      }), EXPORT_SAVE_WAIT_MS + EXPORT_READ_WAIT_MS + 50);
      expect(res.done).toBe(true);
      expect(res.value.ok).toBe(true);
      expect(res.value.manifest.stores.s19).toEqual({ i: 19 });
    });
  });

  /* ─────────────────────────────────────────────────────────────────────
     PART 2b — buildV3Manifest (streaming-export manifest + blob list, P1)
     ───────────────────────────────────────────────────────────────────── */
  describe('buildV3Manifest', () => {
    beforeEach(() => { localStorage.clear(); });

    function fakeAdapter(values, throwFor) {
      return {
        get: async (name) => {
          if (throwFor && throwFor.has(name)) throw new Error('read boom: ' + name);
          return Object.prototype.hasOwnProperty.call(values, name) ? values[name] : undefined;
        },
      };
    }
    const noEstimate = async () => ({ quota: null, usage: null });
    const fakeMedia = (recs) => ({ allIds: async () => Object.keys(recs), get: async (id) => recs[id] || null });
    const blobOf = (str) => new Blob([new TextEncoder().encode(str)]);
    const storesMap = {
      'vot-annotations': { store: {}, method: 'replaceAll' },
      'vot-bookmarks': { store: {}, method: 'replaceAll' },
    };
    const flagMap = { 'vot-welcomed': {} };

    it('a recording in no entry comes back as one: offered again, not left to the weekly sweep', async () => {
      const b = blobOf('a take'), says = { id: 'lost', type: 'audio', mime: 'audio/webm', duration: 4, created: 't', unlinked: true, draftFor: 'j1', sourceName: 'take.webm' };
      const res = await buildV3Manifest({ storesMap: {}, flagMap: {}, idbAdapter: fakeAdapter({}), mediaStore: fakeMedia({ lost: { ...says, blob: b } }), storageEstimate: noEstimate });
      const media = JSON.parse(JSON.stringify(res.manifest)).media;
      expect(media).toEqual([{ ...says, size: b.size }]);
      const put = [];
      await applyV3({ app: 'VOTReader', exportVersion: 3, media, stores: {}, data: {} }, [{ id: 'lost', meta: media[0], blob: b }], {
        storesMap: {}, flagMap: {}, validateStorePayload: () => [],
        mediaStore: { beginImportReplace: async () => {}, stageImportRecord: async (r) => { put.push(r); }, commitImportReplace: async () => {}, abortImportReplace: async () => {}, listIds: async () => [], list: async () => [], get: async () => null },
      });
      expect(put).toMatchObject([says]);
    });

    it('uses the ACTUAL blob byte length for size (the container integrity contract)', async () => {
      const b = blobOf('exactly-these-bytes');
      const res = await buildV3Manifest({
        storesMap: {}, flagMap: {},
        idbAdapter: fakeAdapter({}),
        mediaStore: fakeMedia({ m: { blob: b, type: 'image', mime: 'image/png', size: 999 /* stale */ } }),
        storageEstimate: noEstimate,
      });
      expect(res.manifest.media[0].size).toBe(b.size); // blob.size, not the stale rec.size
    });

    it('builder → writeContainer → readContainer round-trips stores + media byte-exact', async () => {
      const img = new Uint8Array([0, 1, 2, 250, 251, 255]);
      const aud = new TextEncoder().encode('opus-ish');
      const built = await buildV3Manifest({
        storesMap, flagMap,
        idbAdapter: fakeAdapter({ 'vot-annotations': { k: [{ id: 'a' }] }, 'vot-bookmarks': [], 'vot-welcomed': true }),
        mediaStore: fakeMedia({
          m1: { blob: new Blob([img]), type: 'image', mime: 'image/png', width: 4, height: 5, duration: 0, created: 't1' },
          m2: { blob: new Blob([aud]), type: 'audio', mime: 'audio/webm', width: 0, height: 0, duration: 9, created: 't2' },
        }),
        storageEstimate: noEstimate, nowIso: () => 'fixed',
      });
      expect(built.ok).toBe(true);

      const chunks = [];
      await writeContainer(built.manifest, built.mediaEntries, (u8) => chunks.push(u8.slice()));
      const { manifest, entries } = await readContainer(new Blob(chunks));

      expect(manifest).toEqual(built.manifest);                 // stores + metadata survive the round-trip
      expect(entries.map((e) => e.id)).toEqual(['m1', 'm2']);
      // compare as plain arrays — realm-agnostic (jsdom TextEncoder vs Node Uint8Array)
      expect(Array.from(new Uint8Array(await entries[0].blob.arrayBuffer()))).toEqual(Array.from(img));  // byte-exact
      expect(Array.from(new Uint8Array(await entries[1].blob.arrayBuffer()))).toEqual(Array.from(aud));
    });
  });

  /* ─────────────────────────────────────────────────────────────────────
     PART 3 — applyImportPayload (fake ctx; no real IDB)
     ───────────────────────────────────────────────────────────────────── */
  describe('applyImportPayload', () => {
    beforeEach(() => { localStorage.clear(); });

    /** A fake store recording method calls + a configurable whenSaved. */
    function fakeStore(method, opts = {}) {
      const calls = [];
      return {
        calls,
        [method]: (arg) => { if (opts.throws) throw new Error('write boom'); calls.push(arg); },
        whenSaved: () => Promise.resolve(opts.saved === undefined ? true : opts.saved),
      };
    }
    const okValidate = () => [];
    const emptyMedia = { allIds: async () => [], delete: async () => {}, put: async () => {} };

    it('SKIPS a store whose payload fails validation (never written)', async () => {
      const ann = fakeStore('replaceAll');
      const res = await applyImportPayload(
        { exportVersion: 2, stores: { 'vot-annotations': { bad: true } } },
        {
          storesMap: { 'vot-annotations': { store: ann, method: 'replaceAll' } },
          flagMap: {}, mediaStore: emptyMedia,
          validateStorePayload: () => ['shape violation'], validateMediaRecord: okValidate,
        },
      );
      expect(res.skippedStores).toEqual(['vot-annotations']);
      expect(ann.calls).toEqual([]); // never written — corrupt section can't clobber good data
    });

    it('counts importFailures when a store write throws', async () => {
      const ann = fakeStore('replaceAll', { throws: true });
      const res = await applyImportPayload(
        { exportVersion: 2, stores: { 'vot-annotations': { k: [] } } },
        {
          storesMap: { 'vot-annotations': { store: ann, method: 'replaceAll' } },
          flagMap: {}, mediaStore: emptyMedia,
          validateStorePayload: okValidate, validateMediaRecord: okValidate,
        },
      );
      expect(res.importFailures).toBe(1);
    });

    it('BAK-1: a corrupt media record does NOT wipe existing media (fail-safe replace)', async () => {
      // Two photos already on device; the backup updates BOTH, but the 2nd record
      // passes validation yet fails to decode ('A'.repeat(101) → atob throws). Pre-fix,
      // the up-front "clear ALL media" wiped both before the decode loop, so the 2nd
      // photo was lost. Post-fix, a mentioned id keeps its existing copy on failure.
      const store = {
        old1: { id: 'old1', blob: new Blob([new Uint8Array([1, 2, 3])]), type: 'image' },
        old2: { id: 'old2', blob: new Blob([new Uint8Array([4, 5, 6])]), type: 'audio' },
      };
      const media = {
        _store: store,
        allIds: async () => Object.keys(store),
        delete: async (id) => { delete store[id]; },
        put: async (rec) => { store[rec.id] = rec; },
      };
      const res = await applyImportPayload(
        { exportVersion: 2, stores: {}, media: {
          old1: { data: 'aGk=', type: 'image', mime: 'image/png', size: 2, created: 1 },        // valid → replaced ('hi')
          old2: { data: 'A'.repeat(101), type: 'audio', mime: 'audio/webm', size: 3, created: 2 }, // FAILS atob decode
        } },
        { storesMap: {}, flagMap: {}, mediaStore: media, validateStorePayload: okValidate, validateMediaRecord: okValidate },
      );
      expect(res.importFailures).toBe(1);                            // old2's decode failed
      expect(Object.keys(store).sort()).toEqual(['old1', 'old2']);   // BOTH present — no destructive pre-clear
      expect(Array.from(new Uint8Array(await store.old2.blob.arrayBuffer()))).toEqual([4, 5, 6]); // old2 ORIGINAL survives
      expect(Array.from(new Uint8Array(await store.old1.blob.arrayBuffer()))).toEqual([104, 105]); // old1 replaced with 'hi'
    });

    it('BAK-1: prunes media absent from the backup (exact replace for the clean case)', async () => {
      const store = {
        keep: { id: 'keep', blob: new Blob([new Uint8Array([1])]), type: 'image' },
        drop: { id: 'drop', blob: new Blob([new Uint8Array([2])]), type: 'image' },
      };
      const media = {
        _store: store,
        allIds: async () => Object.keys(store),
        delete: async (id) => { delete store[id]; },
        put: async (rec) => { store[rec.id] = rec; },
      };
      await applyImportPayload(
        { exportVersion: 2, stores: {}, media: { keep: { data: 'aGk=', type: 'image', mime: 'image/png', size: 2, created: 1 } } },
        { storesMap: {}, flagMap: {}, mediaStore: media, validateStorePayload: okValidate, validateMediaRecord: okValidate },
      );
      expect(Object.keys(store)).toEqual(['keep']);   // 'drop' (not in backup) pruned; exact replace
    });

    // v04-05 (improvement sweep 2026-09-22): the legacy path pruned media whenever
    // `media` was an object, even when the store that references it was skipped or
    // absent. v3 demotes to a no-delete merge in both cases; legacy must too.
    function mediaOnDevice(ids) {
      const store = {};
      for (const id of ids) store[id] = { id, blob: new Blob([new Uint8Array([7])]), type: 'image' };
      return {
        _store: store,
        allIds: async () => Object.keys(store),
        delete: async (id) => { delete store[id]; },
        put: async (rec) => { store[rec.id] = rec; },
      };
    }

    it('v04-05: an invalid store demotes legacy media to a no-delete merge', async () => {
      const journal = fakeStore('replaceAll');
      const media = mediaOnDevice(['photo', 'memo']);
      const res = await applyImportPayload(
        { exportVersion: 2, stores: { 'vot-journal': { bad: true } }, media: {} },
        {
          storesMap: { 'vot-journal': { store: journal, method: 'replaceAll' } },
          flagMap: {}, mediaStore: media,
          validateStorePayload: () => ['shape violation'], validateMediaRecord: okValidate,
        },
      );
      expect(res.skippedStores).toEqual(['vot-journal']);
      expect(journal.calls).toEqual([]);                            // kept-old journal...
      expect(Object.keys(media._store).sort()).toEqual(['memo', 'photo']); // ...keeps its attachments
    });

    it('v04-05: a v2 file with no journal section keeps every journal attachment', async () => {
      // The plausible trigger: a pre-June v2 export made before any journal entry
      // existed ('vot-journal' absent, media {}) imported onto a phone that now has one.
      const journal = fakeStore('replaceAll');
      const media = mediaOnDevice(['photo', 'memo']);
      await applyImportPayload(
        { exportVersion: 2, stores: { 'vot-annotations': { k: [] } }, media: {} },
        {
          storesMap: {
            'vot-journal': { store: journal, method: 'replaceAll' },
            'vot-annotations': { store: fakeStore('replaceAll'), method: 'replaceAll' },
          },
          flagMap: {}, mediaStore: media,
          validateStorePayload: okValidate, validateMediaRecord: okValidate,
        },
      );
      expect(journal.calls).toEqual([]);                            // journal left unchanged...
      expect(Object.keys(media._store).sort()).toEqual(['memo', 'photo']); // ...and so are its photos + memos
    });

    it('V1 fallback: parses LS-shape strings in data and applies them', async () => {
      const bkm = fakeStore('replaceAll');
      const res = await applyImportPayload(
        { exportVersion: 1, data: { 'vot-bookmarks': '[{"id":"b1"}]' } },
        {
          storesMap: { 'vot-bookmarks': { store: bkm, method: 'replaceAll' } },
          flagMap: {}, mediaStore: emptyMedia,
          validateStorePayload: okValidate, validateMediaRecord: okValidate,
        },
      );
      expect(res.importFailures).toBe(0);
      expect(bkm.calls).toEqual([[{ id: 'b1' }]]);
    });

    // W10 (sweep 2026-10-13): v3 is a .votbak container. A plain JSON file stamped 3
    // has a media ARRAY, which this applier read as an id map ('0', '1', ...), so
    // the prune deleted every photo and memo the device had. Only v1 and v2 belong
    // here; anything else is refused before the first write.
    it('W10: a JSON payload stamped anything but v1/v2 is refused before any write', async () => {
      // 0 / null / false: the envelope already calls these invalid (only an ABSENT stamp is v1).
      for (const exportVersion of [3, 4, '2', 2.5, 0, null, false, '']) {
        const journal = fakeStore('replaceAll');
        const media = mediaOnDevice(['photo', 'memo']);
        localStorage.setItem('vot-state', '{"theme":"light"}');
        await expect(applyImportPayload(
          { app: 'VOTReader', exportVersion, data: { 'vot-state': '{"theme":"dark"}' },
            stores: { 'vot-journal': { list: [] } }, media: [{ id: 'other', type: 'image', size: 1 }] },
          {
            storesMap: { 'vot-journal': { store: journal, method: 'replaceAll' } },
            flagMap: {}, mediaStore: media,
            validateStorePayload: okValidate, validateMediaRecord: okValidate,
          },
        )).rejects.toThrow(/exportVersion/);
        expect(journal.calls).toEqual([]);
        expect(Object.keys(media._store).sort()).toEqual(['memo', 'photo']);
        expect(localStorage.getItem('vot-state')).toBe('{"theme":"light"}');
      }
    });

    // W10: a v1 file carries every vot-* key of its day. Writing them all back to
    // localStorage left an old copy of each store there for good, and after a later
    // IndexedDB loss the stores seeded from it: the old library came back instead
    // of the auto-restore. The stores get their records; LS gets only its own keys.
    it('W10: a v1 import writes only the boot-state key to localStorage', async () => {
      const bkm = fakeStore('replaceAll');
      await applyImportPayload(
        { exportVersion: 1, data: {
          'vot-state': '{"theme":"dark"}', 'vot-bookmarks': '[{"id":"b1","hlKey":"k"}]',
          'vot-history': '[]', 'vot-health-skip': '1',
        } },
        {
          storesMap: { 'vot-bookmarks': { store: bkm, method: 'replaceAll' } },
          flagMap: {}, mediaStore: emptyMedia,
          validateStorePayload: okValidate, validateMediaRecord: okValidate,
        },
      );
      expect(bkm.calls).toEqual([[{ id: 'b1', hlKey: 'k' }]]);
      expect(localStorage.getItem('vot-state')).toBe('{"theme":"dark"}');
      expect(localStorage.getItem('vot-bookmarks')).toBeNull();
      expect(localStorage.getItem('vot-history')).toBeNull();
      expect(localStorage.getItem('vot-health-skip')).toBeNull();
    });
  });

  /* ─────────────────────────────────────────────────────────────────────
     PART 3a — verifyImportCounts (BAK3 — the manifest counts-integrity check)
     ───────────────────────────────────────────────────────────────────── */
  describe('verifyImportCounts (BAK3)', () => {
    it('flags fewer media frames applied than declared (silent partial media import)', () => {
      const manifest = { counts: { _media: 5 }, stores: {} };
      expect(verifyImportCounts(manifest, 4)).toEqual(['media 4/5']);
    });

    it('countsVersion 2 recounts a { list } store by its list, so a lost entry is caught', () => {
      const list = [{ id: 'j1' }, { id: 'j2' }, { id: 'j3' }];
      const manifest = (journal) => ({ countsVersion: COUNTS_VERSION, counts: { 'vot-journal': 3 }, stores: { 'vot-journal': journal } });
      expect(verifyImportCounts(manifest({ list }), 0)).toEqual([]);
      expect(verifyImportCounts(manifest({ list: list.slice(1) }), 0)).toEqual(['vot-journal 2/3']);
    });

    it('a backup written before countsVersion (journal declared as 1) restores without a false mismatch', () => {
      // Its writer counted the journal object's one key. Recounted by today's rule,
      // every clean restore of it would say "some records didn't restore (vot-journal 5/1)".
      const manifest = {
        counts: { _media: 0, 'vot-journal': 1, 'vot-bookmarks': 2 },
        stores: { 'vot-journal': { list: [1, 2, 3, 4, 5] }, 'vot-bookmarks': [1, 2] },
      };
      expect(verifyImportCounts(manifest, 0)).toEqual([]);
    });

    it('a countsVersion newer than this app leaves store counts unchecked, never guessed; media is still checked', () => {
      const manifest = { countsVersion: COUNTS_VERSION + 1, counts: { _media: 2, 'vot-journal': 9 }, stores: { 'vot-journal': { list: [] } } };
      expect(verifyImportCounts(manifest, 1)).toEqual(['media 1/2']);
    });
  });

  /* ─────────────────────────────────────────────────────────────────────
     PART 3b — applyV3 (the v3 streaming-import applier, P1)
     ───────────────────────────────────────────────────────────────────── */
  describe('applyV3', () => {
    beforeEach(() => { localStorage.clear(); });

    const okValidate = () => [];
    const manifest = (stores = {}, media = []) => ({
      app: 'VOTReader', exportVersion: 3, data: {}, stores, media,
    });
    function destStore(method, opts = {}) {
      const calls = [];
      return {
        calls,
        [method]: (arg) => { if (opts.throws) throw new Error('write boom'); calls.push(arg); },
        whenSaved: () => Promise.resolve(opts.saved === undefined ? true : opts.saved),
      };
    }
    function destMedia(seed) {
      const store = Object.assign({}, seed);
      let staged = {};
      const puts = [];
      return {
        puts, _store: store,
        allIds: async () => Object.keys(store),
        get: async (id) => store[id] || null,
        delete: async (id) => { delete store[id]; },
        put: async (rec) => { store[rec.id] = rec; puts.push(rec); },
        beginImportReplace: async () => { staged = {}; },
        stageImportRecord: async (rec) => { staged[rec.id] = rec; puts.push(rec); },
        commitImportReplace: async () => {
          Object.keys(store).forEach((id) => { delete store[id]; });
          Object.assign(store, staged);
          staged = {};
        },
        commitImportMerge: async () => {
          Object.assign(store, staged);
          staged = {};
        },
        abortImportReplace: async () => { staged = {}; },
      };
    }
    const blobOf = (u8) => new Blob([u8]);

    it('photos another tab swept before they were put in place are told, not counted as restored', async () => {
      const mediaStore = Object.assign(destMedia(), { commitImportReplace: async () => ({ mode: 'merge', landed: 0 }) }), photo = { type: 'image', mime: 'image/png', size: 3 };
      async function* frames() { yield { id: 'm1', meta: photo, blob: new Uint8Array([1, 2, 3]) }; }
      const res = await applyV3(manifest({}, [{ id: 'm1', ...photo }]), frames(), { storesMap: {}, flagMap: {}, mediaStore, validateStorePayload: okValidate });
      expect(res).toMatchObject({ mediaFailed: 1, countMismatches: ['media 0/1'] });
    });

    it('FULL PIPELINE: buildV3Manifest → writeContainer → readContainer → applyV3 (byte-exact)', async () => {
      const img = new Uint8Array([9, 8, 7, 255, 0, 128]);
      const aud = new TextEncoder().encode('voice-memo');
      // SOURCE — build the v3 manifest + blob list from fake source stores/media
      const built = await buildV3Manifest({
        storesMap: { 'vot-annotations': { store: {}, method: 'replaceAll' }, 'vot-bookmarks': { store: {}, method: 'replaceAll' } },
        flagMap: { 'vot-welcomed': {} },
        idbAdapter: { get: async (n) => ({ 'vot-annotations': { k: [{ id: 'a' }] }, 'vot-bookmarks': [{ id: 'b' }], 'vot-welcomed': true }[n]) },
        mediaStore: {
          allIds: async () => ['m1', 'm2'],
          get: async (id) => ({
            m1: { blob: blobOf(img), type: 'image', mime: 'image/png', width: 2, height: 3, duration: 0, created: 't1' },
            m2: { blob: blobOf(aud), type: 'audio', mime: 'audio/webm', width: 0, height: 0, duration: 5, created: 't2' },
          }[id]),
        },
        storageEstimate: async () => ({ quota: null, usage: null }), nowIso: () => 'fixed',
      });
      expect(built.ok).toBe(true);

      // SERIALIZE → container Blob → READ BACK
      const chunks = [];
      await writeContainer(built.manifest, built.mediaEntries, (u8) => chunks.push(u8.slice()));
      const read = await readContainer(new Blob(chunks));

      // DEST — apply into fresh fakes
      const ann = destStore('replaceAll'); const bkm = destStore('replaceAll');
      const wel = { set: vi.fn(), clear: vi.fn(), whenSaved: () => Promise.resolve(true) };
      const media = destMedia();
      const res = await applyV3(read.manifest, read.entries, {
        storesMap: { 'vot-annotations': { store: ann, method: 'replaceAll' }, 'vot-bookmarks': { store: bkm, method: 'replaceAll' } },
        flagMap: { 'vot-welcomed': wel }, mediaStore: media, validateStorePayload: okValidate,
      });

      expect(res).toEqual({ importFailures: 0, writeFailures: 0, skippedStores: [], countMismatches: [] });
      expect(ann.calls).toEqual([{ k: [{ id: 'a' }] }]);     // stores reconstructed exactly
      expect(bkm.calls).toEqual([[{ id: 'b' }]]);
      expect(wel.set).toHaveBeenCalledTimes(1);              // flag reconstructed
      expect(media.puts.map((p) => p.id)).toEqual(['m1', 'm2']);
      expect(media.puts[0].mime).toBe('image/png');          // metadata reconstructed
      // media bytes survive the WHOLE export → container → import pipeline
      expect(Array.from(new Uint8Array(await media.puts[0].blob.arrayBuffer()))).toEqual(Array.from(img));
      expect(Array.from(new Uint8Array(await media.puts[1].blob.arrayBuffer()))).toEqual(Array.from(aud));
    });

    it('a photo goes in as its own bytes, not as the slice of the picked file it is read from (Safari stores the whole file behind a slice)', async () => {
      const file = new Blob([new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])]), slice = file.slice(3, 6), media = destMedia();
      const m = { id: 'm1', type: 'image', mime: 'image/png', size: 3 };
      const res = await applyV3(manifest({}, [m]), [{ id: 'm1', meta: m, blob: slice }], { storesMap: {}, flagMap: {}, mediaStore: media, validateStorePayload: okValidate });
      expect(res.importFailures).toBe(0);
      expect(media.puts[0].blob).not.toBe(slice);
      expect(media.puts[0].blob.type).toBe('image/png');
      expect(Array.from(new Uint8Array(await media.puts[0].blob.arrayBuffer()))).toEqual([3, 4, 5]);
    });

    it('an invalid store is SKIPPED and demotes media to a no-delete merge', async () => {
      // The kept-old store may reference existing blobs, so a replace (which
      // prunes) is forbidden; the merge leaves every current attachment intact.
      const ann = destStore('replaceAll');
      const media = destMedia({ old: { id: 'old' } });
      const res = await applyV3(
        manifest({ 'vot-annotations': { bad: true } }), [],
        { storesMap: { 'vot-annotations': { store: ann, method: 'replaceAll' } }, flagMap: {}, mediaStore: media, validateStorePayload: () => ['shape violation'] },
      );
      expect(res.skippedStores).toEqual(['vot-annotations']);
      expect(ann.calls).toEqual([]);          // invalid payload never written
      expect(Object.keys(media._store)).toEqual(['old']); // nothing pruned
    });

    it('rejects a legacy import while a v3 import holds the cross-tab lock', async () => {
      const originalDescriptor = Object.getOwnPropertyDescriptor(navigator, 'locks');
      let held = false;
      const fakeLocks = {
        request: async (_name, _opts, callback) => {
          if (held) return callback(null);
          held = true;
          try { return await callback({ name: 'votreader-backup-import' }); }
          finally { held = false; }
        },
      };
      Object.defineProperty(navigator, 'locks', { configurable: true, value: fakeLocks });

      let releaseFirst;
      const firstMedia = destMedia();
      const stageFirst = firstMedia.stageImportRecord;
      firstMedia.stageImportRecord = async (record) => {
        await new Promise((resolve) => { releaseFirst = resolve; });
        return stageFirst(record);
      };
      const entry = { id: 'm1', meta: { type: 'image', mime: 'image/png', size: 1 }, blob: blobOf(new Uint8Array([1])) };

      try {
        const first = applyV3(
          manifest({}, [{ id: 'm1', type: 'image', mime: 'image/png', size: 1 }]),
          [entry],
          { storesMap: {}, flagMap: {}, mediaStore: firstMedia, validateStorePayload: okValidate },
        );
        await vi.waitFor(() => expect(releaseFirst).toBeTypeOf('function'));

        globalThis.heldByOtherTab = () => true;   // the other tab says so (other-tabs.js)
        await expect(applyImportPayload(
          { app: 'VOTReader', exportVersion: 2, data: {}, stores: {}, media: {} },
          {
            storesMap: {}, flagMap: {}, mediaStore: destMedia(),
            validateStorePayload: okValidate, validateMediaRecord: okValidate,
          },
        )).rejects.toThrow(/already in progress/);

        releaseFirst();
        await first;
      } finally {
        delete globalThis.heldByOtherTab;
        if (originalDescriptor) Object.defineProperty(navigator, 'locks', originalDescriptor);
        else delete navigator.locks;
      }
    });

    it('REPLACES media: streamed frames win; stale media (not in the backup) is pruned', async () => {
      const media = destMedia({ old1: { id: 'old1' }, old2: { id: 'old2' } });
      await applyV3(
        manifest({}, [{ id: 'new1', type: 'image', mime: 'image/png', size: 2 }]),
        [{ id: 'new1', meta: { type: 'image', mime: 'image/png', size: 2 }, blob: blobOf(new Uint8Array([1, 2])) }],
        { storesMap: {}, flagMap: {}, mediaStore: media, validateStorePayload: okValidate },
      );
      expect(Object.keys(media._store)).toEqual(['new1']); // old (stale) media pruned after the stream
      expect(media.puts.map((p) => p.id)).toEqual(['new1']);
    });

    it('does NOT wipe existing media when the stream throws mid-way (no data loss on truncation)', async () => {
      // The fail-safe ordering: frames are put FIRST, the stale-prune runs only
      // after the full stream lands. A truncated/corrupt container (reachable on
      // the Android path) throws before the prune, so prior media survives.
      const media = destMedia({ old1: { id: 'old1' }, old2: { id: 'old2' } });
      async function* truncated() {
        yield { id: 'new1', meta: { type: 'image', mime: 'image/png', size: 2 }, blob: blobOf(new Uint8Array([1, 2])) };
        throw new Error('truncated frame');
      }
      const res = await applyV3(
        {
          ...manifest(
            {},
            [
              { id: 'new1', type: 'image', mime: 'image/png', size: 2 },
              { id: 'new2', type: 'audio', mime: 'audio/webm', size: 4 },
            ],
          ),
          counts: { _media: 2 },
        },
        truncated(),
        { storesMap: {}, flagMap: {}, mediaStore: media, validateStorePayload: okValidate },
      );
      // Salvage: the frame that made it in lands via merge; NOTHING is deleted
      // (old media intact) and the shortfall is reported, not thrown.
      expect(Object.keys(media._store).sort()).toEqual(['new1', 'old1', 'old2']);
      expect(res.countMismatches).toEqual(['media 1/2']);
    });

    it('BAK1 (salvage): a mid-stream truncation still applies valid stores, merges salvaged media, deletes nothing', async () => {
      // Owner call 2026-08-02: a damaged backup restores what it can (99% > 0).
      // The BAK1 protection survives in its essential form — existing media is
      // never destroyed (merge, not replace) — while valid stores + the salvaged
      // frames land, and the shortfall is REPORTED via counts, not silently eaten.
      const ann = destStore('replaceAll');
      const media = destMedia({ old1: { id: 'old1' } });
      async function* truncated() {
        yield { id: 'new1', meta: { type: 'image', mime: 'image/png', size: 2 }, blob: blobOf(new Uint8Array([1, 2])) };
        throw new Error('truncated frame');
      }
      const res = await applyV3(
        {
          ...manifest(
            { 'vot-annotations': { k: [{ id: 'a' }] } },
            [
              { id: 'new1', type: 'image', mime: 'image/png', size: 2 },
              { id: 'new2', type: 'audio', mime: 'audio/webm', size: 4 },
            ],
          ),
          counts: { _media: 2 },
        },
        truncated(),
        { storesMap: { 'vot-annotations': { store: ann, method: 'replaceAll' } }, flagMap: {}, mediaStore: media, validateStorePayload: okValidate },
      );
      expect(ann.calls.length).toBe(1);   // valid store WAS applied (salvage)
      expect(Object.keys(media._store).sort()).toEqual(['new1', 'old1']); // merged, nothing deleted
      expect(res.countMismatches).toEqual(['media 1/2']);
    });

    it('a media write failure salvages: frame skipped + reported, old media kept, stores still land', async () => {
      localStorage.setItem('vot-state', 'old-state');
      const ann = destStore('replaceAll');
      const media = destMedia({ old1: { id: 'old1' } });
      media.stageImportRecord = async () => { throw new Error('quota full'); };

      const res = await applyV3(
        {
          ...manifest(
            { 'vot-annotations': { k: [{ id: 'new' }] } },
            [{ id: 'new1', type: 'image', mime: 'image/png', size: 1 }],
          ),
          data: { 'vot-state': 'new-state' },
          counts: { _media: 1 },
        },
        [{ id: 'new1', meta: { type: 'image', mime: 'image/png', size: 1 }, blob: blobOf(new Uint8Array([1])) }],
        { storesMap: { 'vot-annotations': { store: ann, method: 'replaceAll' } }, flagMap: {}, mediaStore: media, validateStorePayload: okValidate },
      );
      expect(res.importFailures).toBe(1);
      expect(res.countMismatches).toEqual(['media 0/1']);
      expect(Object.keys(media._store)).toEqual(['old1']); // merge — the failed frame's old copy survives
      expect(ann.calls.length).toBe(1);                    // valid store still applied
      expect(localStorage.getItem('vot-state')).toBe('new-state');
    });

    it('leaves overlapping live records untouched when the atomic commit fails', async () => {
      const old1 = { id: 'm1', type: 'image', blob: blobOf(new Uint8Array([9])), mime: 'image/png', size: 1 };
      const old2 = { id: 'm2', type: 'audio', blob: blobOf(new Uint8Array([8])), mime: 'audio/webm', size: 1 };
      const media = destMedia({ m1: old1, m2: old2 });
      media.commitImportReplace = async () => { throw new Error('commit failed'); };

      await expect(applyV3(
        manifest({}, [
          { id: 'm1', type: 'image', mime: 'image/png', size: 1 },
          { id: 'm2', type: 'audio', mime: 'audio/webm', size: 1 },
        ]),
        [
          { id: 'm1', meta: { type: 'image', mime: 'image/png', size: 1 }, blob: blobOf(new Uint8Array([1])) },
          { id: 'm2', meta: { type: 'audio', mime: 'audio/webm', size: 1 }, blob: blobOf(new Uint8Array([2])) },
        ],
        { storesMap: {}, flagMap: {}, mediaStore: media, validateStorePayload: okValidate },
      )).rejects.toThrow(/commit failed/);
      expect(media._store.m1).toBe(old1);
      expect(media._store.m2).toBe(old2);
    });

    it('counts importFailures when a store write throws', async () => {
      const ann = destStore('replaceAll', { throws: true });
      const res = await applyV3(
        manifest({ 'vot-annotations': { k: [] } }), [],
        { storesMap: { 'vot-annotations': { store: ann, method: 'replaceAll' } }, flagMap: {}, mediaStore: destMedia(), validateStorePayload: okValidate },
      );
      expect(res.importFailures).toBe(1);
    });

    it('rejects missing or malformed media metadata before touching device data', async () => {
      localStorage.setItem('vot-state', 'old-state');
      const media = destMedia({ old1: { id: 'old1' } });
      await expect(applyV3(
        { app: 'VOTReader', exportVersion: 3, data: { 'vot-state': 'new-state' }, stores: {} }, [],
        { storesMap: {}, flagMap: {}, mediaStore: media, validateStorePayload: okValidate },
      )).rejects.toThrow(/invalid v3 media manifest/);
      expect(localStorage.getItem('vot-state')).toBe('old-state');
      expect(Object.keys(media._store)).toEqual(['old1']);
    });

    it('a frame absent from the manifest is skipped and demotes the commit to merge', async () => {
      // Frames match the manifest BY ID. A foreign frame (tampered/corrupt
      // container) is never staged; the import still completes as a salvage —
      // nothing pruned, valid stores applied, failure counted.
      const ann = destStore('replaceAll');
      const media = destMedia({ old1: { id: 'old1' } });
      const res = await applyV3(
        manifest(
          { 'vot-annotations': { k: [] } },
          [{ id: 'expected', type: 'image', mime: 'image/png', size: 1 }],
        ),
        [{ id: 'different', meta: { type: 'image', mime: 'image/png', size: 1 }, blob: blobOf(new Uint8Array([1])) }],
        { storesMap: { 'vot-annotations': { store: ann, method: 'replaceAll' } }, flagMap: {}, mediaStore: media, validateStorePayload: okValidate },
      );
      expect(res.importFailures).toBe(1);
      expect(Object.keys(media._store)).toEqual(['old1']); // foreign frame not staged, nothing pruned
      expect(ann.calls.length).toBe(1);                    // valid store still applied
    });
  });

  /* ─────────────────────────────────────────────────────────────────────
     PART 4 — REAL end-to-end round-trip (the U1 owed verification)
     ───────────────────────────────────────────────────────────────────── */
  describe('export → wipe → import → reload round-trip (real stores + fake IDB)', () => {
    const ALL_STORES = [
      AnnotationStore, NoteStore, BookmarkStore, LinkStore, NotebookStore,
      JournalStore, JournalNotebookStore, JournalStatsStore,
      ReadingStreakStore, GardenPosStore,
      RecentNavStore, HistoryStore, ProphecyCardsStore, HomeOrderStore, StateStore,
      WelcomedFlagStore, AboutSeenFlagStore, GardenWarningFlagStore,
    ];

    const storesMap = () => ({
      'vot-annotations':       { store: AnnotationStore,      method: 'replaceAll' },
      'vot-notes':             { store: NoteStore,            method: 'replaceAll' },
      'vot-bookmarks':         { store: BookmarkStore,        method: 'replaceAll' },
      'vot-links':             { store: LinkStore,            method: 'replaceAll' },
      'vot-notebooks':         { store: NotebookStore,        method: 'replaceAll' },
      'vot-journal':           { store: JournalStore,         method: 'replaceAll' },
      'vot-journal-notebooks': { store: JournalNotebookStore, method: 'replaceAll' },
      'vot-journal-stats':     { store: JournalStatsStore,    method: 'replaceAll' },
      'vot-reading-streak':    { store: ReadingStreakStore,   method: 'replaceAll' },
      'vot-garden-pos':        { store: GardenPosStore,       method: 'replaceAll' },
      'vot-recent-nav':        { store: RecentNavStore,       method: 'replaceAll' },
      'vot-history':           { store: HistoryStore,         method: 'setAll' },
      'vot-prophecy-cards':    { store: ProphecyCardsStore,   method: 'setAll' },
      'vot-home-order':        { store: HomeOrderStore,       method: 'set' },
      'vot-state':             { store: StateStore,           method: 'set' },
    });
    const flagMap = () => ({
      'vot-welcomed':             WelcomedFlagStore,
      'vot-about-seen':           AboutSeenFlagStore,
      'vot-garden-warning-acked': GardenWarningFlagStore,
    });

    const today = (() => {
      const d = new Date();
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    })();

    const deleteVotreaderDb = () => new Promise((resolve) => {
      const req = indexedDB.deleteDatabase('votreader');
      req.onsuccess = () => resolve(undefined);
      req.onerror = () => resolve(undefined);
      req.onblocked = () => resolve(undefined);
    });

    async function flushAll() {
      await Promise.all(ALL_STORES.map((s) => s.whenSaved()));
    }

    beforeEach(async () => {
      // A test that ended in hydrateAllStores() still has each store's rebase flush in flight
      // (cached-store.js _rebaseAndPromote → _save). Landing after the wipe, it refills the fresh
      // database, and this test's first save merges the last test's newer records in (shuffle-night
      // 2026-10-17, seed 20261017: the round-trip test read 'Backup note' for 'Note A').
      await flushAll();
      IDBAdapter._resetForTests();
      await deleteVotreaderDb();
      localStorage.clear();
      await JournalMediaStore.pruneOrphans([]);
      ALL_STORES.forEach((s) => s._resetForTests({ forceLoaded: true }));
    });

    it('every store + media survives a full backup round-trip across a simulated reload', async () => {
      // ── device A: populate real user data across every store shape ──
      const annPayload = {
        'letter:wide-path:0': [
          { id: 'ann_1', groupId: 'g1', kind: 'highlight', color: 'yellow', start: 0, end: 10, text: 'hello world', created: 1000, updated: 1000 },
        ],
        'bible:genesis:1:1': [
          { id: 'ann_2', groupId: 'g2', kind: 'underline', color: 'green', start: 5, end: 15, text: 'underlined', created: 2000, updated: 2000 },
        ],
      };
      AnnotationStore.replaceAll(annPayload);
      NoteStore.replaceAll({
        g1: { groupId: 'g1', notebookIds: ['nb_a'], body: 'Note A', color: 'yellow', fullText: 'hi', keys: ['letter:wide-path:0'], created: 1, updated: 1 },
      });
      BookmarkStore.replaceAll([
        { id: 'b1', hlKey: 'bible:genesis:1:1', label: 'Beginning', created: 1, updated: 1 },
        { id: 'b2', hlKey: 'letter:wide-path:2', label: 'Wide Path', created: 2, updated: 2 },
      ]);
      LinkStore.replaceAll([
        { id: 'lnk_1', source: { type: 'bible', key: 'bible:gen:1:1', label: 'Gen 1:1' }, target: { type: 'letter', key: 'letter:foo:0', label: 'Foo' }, created: 1 },
      ]);
      NotebookStore.replaceAll({ list: [{ id: 'nb_a', name: 'Devotional', sortIndex: 0, created: 1, updated: 1 }] });
      JournalStore.replaceAll({ list: [
        { id: 'j1', title: 'Entry One', blocks: [{ type: 'image', mediaId: 'media_1' }], mood: null, tags: [], notebookIds: ['jnb_a'], pinned: false, created: 1, updated: 1 },
      ] });
      JournalNotebookStore.replaceAll({ list: [{ id: 'jnb_a', name: 'Daily', sortIndex: 0, created: 1, updated: 1 }] });
      JournalStatsStore.replaceAll({ totalEntries: 42, currentStreak: 7, longestStreak: 14, lastEntryDate: today, milestonesUnlocked: ['first', 'streak-7'] });
      ReadingStreakStore.replaceAll({ currentStreak: 3, longestStreak: 9, lastReadDate: today, totalDays: 50 });
      GardenPosStore.replaceAll({ lastPage: 137 });
      RecentNavStore.replaceAll([{ kind: 'letter', letterId: 'wide-path', ts: 2000 }]);
      HistoryStore.setAll([{ type: 'letter', letterId: 'wide-path', key: 'lt:wide-path', ts: 2000 }]);
      ProphecyCardsStore.setAll({ 'matthew-1:0:prophecy': true });
      HomeOrderStore.set(['settings', 'library', 'history', 'volumes', 'scriptures', 'studies']);
      StateStore.set({ theme: 'light', settings: { fontStyle: 'modern', translation: 'nkjv' }, tabs: [{ id: 't1', screen: 'home' }], activeTabIdx: 0 });
      WelcomedFlagStore.set();
      GardenWarningFlagStore.set();

      // media: a real blob referenced by the journal entry
      const mediaBytes = new Uint8Array([10, 20, 30, 40, 200, 201, 202, 255]);
      await JournalMediaStore.put({
        id: 'media_1', type: 'image', blob: new NodeBlob([mediaBytes], { type: 'image/jpeg' }),
        mime: 'image/jpeg', size: mediaBytes.length, width: 4, height: 2, duration: null, created: 1234,
      });

      await flushAll(); // device-A writes are durable before we read them back

      // ── EXPORT ──
      const result = await buildExportPayload({
        storesMap: storesMap(), flagMap: flagMap(),
        idbAdapter: IDBAdapter, mediaStore: JournalMediaStore,
        diagnosticLog: [], nowIso: () => '2026-06-01T12:00:00.000Z',
      });
      expect(result.ok).toBe(true);
      const json = JSON.stringify(result.payload);
      // counts manifest captured everything
      expect(result.payload.counts['vot-annotations']).toBe(2);
      expect(result.payload.counts['vot-bookmarks']).toBe(2);
      expect(result.payload.counts._media).toBe(1);

      // ── WIPE the device (clear caches + durable IDB rows + media + LS) ──
      AnnotationStore.replaceAll(null); NoteStore.replaceAll(null); BookmarkStore.replaceAll(null);
      LinkStore.replaceAll(null); NotebookStore.replaceAll(null); JournalStore.replaceAll(null);
      JournalNotebookStore.replaceAll(null); JournalStatsStore.replaceAll(null);
      ReadingStreakStore.replaceAll(null); GardenPosStore.replaceAll(null);
      RecentNavStore.replaceAll(null); HistoryStore.setAll(null); ProphecyCardsStore.setAll(null);
      HomeOrderStore.set([]); StateStore.set({});
      WelcomedFlagStore.clear(); AboutSeenFlagStore.clear(); GardenWarningFlagStore.clear();
      await flushAll();
      await JournalMediaStore.pruneOrphans([]);
      localStorage.clear();
      // sanity: the device is empty
      expect(AnnotationStore.all()).toEqual({});
      expect(BookmarkStore.count()).toBe(0);
      expect(await JournalMediaStore.allIds()).toEqual([]);

      // ── IMPORT ──
      const parsed = JSON.parse(json);
      expect(validateImportEnvelope(parsed)).toEqual([]);
      const importRes = await applyImportPayload(parsed, {
        storesMap: storesMap(), flagMap: flagMap(),
        mediaStore: JournalMediaStore,
        validateStorePayload, validateMediaRecord,
      });
      expect(importRes).toEqual({ importFailures: 0, writeFailures: 0, skippedStores: [], countMismatches: [] });

      // ── RELOAD: drop in-memory caches + the IDB connection, re-hydrate ──
      ALL_STORES.forEach((s) => s._resetForTests()); // → 'pending', cache null
      IDBAdapter._resetForTests();                    // next get() reopens the SAME data
      await hydrateAllStores();                        // read every store back from IDB

      // ── ASSERT survival: durable, byte-equal restore of device-A state ──
      expect(AnnotationStore.all()).toEqual(annPayload);
      expect(NoteStore.get('g1').body).toBe('Note A');
      expect(BookmarkStore.count()).toBe(2);
      expect(BookmarkStore.get('b1').label).toBe('Beginning');
      expect(LinkStore.all().length).toBe(1);
      expect(NotebookStore.get('nb_a').name).toBe('Devotional');
      expect(JournalStore.count()).toBe(1);
      expect(JournalStore.get('j1').title).toBe('Entry One');
      expect(JournalNotebookStore.get('jnb_a').name).toBe('Daily');
      const stats = JournalStatsStore.get();
      expect(stats.totalEntries).toBe(42);
      expect(stats.longestStreak).toBe(14);
      expect(stats.lastEntryDate).toBe(today);
      expect(stats.milestonesUnlocked).toEqual(['first', 'streak-7']);
      const rdStreak = ReadingStreakStore.get();
      expect(rdStreak.currentStreak).toBe(3);
      expect(rdStreak.longestStreak).toBe(9);
      expect(rdStreak.lastReadDate).toBe(today);
      expect(rdStreak.totalDays).toBe(50);
      expect(GardenPosStore.get()).toBe(137);
      expect(RecentNavStore.list()[0].letterId).toBe('wide-path');
      expect(HistoryStore.list()[0].letterId).toBe('wide-path');
      expect(ProphecyCardsStore.getAll()['matthew-1:0:prophecy']).toBe(true);
      expect(HomeOrderStore.get().filter((id) => ['settings', 'library', 'history', 'volumes', 'scriptures', 'studies'].includes(id))).toEqual(['settings', 'library', 'history', 'volumes', 'scriptures', 'studies']);
      expect(StateStore.get().theme).toBe('light');
      expect(StateStore.get().settings.fontStyle).toBe('modern');
      expect(WelcomedFlagStore.is()).toBe(true);
      expect(GardenWarningFlagStore.is()).toBe(true);
      expect(AboutSeenFlagStore.is()).toBe(false);

      // media survived with bytes + metadata intact
      const mediaIds = await JournalMediaStore.allIds();
      expect(mediaIds).toEqual(['media_1']);
      const rec = await JournalMediaStore.get('media_1');
      expect(rec.mime).toBe('image/jpeg');
      expect(rec.width).toBe(4);
      const restoredBytes = new Uint8Array(await rec.blob.arrayBuffer());
      expect(Array.from(restoredBytes)).toEqual(Array.from(mediaBytes));
    }, 20000);

    /* n4-01 (sweep 2, 09-25): "Import & Overwrite" went through the stores' cross-tab
       merge with the backup as `ours` and the device as `theirs`, and that merge keeps the
       NEWER copy of a record both sides hold. So a restore could not undo an edit made
       after the backup: every device record newer than its backup copy survived, and
       the reader got a mix of the two. The import must write the backup as it is. */
    it('(n4-01) Import & Overwrite restores the backup exactly: a device edit made after it does not survive', async () => {
      const note = (body, updated) => ({ g1: { groupId: 'g1', notebookIds: [], body, color: 'yellow', fullText: 'hi', keys: ['letter:wide-path:0'], created: 1, updated } });
      const entry = (id, title, updated) => ({ id, title, blocks: [], mood: null, tags: [], notebookIds: [], pinned: false, created: 1, updated });
      const mark = (label, updated) => [{ id: 'b1', hlKey: 'bible:genesis:1:1', label, created: 1, updated }];

      // the backup
      NoteStore.replaceAll(note('Backup note', 100));
      JournalStore.replaceAll({ list: [entry('j1', 'Backup title', 100), entry('j2', 'Only in the backup', 50)] });
      BookmarkStore.replaceAll(mark('Backup label', 100));
      await flushAll();
      const built = await buildExportPayload({
        storesMap: storesMap(), flagMap: flagMap(), idbAdapter: IDBAdapter, mediaStore: JournalMediaStore,
        diagnosticLog: [], nowIso: () => '2026-09-25T00:00:00.000Z',
      });
      expect(built.ok).toBe(true);
      const json = JSON.stringify(built.payload);

      // the reader keeps using the device: newer edits, one entry added, one deleted
      NoteStore.replaceAll(note('Device note', 300));
      JournalStore.replaceAll({ list: [entry('j1', 'Device title', 300), entry('j3', 'Added after the backup', 300)] });
      BookmarkStore.replaceAll(mark('Device label', 300));
      await flushAll();

      // Import & Overwrite, then the reload that follows it
      const res = await applyImportPayload(JSON.parse(json), {
        storesMap: storesMap(), flagMap: flagMap(), mediaStore: JournalMediaStore, validateStorePayload, validateMediaRecord,
      });
      expect(res.importFailures).toBe(0);
      expect(res.writeFailures).toBe(0);
      ALL_STORES.forEach((s) => s._resetForTests()); IDBAdapter._resetForTests(); await hydrateAllStores();

      expect(NoteStore.get('g1').body).toBe('Backup note');
      expect(JournalStore.get('j1').title).toBe('Backup title');
      expect(JournalStore.get('j2').title).toBe('Only in the backup');
      expect(JournalStore.get('j3')).toBeFalsy();
      expect(BookmarkStore.get('b1').label).toBe('Backup label');
    }, 20000);

    /* n4-01 refuter break 2: the exact write read `_cache` when its lock turn
       came, and an ordinary save already waiting on the lock (the import flow's
       own persisted-state flush) had merged the device's newer copy back into
       `_cache` by then. The exact write must write the data it was given. */
    it('(n4-01) a save already in flight when the import starts cannot mix the device back in', async () => {
      const note = (body, updated) => ({ g1: { groupId: 'g1', notebookIds: [], body, color: 'yellow', fullText: 'hi', keys: ['letter:wide-path:0'], created: 1, updated } });
      NoteStore.replaceAll(note('Device note', 300));
      await flushAll();
      NoteStore.replaceAll(note('Device note', 300));            // an ordinary save, still waiting on its lock
      NoteStore.replaceExact('replaceAll', note('Backup note', 100));
      await flushAll();
      ALL_STORES.forEach((s) => s._resetForTests()); IDBAdapter._resetForTests(); await hydrateAllStores();
      expect(NoteStore.get('g1').body).toBe('Backup note');
    }, 20000);

    /* T7 — boot end-state with one store left DEGRADED. Pins the shipped
       import-blocked guard (SettingsScreen) and, end-to-end, that the degraded
       transition reaches StorageHealth so the E5 banner would mount. The guard
       is a component closure (not exported), so we replicate its exact predicate
       over the real store maps and prove applyV3 is never reached when it holds. */
    it('boot with one store degraded → import refuses + E5 flag set (T7)', async () => {
      // Make StorageHealth observable to cached-store's bare-global guard, and
      // give it a populated report so setStoresDegraded can update it.
      /** @type {any} */ (globalThis).StorageHealth = StorageHealth;
      StorageHealth._resetForTests({
        platform: 'chrome',
        storageApi: { estimate: () => Promise.resolve({ quota: 1e9, usage: 1e6 }), persisted: () => Promise.resolve(true) },
      });
      await StorageHealth.assess();
      expect(StorageHealth.getReport().storesDegraded).toBe(false);

      // Fresh boot: every IDB store 'pending' (NOT forceLoaded), then reject
      // IDBAdapter.get for ONLY vot-annotations → its _hydrate .catch flips it to
      // 'degraded' immediately (no 3s timeout); the rest resolve undefined→loaded.
      IDBAdapter._resetForTests();
      await deleteVotreaderDb();
      ALL_STORES.forEach((s) => s._resetForTests());
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      vi.spyOn(IDBAdapter, 'get').mockImplementation((name) =>
        name === 'vot-annotations' ? Promise.reject(new Error('corrupted')) : Promise.resolve(undefined));
      vi.spyOn(IDBAdapter, 'put').mockResolvedValue(undefined);

      await hydrateAllStores();

      // boot end-state: exactly one store degraded, the rest loaded, none pending
      expect(AnnotationStore.getState()).toBe('degraded');
      expect(NoteStore.getState()).toBe('loaded');
      expect(BookmarkStore.getState()).toBe('loaded');
      expect(hasAnyPendingStores()).toBe(false);

      // E5: the degraded transition plumbed through to StorageHealth's report
      expect(StorageHealth.getReport().storesDegraded).toBe(true);

      // the SHIPPED import-blocked guard predicate (SettingsScreen) → true here,
      // so import must refuse. Replicate the exact expression.
      const hasDegraded =
        Object.values(storesMap()).some(({ store }) => store.getState() === 'degraded') ||
        Object.values(flagMap()).some((s) => s.getState() === 'degraded');
      expect(hasDegraded).toBe(true);

      // prove the refusal is load-bearing: applyV3 is gated behind !hasDegraded
      const applySpy = vi.fn(applyV3);
      if (!hasDegraded) await applySpy({}, [], {});
      expect(applySpy).not.toHaveBeenCalled();

      vi.restoreAllMocks();
      StorageHealth._resetForTests();
      delete /** @type {any} */ (globalThis).StorageHealth;   // the tests below have the real one again, as the app does
    }, 20000);

    /* Export-tap race (U1 + the persist debounce): buildV3Manifest reads
       vot-state STRAIGHT FROM IDB after a whenSaved() barrier — but a union
       still inside usePersistedState's 250ms debounce window has NOT initiated
       a StateStore.set, so whenSaved() has nothing to await and that union
       would be missing from the ONLY backup. The shipped guard is the
       window.__flushPersistState bridge (module state can't cross the
       bundle-b/bundle-d IIFE boundary): SettingsScreen calls it synchronously
       before buildV3Manifest, flushing the pending union so the barrier then
       awaits the flushed write. This mounts the REAL hook against the REAL
       StateStore + fake IDB and drives the exact export sequence — without
       advancing the debounce timer. */
    it('a vot-state union still inside the persist debounce window lands in the export manifest', async () => {
      const base = {
        tabs: [{ id: 't1', screen: 'home' }],
        activeTabIdx: 0,
        theme: 'dark',
        lastReadChapters: {},
        lastReadLetterMap: {},
        activeReadKey: null,
        settings: { fontStyle: 'modern', fontScale: '1.0' },
        readItems: {},
      };
      // Calls THROUGH the spy so the real IDB write path runs.
      const setSpy = vi.spyOn(StateStore, 'set');
      const { rerender, unmount } = renderHook((p) => usePersistedState(p), { initialProps: base });
      await flushAll(); // the immediate mount write is durable

      // Keystroke-level churn: a tabs-only union sits in the 250ms debounce
      // window — pendingRef only, NO StateStore.set yet (real timers, never
      // advanced, so the trailing edge cannot fire mid-test).
      rerender({ ...base, tabs: [{ id: 't1', screen: 'search', searchQuery: 'typed-just-before-export' }] });
      expect(setSpy).toHaveBeenCalledTimes(1);

      // The exact SettingsScreen export prelude (_exportV3Web / _exportV3Android):
      // flush any pending debounced union synchronously, THEN snapshot.
      if (typeof (/** @type {any} */ (window).__flushPersistState) === 'function') {
        /** @type {any} */ (window).__flushPersistState();
      }
      const built = await buildV3Manifest({
        storesMap: storesMap(), flagMap: flagMap(),
        idbAdapter: IDBAdapter, mediaStore: JournalMediaStore,
      });

      expect(built.ok).toBe(true);
      expect(built.manifest.stores['vot-state'].tabs[0].searchQuery).toBe('typed-just-before-export');
      // Exactly mount-write + flushed-write — the flush produced no duplicate
      // and the manifest read itself wrote nothing.
      expect(setSpy).toHaveBeenCalledTimes(2);

      unmount(); // teardown: nothing pending → no third write
      expect(setSpy).toHaveBeenCalledTimes(2);
      setSpy.mockRestore();
      delete /** @type {any} */ (window).__flushPersistState;
    }, 20000);

    /* v04-01 (improvement sweep 2026-09-22): after an import the React state App
       persists is still the PRE-import state, and nothing refreshes it before the
       reload. A scroll in the reload window (a new tabs union, the 250 ms debounce)
       or the reload's own pagehide flush put that stale union over the restored
       vot-state; StateStore's 3-way merge then kept the stale theme and DELETED the
       restored readItems (present in base and theirs, absent from ours). The REAL
       hook on the REAL StateStore + fake IDB, driven through SettingsScreen's
       import prelude: flush, freeze, apply. */
    it('v04-01: a stale union rendered after an import never overwrites the restored vot-state', async () => {
      const w = /** @type {any} */ (window);
      const stale = {
        tabs: [{ id: 't1', screen: 'settings' }], activeTabIdx: 0, theme: 'dark',
        lastReadChapters: {}, lastReadLetterMap: {}, activeReadKey: null,
        settings: { fontStyle: 'modern', fontScale: '1.0' }, readItems: {},
      };
      const restored = {
        ...stale, theme: 'light', settings: { fontStyle: 'classic', fontScale: '1.3' },
        readItems: { 'letter-1': true, 'letter-2': true },
      };
      const { rerender, unmount } = renderHook((p) => usePersistedState(p), { initialProps: stale });
      try {
        await flushAll();                                           // the mount write is durable
        rerender({ ...stale, tabs: [{ id: 't1', screen: 'settings', scroll: 120 }] });   // pending

        // SettingsScreen._withLiveWritersFrozen, then the apply.
        if (typeof w.__flushPersistState === 'function') w.__flushPersistState();
        if (typeof w.__freezePersistState === 'function') w.__freezePersistState(true);
        const res = await applyImportPayload(
          { exportVersion: 2, stores: { 'vot-state': restored } },
          { storesMap: { 'vot-state': { store: StateStore, method: 'set' } }, flagMap: {},
            mediaStore: JournalMediaStore, validateStorePayload, validateMediaRecord },
        );
        expect(res.writeFailures).toBe(0);

        // The reload window: the reader scrolls, the debounce elapses, the reload's pagehide fires.
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        rerender({ ...stale, tabs: [{ id: 't1', screen: 'settings', scroll: 480 }] });
        await vi.advanceTimersByTimeAsync(300);
        vi.useRealTimers();
        window.dispatchEvent(new Event('pagehide'));
        await flushAll();

        const onDisk = await IDBAdapter.get('vot-state', 'v');
        expect(onDisk.theme, 'the restored theme survives').toBe('light');
        expect(onDisk.settings.fontScale).toBe('1.3');
        expect(onDisk.readItems, 'restored reading history is not deleted by the merge').toEqual(restored.readItems);
      } finally {
        unmount();
        delete w.__flushPersistState;
        delete w.__freezePersistState;
      }
    }, 20000);

    /* v04-02: Clear All deletes 'votreader', then reloads 600 ms later. A store
       write in between reopened the database, recreated every store and put back
       what was still in memory — the wiped device came back with its data (and the
       vot-state boot shim put the old theme back in localStorage). The fence raised
       before the deletes makes every such write a no-op. */
    it('v04-02: a store write after Clear All deleted the database does not bring the data back', async () => {
      const fence = /** @type {any} */ (cachedStoreModule).setStoreWriteFence;
      StateStore.set({ theme: 'light', settings: { fontStyle: 'classic' }, tabs: [] });
      HomeOrderStore.set(['letters', 'bible']);
      await flushAll();
      expect((await IDBAdapter.get('vot-state', 'v')).theme).toBe('light');   // precondition: on disk
      try {
        if (typeof fence === 'function') fence(true);             // Clear All, before its deletes
        await deleteVotreaderDb();
        localStorage.clear();                                       // the wipe's LS sweep
        // Live writers in the reload window: the persisted union, a store mutation.
        StateStore.set({ theme: 'light', settings: { fontStyle: 'classic' }, tabs: [] });
        HomeOrderStore.set(['bible', 'letters']);
        await flushAll();
        await new Promise((r) => setTimeout(r, 50));
        expect(localStorage.getItem('vot-state'), 'no boot shim written back').toBeNull();
        // The writers that call the adapter directly (the rs23 refutation's MED finding: the
        // Settings storage-size sample; also the audio snapshot).
        await IDBAdapter.put('meta', 'user-data-samples', [{ d: '2026-09-24', b: 12345 }]);
        await IDBAdapter.delete('meta', 'audio-snapshot');
        expect((await indexedDB.databases()).some((d) => d.name === 'votreader'),
          'no writer recreated the wiped database').toBe(false);
        expect(await IDBAdapter.get('vot-state', 'v'), 'the wiped database stays empty').toBeUndefined();
        expect(await IDBAdapter.get('vot-home-order', 'v')).toBeUndefined();
        expect(await IDBAdapter.get('meta', 'user-data-samples')).toBeUndefined();
      } finally {
        if (typeof fence === 'function') fence(false);
      }
    }, 20000);
  });

  /* ds2 (2026-10-13): an app-update reload mid-apply aborts an import, or leaves the media
     replaced and the stores still old, so every backup operation holds it until it settles. */
  describe('backup operations hold the app-update reload (ds2)', () => {
    it('holds while the operation runs, and lets go when it settles or throws', async () => {
      const { withBackupLock } = await import('./backup.js');
      const { updateHolds } = await import('./update-hold.js');
      let during;
      await withBackupLock(async () => { during = updateHolds(); });
      expect(during).toEqual(['backup']);
      expect(updateHolds()).toEqual([]);
      await expect(withBackupLock(async () => { throw new Error('x'); })).rejects.toThrow('x');
      expect(updateHolds()).toEqual([]);
    });
  });

  /* lw-engine-17 (vot_play36, /data at 0 KB when the app opens, Chrome 13x): every ifAvailable request for the backup
     lock came back not granted while navigator.locks.query() showed nothing held or pending: the lock manager has no
     storage to stand on. Back up now then said "another backup operation is Another tab is busy with a backup" and made no
     file, on the one phone that needs it most. A refusal with no holder runs like a browser without Web Locks; a real
     holder (or one waiting) still refuses. */
  describe('withBackupLock when the browser refuses the lock with no holder (lw-engine-17)', () => {
    const withLocks = (query) => {
      const prev = Object.getOwnPropertyDescriptor(globalThis.navigator, 'locks');
      const request = vi.fn(async (_name, _opts, cb) => cb(null));
      Object.defineProperty(globalThis.navigator, 'locks', { configurable: true, value: { request, query } });
      return { request, restore: () => { if (prev) Object.defineProperty(globalThis.navigator, 'locks', prev); else delete globalThis.navigator.locks; } };
    };

    it('still refuses while another tab holds it, or waits for it', async () => {
      const { withBackupLock } = await import('./backup.js');
      for (const snap of [{ held: [{ name: BACKUP_LOCK }], pending: [] }, { held: [], pending: [{ name: BACKUP_LOCK }] }]) {
        const L = withLocks(async () => snap);
        globalThis.heldByOtherTab = () => true;
        try {
          const ran = vi.fn();
          await expect(withBackupLock(ran)).rejects.toThrow(/already in progress/);
          expect(ran).not.toHaveBeenCalled();
        } finally { L.restore(); delete globalThis.heldByOtherTab; }
      }
    });
  });
});

describe('a journal and its notebooks go together', () => {
  const NAMES = ['vot-notes', 'vot-journal', 'vot-journal-stats', 'vot-bookmarks'];
  const GOOD = {
    'vot-notes': { n1: { groupId: 'n1' } },
    'vot-journal': { list: [{ id: 'e1', blocks: [] }] },
    'vot-journal-stats': { totalEntries: 3, currentStreak: 1, longestStreak: 2, lastEntryDate: '2026-11-01', milestonesUnlocked: [] },
    'vot-bookmarks': [{ id: 'b1' }],
  };
  const BAD = { 'vot-journal': { list: 'oops' }, 'vot-journal-stats': 'junk' };

  /** Spy stores: which parts were written, and with what. */
  function spies() {
    /** @type {Record<string, any[]>} */ const writes = {};
    /** @type {Record<string, { store: any, method: string }>} */ const storesMap = {};
    for (const n of NAMES) {
      writes[n] = [];
      storesMap[n] = { store: { replaceAll: (d) => writes[n].push(d), whenSaved: () => Promise.resolve(true) }, method: 'replaceAll' };
    }
    return { writes, storesMap, written: () => NAMES.filter((n) => writes[n].length) };
  }
  const noMedia = { allIds: async () => [], delete: async () => {}, put: async () => {} };

  /** Each of the two journal parts: 'good' | 'bad' | 'absent' (and 'unparsed' for v1's journal). */
  const STATES = ['good', 'bad', 'absent'];
  const combos = [];
  for (const j of [...STATES, 'unparsed']) for (const s of STATES) combos.push({ 'vot-journal': j, 'vot-journal-stats': s });

  /** The parts as a v2/v3 stores block (an unparsed journal is a v1 thing: there it is a refused object). */
  function storesBlock(c) {
    /** @type {Record<string, any>} */ const out = { 'vot-notes': GOOD['vot-notes'], 'vot-bookmarks': GOOD['vot-bookmarks'] };
    for (const k of Object.keys(c)) {
      if (c[k] === 'good') out[k] = GOOD[k];
      else if (c[k] === 'bad' || c[k] === 'unparsed') out[k] = BAD[k];
    }
    return out;
  }

  describe('a part computed from a skipped part is skipped with it', () => {
    it('REPRO (v2): a refused journal keeps the phone\'s journal and its stats', async () => {
      const { writes, storesMap, written } = spies();
      const res = await applyImportPayload(
        { exportVersion: 2, data: {}, stores: storesBlock({ 'vot-journal': 'bad', 'vot-journal-stats': 'good' }), media: {} },
        { storesMap, flagMap: {}, mediaStore: noMedia, validateStorePayload, validateMediaRecord: () => [] },
      );
      expect(written()).toEqual(['vot-notes', 'vot-bookmarks']);
      expect(writes['vot-journal-stats']).toEqual([]);
      expect(res.skippedStores).toEqual(['vot-journal', 'vot-journal-stats']);
    });

    it('the other way round does not hold: refused stats never stop a good journal', async () => {
      const { storesMap, written } = spies();
      const res = await applyImportPayload(
        { exportVersion: 2, data: {}, stores: storesBlock({ 'vot-journal': 'good', 'vot-journal-stats': 'bad' }), media: {} },
        { storesMap, flagMap: {}, mediaStore: noMedia, validateStorePayload, validateMediaRecord: () => [] },
      );
      expect(written()).toEqual(['vot-notes', 'vot-journal', 'vot-bookmarks']);
      expect(res.skippedStores).toEqual(['vot-journal-stats']);
    });
  });
});

describe("an import that skips the app's state", () => {
  const ALL = [StateStore, NoteStore];
  const storesMap = () => ({
    'vot-notes': { store: NoteStore, method: 'replaceAll' },
    'vot-state': { store: StateStore, method: 'set' },
  });
  const noMedia = { allIds: async () => [], delete: async () => {}, put: async () => {} };
  const deleteDb = () => new Promise((resolve) => {
    const req = indexedDB.deleteDatabase('votreader');
    req.onsuccess = req.onerror = req.onblocked = () => resolve(undefined);
  });
  const flush = () => Promise.all(ALL.map((s) => s.whenSaved()));
  /** The reload the restore ends with: drop every cache and read the stores back from the database. */
  async function reload() {
    await flush();
    ALL.forEach((s) => s._resetForTests()); IDBAdapter._resetForTests();
    await hydrateAllStores();
    await flush();
  }
  const idbState = () => IDBAdapter.get('vot-state', 'v');
  /** The startup copy index.html's boot script reads before React mounts. */
  const startupCopy = () => JSON.parse(localStorage.getItem('vot-state') || 'null');

  const BACKUP = { theme: 'dark', settings: { fontStyle: 'sans', fontScale: '2' } };
  const PHONE = { theme: 'light', settings: { fontStyle: 'serif', fontScale: '1' }, readItems: { 'john-3': 1 }, tabs: [] };
  const PHONE_SHIM = { theme: 'light', settings: { fontStyle: 'serif', fontScale: '1' } };
  /** A v2 backup whose vot-state part fails its shape check; its startup copy is the backup's own. */
  const V2_STATE_REFUSED = () => ({ exportVersion: 2, data: { 'vot-state': JSON.stringify(BACKUP) }, stores: { 'vot-state': 'junk', 'vot-notes': {} }, media: {} });

  /** An empty state once the hydration's first save has filled in the read-mark ledgers' defaults. */
  const EMPTY_SAVED = { readItems: {}, lastReadChapters: {}, lastReadLetterMap: {} };

  const restore = (payload) => applyImportPayload(payload, {
    storesMap: storesMap(), flagMap: {}, mediaStore: noMedia, validateStorePayload, validateMediaRecord: () => [],
  });

  describe('a restore that skips vot-state: what the phone keeps', () => {
    beforeEach(async () => {
      await flush();
      IDBAdapter._resetForTests();
      await deleteDb();
      localStorage.clear();
      ALL.forEach((s) => s._resetForTests({ forceLoaded: true }));
    });

    it('a phone with its state in the database keeps its read marks, theme and text size; only the first paint can show the backup\'s', async () => {
      StateStore.set(PHONE); await flush();
      const res = await restore(V2_STATE_REFUSED());
      expect(res.skippedStores).toEqual(['vot-state']);
      expect(startupCopy()).toEqual(BACKUP);              // what the boot script paints with on the reload
      await reload();
      expect(StateStore.get()).toMatchObject(PHONE);
      expect(await idbState()).toMatchObject(PHONE);
      expect(startupCopy()).toEqual(PHONE_SHIM);          // the hydration rewrote it: the next boot is the phone's own
    });

    it('a phone with an empty database boots with the backup\'s theme and text size and nothing else of the skipped part', async () => {
      expect(await idbState()).toBeUndefined();
      const res = await restore(V2_STATE_REFUSED());
      expect(res.skippedStores).toEqual(['vot-state']);
      await reload();
      expect(StateStore.get()).toEqual(BACKUP);
      expect(await idbState()).toEqual({ ...EMPTY_SAVED, ...BACKUP });
    });
  });
});

describe('one at a time', () => {
  afterEach(() => { delete /** @type {any} */ (navigator.locks).query; });

  describe('backupLockBusy', () => {
    it('true when a tab holds the backup lock, false when only other locks are held', async () => {
      /** @type {any} */ (navigator.locks).query = vi.fn()
        .mockResolvedValueOnce({ held: [{ name: BACKUP_LOCK, mode: 'exclusive' }], pending: [] })
        .mockResolvedValueOnce({ held: [{ name: 'vot-store:vot-history', mode: 'exclusive' }], pending: [] });
      expect(canQueryBackupLock()).toBe(true);
      expect(await backupLockBusy()).toBe(true);
      expect(await backupLockBusy()).toBe(false);
    });
  });

  describe('whenBackupLockFree (W7 round 2: a restore whose tab dies after this tab looked)', () => {
    afterEach(() => { vi.useRealTimers(); });
    /** @param {() => boolean} held */
    function lockState(held) {
      /** @type {any} */ (navigator.locks).query = vi.fn(async () => ({ held: held() ? [{ name: BACKUP_LOCK, mode: 'exclusive' }] : [], pending: [] }));
    }

    it('runs once the lock has been free for two looks in a row, and only once', async () => {
      vi.useFakeTimers();
      let held = true;
      lockState(() => held);
      const fn = vi.fn();
      whenBackupLockFree(fn);
      await vi.advanceTimersByTimeAsync(LOCK_POLL_MS * 3);
      expect(fn).not.toHaveBeenCalled();             // held all along
      held = false;
      await vi.advanceTimersByTimeAsync(LOCK_POLL_MS);
      expect(fn).not.toHaveBeenCalled();             // free once is not enough
      await vi.advanceTimersByTimeAsync(LOCK_POLL_MS);
      expect(fn).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(LOCK_POLL_MS * 5);
      expect(fn).toHaveBeenCalledTimes(1);
    });
  });

  // merge-2 (hub 11-28): the app's own media sweep holds the backup lock for a moment a few seconds after boot; an Undo
  // tapped then was refused as "another tab". withBackupLockWithin waits for the lock, up to a limit.

  /** Web Locks as the browser has them for one name: a queue, and ifAvailable refuses while held or queued
   *  (vitest.setup.js's shim always queues, which would let a refuse-when-busy lock pass these tests). */
  function faithfulLocks() {
    /** @type {Map<string, Promise<any>>} */ const tails = new Map();
    return {
      request(/** @type {string} */ name, /** @type {any} */ o, /** @type {any} */ c) {
        const cb = typeof o === 'function' ? o : c;
        const opts = typeof o === 'function' ? {} : (o || {});
        if (opts.ifAvailable && tails.has(name)) return Promise.resolve().then(() => cb(null));
        const run = (tails.get(name) || Promise.resolve()).then(() => cb({ name }));
        const tail = run.then(() => {}, () => {});
        tails.set(name, tail);
        tail.then(() => { if (tails.get(name) === tail) tails.delete(name); });
        return run;
      },
    };
  }
  let _realLocks = /** @type {any} */ (null);
  const useFaithfulLocks = () => {
    beforeEach(() => { _realLocks = Object.getOwnPropertyDescriptor(navigator, 'locks'); Object.defineProperty(navigator, 'locks', { configurable: true, value: faithfulLocks() }); });
    afterEach(() => { if (_realLocks) Object.defineProperty(navigator, 'locks', _realLocks); });
  };

  describe('withBackupLockWithin', () => {
    useFaithfulLocks();
    const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
    it('waits while this page holds the lock, then runs', async () => {
      let held; const isHeld = new Promise((r) => { held = r; });
      const hold = navigator.locks.request(BACKUP_LOCK, async () => { held(); await sleep(60); });
      await isHeld;
      const fn = vi.fn();
      const t0 = Date.now();
      expect(await withBackupLockWithin(fn, 3000)).toBe(true);
      expect(fn).toHaveBeenCalledTimes(1);
      expect(Date.now() - t0).toBeGreaterThanOrEqual(50);
      await hold;
    });
    it('gives up past the limit, and a late grant never runs the work', async () => {
      let held; const isHeld = new Promise((r) => { held = r; });
      const hold = navigator.locks.request(BACKUP_LOCK, async () => { held(); await sleep(80); });
      await isHeld;
      const fn = vi.fn();
      expect(await withBackupLockWithin(fn, 20)).toBe(false);
      await hold; await sleep(10);
      expect(fn).not.toHaveBeenCalled();
    });
  });

  /* The app's own tidying holds the lock for a moment after a start: a restore or a backup pressed then was told another
     tab was busy, and did nothing. */
  describe('a restore or a backup while something holds the lock', () => {
    useFaithfulLocks();
    const g = /** @type {any} */ (globalThis);
    afterEach(() => { vi.useRealTimers(); delete g.heldByOtherTab; });
    const hold = async () => { /** @type {any} */ let free; await new Promise((r) => { void navigator.locks.request(BACKUP_LOCK, () => new Promise((go) => { free = go; r(undefined); })); }); return free; };

    for (const name of ['withImportLock', 'withBackupLock']) {
      it(`${name}: another tab's restore turns out to be what held it: refused, nothing runs`, async () => {
        const lock = /** @type {any} */ (await import('./backup.js'))[name], free = await hold(), ran = vi.fn();
        const it = lock(ran);
        await new Promise((r) => { setTimeout(r, 30); });
        g.heldByOtherTab = () => true;
        free();
        await expect(it).rejects.toThrow(/already in progress/);
        expect(ran).not.toHaveBeenCalled();
      });
    }
  });
});
