// @ts-nocheck
/* Undo of a restore: whatever cut the restore short (a full disk, a dead phone, another tab, an older version of the app), Undo
   goes back to the library from before it, and what he wrote since stays. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import * as React from 'react';
import * as ReactDOM from 'react-dom';
import { IDBFactory, IDBKeyRange as FakeKeyRange } from 'fake-indexeddb';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { setImmediate } from 'node:timers';
import { createBackupFlow } from './backup-flow.js';
import { MERGE_RESULT_KEY, beginRestoreUndo, endRestoreUndo, confirmRestoreUndo, settleDeadTries, readUndoRecords, topUndo, saveMergeUndo, dropMergeUndo, applyMergeUndo, MERGE_UNDO_KEEP_MS, MERGE_UNDO_DB } from './merge-undo.js';
import { forgetBootRestoreMarker, newRestoreMarker, parseRestoreMarker } from './restore-marker.js';
import { DataSafety, mergeForRestore } from './data-safety.js';
import { MergeResultSheet } from '../ui/components/MergeResultSheet.jsx';
import { PIECES_PER_TX, CHUNK_CHARS } from '../stores/idb-chunks.js';

describe('what a reader meets', () => {
  const G = globalThis;
  G.React = React; G.ReactDOM = ReactDOM;

  const STORE_NAMES = [
    'AnnotationStore', 'NoteStore', 'BookmarkStore', 'LinkStore', 'ReadingPlanStore', 'NotebookStore', 'JournalStore',
    'JournalNotebookStore', 'JournalStatsStore', 'ReadingStreakStore', 'ReadingStatsStore',
    'GardenPosStore', 'RecentNavStore', 'HistoryStore', 'ProphecyCardsStore', 'HomeOrderStore',
    'LibraryOrderStore', 'NoteDefaultStore', 'StateStore',
    'WelcomedFlagStore', 'AboutSeenFlagStore', 'GardenWarningFlagStore', 'AnnHintDismissedFlagStore', 'TourDoneFlagStore',
  ];
  const INSTALLED = [];
  function put(name, value) { INSTALLED.push([name, G[name]]); G[name] = value; }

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

  /** One Replace (`how` 'merge': one Add) of `file` from a fresh Settings screen (a new tab, or the same tab after a reload). */
  async function replace(file, how = true) {
    G.PlatformBridge.pickImportFile.mockResolvedValueOnce(new File([JSON.stringify(file)], 'b.json'));
    const ctx = { busyRef: { current: false }, reloadPendingRef: { current: false }, reloadTimerRef: { current: 0 },
      setBusy: vi.fn(), setVerifyReport: vi.fn(), confirmImport: vi.fn(() => Promise.resolve(how)), diagnosticLog: [] };
    await createBackupFlow(ctx).importPersonalData();
  }
  /** The databases (fake-indexeddb answers on setImmediate) and the sheet are done with what was begun. */
  const breath = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setImmediate(r)); };
  /** A boot: the result sheet as the next page shows it. */
  async function boot() {
    cleanup();
    render(React.createElement(MergeResultSheet));
    await act(breath);
  }
  async function tap(name) {
    const b = await screen.findByRole('button', { name }, { timeout: 2000 });
    await act(async () => { fireEvent.click(b); });
    await act(breath);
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
    while (INSTALLED.length) { const [name, was] = INSTALLED.pop(); if (was === undefined) delete G[name]; else G[name] = was; }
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

    /** Undo tapped, and the page dies between two parts: the write never returns, and the browser lets go of the lock with the tab. */
    async function undoThatDies() {
      await boot();
      const undo = await screen.findByRole('button', { name: 'Undo' }, { timeout: 2000 });
      const put0 = G.IDBAdapter.put, locks = navigator.locks;
      const alone = { request: async (_n, o, fn) => (fn || o)({}), query: async () => ({ held: [], pending: [] }) };
      Object.defineProperty(navigator, 'locks', { configurable: true, value: alone });
      let died = false;
      G.IDBAdapter.put = async (store, key, v) => (store === 'vot-notes' ? new Promise(() => { died = true; }) : put0(store, key, v));
      await act(async () => { fireEvent.click(undo); await vi.waitFor(() => expect(died).toBe(true)); await breath(); });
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
        await vi.waitFor(() => expect(sheet()).toContain('Undo didn’t finish'));
      }
      await undoFromSheet('Undo');
      expect(LIB).toEqual(ORIGINAL);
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
  });

  /* What the reader wrote after a restore began is his, not the backup's: its Undo leaves it. */
  describe('what was written since a restore stays through its Undo', () => {
    const entry = (id, text, when = Date.now() + 1) => ({ id, title: '', created: when, updated: when, blocks: [{ id: id + 1, type: 'p', text }, { id: id + 2, type: 'image', mediaId: 'm-' + id }] });
    const withEntry = (file, id) => ({ ...file, stores: { ...file.stores, 'vot-journal': { list: [entry(id, 'from backup ' + id, 2)] } } });
    const A = withEntry(fileA, 'a');
    const texts = () => LIB['vot-journal'].list.map((e) => e.blocks[0].text).sort();
    let media;
    const write = (e) => { LIB['vot-journal'].list.push(e); media.add('m-' + e.id); };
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
      expect(LIB['vot-bookmarks']).toEqual(ORIGINAL['vot-bookmarks']);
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

  describe.each(BUILDS)('lw-data-17: a phone updated mid-restore from old build %s', (build) => {
    it('killed mid-write (copy, marker, no note): "did not finish", Undo goes back to before it', async () => {
      await seedState(build, 'killed');
      await undoFromSheet('Undo');
      expect(LIB).toEqual(ORIGINAL);
    });

    it('landed, sheet not seen: its sheet offers Undo back to before it', async () => {
      await seedState(build, 'landed');
      await undoFromSheet('Undo');
      expect(LIB).toEqual(ORIGINAL);
    });
  });
});

describe('the record of a restore', () => {
  const T = Date.now() - 60000;
  let LIB = /** @type {Record<string, any>} */ ({});
  const env = { idb: { get: async (/** @type {string} */ s) => LIB[s] }, mediaStore: { allIds: async () => ['m1'] } };
  afterEach(async () => { await dropMergeUndo(); LIB = {}; localStorage.clear(); });

  describe('lw-data-16 records', () => {
    it('a retry of the same file after a try that did not finish continues it: same id, same before-state and clock, parts it lacked added as they are now', async () => {
      LIB = { a: 'orig-a' };
      const first = await beginRestoreUndo(['a'], env, T + 1000, { kind: 'merge', file: 'F' });
      await endRestoreUndo(first.id, 'failed');
      LIB = { a: 'half-a', b: 'now-b' };
      localStorage.setItem('vot-state', 'S');
      const again = await beginRestoreUndo(['a', 'b'], env, T + 2000, { kind: 'replace', file: 'F', lsKeys: ['vot-state'] });
      expect(again.id).toBe(first.id);
      expect(again.at).toBe(T + 1000);
      expect(again.tries).toBe(2);
      expect(again.pre).toEqual({ a: 'orig-a', b: 'now-b' });
      expect(again.ls).toEqual({ 'vot-state': 'S' });
      expect((await readUndoRecords()).length).toBe(1);
    });

    it('what was written between the two tries joins the copy, by the kind of restore it was; the rest of the half state does not', async () => {
      const at = (id, body, updated) => ({ [id]: { groupId: id, body, created: 1, updated } });
      LIB = { 'vot-notes': at('mine', 'my note', 5), 'vot-state': 'orig' };
      const first = await beginRestoreUndo(['vot-notes', 'vot-state'], env, T + 1000, { kind: 'merge', file: 'F', took: [] });
      await endRestoreUndo(first.id, 'failed');
      LIB = { 'vot-notes': { ...at('mine', 'my', T + 1500), ...at('theirs', 'from the file', 7), ...at('new', 'since', T + 1600) }, 'vot-state': 'half' };
      const joined = { ...at('mine', 'my', T + 1500), ...at('new', 'since', T + 1600) };
      const again = await beginRestoreUndo(['vot-state'], { ...env, join: mergeForRestore }, T + 2000, { kind: 'merge', file: 'F', took: [] });
      expect(again.pre).toEqual({ 'vot-notes': joined, 'vot-state': 'orig' });
      expect((await readUndoRecords())[0].pre).toEqual({ 'vot-notes': joined, 'vot-state': 'orig' });
    });

    it('a landed restore closed drops its record and every older one, never a newer one; a failed one is not dropped by it', async () => {
      const old = await beginRestoreUndo([], env, T + 1000, { file: 'A' });
      await endRestoreUndo(old.id, 'failed');
      const mid = await beginRestoreUndo([], env, T + 2000, { file: 'B' });
      await endRestoreUndo(mid.id, 'landed');
      const running = await beginRestoreUndo([], env, T + 3000, { file: 'C' });
      await confirmRestoreUndo(old.id);   // not landed: nothing goes
      expect((await readUndoRecords()).length).toBe(3);
      await confirmRestoreUndo(mid.id);
      expect((await readUndoRecords()).map((r) => r.id)).toEqual([running.id]);
    });

    it('settling marks running records failed; too old ones go on read; a pre-lw-data-16 copy reads as landed under its token', async () => {
      const now = Date.now();
      const a = await beginRestoreUndo([], env, now, { file: 'A' });
      expect((await settleDeadTries()).map((r) => r.id)).toEqual([a.id]);
      expect((await readUndoRecords())[0].status).toBe('failed');
      await beginRestoreUndo([], env, now - MERGE_UNDO_KEEP_MS - 1, { file: 'Z' });
      expect((await readUndoRecords()).map((r) => r.id)).toEqual([a.id]);
      await dropMergeUndo();
      await saveMergeUndo({ token: 'legacy', at: now, names: [], pre: {}, mediaBefore: [], votes: null });
      expect(topUndo(await readUndoRecords())).toMatchObject({ id: 'legacy', status: 'landed', tries: 1 });
    });

    it('Undo on a phone the restore has filled: no write is let in until the photos it added are gone', async () => {
      const media = new Set(['m1', 'added-1', 'added-2']);
      const lib = /** @type {Record<string, any>} */ ({ a: 'restored', b: 'restored' });
      const full = () => { if (media.size > 1) throw new DOMException('full', 'QuotaExceededError'); };
      const phone = {
        idb: { get: async () => undefined, put: async (/** @type {string} */ s, /** @type {string} */ _k, /** @type {any} */ v) => { full(); lib[s] = v; }, delete: async (/** @type {string} */ s) => { delete lib[s]; } },
        mediaStore: { list: async () => [...media].map((id) => ({ id })), delete: async (/** @type {string} */ id) => { media.delete(id); } },
      };
      await applyMergeUndo({ token: 't', at: T, names: ['a', 'b'], pre: { a: 'orig-a', b: null }, mediaBefore: ['m1'], votes: null, kind: 'replace' }, phone);
      expect(lib.a).toBe('orig-a');
      expect('b' in lib).toBe(false);
      expect([...media]).toEqual(['m1']);
    });

    it('Undo cut short while the added photos go: the library is back already, so no entry stands there without its photo', async () => {
      const lib = /** @type {Record<string, any>} */ ({ a: 'restored', b: 'restored' });
      let reached = () => {}; const dying = new Promise((r) => { reached = () => r(undefined); });
      const phone = {
        idb: { get: async () => undefined, put: async (/** @type {string} */ s, /** @type {string} */ _k, /** @type {any} */ v) => { lib[s] = v; }, delete: async (/** @type {string} */ s) => { delete lib[s]; } },
        mediaStore: { list: async () => ['m1', 'added-1', 'added-2'].map((id) => ({ id })), delete: () => { reached(); return new Promise(() => {}); } },   // the phone dies at the first one
      };
      void applyMergeUndo({ token: 't', at: T, names: ['a', 'b'], pre: { a: 'orig-a', b: null }, mediaBefore: ['m1'], votes: null, kind: 'replace' }, phone);
      await dying;
      expect(lib).toEqual({ a: 'orig-a' });
    });

    it('what was made since is no restore\'s: a voice note recorded in another tab stays', async () => {
      const media = new Map([['m1', T - 9], ['added-1', T - 5000], ['recorded', T + 1]]);
      const phone = { idb: { get: async () => undefined, put: async () => {}, delete: async () => {} }, mediaStore: { list: async () => [...media].map(([id, created]) => ({ id, created })), delete: async (/** @type {string} */ id) => { media.delete(id); } } };
      await applyMergeUndo({ token: 't', at: T, names: [], pre: {}, mediaBefore: ['m1'], votes: null, kind: 'merge' }, phone);
      expect([...media.keys()]).toEqual(['m1', 'recorded']);
    });

    it('an Undo refused for another reason than room takes no photo away', async () => {
      const media = new Set(['m1', 'added-1']);
      const phone = { idb: { get: async () => undefined, put: async () => { throw new DOMException('closed', 'InvalidStateError'); }, delete: async () => {} }, mediaStore: { list: async () => [...media].map((id) => ({ id })), delete: async (/** @type {string} */ id) => { media.delete(id); } } };
      await expect(applyMergeUndo({ token: 't', at: T, names: ['a'], pre: { a: 'orig-a' }, mediaBefore: ['m1'], votes: null, kind: 'merge' }, phone)).rejects.toThrow('closed');
      expect([...media]).toEqual(['m1', 'added-1']);
    });
  });
});

describe('the copy, in pieces', () => {
  const T = Date.now() - 60000;
  /** The most JSON one transaction may put: its pieces plus a small head. */
  const TX_MAX = PIECES_PER_TX * CHUNK_CHARS + 4000;
  let LIB = /** @type {Record<string, any>} */ ({});
  const env = { idb: { get: async (/** @type {string} */ s) => LIB[s] }, mediaStore: { allIds: async () => ['m1', 'm2'] } };

  /** A store value of about `chars` characters of JSON, shaped like a real one (many small records). */
  const big = (/** @type {string} */ tag, /** @type {number} */ chars) => ({ list: Array.from({ length: Math.ceil(chars / 60) }, (_, i) => ({ id: tag + i, t: 'x'.repeat(40) })) });
  /** Characters a put stores: a piece (a string) as it is, anything else as its JSON. */
  const size = (/** @type {any} */ v) => { if (typeof v === 'string') return v.length; try { return (JSON.stringify(v) || '').length; } catch (_e) { return 0; } };

  /** @type {Array<{ chars: number, puts: number, deletes: number, ranges: number, committed: boolean }>} */
  let txs = [];
  /** The put (counted across vot-merge-undo's readwrite transactions) whose transaction a full disk aborts; 0 = none. */
  let quotaAt = 0;
  let putsSeen = 0;
  beforeEach(async () => {
    txs = []; quotaAt = 0; putsSeen = 0;
    const db = await rawOpen();
    const TxP = Object.getPrototypeOf(db.transaction('v', 'readonly'));
    const OsP = Object.getPrototypeOf(db.transaction('v', 'readonly').objectStore('v'));
    const DbP = Object.getPrototypeOf(db);
    db.close();
    /** @type {WeakMap<any, any>} */ const of = new WeakMap();
    const realTx = DbP.transaction;
    vi.spyOn(DbP, 'transaction').mockImplementation(function (/** @type {any} */ stores, /** @type {any} */ mode) {
      const tx = realTx.call(this, stores, mode);
      if (mode === 'readwrite' && this.name === MERGE_UNDO_DB) { const s = { chars: 0, puts: 0, deletes: 0, ranges: 0, committed: false }; txs.push(s); of.set(tx, s); }
      return tx;
    });
    const realPut = OsP.put, realDel = OsP.delete;
    vi.spyOn(OsP, 'put').mockImplementation(function (/** @type {any} */ v, /** @type {any} */ k) {
      const s = of.get(this.transaction); if (s) { s.chars += size(v); s.puts++; }
      const req = realPut.call(this, v, k);
      if (s && quotaAt && ++putsSeen === quotaAt) this.transaction.abort();   // QuotaExceededError aborts the transaction
      return req;
    });
    vi.spyOn(OsP, 'delete').mockImplementation(function (/** @type {any} */ k) {
      const s = of.get(this.transaction); if (s) { s.deletes++; if (typeof k === 'object') s.ranges++; }
      return realDel.call(this, k);
    });
    if (typeof TxP.commit === 'function') {
      const realCommit = TxP.commit;
      vi.spyOn(TxP, 'commit').mockImplementation(function () { const s = of.get(this); if (s) s.committed = true; return realCommit.call(this); });
    }
  });
  afterEach(async () => { vi.restoreAllMocks(); await dropMergeUndo(); await rawClear(); LIB = {}; localStorage.clear(); });

  /** @returns {Promise<IDBDatabase>} */
  function rawOpen() {
    return new Promise((res, rej) => { const q = indexedDB.open(MERGE_UNDO_DB, 1); q.onupgradeneeded = () => q.result.createObjectStore('v'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  }
  /** Put records as an older build did: one whole value per key, one transaction. @param {Record<string, any>} rows */
  async function rawPut(rows) {
    const db = await rawOpen();
    await new Promise((res) => { const tx = db.transaction('v', 'readwrite'); for (const k of Object.keys(rows)) tx.objectStore('v').put(rows[k], k); tx.oncomplete = res; });
    db.close();
  }
  /** Every key in the database. */
  async function rawKeys() {
    const db = await rawOpen();
    const keys = await new Promise((res) => { const q = db.transaction('v').objectStore('v').getAllKeys(); q.onsuccess = () => res(q.result); });
    db.close();
    return /** @type {string[]} */ (keys);
  }
  async function rawClear() {
    const db = await rawOpen();
    await new Promise((res) => { const tx = db.transaction('v', 'readwrite'); tx.objectStore('v').clear(); tx.oncomplete = res; });
    db.close();
  }

  /** Every readwrite transaction since the last call: small enough, and committed. */
  function checkTxs() {
    const seen = txs; txs = [];
    for (const t of seen) {
      expect(t.chars).toBeLessThanOrEqual(TX_MAX);
      expect(t.deletes).toBeLessThanOrEqual(PIECES_PER_TX + 2);
      if (!t.puts) expect(t.ranges).toBe(0);                // a delete-only transaction names its keys, at most a batch
      if (typeof (/** @type {any} */ (globalThis).IDBTransaction?.prototype?.commit) === 'function') expect(t.committed).toBe(true);
    }
    return seen.reduce((n, t) => n + t.chars, 0);
  }

  const HEAVY = () => ({ AnnotationStore: big('a', 900000), HistoryStore: big('h', 1200000), JournalStore: big('j', 700000), NoteStore: { n: 1 } });

  describe('lw-data-25: the copy is written in small committed transactions', () => {
    it('a heavy library\'s copy: no transaction over the line, each committed, written once, and it reads back whole', async () => {
      LIB = HEAVY();
      const copyChars = size(LIB);
      const rec = await beginRestoreUndo(Object.keys(LIB), env, T + 1000, { kind: 'replace', file: 'F', lsKeys: ['vot-state'] });
      const written = checkTxs();
      expect(written).toBeGreaterThanOrEqual(copyChars);
      expect(written).toBeLessThan(copyChars * 1.1);           // once, not twice
      const top = topUndo(await readUndoRecords());
      expect(top?.id).toBe(rec.id);
      expect(top?.pre).toEqual(LIB);
      expect(top?.mediaBefore).toEqual(['m1', 'm2']);
      expect(top?.status).toBe('running');
    });

    it('a retry of the same file writes only the parts the first try lacked; the first try\'s before-state stays', async () => {
      const first = HEAVY();
      LIB = { ...first };
      const rec = await beginRestoreUndo(['AnnotationStore', 'HistoryStore'], env, T + 1000, { file: 'F' });
      await endRestoreUndo(rec.id, 'failed');
      checkTxs();
      LIB = { AnnotationStore: big('half', 900000), HistoryStore: { gone: 1 }, NoteStore: { n: 2 } };
      const again = await beginRestoreUndo(['AnnotationStore', 'HistoryStore', 'NoteStore'], env, T + 2000, { file: 'F' });
      expect(checkTxs()).toBeLessThan(4000);
      expect(again.id).toBe(rec.id);
      expect(again.tries).toBe(2);
      const top = topUndo(await readUndoRecords());
      expect(top?.pre).toEqual({ AnnotationStore: first.AnnotationStore, HistoryStore: first.HistoryStore, NoteStore: { n: 2 } });
      expect(top?.names).toEqual(['AnnotationStore', 'HistoryStore', 'NoteStore']);
    });

    it('a copy with a part missing (a store that lost it) is never offered: Undo would empty that part', async () => {
      LIB = HEAVY();
      const rec = await beginRestoreUndo(Object.keys(LIB), env, T + 1000, { file: 'F' });
      const keys = await rawKeys();
      const part = keys.find((k) => k !== rec.id && k.indexOf('HistoryStore') >= 0 && k.indexOf('#chunk:') < 0);
      expect(part).toBeTruthy();
      const db = await rawOpen();
      await new Promise((res) => { const tx = db.transaction('v', 'readwrite'); tx.objectStore('v').delete(/** @type {string} */ (part)); tx.oncomplete = res; });
      db.close();
      expect((await readUndoRecords()).map((r) => r.id)).not.toContain(rec.id);
    });
  });

  describe('refute-undo-1 MED: a copy a full disk cuts short leaves nothing behind', () => {
    it('a new copy that fails part way is taken back: no pieces stay in vot-merge-undo, and the error reaches the restore', async () => {
      LIB = HEAVY();
      quotaAt = 40;                                     // past the first store's pieces, before the head
      await expect(beginRestoreUndo(Object.keys(LIB), env, T + 1000, { kind: 'replace', file: 'F' })).rejects.toBeTruthy();
      quotaAt = 0;
      expect(await rawKeys()).toEqual([]);
    });

    it('pieces a killed copy left with no head are swept by a later boot when no restore holds the lock', async () => {
      await rawPut({ 'r9:x#p:pre:HistoryStore': { a: 1 }, 'r9:x#p:media#chunk:g:00000': 'zz' });
      const { dropOldUndo } = await import('./merge-undo.js');
      await dropOldUndo();
      expect(await rawKeys()).toEqual([]);
    });

    it('...but not while a restore holds the lock: those are the pieces it is writing', async () => {
      await rawPut({ 'r9:x#p:pre:HistoryStore': { a: 1 } });
      const nav = /** @type {any} */ (globalThis.navigator);
      const had = Object.getOwnPropertyDescriptor(nav, 'locks');
      Object.defineProperty(nav, 'locks', { configurable: true, value: { request: async (/** @type {any} */ _n, /** @type {any} */ _o, /** @type {any} */ fn) => fn(null) } });   // ifAvailable: another tab has it
      try {
        const { dropOldUndo } = await import('./merge-undo.js');
        await dropOldUndo();
      } finally { if (had) Object.defineProperty(nav, 'locks', had); else delete nav.locks; }
      expect(await rawKeys()).toEqual(['r9:x#p:pre:HistoryStore']);
    });
  });
});

describe('the marker of a restore under way', () => {
  beforeEach(() => { localStorage.clear(); forgetBootRestoreMarker(); });

  describe('restore marker', () => {
    it('no build still out there takes this build\'s marker for an old build\'s try (their test is /^\\d+:\\d/)', () => {
      expect(/^\d+:\d/.test(newRestoreMarker('restore', 1796353414000))).toBe(false);
      expect(/^\d+:\d/.test(newRestoreMarker('undo', 1796353414000))).toBe(false);
    });

    it('older markers read as the build that wrote them', () => {
      expect(parseRestoreMarker('1796353414255:0.9510721798627296')).toEqual({ v: 1, at: 1796353414255, by: 'restore' });  // before lw-data-16
      expect(parseRestoreMarker('1796353414255:n12345')).toEqual({ v: 2, at: 1796353414255, by: 'restore' });             // lw-data-16..24
      expect(parseRestoreMarker('1796353414255:undo')).toEqual({ v: 2, at: 1796353414255, by: 'undo' });
      expect(parseRestoreMarker('1234')).toEqual({ v: 0, at: 1234, by: 'restore' });                                      // a bare time
      for (const junk of [null, '', 'x', '{"v":"3"}', '{bad', 'NaN:1']) expect(parseRestoreMarker(junk)).toBeNull();
    });
  });
});
