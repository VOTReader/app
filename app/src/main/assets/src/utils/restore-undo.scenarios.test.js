// @vitest-environment jsdom
// @ts-nocheck — installs the bundle globals backup-flow.js and MergeResultSheet.jsx read
/* lw-data-16 — restore's Undo, end to end: the Replace flow writes a fake library, the result sheet's Undo writes
   it back, and each test says what the library must be after Undo. One test per hole the four refuter rounds on
   branch lw-data-15 found (lanes/lw-data/out/lw-data-15-undo.md):
   - a try that stops part way, then a retry of the same file: Undo goes back to before the FIRST try;
   - 'Keep it as it is' on the reopened 'did not finish' sheet, then a retry: the same;
   - a retry refused by another tab's lock changes nothing;
   - a second tab's sheet closed while a restore runs never drops that restore's copy;
   - a different file after a failed try gets its own Undo, and the failed try's Undo comes back after it;
   - a try killed mid-write: the next boot offers Undo. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, renderHook, screen, fireEvent, cleanup, act } from '@testing-library/react';
import * as React from 'react';
import * as ReactDOM from 'react-dom';
import { IDBFactory, IDBKeyRange as FakeKeyRange } from 'fake-indexeddb';
import { createBackupFlow } from './backup-flow.js';
import { MERGE_RESULT_KEY } from './merge-undo.js';
import { forgetBootRestoreMarker } from './restore-marker.js';
import { DataSafety } from './data-safety.js';
import { migrateRp1 } from '../data/plan-catalog.js';
import { useRestoreGuard } from '../hooks/use-restore-guard.js';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { MergeResultSheet, PARTIAL_RELOAD_MS } from '../ui/components/MergeResultSheet.jsx';

const G = globalThis;
G.React = React; G.ReactDOM = ReactDOM;

const STORE_NAMES = [
  'AnnotationStore', 'NoteStore', 'BookmarkStore', 'LinkStore', 'ReadingPlanStore', 'NotebookStore', 'JournalStore',
  'JournalNotebookStore', 'JournalIndexStore', 'JournalStatsStore', 'ReadingStreakStore', 'ReadingStatsStore',
  'GardenPosStore', 'RecentNavStore', 'HistoryStore', 'ProphecyCardsStore', 'HomeOrderStore',
  'LibraryOrderStore', 'NoteDefaultStore', 'StateStore',
  'WelcomedFlagStore', 'AboutSeenFlagStore', 'GardenWarningFlagStore', 'AnnHintDismissedFlagStore', 'TourDoneFlagStore',
];
const INSTALLED = [];
function put(name, value) { INSTALLED.push(name); G[name] = value; }

/** The phone's library as IndexedDB holds it: store name -> value (key 'v'). */
let LIB;
const ORIGINAL = { 'vot-bookmarks': [{ id: 'bk-mine', hlKey: 'bible:john:3:16', label: 'J', created: 1, updated: 1 }], 'vot-notes': { 'n-mine': { text: 'x' } } };
const fileA = { app: 'VOTReader', exportVersion: 2, exportDate: '2026-07-01T12:00:00.000Z', data: {},
  stores: { 'vot-bookmarks': [{ id: 'bk-A', hlKey: 'bible:ruth:1:1', label: 'A', created: 2, updated: 2 }], 'vot-notes': { 'n-A': { text: 'a' } } }, media: {} };
const fileB = { ...fileA, exportDate: '2026-08-01T12:00:00.000Z',
  stores: { 'vot-bookmarks': [{ id: 'bk-B', hlKey: 'bible:ruth:1:2', label: 'B', created: 3, updated: 3 }], 'vot-notes': { 'n-B': { text: 'b' } } } };
const clone = (v) => JSON.parse(JSON.stringify(v));
const OK = { importFailures: 0, writeFailures: 0, skippedStores: [], countMismatches: [] };

/** applyImportPayload as the real one acts on LIB: 'half' writes the first part and dies; 'land' writes all. */
const writeHalf = async (payload) => { LIB['vot-bookmarks'] = clone(payload.stores['vot-bookmarks']); throw new Error('power cut'); };
const writeAll = async (payload) => { for (const [k, v] of Object.entries(payload.stores)) LIB[k] = clone(v); return OK; };
const REFUSED = () => new Error('another backup import is already in progress');

/** One Replace (`how` 'merge': one Add) of `file` from a fresh Settings screen (a new tab, or the same tab after a reload). */
async function replace(file, how = true) {
  G.PlatformBridge.pickImportFile.mockResolvedValueOnce(new File([JSON.stringify(file)], 'b.json'));
  const ctx = { busyRef: { current: false }, reloadPendingRef: { current: false }, reloadTimerRef: { current: 0 },
    setBusy: vi.fn(), setVerifyReport: vi.fn(), confirmImport: vi.fn(() => Promise.resolve(how)), diagnosticLog: [] };
  await createBackupFlow(ctx).importPersonalData();
}
/** A boot: the result sheet as the next page shows it. */
async function boot() {
  cleanup();
  render(React.createElement(MergeResultSheet));
  await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
}
async function tap(name) {
  const b = await screen.findByRole('button', { name }, { timeout: 2000 });
  await act(async () => { fireEvent.click(b); });
  await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
}
/** Undo from the sheet a boot shows, then the reload it asks for. */
async function undoFromSheet(name) {
  await boot();
  localStorage.removeItem('vot-merge-undone');
  await tap(name);
  await vi.waitFor(() => expect(localStorage.getItem('vot-merge-undone')).toBeTruthy(), { timeout: 3000 });   // set as Undo finishes
  localStorage.removeItem('vot-merge-undone');
}

beforeEach(() => {
  LIB = clone(ORIGINAL);
  localStorage.clear();
  Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, reload: vi.fn() } });
  for (const n of STORE_NAMES) put(n, { getState: () => 'loaded', whenSaved: async () => true });
  put('IDBAdapter', {
    get: async (store, key) => (key === 'v' && store in LIB ? clone(LIB[store]) : undefined),
    put: async (store, key, v) => { if (key === 'v') LIB[store] = clone(v); },
    delete: async (store, key) => { if (key === 'v') delete LIB[store]; },
  });
  put('JournalMediaStore', { allIds: async () => [], list: async () => [], delete: async () => {} });
  put('showToast', vi.fn());
  put('hideToast', () => {});
  put('setStoreWriteFence', vi.fn());
  put('withBackupLock', (op) => op());
  put('validateImportEnvelope', () => []);
  put('isNewerBackup', () => false);
  put('validateStorePayload', () => []);
  put('validateMediaRecord', () => []);
  put('summarizeBackupManifest', () => ({}));
  put('describeBackupKinds', () => '');
  put('formatImportSpaceWarning', () => '');
  put('isContainerMagic', () => false);
  put('applyImportPayload', vi.fn(writeAll));
  put('__flushPersistState', vi.fn());
  put('__freezePersistState', vi.fn());
  put('PlatformBridge', { isAndroid: false, pickImportFile: vi.fn() });
  const undoDb = new IDBFactory();
  put('indexedDB', { open: (...a) => undoDb.open(...a), deleteDatabase: (...a) => undoDb.deleteDatabase(...a) });
  put('IDBKeyRange', FakeKeyRange);   // lw-data-25: the copy goes through idb-chunks, which names key ranges as any browser can
});

afterEach(() => {
  cleanup();
  forgetBootRestoreMarker();   // each test is its own page
  while (INSTALLED.length) delete G[INSTALLED.pop()];
  vi.restoreAllMocks();
});

describe('lw-data-16: Undo puts back the library from before the restore', () => {
  it('a Replace that stops part way, then a retry of the same file that lands: Undo goes back to before the first try', async () => {
    G.applyImportPayload.mockImplementationOnce(writeHalf);
    await replace(fileA).catch(() => {});
    expect(LIB['vot-bookmarks'][0].id).toBe('bk-A');   // half written
    await replace(fileA);
    expect(LIB).toEqual(fileA.stores);
    await undoFromSheet('Undo');
    expect(LIB).toEqual(ORIGINAL);
  });

  it('r4: the reopened "did not finish" sheet closed with "Keep it as it is", then a retry that lands: Undo still goes back to before the first try', async () => {
    G.applyImportPayload.mockImplementationOnce(writeHalf);
    await replace(fileA).catch(() => {});
    await boot();
    await tap('Keep it as it is');
    await replace(fileA);
    await undoFromSheet('Undo');
    expect(LIB).toEqual(ORIGINAL);
  });

  it('r1a: a retry refused by another tab\'s lock changes nothing: the "did not finish" sheet still undoes to before the first try', async () => {
    G.applyImportPayload.mockImplementationOnce(writeHalf);
    await replace(fileA).catch(() => {});
    // The other tab holds the backup lock: the retry is refused before it writes anything.
    put('withImportLock', async () => { throw REFUSED(); });
    G.applyImportPayload.mockImplementationOnce(async () => { throw REFUSED(); });
    await replace(fileA);
    delete G.withImportLock;
    await undoFromSheet('Undo');
    expect(LIB).toEqual(ORIGINAL);
  });

  it('r2/r3: a second tab closing an older result while a restore runs never drops the running restore\'s copy', async () => {
    await replace(fileB);                                      // an earlier restore that landed; its result waits
    const landedB = clone(LIB);
    let finish;
    G.applyImportPayload.mockImplementationOnce((payload) => new Promise((res) => { finish = () => res(writeAll(payload)); }));
    const running = replace(fileA);                            // tab 1: a restore still writing
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
    await boot();                                              // tab 2 boots and shows B's result
    await tap('Done');
    finish();
    await running;
    expect(LIB).toEqual(fileA.stores);
    await undoFromSheet('Undo');
    expect(LIB).toEqual(landedB);                              // before A = B's library, not a half state, not lost
  });

  it('r4 low: a second tab\'s "Keep it as it is" while a retry of the same file runs drops nothing: Undo goes back to before the first try', async () => {
    G.applyImportPayload.mockImplementationOnce(writeHalf);
    await replace(fileA).catch(() => {});
    let finish;
    G.applyImportPayload.mockImplementationOnce((payload) => new Promise((res) => { finish = () => res(writeAll(payload)); }));
    const running = replace(fileA);
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
    await boot();
    await tap('Keep it as it is');
    finish();
    await running;
    await undoFromSheet('Undo');
    expect(LIB).toEqual(ORIGINAL);
  });

  it('r1b: a DIFFERENT file after a failed try gets its own Undo (back to just before it), then the failed try\'s Undo comes back', async () => {
    G.applyImportPayload.mockImplementationOnce(writeHalf);
    await replace(fileA).catch(() => {});
    const half = clone(LIB);
    await replace(fileB);
    expect(LIB).toEqual(fileB.stores);
    await undoFromSheet('Undo');
    expect(LIB).toEqual(half);
    await undoFromSheet('Undo');
    expect(LIB).toEqual(ORIGINAL);
  });

  it('a try killed mid-write (no result left): the next boot says it did not finish and Undo goes back to before it', async () => {
    // The page dies inside the write: the apply never returns, and the browser lets go of the lock with the tab.
    G.applyImportPayload.mockImplementationOnce(async (payload) => { LIB['vot-bookmarks'] = clone(payload.stores['vot-bookmarks']); return new Promise(() => {}); });
    put('withImportLock', (op) => { void op(); return new Promise(() => {}); });
    void replace(fileA);
    await vi.waitFor(() => expect(LIB['vot-bookmarks'][0].id).toBe('bk-A'));
    delete G.withImportLock;
    localStorage.removeItem(MERGE_RESULT_KEY);
    await undoFromSheet('Undo');
    expect(LIB).toEqual(ORIGINAL);
  });

  it('the phone dies right after a restore landed, before its note was on the disk: the next boot shows the same sheet, once', async () => {
    const shown = () => (document.querySelector('.merge-result') || { textContent: '' }).textContent;
    // What the disk still says in the note's place: nothing, or what an earlier try left there.
    const older = JSON.stringify({ kind: 'replace', token: 'older', at: Date.now() - 60000, failed: true });
    for (const [how, onDisk, close] of [[true, '', 'Undo'], ['merge', '', 'Undo'], [true, older, 'Done']]) {
      LIB = clone(ORIGINAL);
      await replace(fileA, how);
      const landed = clone(LIB);
      await boot();
      const words = shown();
      expect(words).toContain(how === true ? 'This phone now has the backup from July 1, 2026' : 'Added 1 ');
      localStorage.clear();
      if (onDisk) localStorage.setItem(MERGE_RESULT_KEY, onDisk);
      await boot();
      expect(shown()).toBe(words);
      await tap(close);
      if (close === 'Undo') await vi.waitFor(() => expect(localStorage.getItem('vot-merge-undone')).toBeTruthy(), { timeout: 3000 });
      expect(LIB).toEqual(close === 'Undo' ? ORIGINAL : landed);
      localStorage.clear();
      await boot();
      expect(shown()).toBe('');
    }
  });

  /** Undo tapped, and the page dies between two parts: the write never returns, and the browser lets go of the lock with the tab. */
  async function undoThatDies() {
    await boot();
    const undo = await screen.findByRole('button', { name: 'Undo' }, { timeout: 2000 });
    const put0 = G.IDBAdapter.put, locks = navigator.locks;
    const alone = { request: async (_n, o, fn) => (fn || o)({}), query: async () => ({ held: [], pending: [] }) };
    Object.defineProperty(navigator, 'locks', { configurable: true, value: alone });
    G.IDBAdapter.put = async (store, key, v) => (store === 'vot-notes' ? new Promise(() => {}) : put0(store, key, v));
    await act(async () => { fireEvent.click(undo); await new Promise((r) => setTimeout(r, 120)); });
    Object.defineProperty(navigator, 'locks', { configurable: true, value: locks });
    G.IDBAdapter.put = put0;
    expect(LIB).not.toEqual(ORIGINAL);          // half of each library
  }
  const sheet = () => (document.querySelector('.merge-result') || { textContent: '' }).textContent;

  // Another tab saves nothing while the Undo runs: an entry written there is in its draft alone.
  it('what was written down since the restore began stays through its Undo, beside the drafts from before', async () => {
    const drafts = (o) => localStorage.setItem('vot-journal-draft', JSON.stringify({ v: 2, drafts: o }));
    const before = { title: 'Before', blocks: [], ts: 1 }, since = { title: 'Since', blocks: [], ts: Date.now() + 60000 };
    drafts({ j_1: before, j_2: before });
    await replace(fileA);
    drafts({ j_2: since });
    await undoFromSheet('Undo');
    expect(JSON.parse(localStorage.getItem('vot-journal-draft')).drafts).toEqual({ j_1: before, j_2: since });
  });

  // A photo put into that entry stands in the same draft, and a voice note may wait to be put in anywhere.
  it('a photo or voice note made here since the restore began stays through its Undo; the backup\'s go', async () => {
    const media = new Map([['m-mine', 1]]);
    put('JournalMediaStore', { allIds: async () => [...media.keys()], delete: async (id) => { media.delete(id); },
      list: async () => [...media].map(([id, created]) => ({ id, created })) });
    G.applyImportPayload.mockImplementationOnce(writeHalf);
    await replace(fileA);
    media.set('m-A', 2).set('m-between', Date.now() + 1);   // after the try that stopped
    await new Promise((r) => { setTimeout(r, 5); });
    await replace(fileA);
    media.set('m-since', Date.now());
    await undoFromSheet('Undo');
    expect([...media.keys()]).toEqual(['m-mine', 'm-between', 'm-since']);
  });

  it('an Undo the phone dies in is offered again at every boot until it is answered, though nothing it put in localStorage reached the disk', async () => {
    await replace(fileA);
    await undoThatDies();
    for (let boots = 2; boots--;) {
      localStorage.clear();   // Chrome writes it seconds late: neither the result nor the marker was on the disk
      await boot();
      expect(sheet()).toContain('Undo didn’t finish');
    }
    await undoFromSheet('Undo');
    expect(LIB).toEqual(ORIGINAL);
  });

  it('an Undo cut short, then "Keep it as it is": the next restore, of the same file or another, goes back to the library he kept and went on with', async () => {
    for (const next of [fileA, fileB]) {
      LIB = clone(ORIGINAL);
      await replace(fileA);
      await undoThatDies();
      await boot();
      await tap('Keep it as it is');
      delete LIB['vot-notes']['n-A'];                                          // he deletes one
      LIB['vot-notes']['n-later'] = { text: 'later', updated: Date.now() };    // and writes one
      const kept = clone(LIB);
      await replace(next);
      await undoFromSheet('Undo');
      expect(LIB).toEqual(kept);
      await boot();
      expect(sheet()).toBe('');                                                // nothing older is offered after it
    }
  });

  const beside = () => act(async () => { fireEvent.click(document.querySelector('.select-sheet-backdrop')); await new Promise((r) => setTimeout(r, 60)); });

  it('a tap beside the sheet of a restore, or of an Undo, that was cut short answers nothing: it comes again at the next boot, with its Undo', async () => {
    for (const cut of ['an Undo', 'a restore']) {
      LIB = clone(ORIGINAL);
      if (cut === 'an Undo') { await replace(fileA); await undoThatDies(); }
      else { G.applyImportPayload.mockImplementationOnce(writeHalf); await replace(fileA).catch(() => {}); }
      await boot();
      expect(sheet(), cut).toContain('didn’t finish');
      await beside();
      expect(sheet(), cut).toBe('');
      await undoFromSheet('Undo');
      expect(LIB, cut).toEqual(ORIGINAL);
    }
  });

  it('an Undo the phone dies in is offered at the next start however late that is, and until it is answered', async () => {
    await replace(fileA);
    await undoThatDies();
    const now = Date.now.bind(Date), day = 24 * 3600 * 1000;
    let later = 3 * day;
    vi.spyOn(Date, 'now').mockImplementation(() => now() + later);
    await boot();
    expect(sheet()).toContain('Undo didn’t finish');
    await beside();
    later = 5 * day;
    await undoFromSheet('Undo');
    expect(LIB).toEqual(ORIGINAL);
    await boot();
    expect(sheet()).toBe('');
  });

  it('Done, or a tap beside the sheet, while its Undo still works is no answer: one a full phone then refuses is still on offer', async () => {
    for (const close of [() => act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Done' })); }), beside]) {
      LIB = clone(ORIGINAL);
      await replace(fileA);
      await boot();
      const idb = G.IDBAdapter;
      let refuse;
      const full = () => new Promise((_, no) => { refuse = () => no(new DOMException('full', 'QuotaExceededError')); });
      G.IDBAdapter = { ...idb, put: full, delete: full };
      await tap('Undo');
      await vi.waitFor(() => expect(refuse).toBeTypeOf('function'));
      await close();
      await act(async () => { refuse(); await new Promise((r) => setTimeout(r, 100)); });
      G.IDBAdapter = idb;
      await undoFromSheet('Undo');
      expect(LIB).toEqual(ORIGINAL);
    }
  });

  it('a restore that landed, its last word to the copy refused by a full disk, is still one that landed', async () => {
    for (const close of ['Done', 'Undo']) {
      LIB = clone(ORIGINAL);
      await replace(fileA);
      const { readUndoRecords, endRestoreUndo } = await import('./merge-undo.js');
      await endRestoreUndo((await readUndoRecords())[0].id, 'running');
      if (close === 'Undo') { await undoFromSheet('Undo'); expect(LIB).toEqual(ORIGINAL); continue; }
      await boot();
      expect(sheet()).toContain('This phone now has the backup from July 1, 2026');
      await tap('Done');
      expect(await vi.waitFor(async () => { const n = (await readUndoRecords()).length; expect(n).toBe(0); return n; })).toBe(0);
    }
  });

  it('an Undo refused before it wrote anything stays on offer, now and at the next boot', async () => {
    await replace(fileA);
    await boot();
    const put0 = G.IDBAdapter.put;
    G.IDBAdapter.put = async () => { throw new DOMException('full', 'QuotaExceededError'); };
    await tap('Undo');
    expect(await screen.findByRole('button', { name: 'Undo' }, { timeout: 2000 })).toBeTruthy();
    G.IDBAdapter.put = put0;
    await undoFromSheet('Undo');
    expect(LIB).toEqual(ORIGINAL);
  });

  /** An old build (before lw-data-16) left its single copy under key 'pre' and the restore marker it set after it. */
  async function seedOldBuildCopy(at, markerAt) {
    const db = await new Promise((res, rej) => { const q = indexedDB.open('vot-merge-undo', 1); q.onupgradeneeded = () => q.result.createObjectStore('v'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
    await new Promise((res) => { const tx = db.transaction('v', 'readwrite'); tx.objectStore('v').put({ token: 'old', at, names: ['vot-bookmarks', 'vot-notes'], pre: clone(ORIGINAL), mediaBefore: [], votes: null, kind: 'replace', ls: {} }, 'pre'); tx.oncomplete = res; });
    db.close();
    if (markerAt) localStorage.setItem('vot-restore-inflight', String(markerAt) + ':0.5');
  }

  it('refuter r2: an old build killed mid-write (copy under pre, marker set, no note): the new build says it did not finish and Undo goes back to before it', async () => {
    const at = Date.now() - 60000;
    await seedOldBuildCopy(at, at + 5);
    LIB['vot-bookmarks'] = clone(fileA.stores['vot-bookmarks']);   // half written
    await undoFromSheet('Undo');
    expect(LIB).toEqual(ORIGINAL);
  });

  it('lw-data-25: this build\'s boot guard removes an old build\'s marker before the sheet mounts: the sheet still says it did not finish', async () => {
    const at = Date.now() - 60000;
    await seedOldBuildCopy(at, at + 5);
    LIB['vot-bookmarks'] = clone(fileA.stores['vot-bookmarks']);   // half written
    renderHook(() => useRestoreGuard());                          // no navigator.locks here: it removes the marker at once
    expect(localStorage.getItem('vot-restore-inflight')).toBeNull();
    await undoFromSheet('Undo');
    expect(LIB).toEqual(ORIGINAL);
  });

  it('refuter r2: the same, then "Keep it as it is" and a retry of the same file that lands: Undo goes back to before the old build\'s try', async () => {
    const at = Date.now() - 60000;
    await seedOldBuildCopy(at, at + 5);
    LIB['vot-bookmarks'] = clone(fileA.stores['vot-bookmarks']);
    await boot();
    await tap('Keep it as it is');
    await replace(fileA);
    await undoFromSheet('Undo');
    expect(LIB).toEqual(ORIGINAL);
  });

  it('refuter r2 guard: an old build\'s landed copy with an older leftover marker stays landed (no "did not finish" sheet)', async () => {
    const at = Date.now() - 60000;
    await seedOldBuildCopy(at, at - 5000);
    await boot();
    expect(screen.queryByRole('button', { name: 'Keep it as it is' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('refuter r3: a landed old-build copy stays landed after a new-build try that failed left its own marker: Undo never goes back past it', async () => {
    const at = Date.now() - 60000;
    await seedOldBuildCopy(at, 0);                       // an old build's try that wrote nothing: copy, no note, no marker
    LIB['vot-bookmarks'].push({ id: 'bk-later', hlKey: 'bible:john:1:1', label: 'L', created: 4, updated: 4 });
    const LATER = clone(LIB);
    G.applyImportPayload.mockImplementationOnce(writeHalf);
    await replace(fileA);                                // new build: fails part way, its marker stays
    await undoFromSheet('Undo');
    expect(LIB).toEqual(LATER);
    await boot();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(LIB).toEqual(LATER);
  });

  /** What the undo database holds, raw (no age filter): its keys. */
  async function rawUndoKeys() {
    const db = await new Promise((res, rej) => { const q = indexedDB.open('vot-merge-undo', 1); q.onupgradeneeded = () => q.result.createObjectStore('v'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
    const keys = await new Promise((res) => { const q = db.transaction('v', 'readonly').objectStore('v').getAllKeys(); q.onsuccess = () => res(q.result); });
    db.close();
    return keys;
  }
  /** lw-data-25: one copy is a head plus its parts (K#p:...) and pieces; the records are the keys with no '#'. */
  const recordKeys = (keys) => keys.filter((k) => String(k).indexOf('#') < 0);

  it('lw-data-17: a copy kept by "Keep it as it is" goes at the first boot past its day, with no note or marker left', async () => {
    G.applyImportPayload.mockImplementationOnce(writeHalf);
    await replace(fileA);
    await boot();
    await tap('Keep it as it is');
    localStorage.removeItem('vot-restore-inflight');
    expect(recordKeys(await rawUndoKeys()).length).toBe(1);
    const t = Date.now() + 25 * 3600 * 1000;
    vi.spyOn(Date, 'now').mockReturnValue(t);
    await boot();
    await vi.waitFor(async () => expect((await rawUndoKeys()).length).toBe(0), { timeout: 2000 });
  });

  it('lw-data-17: a boot within the day keeps that copy (a retry still continues it)', async () => {
    G.applyImportPayload.mockImplementationOnce(writeHalf);
    await replace(fileA);
    await boot();
    await tap('Keep it as it is');
    localStorage.removeItem('vot-restore-inflight');
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 23 * 3600 * 1000);
    await boot();
    await act(async () => { await new Promise((r) => setTimeout(r, 100)); });
    expect(recordKeys(await rawUndoKeys()).length).toBe(1);
  });
});

/* What the reader wrote after a restore began is his, not the backup's: its Undo leaves it. */
describe('what was written since a restore stays through its Undo', () => {
  const entry = (id, text, when = Date.now() + 1) => ({ id, title: '', created: when, updated: when, blocks: [{ id: id + 1, type: 'p', text }, { id: id + 2, type: 'image', mediaId: 'm-' + id }] });
  const withEntry = (file, id) => ({ ...file, stores: { ...file.stores, 'vot-journal': { list: [entry(id, 'from backup ' + id, 2)] } } });
  const A = withEntry(fileA, 'a'), B = withEntry(fileB, 'b');
  const texts = () => LIB['vot-journal'].list.map((e) => e.blocks[0].text).sort();
  let media;
  const write = (e) => { LIB['vot-journal'].list.push(e); LIB['vot-journal-index'] = { 'letter:one:x': LIB['vot-journal'].list.map((x) => x.id) }; media.add('m-' + e.id); };
  const land = async (payload) => { for (const e of payload.stores['vot-journal'].list) media.add('m-' + e.id); return writeAll(payload); };
  beforeEach(() => {
    media = new Set();
    LIB['vot-journal'] = { list: [] };
    write(entry('mine', 'his own', 1));
    put('JournalMediaStore', { allIds: async () => [...media], list: async () => [...media].map((id) => ({ id })), delete: async (id) => { media.delete(id); } });
    put('DataSafety', { mergeForRestore: DataSafety.mergeForRestore });   // the app's own, as the page has it: a stand-in hid that it was gone (12-31)
    G.applyImportPayload.mockImplementation(land);
  });
  /** A Replace the phone broke off once the journal was written, and "Keep it as it is" at the next start. */
  async function brokenOffAndKept() {
    G.applyImportPayload.mockImplementationOnce(async (payload) => { await land({ stores: { 'vot-journal': payload.stores['vot-journal'] } }); throw new Error('power cut'); });
    await replace(A).catch(() => {});
    await boot();
    await tap('Keep it as it is');
    expect(texts()).toEqual(['from backup a']);
  }

  it('broken off, kept, an entry with a photo written, the same file again: Undo gives his library back, and that entry whole', async () => {
    await brokenOffAndKept();
    write(entry('new', 'written since'));
    await replace(A);
    expect(texts()).toEqual(['from backup a']);
    await undoFromSheet('Undo');
    expect(texts()).toEqual(['his own', 'written since']);
    expect([...media].sort()).toEqual(['m-mine', 'm-new']);
    expect(LIB['vot-journal-index']['letter:one:x'].sort()).toEqual(['mine', 'new']);
    expect(LIB['vot-bookmarks']).toEqual(ORIGINAL['vot-bookmarks']);
  });

  it('the same with another file: neither of the two Undos takes it', async () => {
    await brokenOffAndKept();
    write(entry('new', 'written since'));
    await replace(B);
    await undoFromSheet('Undo');
    expect(texts()).toEqual(['from backup a', 'written since']);
    await undoFromSheet('Undo');
    expect(texts()).toEqual(['his own', 'written since']);
    expect([...media].sort()).toEqual(['m-mine', 'm-new']);
  });

  it('written in another window while the sheet still offers Undo: it stays', async () => {
    await replace(A);
    write(entry('other', 'in the other window'));
    await undoFromSheet('Undo');
    expect(texts()).toEqual(['his own', 'in the other window']);
    expect([...media].sort()).toEqual(['m-mine', 'm-other']);
  });

  it('a plan of the oldest kind in the backup, made a run of today at the start after it, goes with the Undo; what he read in his own stays', async () => {
    const run = (start, now) => migrateRp1([{ id: 'bible-year', start }], () => false, [], now)[0];
    const his = run('2026-01-01', new Date(1000));
    LIB['vot-reading-plans'] = [his];
    await replace(A);
    LIB['vot-reading-plans'] = [{ ...his, ticks: { 'genesis:1': '2026-12-27' }, updated: Date.now() + 1 }, run('2026-02-02', new Date(Date.now() + 1))];
    await undoFromSheet('Undo');
    expect(LIB['vot-reading-plans'].map((r) => [r.id, r.ticks])).toEqual([[his.id, { 'genesis:1': '2026-12-27' }]]);
  });

  it('an older copy of his own entry came back and he wrote on in that: Undo keeps the words of both', async () => {
    LIB['vot-journal'].list = [entry('a', 'Monday.\nTuesday.', 5)];
    await brokenOffAndKept();
    LIB['vot-journal'].list = [entry('a', 'from backup a\nAnd more.')];
    await replace(A);
    await undoFromSheet('Undo');
    const all = LIB['vot-journal'].list.flatMap((e) => e.blocks.map((b) => b.text || '')).join('\n');
    for (const words of ['Tuesday.', 'And more.']) expect(all.split(words)).toHaveLength(2);
  });

  describe('an Add whose copy of his own entry and note was the newer one, and he wrote on in both', () => {
    const NOTE = (body, updated) => ({ g1: { groupId: 'g1', body, keys: ['bible:john:3:16'], created: 1, updated } });
    const THEIRS = { ...A, stores: { 'vot-journal': { list: [{ ...entry('mine', 'from backup', 9), created: 1 }] }, 'vot-notes': NOTE('theirs', 9) } };
    const writtenOn = () => {
      const e = LIB['vot-journal'].list.find((x) => x.id === 'mine');
      expect([e.blocks[0].text, LIB['vot-notes'].g1.body]).toEqual(['from backup', 'theirs']);
      LIB['vot-journal'].list = LIB['vot-journal'].list.map((x) => (x === e ? { ...entry('mine', 'from backup\nAnd more.'), created: 1 } : { ...x, blocks: [x.blocks[0]], updated: Date.now() + 1 }));
      LIB['vot-notes'] = NOTE('theirs, and more', Date.now() + 1);
    };
    const all = () => LIB['vot-journal'].list.flatMap((e) => e.blocks.map((b) => b.text || '')).concat(LIB['vot-notes'].g1.body).join('\n');
    beforeEach(() => {
      LIB['vot-notes'] = NOTE('his note', 5);
      LIB['vot-journal'].list.push({ ...entry('other', 'another', 1), blocks: [{ id: 'k', type: 'p', text: 'another' }, { id: 'gone', type: 'p', text: 'taken out since' }] });
    });
    const right = () => {
      for (const words of ['his own', 'And more.', 'his note', 'theirs, and more', 'another']) expect(all().split(words)).toHaveLength(2);
      expect(all()).not.toContain('taken out since');   // his own entry, which the Add never touched: his last word on it stands
    };

    it('Undo keeps the words of both; what he took out of another entry stays out', async () => {
      await replace(THEIRS, 'merge');
      writtenOn();
      await undoFromSheet('Undo');
      right();
    });

    it('the same when the phone died in the Add, he kept it, wrote on, and added the file again', async () => {
      G.applyImportPayload.mockImplementationOnce(async (payload) => { await land(payload); throw new Error('power cut'); });
      await replace(THEIRS, 'merge').catch(() => {});
      await boot();
      await tap('Keep it as it is');
      writtenOn();
      await replace(THEIRS, 'merge');
      await undoFromSheet('Undo');
      right();
    });

    it('and when a Replace that died brought them, and the file is added after', async () => {
      G.applyImportPayload.mockImplementationOnce(async (payload) => { await land(payload); throw new Error('power cut'); });
      await replace(THEIRS).catch(() => {});
      await boot();
      await tap('Keep it as it is');
      await replace(THEIRS, 'merge');
      LIB['vot-journal'].list = [{ ...entry('mine', 'from backup\nAnd more.'), created: 1 }];
      LIB['vot-notes'] = NOTE('theirs, and more', Date.now() + 1);
      await undoFromSheet('Undo');
      for (const words of ['his own', 'And more.', 'his note', 'theirs, and more', 'another']) expect(all().split(words)).toHaveLength(2);
    });

    /* The phone died before the restore had come to the journal: his own entries stood there all the time. */
    for (const how of ['merge', true]) describe(how === true ? 'and a Replace that died before it had come to them' : 'and an Add that died before it had come to them', () => {
      beforeEach(async () => {
        LIB['vot-journal'].list.push(entry('third', 'a third', 1));
        G.applyImportPayload.mockImplementationOnce(async () => new Promise(() => {}));
        put('withImportLock', (op) => { void op(); return new Promise(() => {}); });
        void replace(THEIRS, how);
        await vi.waitFor(() => expect(G.applyImportPayload).toHaveBeenCalled());
        delete G.withImportLock;
        localStorage.removeItem(MERGE_RESULT_KEY);
        await boot();
        await tap('Keep it as it is');
      });
      const last = () => { LIB['vot-journal'].list[0] = entry('mine', 'his last word'); LIB['vot-notes'] = NOTE('a shorter one', Date.now() + 1); };
      const his = () => { expect(all()).toContain('his last word'); expect(all()).not.toMatch(/his own|his note/); };

      it('what he takes out of them then stays out through the Undo of the next try', async () => {
        last();
        await replace(THEIRS, 'merge');
        await undoFromSheet('Undo');
        his();
      });

      it('an entry he deletes then stays deleted, and one he took back stays', async () => {
        last();
        LIB['vot-journal'] = { list: LIB['vot-journal'].list.filter((e) => e.id !== 'third'), gone: { third: Date.now() + 1, other: Date.now() + 1 } };
        LIB['vot-journal-index'] = { 'letter:one:x': ['mine', 'other', 'third'] };
        await replace(THEIRS, how);
        await undoFromSheet('Undo');
        his();
        expect(texts()).toEqual(['another', 'his last word']);
      });
    });
  });
});

/* lw-data-17: the half-done states an OLD build's own restore flow leaves (tools/fixtures/restore-states/<build>/,
   made by gen/states.sh inside a scratch copy of that build - never by hand), opened by today's build. The clock is
   set to just after each dump so the copy's age reads as it would on the phone. */
const STATES = resolve(process.cwd(), 'tools/fixtures/restore-states');
const BUILDS = readdirSync(STATES).filter((d) => /^[0-9a-f]{7,}$/.test(d));
async function seedState(build, name, ageMs = 60000) {
  const d = JSON.parse(readFileSync(resolve(STATES, build, name + '.json'), 'utf8'));
  expect(d.original).toEqual(ORIGINAL);
  expect(d.file).toBe(fileA.exportDate);
  const real = Date.now();
  const skew = d.dumpedAt + ageMs - real;
  vi.spyOn(Date, 'now').mockImplementation(() => real + skew + (performance.now() | 0));
  const db = await new Promise((res, rej) => { const q = indexedDB.open('vot-merge-undo', 1); q.onupgradeneeded = () => q.result.createObjectStore('v'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  await new Promise((res) => { const tx = db.transaction('v', 'readwrite'); for (const [k, v] of d.undo) tx.objectStore('v').put(v, k); tx.oncomplete = res; });
  db.close();
  for (const [k, v] of Object.entries(d.ls)) { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); }
  LIB = clone(d.lib);
  return d;
}
const noUndoButton = () => expect(screen.queryByRole('button', { name: /^Undo/ })).toBeNull();

describe.each(BUILDS)('lw-data-17: a phone updated mid-restore from old build %s', (build) => {
  it('refused (copy, nothing written, no note or marker): no sheet; the library stays as it was', async () => {
    await seedState(build, 'refused');
    await boot();
    noUndoButton();
    expect(LIB).toEqual(ORIGINAL);
  });

  it('failed with its note: "did not finish", Undo goes back to before it', async () => {
    await seedState(build, 'failed-note');
    await undoFromSheet('Undo');
    expect(LIB).toEqual(ORIGINAL);
  });

  it('failed with its note, "Keep it as it is", then a retry of the same file that lands: Undo goes back to before the old try', async () => {
    await seedState(build, 'failed-note');
    await boot();
    await tap('Keep it as it is');
    await replace(fileA);
    await undoFromSheet('Undo');
    expect(LIB).toEqual(ORIGINAL);
  });

  it('killed mid-write (copy, marker, no note): "did not finish", Undo goes back to before it', async () => {
    await seedState(build, 'killed');
    await undoFromSheet('Undo');
    expect(LIB).toEqual(ORIGINAL);
  });

  it('killed mid-write, "Keep it as it is", then a retry of the same file that lands: Undo goes back to before the old try', async () => {
    await seedState(build, 'killed');
    await boot();
    await tap('Keep it as it is');
    await replace(fileA);
    await undoFromSheet('Undo');
    expect(LIB).toEqual(ORIGINAL);
  });

  it('failed and kept on the old build (its Keep dropped the copy): no sheet, nothing to undo, the library untouched', async () => {
    const d = await seedState(build, 'failed-kept');
    await boot();
    noUndoButton();
    expect(LIB).toEqual(d.lib);
  });

  it('landed, sheet not seen: its sheet offers Undo back to before it', async () => {
    await seedState(build, 'landed');
    await undoFromSheet('Undo');
    expect(LIB).toEqual(ORIGINAL);
  });

  it('landed and Done on the old build: no sheet, the library untouched', async () => {
    const d = await seedState(build, 'landed-done');
    await boot();
    noUndoButton();
    expect(LIB).toEqual(d.lib);
  });

  it.each(['refused', 'failed-note', 'killed', 'landed'])('%s, opened after its day: the copy is dropped and no Undo is offered', async (name) => {
    await seedState(build, name, 25 * 3600 * 1000);
    await boot();
    await act(async () => { await new Promise((r) => setTimeout(r, 100)); });
    noUndoButton();
    const db = await new Promise((res) => { const q = indexedDB.open('vot-merge-undo', 1); q.onsuccess = () => res(q.result); });
    const n = await new Promise((res) => { const q = db.transaction('v', 'readonly').objectStore('v').count(); q.onsuccess = () => res(q.result); });
    db.close();
    expect(n).toBe(0);
  });
});

describe('an Undo that fails', () => {
  it('part way: the stores stay fenced, the other tabs hear it changed, and the page reloads to offer Undo again', async () => {
    await seedState(BUILDS[BUILDS.length - 1], 'landed');
    G.JournalMediaStore.list = async () => { throw new Error('disk i/o'); };
    G.announceLibraryChange = vi.fn();
    await boot();
    await tap('Undo');
    expect(G.setStoreWriteFence).toHaveBeenCalledWith(true, { storesOnly: true });
    expect(G.setStoreWriteFence).not.toHaveBeenCalledWith(false);
    expect(G.announceLibraryChange).toHaveBeenLastCalledWith('changed', undefined);
    expect(G.showToast).toHaveBeenCalledWith(expect.objectContaining({ text: expect.stringMatching(/Undo didn’t finish/) }));
    await vi.waitFor(() => expect(window.location.reload).toHaveBeenCalledTimes(1), { timeout: PARTIAL_RELOAD_MS + 2000 });
    G.JournalMediaStore.list = async () => [];
    await undoFromSheet('Undo');
    expect(LIB).toEqual(ORIGINAL);
  });
  it('before anything is written: the stores save again and nothing reloads', async () => {
    await seedState(BUILDS[BUILDS.length - 1], 'landed');
    const was = clone(LIB);
    G.IDBAdapter.put = async () => { throw new Error('quota'); };
    G.IDBAdapter.delete = async () => { throw new Error('quota'); };
    G.announceLibraryChange = vi.fn();
    await boot();
    await tap('Undo');
    expect(G.setStoreWriteFence).toHaveBeenLastCalledWith(false);
    expect(G.announceLibraryChange).toHaveBeenLastCalledWith('unchanged', undefined);
    expect(G.showToast).toHaveBeenCalledWith(expect.objectContaining({ text: expect.stringMatching(/^Couldn’t undo/) }));
    expect(LIB).toEqual(was);
    await new Promise((r) => setTimeout(r, PARTIAL_RELOAD_MS + 100));
    expect(window.location.reload).not.toHaveBeenCalled();
  });
});
