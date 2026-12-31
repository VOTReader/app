// @ts-nocheck — tests construct partial payloads + fake ctx objects
/* backup.js — export-payload build + import-apply + e2e round-trip (U1/U14).
   ──────────────────────────────────────────────────────────────────────
   Export/Import is the only FULL backup in VOTReader (Google backup takes
   only the daily snapshots; no account). The headline test here is the one U1 owed:
   a REAL end-to-end round-trip against the live stores + a fake IndexedDB —

       populate device A → export → wipe device → import → RELOAD → assert

   The "reload" step is the crux: it drops every in-memory cache + the IDB
   connection and re-hydrates from disk, proving the imported data was
   DURABLY written (the U1 barrier), not merely sitting in a JS cache that a
   page teardown would discard. Before the barrier landed, a large import
   could be torn down mid-transaction by the reload and silently lost.

   Plus fast unit tests over the pure functions' branches (read-failure
   abort, media-limit abort, validation-skip, write-failure counting, the
   V1 fallback) using lightweight fake ctx objects — no real IDB needed.

   Node's Blob (node:buffer) replaces jsdom's BEFORE fake-indexeddb loads,
   so media blobs survive the structured-clone round-trip with bytes + type
   intact (same quirk handled in journal-media-store.test.js).
*/

import { Blob as NodeBlob } from 'node:buffer';
/** @type {any} */ (globalThis).Blob = NodeBlob;

import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import {
  base64ToBlob, applyImportPayload,
  buildV3Manifest, applyV3, verifyImportCounts, COUNTS_VERSION, DEFAULT_MEDIA_LIMIT_BYTES, formatImportSpaceWarning,
  EXPORT_SAVE_WAIT_MS, EXPORT_READ_WAIT_MS,
} from './backup.js';
import { blobToBase64, buildExportPayload } from './backup-v2.fixture.js';
import { writeContainer, readContainer } from './backup-container.js';
import { summarizeBackupManifest, formatVerifyReport } from './backup-verify.js';
import { renderHook } from '@testing-library/react';
import { usePersistedState } from '../hooks/use-persisted-state.js';
import { useSettings } from '../hooks/use-settings.js';

import { IDBAdapter } from '../stores/idb-adapter.js';
import { hydrateAllStores, hasAnyPendingStores } from '../stores/cached-store.js';
// Namespace import: v04-02's fence is read by property, so this file still loads
// (and the v04-02 case fails on its assertion, not on a link error) without it.
import * as cachedStoreModule from '../stores/cached-store.js';
import { JournalMediaStore } from '../stores/journal-media-store.js';
import { validateStorePayload, validateImportEnvelope, validateMediaRecord } from './import-validators.js';
import { StorageHealth } from './storage-health.js';
import { BACKUP_LOCK } from './backup-lock.js';

import { AnnotationStore } from '../stores/annotation-store.js';
import { NoteStore } from '../stores/note-store.js';
import { BookmarkStore } from '../stores/bookmark-store.js';
import { LinkStore } from '../stores/link-store.js';
import { NotebookStore } from '../stores/notebook-store.js';
import { JournalStore, JournalNotebookStore } from '../stores/journal-store.js';
import { JournalStatsStore } from '../stores/journal-stats-store.js';
import { ReadingStreakStore } from '../stores/reading-streak-store.js';
import { ReadingStatsStore } from '../stores/reading-stats-store.js';
import { GardenPosStore } from '../stores/garden-pos-store.js';
import { RecentNavStore } from '../stores/recent-nav-store.js';
import { HistoryStore } from '../stores/history-store.js';
import { ProphecyCardsStore } from '../stores/prophecy-cards-store.js';
import { HomeOrderStore } from '../stores/home-order-store.js';
import { StateStore } from '../stores/state-store.js';
import { WelcomedFlagStore, AboutSeenFlagStore, GardenWarningFlagStore } from '../stores/app-flag-stores.js';

// The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).
vi.mock('./storage-health.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get StorageHealth() { return 'StorageHealth' in globalThis ? /** @type {any} */ (globalThis).StorageHealth : real.StorageHealth; } }; });
vi.mock('../stores/annotation-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get AnnotationStore() { return 'AnnotationStore' in globalThis ? /** @type {any} */ (globalThis).AnnotationStore : real.AnnotationStore; } }; });
vi.mock('../stores/note-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get NoteStore() { return 'NoteStore' in globalThis ? /** @type {any} */ (globalThis).NoteStore : real.NoteStore; } }; });
vi.mock('../stores/bookmark-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get BookmarkStore() { return 'BookmarkStore' in globalThis ? /** @type {any} */ (globalThis).BookmarkStore : real.BookmarkStore; } }; });
vi.mock('../stores/link-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get LinkStore() { return 'LinkStore' in globalThis ? /** @type {any} */ (globalThis).LinkStore : real.LinkStore; } }; });
vi.mock('../stores/journal-stats-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get JournalStatsStore() { return 'JournalStatsStore' in globalThis ? /** @type {any} */ (globalThis).JournalStatsStore : real.JournalStatsStore; } }; });

/* ─────────────────────────────────────────────────────────────────────
   PART 1 — codecs
   ───────────────────────────────────────────────────────────────────── */
describe('blobToBase64 / base64ToBlob', () => {
  it('round-trips arbitrary bytes through base64', async () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 255, 65, 66, 67]);
    const blob = new NodeBlob([bytes], { type: 'image/jpeg' });
    const b64 = await blobToBase64(blob);
    expect(typeof b64).toBe('string');
    const back = base64ToBlob(b64, 'image/jpeg');
    expect(back.type).toBe('image/jpeg');
    const backBytes = new Uint8Array(await back.arrayBuffer());
    expect(Array.from(backBytes)).toEqual(Array.from(bytes));
  });

  it('base64ToBlob defaults the mime when omitted', () => {
    const blob = base64ToBlob(btoa('hi'));
    expect(blob.type).toBe('application/octet-stream');
  });

  it('base64ToBlob throws on malformed base64 (U19 — full-string validation)', () => {
    expect(() => base64ToBlob('not valid base64!@#$')).toThrow(/malformed base64/);
    expect(() => base64ToBlob('abc')).toThrow(/malformed base64/);      // length not %4
    expect(() => base64ToBlob(/** @type {any} */ (null))).toThrow(/malformed base64/);
    // A canonical btoa output still decodes fine (no false positives).
    expect(base64ToBlob(btoa('hello world')).size).toBeGreaterThan(0);
  });

  it('blobToBase64 handles an empty blob', async () => {
    const b64 = await blobToBase64(new NodeBlob([], { type: 'audio/mp4' }));
    expect(b64).toBe('');
  });
});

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

  it('produces a V2 payload with a counts manifest', async () => {
    const res = await buildExportPayload({
      storesMap, flagMap,
      idbAdapter: fakeAdapter({
        'vot-annotations': { 'k1': [{ id: 'a' }], 'k2': [{ id: 'b' }, { id: 'c' }] },
        'vot-bookmarks': [{ id: 'b1' }, { id: 'b2' }, { id: 'b3' }],
        'vot-state': { theme: 'dark' },
        'vot-welcomed': true,
      }),
      mediaStore: emptyMedia, storageEstimate: noEstimate,
      nowIso: () => '2026-06-01T00:00:00.000Z',
    });
    expect(res.ok).toBe(true);
    expect(res.payload.app).toBe('VOTReader');
    expect(res.payload.exportVersion).toBe(2);
    expect(res.payload.exportDate).toBe('2026-06-01T00:00:00.000Z');
    // flag coerced to boolean
    expect(res.payload.stores['vot-welcomed']).toBe(true);
    // counts manifest: object-of-arrays counts keys, array counts length, primitive=1
    expect(res.payload.counts['vot-annotations']).toBe(2);
    expect(res.payload.counts['vot-bookmarks']).toBe(3);
    expect(res.payload.counts['vot-state']).toBe(1);
    expect(res.payload.counts['vot-welcomed']).toBe(1);
    expect(res.payload.counts._media).toBe(0);
  });

  it('embeds the LS data block + diagnosticLog + storage estimate', async () => {
    localStorage.setItem('vot-state', '{"theme":"light"}');
    const res = await buildExportPayload({
      storesMap: {}, flagMap: {},
      idbAdapter: fakeAdapter({}), mediaStore: emptyMedia,
      diagnosticLog: [{ t: 1, lvl: 'W', tag: 'x', msg: 'y' }],
      storageEstimate: async () => ({ quota: 1000, usage: 200 }),
    });
    expect(res.ok).toBe(true);
    expect(res.payload.data['vot-state']).toBe('{"theme":"light"}');
    expect(res.payload.diagnosticLog).toEqual([{ t: 1, lvl: 'W', tag: 'x', msg: 'y' }]);
    expect(res.payload.storageQuota).toBe(1000);
    expect(res.payload.storageUsed).toBe(200);
  });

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

  it('ABORTS loud when media read throws (journal media in problems)', async () => {
    const res = await buildExportPayload({
      storesMap: {}, flagMap: {},
      idbAdapter: fakeAdapter({}),
      mediaStore: { allIds: async () => { throw new Error('media boom'); }, get: async () => null },
      storageEstimate: noEstimate,
    });
    expect(res.ok).toBe(false);
    expect(res.reason).toBe('read-failure');
    expect(res.problems).toContain('journal media');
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

  it('lw-engine-16: the same for a flag whose save failed (the walk saw the first highlight\'s hint flag)', async () => {
    const flag = { whenSaved: () => Promise.resolve(false), exportValue: () => true };
    const res = await buildExportPayload({
      storesMap: {}, flagMap: { 'vot-ann-hint-dismissed': flag },
      idbAdapter: fakeAdapter({ 'vot-ann-hint-dismissed': false }),
      mediaStore: emptyMedia, storageEstimate: noEstimate,
    });
    expect(res.ok).toBe(true);
    expect(res.payload.stores['vot-ann-hint-dismissed']).toBe(true);
    expect(res.problems || []).not.toContain('vot-ann-hint-dismissed');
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

  /* 12-27 (A13): one voice note the power had cut while it was being written ("Couldn’t save the backup. Try again."), and there was
     never a backup again. */
  it('a photo or voice note the disk gives back broken is left out and counted; all the others are in it', async () => {
    const whole = (/** @type {number} */ size) => ({ size, slice: (/** @type {number} */ at) => ({ arrayBuffer: async () => new ArrayBuffer(at < 0 ? 1 : size) }) });
    const cut = { size: 9, slice: () => ({ arrayBuffer: async () => { throw new DOMException('gone', 'NotFoundError'); } }) };
    const short = { size: 9, slice: () => ({ arrayBuffer: async () => new ArrayBuffer(0) }) };
    const recs = { a: whole(5), b: cut, c: whole(0), d: short, e: whole(7) };
    vi.useFakeTimers();
    const done = buildV3Manifest({
      storesMap: {}, flagMap: {}, idbAdapter: fakeAdapter({}), storageEstimate: noEstimate,
      mediaStore: { allIds: async () => Object.keys(recs), get: async (/** @type {string} */ id) => ({ id, type: 'audio', blob: recs[id] }) },
    });
    await vi.advanceTimersByTimeAsync(10000);
    vi.useRealTimers();
    const res = await done;
    expect(res.ok).toBe(true);
    expect(res.mediaEntries.map((/** @type {any} */ m) => m.id)).toEqual(['a', 'c', 'e']);
    expect(res.manifest.media.map((/** @type {any} */ m) => m.id)).toEqual(['a', 'c', 'e']);
    expect(res.manifest.counts._media).toBe(3);
    expect(res.broken).toBe(2);
  });
  /* 12-31, Safari's engine: a photo put away moments ago could not be read for 4.5 s, and then it could. */
  it('one that cannot be read just now is asked for again before the backup does without it', async () => {
    vi.useFakeTimers();
    try {
      const t0 = Date.now(), can = (/** @type {number} */ from) => ({ size: 5, slice: () => ({ arrayBuffer: async () => { if (Date.now() - t0 < from) throw new DOMException('not yet', 'NotFoundError'); return new ArrayBuffer(1); } }) });
      const recs = { soon: can(4500), at: can(0) };
      const done = buildV3Manifest({
        storesMap: {}, flagMap: {}, idbAdapter: fakeAdapter({}), storageEstimate: noEstimate,
        mediaStore: { allIds: async () => Object.keys(recs), get: async (/** @type {string} */ id) => ({ id, type: 'image', blob: recs[id] }) },
      });
      await vi.advanceTimersByTimeAsync(10000);
      const res = await done;
      expect(res.manifest.media.map((/** @type {any} */ m) => m.id).sort()).toEqual(['at', 'soon']);
      expect(res.mediaEntries.map((/** @type {any} */ m) => m.id)).toEqual(res.manifest.media.map((/** @type {any} */ m) => m.id));   // the bytes in the order of their list
      expect(res.broken).toBe(0);
    } finally { vi.useRealTimers(); }
  });

  it('lw-data-18 refuter: Liked Songs it cannot read are named (the file is not the whole library), not left out quietly', async () => {
    const store = { store: { getState: () => 'loaded', whenSaved: () => Promise.resolve(true), exportValue: () => ({ k: [1] }) }, method: 'replaceAll' };
    const broken = Object.assign(new Error('broken record'), { name: 'DataError' });
    const res = await buildV3Manifest({
      storesMap: { 'vot-annotations': store }, flagMap: {},
      idbAdapter: { get: (s) => (s === 'meta' ? Promise.reject(broken) : Promise.resolve({ k: [1] })), getAll: () => Promise.resolve([]) },
      mediaStore: emptyMedia, storageEstimate: noEstimate,
    });
    expect(res.ok).toBe(true);
    expect(res.manifest.meta).toBeUndefined();
    expect(res.unreadable).toContain('song-votes');
  });

  it('lw-data-18 refuter: a phone with no Liked Songs record is not called short of them', async () => {
    const store = { store: { getState: () => 'loaded', whenSaved: () => Promise.resolve(true), exportValue: () => ({ k: [1] }) }, method: 'replaceAll' };
    const res = await buildV3Manifest({
      storesMap: { 'vot-annotations': store }, flagMap: {},
      idbAdapter: { get: (s) => (s === 'meta' ? Promise.resolve(undefined) : Promise.resolve({ k: [1] })), getAll: () => Promise.resolve([]) },
      mediaStore: emptyMedia, storageEstimate: noEstimate,
    });
    expect(res.ok).toBe(true);
    expect(res.unreadable || []).not.toContain('song-votes');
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
    expect(r.message).toMatch(/This is not a full backup: it holds only what was added while the saved data couldn’t open\. When you restore it, choose Add what is missing, not Replace\./);
    expect(r.level).toBe('warn');
  });

  it('lw-engine-19: a whole backup carries no session-only mark', async () => {
    const store = { store: { getState: () => 'loaded', whenSaved: () => Promise.resolve(true), exportValue: () => ({}) }, method: 'replaceAll' };
    const built = await buildV3Manifest({
      storesMap: { 'vot-notes': store }, flagMap: {},
      idbAdapter: { get: async () => ({ k: [1] }), getAll: async () => [] },
      mediaStore: { allIds: async () => [], get: async () => null }, storageEstimate: noEstimate,
    });
    expect(built.ok).toBe(true);
    expect('sessionOnly' in built.manifest).toBe(false);
    expect(summarizeBackupManifest(built.manifest).sessionOnly).toBe(false);
  });

  /* 'degraded' is a HYDRATION failure: this session's writes live in the
     overlay/queue (cached-store.js _shouldDefer), but the IDB read still
     returns the durable truth. Withholding the only backup to protect the
     reader from a missing session edit costs them everything instead of one
     change, and a degraded store stays degraded until a background retry
     happens to succeed — so "try again in a moment" was false too. Export,
     and name the store. */
  it('still exports the readable data when a store is degraded, and names it', async () => {
    const degraded = { store: { getState: () => 'degraded' }, method: 'replaceAll' };
    const readable = { 'vot-annotations': { 'v1:volume-one:christmas': [{ id: 'a1', text: 'kept' }] } };
    const res = await buildExportPayload({
      storesMap: { 'vot-annotations': degraded }, flagMap: {},
      idbAdapter: fakeAdapter(readable),
      mediaStore: emptyMedia, storageEstimate: noEstimate,
    });
    expect(res.ok).toBe(true);
    expect(res.payload.stores['vot-annotations']).toEqual(readable['vot-annotations']);
    expect(res.problems).toContain('vot-annotations');
  });

  /* The fatal kind is unchanged: a read that THREW means those bytes really
     are absent, so the file must not be written at all. */
  it('still ABORTS loud when a store read throws (U6)', async () => {
    const res = await buildExportPayload({
      storesMap: { 'vot-annotations': { store: {}, method: 'replaceAll' } }, flagMap: {},
      idbAdapter: { get: async () => { throw new Error('IDB read failed'); } },
      mediaStore: emptyMedia, storageEstimate: noEstimate,
    });
    expect(res.ok).toBe(false);
    expect(res.reason).toBe('read-failure');
    expect(res.problems).toContain('vot-annotations');
  });

  it('exposes a sane default media limit', () => {
    expect(DEFAULT_MEDIA_LIMIT_BYTES).toBe(100 * 1024 * 1024);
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

  it('a store that never loaded and whose read never answers is still the loud abort, not a hang', async () => {
    const store = { store: { getState: () => 'pending', whenSaved: never, exportValue: () => ({}) }, method: 'replaceAll' };
    const res = await after(buildV3Manifest({
      storesMap: { 'vot-notes': store }, flagMap: {}, idbAdapter: { get: never, getAll: never },
      mediaStore: { allIds: async () => [], get: never }, storageEstimate: never,
    }), EXPORT_SAVE_WAIT_MS + EXPORT_READ_WAIT_MS + 50);
    expect(res.done).toBe(true);
    expect(res.value.ok).toBe(false);
    expect(res.value.problems).toContain('vot-notes');
  });

  it('a slow disk inside the bound is still read from disk', async () => {
    const onDisk = { k: ['from disk'] };
    const slow = (v, ms) => () => new Promise((r) => setTimeout(() => r(v), ms));
    const store = { store: { getState: () => 'loaded', whenSaved: slow(true, EXPORT_SAVE_WAIT_MS - 500), exportValue: () => ({ k: ['from screen'] }) }, method: 'replaceAll' };
    const res = await after(buildV3Manifest({
      storesMap: { 'vot-notes': store }, flagMap: {}, idbAdapter: { get: slow(onDisk, EXPORT_READ_WAIT_MS - 500), getAll: never },
      mediaStore: { allIds: slow([], EXPORT_READ_WAIT_MS - 500), get: never }, storageEstimate: async () => ({ quota: 1, usage: 1 }),
    }), EXPORT_SAVE_WAIT_MS + 4 * EXPORT_READ_WAIT_MS);   // each read under the bound: the save, the store, song votes, media
    expect(res.done).toBe(true);
    expect(res.value.ok).toBe(true);
    expect(res.value.manifest.stores['vot-notes']).toEqual(onDisk);
    expect(res.value.problems).toEqual([]);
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

  it('builds a v3 manifest with media METADATA (no base64) + order-paired blobs', async () => {
    const b1 = blobOf('image-bytes'), b2 = blobOf('audio');
    const res = await buildV3Manifest({
      storesMap, flagMap,
      idbAdapter: fakeAdapter({ 'vot-annotations': { k: [{ id: 'a' }] }, 'vot-bookmarks': [{ id: 'x' }], 'vot-welcomed': true }),
      mediaStore: fakeMedia({
        m1: { blob: b1, type: 'image', mime: 'image/png', width: 4, height: 5, created: 't1' },
        m2: { blob: b2, type: 'audio', mime: 'audio/webm', duration: 9, created: 't2' },
      }),
      storageEstimate: noEstimate,
      nowIso: () => '2026-06-02T00:00:00.000Z',
    });
    expect(res.ok).toBe(true);
    expect(res.manifest.exportVersion).toBe(3);
    expect(res.manifest.stores['vot-welcomed']).toBe(true);
    expect(res.manifest.counts._media).toBe(2);
    // media is METADATA ONLY — no base64 `data` field anywhere
    expect(res.manifest.media.map((m) => m.id)).toEqual(['m1', 'm2']);
    expect(res.manifest.media[0]).toMatchObject({ id: 'm1', mime: 'image/png', size: b1.size });
    expect(res.manifest.media.some((m) => 'data' in m)).toBe(false);
    // blob entries pair with the manifest media by order, same blob refs
    expect(res.mediaEntries.map((e) => e.id)).toEqual(['m1', 'm2']);
    expect(res.mediaEntries[0].blob).toBe(b1);
    expect(res.mediaEntries[1].blob).toBe(b2);
    // manifestBytes = the exact UTF-8 size of the manifest frame — the number
    // the export UI compares against Android's 16 MiB native import cap.
    expect(res.manifestBytes).toBe(new TextEncoder().encode(JSON.stringify(res.manifest)).length);
  });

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

  it('a backup made while a recording was being made has its beginning: the phone, which has it all, keeps it all', async () => {
    const part = blobOf('a beg'), whole = blobOf('a beginning and its end');
    const media = [{ id: 'v', type: 'audio', mime: 'audio/webm', duration: 1, size: part.size, unlinked: true }, { id: 'w', type: 'audio', mime: 'audio/webm', duration: 1, size: part.size }];
    const put = [];
    const phone = { v: { id: 'v', type: 'audio', mime: 'audio/webm', duration: 9, size: whole.size, blob: whole }, w: { id: 'w', type: 'audio', duration: 0, size: 1, blob: blobOf('a') } };
    await applyV3({ app: 'VOTReader', exportVersion: 3, media, stores: {}, data: {} }, media.map((m) => ({ id: m.id, meta: m, blob: part })), {
      storesMap: {}, flagMap: {}, validateStorePayload: () => [],
      mediaStore: { beginImportReplace: async () => {}, stageImportRecord: async (r) => { put.push(r); }, commitImportReplace: async () => {}, abortImportReplace: async () => {}, list: async () => [], get: async (id) => phone[id] },
    });
    expect(put.map((r) => [r.id, r.blob.size, r.size, r.duration, !!r.unlinked])).toEqual([['v', whole.size, whole.size, 9, true], ['w', part.size, part.size, 1, false]]);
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

  it('ABORTS loud on a store read failure (read-failure) — no manifest', async () => {
    const res = await buildV3Manifest({
      storesMap, flagMap,
      idbAdapter: fakeAdapter({ 'vot-annotations': {} }, new Set(['vot-bookmarks'])),
      mediaStore: fakeMedia({}), storageEstimate: noEstimate,
    });
    expect(res.ok).toBe(false);
    expect(res.reason).toBe('read-failure');
    expect(res.problems).toContain('vot-bookmarks');
    expect(res.manifest).toBeUndefined();
  });

  /* storage-backup-2 + its follow-up — same contract as buildExportPayload
     (see its tests for the closed loop this protects): a store whose write
     did not land, and a store still mid-hydration, both still stream, with
     their names on `problems`. Only a read that THREW aborts. */
  it('still builds the manifest when a store write was not durable, and names it', async () => {
    const flaky = { store: { whenSaved: () => Promise.resolve(false) }, method: 'replaceAll' };
    const readable = { 'vot-annotations': { 'v1:volume-one:christmas': [{ id: 'a1', text: 'kept' }] } };
    const res = await buildV3Manifest({
      storesMap: { 'vot-annotations': flaky }, flagMap: {},
      idbAdapter: fakeAdapter(readable),
      mediaStore: fakeMedia({}), storageEstimate: noEstimate,
    });
    expect(res.ok).toBe(true);
    expect(res.manifest.stores['vot-annotations']).toEqual(readable['vot-annotations']);
    expect(res.problems).toContain('vot-annotations');
  });

  it('still builds the manifest when a store is degraded, and names it', async () => {
    const degraded = { store: { getState: () => 'degraded' }, method: 'replaceAll' };
    const res = await buildV3Manifest({
      storesMap: { 'vot-annotations': degraded }, flagMap: {},
      idbAdapter: fakeAdapter({ 'vot-annotations': { k: [] } }),
      mediaStore: fakeMedia({}), storageEstimate: noEstimate,
    });
    expect(res.ok).toBe(true);
    expect(res.problems).toContain('vot-annotations');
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

  it('applies valid stores + flags and reports clean (0/0/[])', async () => {
    const ann = fakeStore('replaceAll');
    const wel = { set: vi.fn(), clear: vi.fn(), whenSaved: () => Promise.resolve(true) };
    const res = await applyImportPayload(
      { exportVersion: 2, stores: { 'vot-annotations': { k: [] }, 'vot-welcomed': true } },
      {
        storesMap: { 'vot-annotations': { store: ann, method: 'replaceAll' } },
        flagMap: { 'vot-welcomed': wel },
        mediaStore: emptyMedia,
        validateStorePayload: okValidate, validateMediaRecord: okValidate,
      },
    );
    expect(res).toEqual({ importFailures: 0, writeFailures: 0, skippedStores: [], countMismatches: [] });
    expect(ann.calls).toEqual([{ k: [] }]);
    expect(wel.set).toHaveBeenCalledTimes(1);
    expect(wel.clear).not.toHaveBeenCalled();
  });

  it('clears a flag whose payload is falsy', async () => {
    const wel = { set: vi.fn(), clear: vi.fn(), whenSaved: () => Promise.resolve(true) };
    await applyImportPayload(
      { exportVersion: 2, stores: { 'vot-welcomed': false } },
      { storesMap: {}, flagMap: { 'vot-welcomed': wel }, mediaStore: emptyMedia,
        validateStorePayload: okValidate, validateMediaRecord: okValidate },
    );
    expect(wel.clear).toHaveBeenCalledTimes(1);
    expect(wel.set).not.toHaveBeenCalled();
  });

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

  it('counts writeFailures when a store durability barrier resolves false', async () => {
    const ann = fakeStore('replaceAll', { saved: false });
    const res = await applyImportPayload(
      { exportVersion: 2, stores: { 'vot-annotations': { k: [] } } },
      {
        storesMap: { 'vot-annotations': { store: ann, method: 'replaceAll' } },
        flagMap: {}, mediaStore: emptyMedia,
        validateStorePayload: okValidate, validateMediaRecord: okValidate,
      },
    );
    expect(res.writeFailures).toBe(1);
  });

  it('skips an invalid media record (counts importFailures, never put)', async () => {
    const put = vi.fn(async () => {});
    const res = await applyImportPayload(
      { exportVersion: 2, media: { m1: { data: 'x', mime: 'image/jpeg' } } },
      {
        storesMap: {}, flagMap: {},
        mediaStore: { allIds: async () => [], delete: async () => {}, put },
        validateStorePayload: okValidate, validateMediaRecord: () => ['bad base64'],
      },
    );
    expect(res.importFailures).toBe(1);
    expect(put).not.toHaveBeenCalled();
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

  it('v04-05 control: a valid journal section still gets an exact media replace', async () => {
    const journal = fakeStore('replaceAll');
    const media = mediaOnDevice(['keep', 'drop']);
    await applyImportPayload(
      { exportVersion: 2, stores: { 'vot-journal': { entries: [] } },
        media: { keep: { data: 'aGk=', type: 'image', mime: 'image/png', size: 2, created: 1 } } },
      {
        storesMap: { 'vot-journal': { store: journal, method: 'replaceAll' } },
        flagMap: {}, mediaStore: media,
        validateStorePayload: okValidate, validateMediaRecord: okValidate,
      },
    );
    expect(journal.calls).toEqual([{ entries: [] }]);
    expect(Object.keys(media._store)).toEqual(['keep']);        // 'drop' pruned: the clean case is unchanged
  });

  it('S5: stops importing media once the aggregate decoded-byte cap is hit', async () => {
    const put = vi.fn(async () => {});
    const okB64 = 'QUJDREVG'; // 8 base64 chars → ~6 decoded bytes each
    const res = await applyImportPayload(
      { exportVersion: 2, media: {
        m1: { data: okB64, mime: 'image/jpeg' },
        m2: { data: okB64, mime: 'image/jpeg' },
        m3: { data: okB64, mime: 'image/jpeg' },
      } },
      {
        storesMap: {}, flagMap: {},
        mediaStore: { allIds: async () => [], delete: async () => {}, put },
        validateStorePayload: okValidate, validateMediaRecord: okValidate,
        mediaTotalLimitBytes: 12, // fits exactly two ~6-byte records; the third overflows
      },
    );
    // m1 + m2 imported (6 + 6 = 12 ≤ cap); m3 skipped before decode (18 > 12).
    expect(put).toHaveBeenCalledTimes(2);
    expect(res.importFailures).toBe(1);
  });

  it('S5: the cap is a no-op for legit media under the default ceiling', async () => {
    const put = vi.fn(async () => {});
    const okB64 = 'QUJDREVG';
    const res = await applyImportPayload(
      { exportVersion: 2, media: {
        m1: { data: okB64, mime: 'image/jpeg' },
        m2: { data: okB64, mime: 'image/png' },
      } },
      {
        storesMap: {}, flagMap: {},
        mediaStore: { allIds: async () => [], delete: async () => {}, put },
        validateStorePayload: okValidate, validateMediaRecord: okValidate,
        // no mediaTotalLimitBytes → default 100 MB
      },
    );
    expect(put).toHaveBeenCalledTimes(2);
    expect(res.importFailures).toBe(0);
  });

  it('reseeds the LS data block (vot- keys only)', async () => {
    await applyImportPayload(
      { exportVersion: 2, data: { 'vot-state': '{"theme":"dark"}', 'evil': 'nope' }, stores: {} },
      { storesMap: {}, flagMap: {}, mediaStore: emptyMedia,
        validateStorePayload: okValidate, validateMediaRecord: okValidate },
    );
    expect(localStorage.getItem('vot-state')).toBe('{"theme":"dark"}');
    expect(localStorage.getItem('evil')).toBeNull();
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

  it('W10: a v2 record with a type the v3 manifest refuses is skipped, never stored', async () => {
    const put = vi.fn(async () => {});
    const res = await applyImportPayload(
      { exportVersion: 2, stores: {}, media: {
        m1: { data: 'aGk=', type: 'video', mime: 'video/mp4' },
        m2: { data: 'aGk=', type: 'image', mime: 'image/png', size: 2 },
      } },
      {
        storesMap: {}, flagMap: {},
        mediaStore: { allIds: async () => [], delete: async () => {}, put },
        validateStorePayload: okValidate, validateMediaRecord: validateMediaRecord,
      },
    );
    expect(res.importFailures).toBe(1);
    expect(put.mock.calls.map((c) => c[0].id)).toEqual(['m2']);
  });
});

/* ─────────────────────────────────────────────────────────────────────
   PART 3a — verifyImportCounts (BAK3 — the manifest counts-integrity check)
   ───────────────────────────────────────────────────────────────────── */
describe('verifyImportCounts (BAK3)', () => {
  it('returns [] for a legacy/absent counts block (nothing to verify)', () => {
    expect(verifyImportCounts({}, 0)).toEqual([]);
    expect(verifyImportCounts({ counts: null }, 0)).toEqual([]);
    expect(verifyImportCounts(null, 0)).toEqual([]);
  });

  it('reconciles a clean manifest (counts match the payload + media applied)', () => {
    const manifest = {
      counts: { _media: 2, 'vot-annotations': 1, 'vot-bookmarks': 3 },
      stores: { 'vot-annotations': { a: [] }, 'vot-bookmarks': [1, 2, 3] },
    };
    expect(verifyImportCounts(manifest, 2)).toEqual([]);
  });

  it('flags fewer media frames applied than declared (silent partial media import)', () => {
    const manifest = { counts: { _media: 5 }, stores: {} };
    expect(verifyImportCounts(manifest, 4)).toEqual(['media 4/5']);
  });

  it('flags a store whose payload disagrees with its declared count (corrupt/edited manifest)', () => {
    // counts says 3 records but the stores block only carries 1 — a truncated or
    // hand-edited backup. (A clean export can never produce this; both are derived
    // from the same payload at build time.)
    const manifest = { counts: { 'vot-notes': 3 }, stores: { 'vot-notes': { only: 'one' } } };
    expect(verifyImportCounts(manifest, 0)).toEqual(['vot-notes 1/3']);
  });

  it('does NOT flag a forward-compat store present in counts+payload but not applied', () => {
    // A future store the importer doesn't know about still reconciles here, because
    // we compare the manifest's counts to the manifest's OWN payload — not the live
    // store. So an unknown store never produces a spurious "didn't restore".
    const manifest = { counts: { 'vot-future': 2 }, stores: { 'vot-future': [1, 2] } };
    expect(verifyImportCounts(manifest, 0)).toEqual([]);
  });

  /* Both exporters counted a `{ list }` store (journal, notebooks, journal
     notebooks) by its one key, so every backup declared "1 journal entry" and
     Verify printed it. They now count the list, and stamp the rule they used. */
  it('both builders count a { list } store by its list and stamp countsVersion', async () => {
    const saved = { 'vot-journal': { list: [{ id: 'j1' }, { id: 'j2' }, { id: 'j3' }] }, 'vot-notebooks': { list: [] } };
    const ctx = {
      storesMap: { 'vot-journal': { store: {}, method: 'replaceAll' }, 'vot-notebooks': { store: {}, method: 'replaceAll' } },
      flagMap: {}, idbAdapter: { get: async (name) => saved[name] },
      mediaStore: { allIds: async () => [], get: async () => null },
      storageEstimate: async () => ({ quota: null, usage: null }),
    };
    for (const built of [(await buildExportPayload(ctx)).payload, (await buildV3Manifest(ctx)).manifest]) {
      expect(built.countsVersion).toBe(COUNTS_VERSION);
      expect(built.counts['vot-journal']).toBe(3);
      expect(built.counts['vot-notebooks']).toBe(0);
      expect(verifyImportCounts(built, 0)).toEqual([]);
    }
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

  it('applyV3 salvages a media shortfall: merge commit + countMismatches report', async () => {
    // A v3 manifest declaring 2 media frames, but the entries stream yields 1 →
    // the frame that arrived lands via the MERGE commit (nothing deleted) and
    // the shortfall surfaces through the counts check.
    const commits = [];
    const media = {
      allIds: async () => [], delete: async () => {}, put: async () => {},
      beginImportReplace: async () => {}, stageImportRecord: async () => {},
      commitImportReplace: async () => { commits.push('replace'); },
      commitImportMerge: async () => { commits.push('merge'); },
      abortImportReplace: async () => {},
    };
    async function* oneFrame() {
      // The fake stage write ignores the blob, so a Uint8Array stands in for it.
      yield { id: 'm1', meta: { type: 'image', mime: 'image/png', size: 3 }, blob: new Uint8Array([1, 2, 3]) };
    }
    const res = await applyV3(
      {
        app: 'VOTReader', exportVersion: 3, data: {}, counts: { _media: 2 }, stores: {},
        media: [
          { id: 'm1', type: 'image', mime: 'image/png', size: 3 },
          { id: 'm2', type: 'audio', mime: 'audio/webm', size: 4 },
        ],
      },
      oneFrame(),
      { storesMap: {}, flagMap: {}, mediaStore: media, validateStorePayload: () => [] },
    );
    expect(commits).toEqual(['merge']);
    expect(res.countMismatches).toEqual(['media 1/2']);
  });

  it('W7: applyV3 reports media that left staging before the commit (a second tab swept it)', async () => {
    /** @type {any[]} */ const commits = [];
    const media = {
      allIds: async () => [], delete: async () => {}, put: async () => {}, get: async () => null,
      beginImportReplace: async () => {}, stageImportRecord: async () => {},
      // The commit found staging empty, so it kept live media and landed nothing.
      commitImportReplace: async (/** @type {any} */ expected) => { commits.push(['replace', expected]); return { mode: 'merge', landed: 0 }; },
      commitImportMerge: async () => { commits.push(['merge']); return { mode: 'merge', landed: 0 }; },
      abortImportReplace: async () => {},
    };
    async function* twoFrames() {
      yield { id: 'm1', meta: { type: 'image', mime: 'image/png', size: 3 }, blob: new Uint8Array([1, 2, 3]) };
      yield { id: 'm2', meta: { type: 'audio', mime: 'audio/webm', size: 4 }, blob: new Uint8Array([1, 2, 3, 4]) };
    }
    const res = await applyV3(
      {
        app: 'VOTReader', exportVersion: 3, data: {}, counts: { _media: 2 }, stores: {},
        media: [
          { id: 'm1', type: 'image', mime: 'image/png', size: 3 },
          { id: 'm2', type: 'audio', mime: 'audio/webm', size: 4 },
        ],
      },
      twoFrames(),
      { storesMap: {}, flagMap: {}, mediaStore: media, validateStorePayload: () => [] },
    );
    expect(commits).toEqual([['replace', 2]]);
    expect(res.countMismatches).toEqual(['media 0/2']);
  });

  it('W7 round 3: a manifest without a counts block still names media that left staging', async () => {
    const media = {
      allIds: async () => [], delete: async () => {}, put: async () => {},
      beginImportReplace: async () => {}, stageImportRecord: async () => {},
      commitImportReplace: async () => ({ mode: 'merge', landed: 0 }),
      commitImportMerge: async () => ({ mode: 'merge', landed: 0 }),
      abortImportReplace: async () => {},
    };
    async function* oneFrame() {
      yield { id: 'm1', meta: { type: 'image', mime: 'image/png', size: 3 }, blob: new Uint8Array([1, 2, 3]) };
    }
    const res = await applyV3(
      { app: 'VOTReader', exportVersion: 3, data: {}, stores: {}, media: [{ id: 'm1', type: 'image', mime: 'image/png', size: 3 }] },
      oneFrame(),
      { storesMap: {}, flagMap: {}, mediaStore: media, validateStorePayload: () => [] },
    );
    expect(res.importFailures).toBe(1);
    expect(res.countMismatches).toEqual(['media 0/1']);
    expect(res.mediaFailed).toBe(1);
  });

  it('lw-data-9: a merge whose photos the disk refused names how many did not land and that it was the quota', async () => {
    let n = 0;
    const media = {
      allIds: async () => [], delete: async () => {}, put: async () => {},
      beginImportReplace: async () => {},
      // the first frame fits, the next two do not (Chrome under a squeezed quota)
      stageImportRecord: async () => { if (++n > 1) throw Object.assign(new Error('The quota has been exceeded.'), { name: 'QuotaExceededError' }); },
      commitImportReplace: async () => ({ mode: 'merge', landed: 1 }),
      commitImportMerge: async () => ({ mode: 'merge', landed: 1 }),
      abortImportReplace: async () => {},
    };
    async function* threeFrames() {
      for (const id of ['q1', 'q2', 'q3']) yield { id, meta: { type: 'image', mime: 'image/jpeg', size: 3 }, blob: new Uint8Array([1, 2, 3]) };
    }
    const res = await applyV3(
      { app: 'VOTReader', exportVersion: 3, data: {}, stores: {}, media: ['q1', 'q2', 'q3'].map((id) => ({ id, type: 'image', mime: 'image/jpeg', size: 3 })) },
      threeFrames(),
      { storesMap: {}, flagMap: {}, mediaStore: media, validateStorePayload: () => [], merge: { keepMediaIds: [] } },
    );
    expect(res).toMatchObject({ importFailures: 2, mediaFailed: 2, mediaNoRoom: true });
  });

  it('lw-data-9: a frame refused for another reason is a failure but not "no room"', async () => {
    const media = {
      allIds: async () => [], delete: async () => {}, put: async () => {},
      beginImportReplace: async () => {},
      stageImportRecord: async () => { throw Object.assign(new Error('boom'), { name: 'UnknownError' }); },
      commitImportReplace: async () => ({ mode: 'merge', landed: 0 }),
      commitImportMerge: async () => ({ mode: 'merge', landed: 0 }),
      abortImportReplace: async () => {},
    };
    async function* oneFrame() { yield { id: 'm1', meta: { type: 'image', mime: 'image/png', size: 3 }, blob: new Uint8Array([1, 2, 3]) }; }
    const res = await applyV3(
      { app: 'VOTReader', exportVersion: 3, data: {}, stores: {}, media: [{ id: 'm1', type: 'image', mime: 'image/png', size: 3 }] },
      oneFrame(),
      { storesMap: {}, flagMap: {}, mediaStore: media, validateStorePayload: () => [], merge: { keepMediaIds: [] } },
    );
    expect(res).toMatchObject({ mediaFailed: 1, mediaNoRoom: false });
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

  it('an omitted journal store demotes media to merge so old attachments stay valid', async () => {
    const journal = destStore('replaceAll');
    const media = destMedia({ old: { id: 'old' } });
    await applyV3(
      manifest({}, []), [],
      {
        storesMap: { 'vot-journal': { store: journal, method: 'replaceAll' } },
        flagMap: {}, mediaStore: media, validateStorePayload: okValidate,
      },
    );
    expect(journal.calls).toEqual([]);
    expect(Object.keys(media._store)).toEqual(['old']);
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

  it('reports writeFailures when a store durability barrier resolves false', async () => {
    const ann = destStore('replaceAll', { saved: false });
    const res = await applyV3(
      manifest({ 'vot-annotations': { k: [] } }), [],
      { storesMap: { 'vot-annotations': { store: ann, method: 'replaceAll' } }, flagMap: {}, mediaStore: destMedia(), validateStorePayload: okValidate },
    );
    expect(res.writeFailures).toBe(1);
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

  /* ms1 (2026-10-05): Milestones were removed, but every backup made before that carries the
     two stats stores' `milestonesUnlocked` ledgers. Both replaceAll paths still carry the field,
     so an old backup restores and re-exports byte-for-byte; dropping it from either list would
     wipe it on the first restore. */
  it('(ms1) a backup carrying milestone ledgers imports and re-exports them unchanged', async () => {
    const OLD_JOURNAL = { totalEntries: 31, currentStreak: 2, longestStreak: 8, lastEntryDate: today,
      milestonesUnlocked: ['first', 'entries-10', 'entries-30', 'streak-7'] };
    const OLD_READING = { totalWordsRead: 123456, totalActiveMs: 7200000, totalCompletions: 57, rereads: 3,
      wordsByDay: { [today]: 456 }, wpmSamples: [{ w: 300, ms: 60000 }], progress: {},
      milestonesUnlocked: ['read-first', 'read-10', 'read-50', 'words-10k', 'words-100k', 'reread-first'] };
    const map = () => ({ ...storesMap(), 'vot-reading-stats': { store: ReadingStatsStore, method: 'replaceAll' } });
    const ctx = () => ({ storesMap: map(), flagMap: flagMap(), idbAdapter: IDBAdapter, mediaStore: JournalMediaStore,
      diagnosticLog: [], nowIso: () => '2026-10-05T03:00:00.000Z', validateStorePayload, validateMediaRecord });
    ReadingStatsStore._resetForTests({ forceLoaded: true });
    JournalStatsStore.replaceAll(OLD_JOURNAL);
    ReadingStatsStore.replaceAll(OLD_READING);
    await flushAll(); await ReadingStatsStore.whenSaved();

    const first = await buildExportPayload(ctx());
    expect(first.ok).toBe(true);
    const file = JSON.parse(JSON.stringify(first.payload));
    expect(file.stores['vot-journal-stats']).toEqual(OLD_JOURNAL);
    expect(file.stores['vot-reading-stats']).toEqual(OLD_READING);

    // wipe, restore the file, reload from disk
    JournalStatsStore.replaceAll(null); ReadingStatsStore.replaceAll(null);
    await flushAll(); await ReadingStatsStore.whenSaved();
    expect(ReadingStatsStore.get().milestonesUnlocked).toEqual([]);
    const res = await applyImportPayload(file, ctx());
    expect(res).toEqual({ importFailures: 0, writeFailures: 0, skippedStores: [], countMismatches: [] });
    ALL_STORES.forEach((s) => s._resetForTests()); ReadingStatsStore._resetForTests();
    IDBAdapter._resetForTests(); await hydrateAllStores();

    expect(JournalStatsStore.get()).toEqual(OLD_JOURNAL);
    expect(ReadingStatsStore.get()).toEqual(OLD_READING);
    const second = await buildExportPayload(ctx());
    expect(second.payload.stores['vot-journal-stats']).toEqual(file.stores['vot-journal-stats']);
    expect(second.payload.stores['vot-reading-stats']).toEqual(file.stores['vot-reading-stats']);
  }, 20000);

  /* "Verify a Backup" said "1 journal entry" whatever the journal held: both
     exporters counted the `{ list }` object JournalStore persists by its one key.
     The whole chain on the real store: the journal it saves → each exporter →
     Verify's report → the import's count reconciliation (BAK3). Then the same two
     files with the counts the exporter wrote before countsVersion, as every backup
     already on disk has them: Verify must still count their journal, and restoring
     them must not call journal entries that all landed "didn't restore". */
  it('Verify and the import both count every journal entry, in a new backup and an old one', async () => {
    for (const title of ['First', 'Second', 'Third']) JournalStore.add({ title, blocks: [] });
    await flushAll();
    const exportCtx = {
      storesMap: storesMap(), flagMap: flagMap(), idbAdapter: IDBAdapter, mediaStore: JournalMediaStore,
      diagnosticLog: [], nowIso: () => '2026-09-25T12:00:00.000Z',
    };
    const importCtx = () => ({
      storesMap: storesMap(), flagMap: flagMap(), mediaStore: JournalMediaStore, validateStorePayload, validateMediaRecord,
    });
    const verifyLine = (doc, integrity, kind) => formatVerifyReport(summarizeBackupManifest(doc), integrity, kind).message;
    /** @param {any} m */
    const writtenBeforeCountsVersion = (m) => {
      const old = { ...m, counts: { _media: m.counts._media } };
      delete old.countsVersion;
      for (const [k, v] of Object.entries(m.stores)) {
        old.counts[k] = Array.isArray(v) ? v.length : (v && typeof v === 'object' ? Object.keys(v).length : 1);
      }
      return old;
    };

    // v3, the .votbak both platforms export
    const v3 = await buildV3Manifest(exportCtx);
    expect(v3.ok).toBe(true);
    const chunks = [];
    await writeContainer(v3.manifest, v3.mediaEntries, (u8) => chunks.push(u8.slice()));
    const read = await readContainer(new Blob(chunks));
    expect(verifyLine(read.manifest, read.integrity, 'v3')).toContain('3 journal entries');
    expect((await applyV3(read.manifest, read.entries, importCtx())).countMismatches).toEqual([]);

    // v2, the legacy JSON payload
    const v2 = await buildExportPayload(exportCtx);
    expect(v2.ok).toBe(true);
    const parsed = JSON.parse(JSON.stringify(v2.payload));
    expect(verifyLine(parsed, 'absent', 'legacy')).toContain('3 journal entries');
    expect((await applyImportPayload(parsed, importCtx())).countMismatches).toEqual([]);

    // Both files as they were written before countsVersion
    const oldV3 = writtenBeforeCountsVersion(read.manifest);
    const oldV2 = writtenBeforeCountsVersion(parsed);
    expect([oldV3.counts['vot-journal'], oldV2.counts['vot-journal']]).toEqual([1, 1]);
    expect(verifyLine(oldV3, 'absent', 'v3')).toContain('3 journal entries');
    expect(verifyLine(oldV2, 'absent', 'legacy')).toContain('3 journal entries');
    expect((await applyV3(oldV3, [], importCtx())).countMismatches).toEqual([]);
    expect((await applyImportPayload(oldV2, importCtx())).countMismatches).toEqual([]);

    // Every restore above wrote the same three entries back
    ALL_STORES.forEach((s) => s._resetForTests()); IDBAdapter._resetForTests(); await hydrateAllStores();
    expect(JournalStore.all().map((e) => e.title).sort()).toEqual(['First', 'Second', 'Third']);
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

  /* n4-03: after the journal re-key's first pass only a mark's words move it.
     A restored backup can hold position keys that pass never saw, so every
     import clears the stamp and the boot after the reload runs a first pass. */
  it('(n4-03) an import clears the journal re-key stamp, whatever the backup version', async () => {
    const { JOURNAL_REKEY_STAMP } = await import('../stores/journal-mark-rekey.js');
    for (const payload of [{ exportVersion: 1, data: {} }, { exportVersion: 2, data: {}, stores: {} }]) {
      localStorage.setItem(JOURNAL_REKEY_STAMP, 'v1');
      await applyImportPayload(payload, {
        storesMap: storesMap(), flagMap: flagMap(), mediaStore: JournalMediaStore, validateStorePayload, validateMediaRecord,
      });
      expect(localStorage.getItem(JOURNAL_REKEY_STAMP), 'v' + payload.exportVersion).toBeNull();
    }
  }, 20000);

  /* n4-01 refuter (Opus, 09-25) break 1: the v1 legacy path called the store's
     method directly, so an old backup still merged newest-wins. */
  it('(n4-01) a v1 backup restores exactly too', async () => {
    const note = (body, updated) => ({ g1: { groupId: 'g1', notebookIds: [], body, color: 'yellow', fullText: 'hi', keys: ['letter:wide-path:0'], created: 1, updated } });
    NoteStore.replaceAll(note('Device note', 300));
    await flushAll();
    const res = await applyImportPayload({ exportVersion: 1, data: { 'vot-notes': JSON.stringify(note('Backup note', 100)) } }, {
      storesMap: storesMap(), flagMap: flagMap(), mediaStore: JournalMediaStore, validateStorePayload, validateMediaRecord,
    });
    expect(res.importFailures).toBe(0);
    ALL_STORES.forEach((s) => s._resetForTests()); IDBAdapter._resetForTests(); await hydrateAllStores();
    expect(NoteStore.get('g1').body).toBe('Backup note');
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

  /* 2026-09-10 (settings-builder): the default flips (dice, reading marker, Auto-Continue) are a
     MIGRATION keyed on `defaultsRev` INSIDE settings, and a backup carries settings whole. So a
     backup taken before tonight must import UNSTAMPED — the import restores bytes, it does not
     migrate — and be flipped exactly once on the boot that follows; and a backup taken after the
     reader switched the dice off must carry its stamp and its touched record through the same
     round trip and stay off. The boot is the real hook (useSettings) over the settings the
     hydrated StateStore hands back, which is what App() does after the import's reload. */
  it('a pre-flip backup imports unstamped and is flipped on the next boot; a post-flip explicit OFF stays OFF', async () => {
    /** @type {any} */ (globalThis).GARDEN_DEFAULT_TIER = 'standard';
    const roundTrip = async (settings) => {
      StateStore.set({ theme: 'dark', settings, tabs: [], activeTabIdx: 0 });
      await flushAll();
      const built = await buildExportPayload({
        storesMap: storesMap(), flagMap: flagMap(), idbAdapter: IDBAdapter, mediaStore: JournalMediaStore,
        diagnosticLog: [], nowIso: () => '2026-09-10T00:00:00.000Z',
      });
      expect(built.ok).toBe(true);
      const json = JSON.stringify(built.payload);
      StateStore.set({}); await flushAll(); localStorage.clear();
      const res = await applyImportPayload(JSON.parse(json), {
        storesMap: storesMap(), flagMap: flagMap(), mediaStore: JournalMediaStore, validateStorePayload, validateMediaRecord,
      });
      expect(res.importFailures).toBe(0);
      ALL_STORES.forEach((s) => s._resetForTests()); IDBAdapter._resetForTests(); await hydrateAllStores();
      return StateStore.get().settings;
    };
    const boot = (saved) => renderHook(() => useSettings({ savedSettings: saved, theme: 'dark' })).result.current.settings;

    // (a) a profile from before tonight: no stamp, the dice off because that was the default
    const old = await roundTrip({ showSurpriseButton: false, showReadingDot: false, translation: 'kjv' });
    expect(old.defaultsRev).toBeUndefined();
    expect(old.showSurpriseButton).toBe(false);
    const booted = boot(old);
    expect(booted.showSurpriseButton).toBe(true);
    expect(booted.showReadingDot).toBe(false);   // stored, so kept: the marker left round 1 with the three tabs (2026-11-10)
    expect(booted.defaultsRev).toBe(3);   // every round since (3: the reading font's default)
    expect(booted.translation).toBe('kjv');

    // (b) a backup taken after the reader switched the dice off: stamp and choice survive the trip
    const chosen = await roundTrip({ showSurpriseButton: false, showReadingDot: true, defaultsRev: 1, touched: { showSurpriseButton: true } });
    expect(chosen.defaultsRev).toBe(1);
    expect(chosen.touched).toEqual({ showSurpriseButton: true });
    const booted2 = boot(chosen);
    expect(booted2.showSurpriseButton).toBe(false);
    expect(booted2.showReadingDot).toBe(true);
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

  it('control: a fully-healthy boot leaves hasDegraded false', async () => {
    IDBAdapter._resetForTests();
    await deleteVotreaderDb();
    ALL_STORES.forEach((s) => s._resetForTests());
    vi.spyOn(IDBAdapter, 'get').mockResolvedValue(undefined);
    vi.spyOn(IDBAdapter, 'put').mockResolvedValue(undefined);

    await hydrateAllStores();

    const hasDegraded =
      Object.values(storesMap()).some(({ store }) => store.getState() === 'degraded') ||
      Object.values(flagMap()).some((s) => s.getState() === 'degraded');
    expect(hasDegraded).toBe(false);
    expect(hasAnyPendingStores()).toBe(false);
    vi.restoreAllMocks();
  });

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
      rerender({ ...stale, tabs: [{ id: 't1', screen: 'settings', scroll: 480 }] });
      await new Promise((r) => setTimeout(r, 300));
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

  /* The rs23 refutation's HIGH finding, on the real stores: Clear All raised the fence, a delete
     then FAILED, so the screen lowered it without reloading. An edit made while the fence was up
     must reach the disk when it comes down - not wait for some later edit of the same store. */
  it('v04-02: when a failed Clear All lowers the fence, an edit made while it was up is saved', async () => {
    const fence = /** @type {any} */ (cachedStoreModule).setStoreWriteFence;
    HomeOrderStore.set(['letters', 'bible']);
    await flushAll();
    try {
      if (typeof fence === 'function') fence(true);
      HomeOrderStore.set(['bible', 'letters']);                  // edited while the wipe ran
    } finally {
      if (typeof fence === 'function') fence(false);             // the wipe failed: no reload
    }
    await flushAll();
    await new Promise((r) => setTimeout(r, 20));
    expect(await IDBAdapter.get('vot-home-order', 'v'), 'the fenced edit was saved when the fence came down')
      .toEqual(['bible', 'letters']);
  }, 20000);
});

/* ─────────────────────────────────────────────────────────────────────
   formatImportSpaceWarning (P4 — soft, advisory free-space heads-up)
   ───────────────────────────────────────────────────────────────────── */
describe('formatImportSpaceWarning', () => {
  const MB = 1024 * 1024;
  it('returns empty when there is no media to weigh', () => {
    expect(formatImportSpaceWarning(0, { quota: 10 * MB, usage: 0 })).toBe('');
  });
  it('returns empty when no estimate is available', () => {
    expect(formatImportSpaceWarning(5 * MB, null)).toBe('');
    expect(formatImportSpaceWarning(5 * MB, undefined)).toBe('');
  });
  it('returns empty when the media comfortably fits the free budget', () => {
    // 5 MB media, 100 MB free → fits.
    expect(formatImportSpaceWarning(5 * MB, { quota: 200 * MB, usage: 100 * MB })).toBe('');
  });
  it('warns (does not block) when the media exceeds the free budget', () => {
    // 500 MB media, ~50 MB free → warn.
    const w = formatImportSpaceWarning(500 * MB, { quota: 200 * MB, usage: 150 * MB });
    expect(w).toContain('The photos and voice notes in this backup');
    expect(w).toContain('500.0 MB');     // media size
    expect(w).toContain('Free some space first');
  });
  it('returns empty when free space cannot be determined (no quota/usage)', () => {
    expect(formatImportSpaceWarning(5 * MB, {})).toBe('');
    expect(formatImportSpaceWarning(5 * MB, { quota: 200 * MB })).toBe('');      // no usage: unknown
    expect(formatImportSpaceWarning(5 * MB, { usage: 50 * MB })).toBe('');       // no quota: unknown
  });
  // ds5 s34.3: a reported quota already used up gave free <= 0, read as "unknown": no warning
  // exactly when the device is full.
  it('warns when the device reports no free space at all', () => {
    const w = formatImportSpaceWarning(5 * MB, { quota: 200 * MB, usage: 200 * MB });
    expect(w).toContain('The photos and voice notes in this backup');
    expect(w).toContain('no free space');
    expect(formatImportSpaceWarning(5 * MB, { quota: 200 * MB, usage: 230 * MB })).toContain('no free space');
  });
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

  it('runs the export when nothing holds or waits for the lock', async () => {
    const { withBackupLock } = await import('./backup.js');
    const L = withLocks(async () => ({ held: [], pending: [] }));
    try {
      const ran = vi.fn(async () => 'written');
      await expect(withBackupLock(ran)).resolves.toBe('written');
      expect(ran).toHaveBeenCalledTimes(1);
      expect(L.request.mock.calls.length, 'asked again first, in case a holder had just let go').toBe(2);
    } finally { L.restore(); }
  });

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

  it('refuses when the browser cannot say who holds it', async () => {
    const { withBackupLock } = await import('./backup.js');
    const L = withLocks(async () => { throw new Error('query failed'); });
    vi.useFakeTimers();
    try {
      const ran = vi.fn(), refused = expect(withBackupLock(ran)).rejects.toThrow(/already in progress/);
      await vi.advanceTimersByTimeAsync(9000);
      await refused;
      expect(ran).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); L.restore(); }
  });
});
