// @vitest-environment jsdom
// @ts-nocheck — installs the bundle-d / bundle-b window globals backup-flow.js reads
/* backup-flow — the Settings backup flows, driven directly (v15-code-health-05).
   ═══════════════════════════════════════════════════════════════════════
   The flows moved out of SettingsScreen unchanged; the screen tests
   (SettingsScreen.verify / .write-freeze / .reloadtimer) still drive them
   through the real rows. This file drives createBackupFlow with a plain ctx,
   so the branches no row reaches cheaply (an aborted build, an oversized
   manifest, a cancelled picker, a failed write, a failed delete, a tab that
   lost the backup lock) each have a witness, and the module carries its own
   coverage floor.

   The data plane (buildV3Manifest, applyV3, applyImportPayload, the store
   round-trip) is proven against the real stores in backup.test.js; here it is
   stubbed at the far boundary, and the real container codec, envelope
   validator and verify formatter are used wherever the flow reads a file. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createBackupFlow, canSendBackup, _savedBackupToast, LAST_EXPORT_KEY } from './backup-flow.js';
import { IDBFactory, IDBKeyRange as FakeKeyRange } from 'fake-indexeddb';
import { readMergeUndo, MERGE_RESULT_KEY } from './merge-undo.js';
// held4: Clear all's downloaded-audio switch passes the remover in; the store side is downloaded-audio.test.js
const clearDownloadedAudio = vi.fn(async () => {});
import { writeContainer, readContainer, isContainerMagic } from './backup-container.js';
import { validateImportEnvelope, isNewerBackup } from './import-validators.js';
import { summarizeBackupManifest, formatVerifyReport, describeBackupKinds } from './backup-verify.js';

const STORE_NAMES = [
  'AnnotationStore', 'NoteStore', 'BookmarkStore', 'LinkStore', 'ReadingPlanStore', 'NotebookStore', 'JournalStore',
  'JournalNotebookStore', 'JournalStatsStore', 'ReadingStreakStore', 'ReadingStatsStore',
  'GardenPosStore', 'RecentNavStore', 'HistoryStore', 'ProphecyCardsStore', 'HomeOrderStore',
  'LibraryOrderStore', 'NoteDefaultStore', 'StateStore',
  'WelcomedFlagStore', 'AboutSeenFlagStore', 'GardenWarningFlagStore', 'AnnHintDismissedFlagStore', 'TourDoneFlagStore',
];

const MANIFEST = {
  app: 'VOTReader', exportVersion: 3, exportDate: '2026-07-01T12:00:00.000Z',
  counts: { _media: 0, 'vot-notes': 1 },
  data: {}, stores: { 'vot-notes': { n1: {} }, 'vot-bookmarks': [{ id: 'b1', hlKey: 'letter:x' }, { id: 'b2', hlKey: 'letter:y:4' }] }, media: [],
};
const LEGACY = {
  app: 'VOTReader', exportVersion: 2, exportDate: '2026-07-01T12:00:00.000Z',
  data: {}, stores: { 'vot-annotations': { a: [{ id: 'a1', kind: 'highlight' }], b: [{ id: 'b1', kind: 'highlight' }] } }, media: {},
};

const INSTALLED = [];
function put(name, value) { INSTALLED.push(name); globalThis[name] = value; }

let toasts;          // every toast text shown, in order
let bridge;
let ctx;
let reload;

/** A picked File whose bytes are `parts`. */
const fileOf = (parts, name = 'b.votbak') => new File(parts, name);
async function votbakFile(manifest = MANIFEST) {
  const chunks = [];
  await writeContainer(manifest, [], async (c) => { chunks.push(c); });
  return fileOf(chunks);
}
const lastToast = () => toasts[toasts.length - 1];
/** Let the flow's awaits run (the import path awaits a few times before it settles). */
const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

function makeCtx(overrides) {
  return {
    busyRef: { current: false },
    reloadPendingRef: { current: false },
    reloadTimerRef: { current: 0 },
    setBusy: vi.fn(),
    setVerifyReport: vi.fn(),
    confirmImport: vi.fn(() => Promise.resolve(true)),
    diagnosticLog: [],
    ...overrides,
  };
}

beforeEach(() => {
  // setImmediate stays real: fake-indexeddb (Replace's Undo copy, lw-data-1) runs its requests on it.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  toasts = [];
  reload = vi.fn();
  Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, reload } });
  localStorage.clear();
  for (const n of STORE_NAMES) put(n, { getState: () => 'loaded' });
  // lw-data-1: Replace keeps an Undo copy before its first write (an empty phone here; merge-undo's own database).
  put('IDBAdapter', { get: async () => undefined });
  put('JournalMediaStore', { allIds: async () => [] });
  put('showToast', (opts) => { toasts.push(opts.text || opts.html); });
  put('hideToast', () => {});
  put('setStoreWriteFence', vi.fn());
  put('withBackupLock', (op) => op());
  put('buildV3Manifest', vi.fn(() => Promise.resolve({ ok: true, manifest: MANIFEST, mediaEntries: [], manifestBytes: 100, problems: [] })));
  put('writeContainer', writeContainer);
  put('readContainer', readContainer);
  put('isContainerMagic', isContainerMagic);
  put('validateImportEnvelope', validateImportEnvelope);
  put('isNewerBackup', isNewerBackup);
  put('validateStorePayload', () => []);
  put('validateMediaRecord', () => []);
  put('summarizeBackupManifest', summarizeBackupManifest);
  put('describeBackupKinds', describeBackupKinds);
  put('formatVerifyReport', formatVerifyReport);
  put('formatImportSpaceWarning', () => '');
  put('applyV3', vi.fn(() => Promise.resolve({ importFailures: 0, writeFailures: 0, skippedStores: [], countMismatches: [] })));
  put('applyImportPayload', vi.fn(() => Promise.resolve({ importFailures: 0, writeFailures: 0, skippedStores: [], countMismatches: [] })));
  put('runV3AndroidExport', vi.fn(() => Promise.resolve()));
  put('classifyV3ImportBegin', (b) => b);
  put('v3AndroidImportEntries', vi.fn(async function* () { /* no media */ }));
  put('__flushPersistState', vi.fn());
  put('__freezePersistState', vi.fn());
  bridge = {
    isAndroid: false,
    openExportSink: vi.fn(),
    pickImportFile: vi.fn(),
    clearGardenCache: vi.fn(),
    nativeClearRecordings: vi.fn(),
    v3ExportOpen: vi.fn(() => { window.__onV3ExportReady('ok'); }),
    v3ImportOpen: vi.fn(() => { window.__onV3ImportReady('ok'); }),
    v3ImportBegin: vi.fn(),
    v3ImportClose: vi.fn(),
  };
  put('PlatformBridge', bridge);
  const undoDb = new IDBFactory();
  put('IDBKeyRange', FakeKeyRange);   // lw-data-25: Undo's copy goes through idb-chunks, which names key ranges as any browser can
  put('indexedDB', {
    deleteDatabase: vi.fn(() => {
      const req = {};
      queueMicrotask(() => req.onsuccess && req.onsuccess());
      return req;
    }),
    open: (...a) => undoDb.open(...a),
  });
  ctx = makeCtx();
});

afterEach(() => {
  while (INSTALLED.length) delete globalThis[INSTALLED.pop()];
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/* ORDER-merge (Corbin 11-28): the restore sheet's gold answer merges the file into what is here. The phone is read,
   the merge worked out in memory, the phone's copy kept for Undo BEFORE the first write, and the merged set written
   through Restore's guarded path (marker, frozen writers, reload). */
describe('Import: Merge', () => {
  const PHONE = { 'vot-bookmarks': [{ id: 'bk1', hlKey: 'bible:john:3:16', label: 'J', created: 1, updated: 1 }], 'vot-state': { theme: 'dark', tabs: [{ id: 't' }], readItems: {} } };
  const FILE = { app: 'VOTReader', exportVersion: 2, exportDate: '2026-07-01T12:00:00.000Z', data: { 'vot-state': '{"theme":"light"}' },
    stores: { 'vot-bookmarks': [{ id: 'bk2', hlKey: 'bible:ruth:1:1', label: 'R', created: 2, updated: 2 }], 'vot-state': { theme: 'light', tabs: [{ id: 'old' }], readItems: { 'bible:ruth:1': 1 } } }, media: {} };
  let factory;
  beforeEach(() => {
    factory = new IDBFactory();
    put('indexedDB', { deleteDatabase: vi.fn(), open: (...a) => factory.open(...a) });
    put('IDBAdapter', { get: vi.fn(async (store, key) => (key === 'v' ? PHONE[store] : undefined)) });
    put('JournalMediaStore', { allIds: vi.fn(async () => ['m-phone']) });
    ctx.confirmImport.mockResolvedValue('merge');
    bridge.pickImportFile.mockResolvedValue(fileOf([JSON.stringify(FILE)], 'old.json'));
  });
  const run = async () => { vi.useRealTimers(); await createBackupFlow(ctx).importPersonalData(); };

  it('writes the merged set through Restore\'s path in merge mode, keeps Undo\'s copy first, and leaves the result for the next boot', async () => {
    await run();
    expect(globalThis.applyImportPayload).toHaveBeenCalledTimes(1);
    const [payload, actx] = globalThis.applyImportPayload.mock.calls[0];
    expect(actx.merge).toEqual({ keepMediaIds: ['m-phone'] });
    expect(payload.stores['vot-bookmarks'].map((b) => b.id)).toEqual(['bk1', 'bk2']);
    expect(payload.stores['vot-state']).toMatchObject({ theme: 'dark', tabs: [{ id: 't' }], readItems: { 'bible:ruth:1': 1 } });
    expect(payload.counts).toBeUndefined();
    const copy = await readMergeUndo();
    expect(copy && copy.pre['vot-bookmarks']).toEqual(PHONE['vot-bookmarks']);
    expect(copy && copy.mediaBefore).toEqual(['m-phone']);
    expect(localStorage.getItem('vot-restore-inflight')).toBeNull();
    const result = JSON.parse(localStorage.getItem(MERGE_RESULT_KEY));
    expect(result.token).toBe(copy.token);
    expect(result.counts.added).toMatchObject({ bookmarks: 1, readMarks: 1 });
    expect(lastToast()).toBe('Backup added. Reloading…');
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  });

  it('data-4: a part a newer version made is left out and named in the merge result', async () => {
    bridge.pickImportFile.mockResolvedValue(fileOf([JSON.stringify({ ...FILE, stores: { ...FILE.stores, 'vot-from-later': { a: 1 } } })], 'new.json'));
    await run();
    const [payload] = globalThis.applyImportPayload.mock.calls[0];
    expect(payload.stores['vot-from-later']).toBeUndefined();
    expect(JSON.parse(localStorage.getItem(MERGE_RESULT_KEY)).problems).toContain('1 part made by a newer version of VOTReader was left out');
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1), { timeout: 8000 });
  });

  it('lw-data-9: photos refused for room are not counted as added, and the result says the disk is full and what to do', async () => {
    const img = { type: 'image', mime: 'image/jpeg', size: 3, data: 'AAAA' };
    bridge.pickImportFile.mockResolvedValue(fileOf([JSON.stringify({ ...FILE, media: { 'm-a': img, 'm-b': img } })], 'photos.json'));
    globalThis.applyImportPayload.mockResolvedValueOnce({ importFailures: 2, writeFailures: 0, skippedStores: [], countMismatches: [], mediaFailed: 2, mediaNoRoom: true });
    await run();
    const result = JSON.parse(localStorage.getItem(MERGE_RESULT_KEY));
    expect(result.newMedia).toBe(0);
    expect(result.problems).toEqual(['2 photos or voice notes couldn’t be saved because this phone’s storage is full. Free some space, then restore the same file again and choose Add what is missing']);
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1), { timeout: 8000 });
  });

  it('a photo the phone has but cannot read any more comes from the file', async () => {
    const blob = (/** @type {boolean} */ good) => ({ size: 3, slice: () => ({ arrayBuffer: () => (good ? Promise.resolve(new ArrayBuffer(1)) : Promise.reject(new Error('gone'))) }) });
    const recs = { 'm-phone': { blob: blob(true) }, 'm-cut': { blob: blob(false) }, 'm-only': { blob: blob(false) } };
    put('JournalMediaStore', { allIds: async () => Object.keys(recs), get: async (/** @type {string} */ id) => { if (id === 'm-only') throw new Error('not asked for: the file has none of it'); return recs[id]; } });
    const img = { type: 'image', mime: 'image/jpeg', size: 3, data: 'AAAA' };
    bridge.pickImportFile.mockResolvedValue(fileOf([JSON.stringify({ ...FILE, media: { 'm-phone': img, 'm-cut': img, 'm-new': img } })], 'photos.json'));
    await run();
    expect(globalThis.applyImportPayload.mock.calls[0][1].merge).toEqual({ keepMediaIds: ['m-phone', 'm-only'] });
    expect(JSON.parse(localStorage.getItem(MERGE_RESULT_KEY)).newMedia).toBe(2);
    expect((await readMergeUndo()).mediaBefore).toEqual(['m-phone', 'm-cut', 'm-only']);      // Undo deletes none of the reader's own
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1), { timeout: 8000 });
  });

  it('a merge cut off mid-write leaves the restore marker (the boot guard warns) and the next boot offers Undo', async () => {
    globalThis.applyImportPayload.mockRejectedValueOnce(new Error('power cut'));
    await run();
    expect(localStorage.getItem('vot-restore-inflight')).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(MERGE_RESULT_KEY))).toMatchObject({ failed: true });
    expect(await readMergeUndo()).toBeTruthy();
    expect(reload).not.toHaveBeenCalled();
  });

  it('with no copy for Undo nothing is written', async () => {
    put('indexedDB', { deleteDatabase: vi.fn(), open: () => { throw new Error('quota'); } });
    await run();
    expect(globalThis.applyImportPayload).not.toHaveBeenCalled();
    expect(lastToast()).toContain('Nothing was added');
    expect(localStorage.getItem('vot-restore-inflight')).toBeNull();
  });

  it('Replace is still today\'s restore, with the phone\'s media left for Undo', async () => {
    ctx.confirmImport.mockResolvedValue(true);
    await run();
    const [payload, actx] = globalThis.applyImportPayload.mock.calls[0];
    expect(payload).toEqual(FILE);
    expect(actx.merge).toBeNull();
    expect(actx.keepPhoneMedia).toBe(true);
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));   // its reload timer lands here, not in the next test
  });
});

/* lw-data-1 (audit data-2): Replace gets Merge's Undo: the copy before the first write (no copy, no replace), the
   result on the next boot, kind 'replace'. */
describe('Import: Replace keeps Undo', () => {
  const PHONE = { 'vot-bookmarks': [{ id: 'bk1', hlKey: 'bible:john:3:16', label: 'J', created: 1, updated: 1 }], 'vot-welcomed': true };
  const FILE = { app: 'VOTReader', exportVersion: 2, exportDate: '2026-07-01T12:00:00.000Z', data: {},
    stores: { 'vot-bookmarks': [{ id: 'bk2', hlKey: 'bible:ruth:1:1', label: 'R', created: 2, updated: 2 }, { id: 'bk3', hlKey: 'bible:ruth:2:2', label: 'R2', created: 2, updated: 2 }] }, media: {} };
  beforeEach(() => {
    put('IDBAdapter', { get: vi.fn(async (store, key) => (key === 'v' ? PHONE[store] : undefined)) });
    put('JournalMediaStore', { allIds: vi.fn(async () => ['m-phone']) });
    bridge.pickImportFile.mockResolvedValue(fileOf([JSON.stringify(FILE)], 'b.json'));
    localStorage.setItem('vot-note-draft', '{"n":"half"}');
  });
  const run = async () => { vi.useRealTimers(); await createBackupFlow(ctx).importPersonalData(); };

  it('keeps every part, flag, draft and media id before the first write, and leaves the result for the next boot', async () => {
    let copyAtWrite = null;
    globalThis.applyImportPayload.mockImplementationOnce(async () => {
      copyAtWrite = await readMergeUndo();
      return { importFailures: 0, writeFailures: 0, skippedStores: [], countMismatches: [] };
    });
    await run();
    expect(copyAtWrite).toBeTruthy();
    expect(copyAtWrite.kind).toBe('replace');
    expect(copyAtWrite.names).toEqual(expect.arrayContaining(['vot-bookmarks', 'vot-state', 'vot-journal', 'vot-welcomed', 'vot-tour-done']));
    expect(copyAtWrite.pre['vot-bookmarks']).toEqual(PHONE['vot-bookmarks']);
    expect(copyAtWrite.pre['vot-welcomed']).toBe(true);
    expect(copyAtWrite.ls['vot-note-draft']).toBe('{"n":"half"}');
    // What is here is now what the file holds: its day is the last backup's, and Undo puts the old one back.
    expect(LAST_EXPORT_KEY in copyAtWrite.ls).toBe(true);
    expect(localStorage.getItem(LAST_EXPORT_KEY)).toBe(String(Date.parse(FILE.exportDate)));
    expect(copyAtWrite.mediaBefore).toEqual(['m-phone']);
    const result = JSON.parse(localStorage.getItem(MERGE_RESULT_KEY));
    expect(result).toMatchObject({ kind: 'replace', token: copyAtWrite.token, failed: false, date: FILE.exportDate,
      was: ['1 bookmark', '1 photo or voice note'], now: ['2 bookmarks'], problems: [] });
    expect(lastToast()).toBe('Backup restored. Reloading…');
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  });

  it('with no copy for Undo nothing is replaced', async () => {
    put('indexedDB', { deleteDatabase: vi.fn(), open: () => { throw new Error('quota'); } });
    await run();
    expect(globalThis.applyImportPayload).not.toHaveBeenCalled();
    expect(lastToast()).toBe('Nothing was replaced: there was no room for the copy that lets you undo it. Free some space, then try again.');
    expect(localStorage.getItem('vot-restore-inflight')).toBeNull();
    expect(localStorage.getItem(MERGE_RESULT_KEY)).toBeNull();
    expect(reload).not.toHaveBeenCalled();
  });

  it('a Replace cut off mid-write leaves the marker and the next boot offers Undo', async () => {
    globalThis.applyImportPayload.mockRejectedValueOnce(new Error('power cut'));
    await run();
    expect(localStorage.getItem('vot-restore-inflight')).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(MERGE_RESULT_KEY))).toMatchObject({ kind: 'replace', failed: true });
    expect(await readMergeUndo()).toBeTruthy();
    expect(reload).not.toHaveBeenCalled();
  });

  it('a failed save keeps the page up and the next boot offers Undo', async () => {
    globalThis.applyImportPayload.mockResolvedValueOnce({ importFailures: 0, writeFailures: 1, skippedStores: [], countMismatches: [] });
    await run();
    expect(JSON.parse(localStorage.getItem(MERGE_RESULT_KEY))).toMatchObject({ kind: 'replace', failed: true });
    expect(reload).not.toHaveBeenCalled();
  });
});

describe('_savedBackupToast', () => {
  it('data-3: names an unreadable store in words and stays up', () => {
    expect(_savedBackupToast([], false, ['vot-history'])).toEqual({
      text: 'Backup saved without your reading history (this phone couldn’t read it); everything else is in it.', sticky: true });
    expect(_savedBackupToast(['vot-notes'], false, ['vot-history', 'vot-odd']).text).toMatch(/^Backup saved without your reading history and other data \(this phone couldn’t read them\); everything else is in it, but 1 recent change may be missing from it/);
  });
  it('a clean backup is a short, fading toast', () => {
    expect(_savedBackupToast([], false)).toEqual({ text: 'Backup saved.', sticky: false });
  });
  it('names how many recent changes may be missing, and stays up', () => {
    expect(_savedBackupToast(['a'], false).text).toContain('1 recent change may be missing from it');
    expect(_savedBackupToast(['a', 'b'], false).text).toContain('2 recent changes may be missing from it. Back up again in a moment');
    expect(_savedBackupToast(['a'], false).sticky).toBe(true);
    expect(_savedBackupToast([], false, [], undefined, 1)).toEqual({ text: 'Backup saved, but 1 photo or voice note couldn’t be read.', sticky: true });
    expect(_savedBackupToast([], false, [], 'Backup saved in Downloads', 2).text).toBe('Backup saved in Downloads, but 2 photos or voice notes couldn’t be read.');
  });
  it('warns when the backup nears the Android import limit', () => {
    const t = _savedBackupToast(undefined, true);
    expect(t.text).toContain('This backup is good, but your data is close to the most one backup can hold');
    expect(t.sticky).toBe(true);
  });
});

describe('the busy lock', () => {
  it('a second operation while one runs does nothing', async () => {
    const flow = createBackupFlow(ctx);
    let release;
    const first = flow._runBackupOperation(() => new Promise((r) => { release = r; }));
    const second = vi.fn();
    await flow._runBackupOperation(second);
    expect(second).not.toHaveBeenCalled();
    expect(ctx.setBusy).toHaveBeenCalledWith(true);
    release();
    await first;
    expect(ctx.busyRef.current).toBe(false);
    expect(ctx.setBusy).toHaveBeenLastCalledWith(false);
  });

  it('an operation that scheduled the reload keeps the lock through it', async () => {
    const flow = createBackupFlow(ctx);
    await flow._runBackupOperation(async () => { flow._scheduleBackupReload(600); });
    expect(ctx.busyRef.current).toBe(true);
    expect(ctx.setBusy).not.toHaveBeenCalledWith(false);
    vi.advanceTimersByTime(600);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(ctx.reloadPendingRef.current).toBe(false);
  });

  it('a second schedule replaces the first timer: one reload', () => {
    const flow = createBackupFlow(ctx);
    flow._scheduleBackupReload(5000);
    flow._scheduleBackupReload(600);
    vi.advanceTimersByTime(6000);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('another tab holding the backup lock gets its own message', async () => {
    put('withBackupLock', () => Promise.reject(new Error('backup already in progress')));
    const flow = createBackupFlow(ctx);
    await flow._runLockedBackupOperation(async () => {});
    expect(lastToast()).toContain('Another tab is busy with a backup');
  });

  it('any other lock failure is not swallowed', async () => {
    put('withBackupLock', () => Promise.reject(new Error('boom')));
    const flow = createBackupFlow(ctx);
    await expect(flow._runLockedBackupOperation(async () => {})).rejects.toThrow('boom');
    expect(ctx.busyRef.current).toBe(false);
  });
});

describe('Export (web)', () => {
  it('names the file for the reader’s local date, not the UTC one (lw1)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const late = new Date(2026, 8, 26, 23, 30); // 23:30 local on the 26th: already the 27th in UTC west of Greenwich
      vi.setSystemTime(late);
      bridge.openExportSink.mockResolvedValue({ write: async () => {}, close: vi.fn(() => Promise.resolve()) });
      await createBackupFlow(ctx).exportPersonalData();
      expect(bridge.openExportSink.mock.calls.at(-1)[0]).toBe('votreader-backup-2026-09-26.votbak');
    } finally { vi.useRealTimers(); }
  });
  it('flushes the pending state, streams the container and says it saved', async () => {
    const written = [];
    bridge.openExportSink.mockResolvedValue({ write: async (c) => { written.push(c); }, close: vi.fn(() => Promise.resolve()) });
    await createBackupFlow(ctx).exportPersonalData();
    expect(globalThis.__flushPersistState).toHaveBeenCalled();
    expect(globalThis.buildV3Manifest.mock.calls[0][0].storesMap['vot-state'].method).toBe('set');
    expect(bridge.openExportSink.mock.calls[0][0]).toMatch(/^votreader-backup-\d{4}-\d\d-\d\d\.votbak$/);
    expect(written.length).toBeGreaterThan(0);
    expect(lastToast()).toBe('Backup saved.');
  });

  it('a store read that threw aborts, naming it', async () => {
    globalThis.buildV3Manifest.mockResolvedValue({ ok: false, problems: ['vot-notes'] });
    await createBackupFlow(ctx).exportPersonalData();
    expect(bridge.openExportSink).not.toHaveBeenCalled();
    expect(lastToast()).toContain('couldn’t read your notes');
  });

  it('a manifest more than one backup can hold is refused', async () => {
    globalThis.buildV3Manifest.mockResolvedValue({ ok: true, manifest: MANIFEST, mediaEntries: [], manifestBytes: 17 * 1024 * 1024, problems: [] });
    await createBackupFlow(ctx).exportPersonalData();
    expect(bridge.openExportSink).not.toHaveBeenCalled();
    expect(lastToast()).toContain('more than one backup can hold');
  });

  it('a backup that lacks what the disk gave back broken says so, counts as made, and is not called the whole library', async () => {
    globalThis.buildV3Manifest.mockResolvedValue({ ok: true, manifest: MANIFEST, mediaEntries: [], manifestBytes: 100, problems: [], unreadable: [], broken: 1 });
    bridge.openExportSink.mockResolvedValue({ write: async () => {}, close: async () => {}, abort: async () => {} });
    expect(await createBackupFlow(ctx).exportPersonalData()).toBe('partial');
    expect(lastToast()).toBe('Backup saved, but 1 photo or voice note couldn’t be read.');
    expect(Number(localStorage.getItem(LAST_EXPORT_KEY))).toBeGreaterThan(0);
  });

  it('a cancelled save picker stays quiet', async () => {
    bridge.openExportSink.mockResolvedValue(null);
    await createBackupFlow(ctx).exportPersonalData();
    expect(toasts).toEqual(['Getting your backup ready…']);
  });

  it('a slow picker offers the usual way, and the button runs it', async () => {
    const escape = vi.fn();
    bridge.openExportSink.mockImplementation(async (_name, { onSlow }) => {
      const el = document.createElement('div');
      el.id = 'vot-toast-export-escape';
      el.innerHTML = '<button type="button" class="vot-escape-btn">x</button>';
      document.body.appendChild(el);
      onSlow(escape);
      el.querySelector('button').click();
      el.remove();
      return null;
    });
    await createBackupFlow(ctx).exportPersonalData();
    expect(toasts.some((t) => t.includes('Choose where to save the backup'))).toBe(true);
    expect(escape).toHaveBeenCalledTimes(1);
  });

  it('a failed write discards the partial file', async () => {
    const abort = vi.fn(() => Promise.resolve());
    bridge.openExportSink.mockResolvedValue({ write: () => Promise.reject(new Error('disk full')), close: vi.fn(), abort });
    await createBackupFlow(ctx).exportPersonalData();
    expect(abort).toHaveBeenCalled();
    expect(lastToast()).toBe('Couldn’t save the backup. Try again.');
  });

  it('a throw before the picker says so plainly', async () => {
    bridge.openExportSink.mockRejectedValue(new Error('x'));
    await createBackupFlow(ctx).exportPersonalData();
    expect(lastToast()).toBe('Couldn’t save the backup. Try again.');
  });
});

/* 2026-12-23: a backup left on the phone is lost with the phone. "Send a copy" hands the same file to an app the reader
   picks. Chrome's share sheet refuses .votbak (NotAllowedError, Galaxy S22), so the file is sent as .votbak.txt. */
describe('Send a copy (web)', () => {
  const refusal = (name) => Object.assign(new Error(name), { name });
  let share;
  beforeEach(() => {
    share = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'share', { configurable: true, writable: true, value: share });
    Object.defineProperty(navigator, 'canShare', { configurable: true, writable: true, value: (d) => !!(d && d.files) });
  });
  afterEach(() => { delete navigator.share; delete navigator.canShare; document.body.innerHTML = ''; });

  it('hands over the whole backup as a file other apps take, and it reads back as the backup', async () => {
    expect(canSendBackup()).toBe(true);
    await createBackupFlow(ctx).sendPersonalData();
    const file = share.mock.calls[0][0].files[0];
    expect(file.name).toMatch(/^votreader-backup-\d{4}-\d\d-\d\d\.votbak\.txt$/);
    expect(file.type).toBe('text/plain');
    expect((await readContainer(file)).manifest).toEqual(MANIFEST);
    expect(lastToast()).toBe('Your backup went to the app you chose.');
    expect(Number(localStorage.getItem(LAST_EXPORT_KEY))).toBeGreaterThan(0);
  });

  it('a share sheet closed without a choice says nothing and marks no backup', async () => {
    share.mockRejectedValue(refusal('AbortError'));
    await createBackupFlow(ctx).sendPersonalData();
    expect(toasts).toEqual(['Getting your backup ready…']);
    expect(localStorage.getItem(LAST_EXPORT_KEY)).toBe(null);
  });

  it('a backup that took longer than the tap lasts asks for another tap, and sends the same file', async () => {
    share.mockRejectedValueOnce(refusal('NotAllowedError'));
    put('showToast', (o) => {
      toasts.push(o.text || o.html);
      if (o.html) { const el = document.createElement('div'); el.id = o.id; el.innerHTML = o.html; document.body.appendChild(el); }
    });
    await createBackupFlow(ctx).sendPersonalData();
    expect(lastToast()).toContain('Your backup is ready.');
    document.querySelector('.vot-escape-btn').click();
    await settle();
    expect(share).toHaveBeenCalledTimes(2);
    expect(share.mock.calls[1][0].files[0]).toBe(share.mock.calls[0][0].files[0]);
    expect(lastToast()).toBe('Your backup went to the app you chose.');
  });

  it('a backup over what a browser hands over is not tried, and says what to do', async () => {
    put('writeContainer', async (_m, _e, write) => { for (let i = 0; i < 60; i++) await write({ length: 1048576 }); });
    vi.stubGlobal('Blob', class { });
    try { await createBackupFlow(ctx).sendPersonalData(); } finally { vi.unstubAllGlobals(); }
    expect(share).not.toHaveBeenCalled();
    expect(lastToast()).toContain('60 MB, too big to send from here. Tap Back up now');
  });

  it('is not offered in the Android app, nor where files cannot be shared', () => {
    bridge.isAndroid = true;
    expect(canSendBackup()).toBe(false);
    bridge.isAndroid = false;
    navigator.canShare = () => false;
    expect(canSendBackup()).toBe(false);
  });
});

describe('Export (Android)', () => {
  beforeEach(() => { bridge.isAndroid = true; });

  it('streams through the native bridge', async () => {
    await createBackupFlow(ctx).exportPersonalData();
    expect(bridge.v3ExportOpen).toHaveBeenCalled();
    expect(globalThis.runV3AndroidExport).toHaveBeenCalledWith(expect.objectContaining({ manifestJson: JSON.stringify(MANIFEST) }));
    expect(lastToast()).toBe('Backup saved.');
  });

  it('a dismissed picker writes nothing', async () => {
    bridge.v3ExportOpen.mockImplementation(() => { window.__onV3ExportReady('cancelled'); });
    await createBackupFlow(ctx).exportPersonalData();
    expect(globalThis.runV3AndroidExport).not.toHaveBeenCalled();
  });

  /* lw-engine-18 (vot_play36, 0 KB free): the picker could not create the file ("Failed to touch .../votreader-backup-
     ....votbak: No space left on device") and handed back no file, which reads as a dismissed picker: the reader tapped
     Save and nothing was said. On a nearly full phone the app says no backup was saved, and what helps. */
  it('lw-engine-18: on a nearly full phone, a picker that hands back no file says no backup was saved and why', async () => {
    const was = globalThis.StorageHealth;
    globalThis.StorageHealth = { ...(was || {}), diskNearlyFull: () => true };
    try {
      bridge.v3ExportOpen.mockImplementation(() => { window.__onV3ExportReady('cancelled'); });
      expect(await createBackupFlow(ctx).exportPersonalData()).toBe(false);
      expect(lastToast()).toMatch(/^No backup was saved\. If you tapped Save, there was no room for the file\./);
    } finally { globalThis.StorageHealth = was; }
  });

  it('and with room on the phone a dismissed picker stays quiet', async () => {
    const was = globalThis.StorageHealth;
    globalThis.StorageHealth = { ...(was || {}), diskNearlyFull: () => false };
    try {
      bridge.v3ExportOpen.mockImplementation(() => { window.__onV3ExportReady('cancelled'); });
      await createBackupFlow(ctx).exportPersonalData();
      expect(lastToast() || '').not.toMatch(/No backup was saved/);
    } finally { globalThis.StorageHealth = was; }
  });

  it('a picker error fails loud', async () => {
    bridge.v3ExportOpen.mockImplementation(() => { window.__onV3ExportReady('error'); });
    await createBackupFlow(ctx).exportPersonalData();
    expect(lastToast()).toBe('Couldn’t save the backup. Try again.');
  });

  it('a build that threw and an oversized manifest abort before the picker', async () => {
    globalThis.buildV3Manifest.mockResolvedValueOnce({ ok: false, problems: ['vot-journal'] });
    await createBackupFlow(ctx).exportPersonalData();
    expect(lastToast()).toContain('couldn’t read your journal');
    globalThis.buildV3Manifest.mockResolvedValueOnce({ ok: true, manifest: MANIFEST, mediaEntries: [], manifestBytes: 17 * 1024 * 1024, problems: [] });
    await createBackupFlow(ctx).exportPersonalData();
    expect(lastToast()).toContain('more than one backup can hold');
    expect(bridge.v3ExportOpen).not.toHaveBeenCalled();
  });
});

describe('Import (web)', () => {
  it('a legacy backup asks first, then applies, clears the restore marker and reloads', async () => {
    bridge.pickImportFile.mockResolvedValue(fileOf([JSON.stringify(LEGACY)], 'old.json'));
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(ctx.confirmImport).toHaveBeenCalledTimes(1);
    expect(ctx.confirmImport.mock.calls[0][0]).toContain('Restore the backup from ');
    expect(ctx.confirmImport.mock.calls[0][0]).toContain(' It holds 2 highlights.');   // was '2 marked passages'
    expect(globalThis.applyImportPayload).toHaveBeenCalled();
    expect(globalThis.__freezePersistState).toHaveBeenCalledWith(true);
    expect(localStorage.getItem('vot-restore-inflight')).toBeNull();
    expect(lastToast()).toBe('Backup restored. Reloading…');
    expect(ctx.reloadPendingRef.current).toBe(true);
    vi.advanceTimersByTime(600);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('declining the sheet touches nothing and lifts the freeze', async () => {
    ctx.confirmImport.mockResolvedValue(false);
    bridge.pickImportFile.mockResolvedValue(await votbakFile());
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(ctx.confirmImport.mock.calls[0][0]).toContain('2 bookmarks');
    expect(globalThis.applyV3).not.toHaveBeenCalled();
    expect(globalThis.__freezePersistState).not.toHaveBeenCalled();
    expect(ctx.reloadPendingRef.current).toBe(false);
  });

  it('a file that can no longer be read once he confirms: nothing is touched, and he is asked to pick it again', async () => {
    const file = await votbakFile();
    bridge.pickImportFile.mockResolvedValue(file);
    ctx.confirmImport.mockImplementation(async () => {
      file.slice = () => /** @type {any} */ ({ arrayBuffer: async () => { throw Object.assign(new Error('gone'), { name: 'NotReadableError' }); } });
      return true;
    });
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(globalThis.applyV3).not.toHaveBeenCalled();
    expect(localStorage.getItem('vot-restore-inflight')).toBeNull();
    expect(lastToast()).toBe('Couldn’t read this file. It may have changed or moved. Pick it again.');
    expect(ctx.reloadPendingRef.current).toBe(false);
  });

  it('a v3 container applies through applyV3', async () => {
    bridge.pickImportFile.mockResolvedValue(await votbakFile());
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(globalThis.applyV3).toHaveBeenCalled();
    expect(lastToast()).toBe('Backup restored. Reloading…');
  });

  it('review 11-26: the index and stats of a journal skipped with it are named apart, not as invalid', async () => {
    globalThis.applyV3.mockResolvedValue({ importFailures: 0, writeFailures: 0, skippedStores: ['vot-journal', 'vot-journal-stats'], countMismatches: [] });
    bridge.pickImportFile.mockResolvedValue(await votbakFile());
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(lastToast()).toBe('Restored, but not all of it: your journal couldn’t be read, so what you had here stays. Reloading…');
  });

  it('data-4: a Replace from a backup a newer version made says what it left out', async () => {
    bridge.pickImportFile.mockResolvedValue(await votbakFile({ ...MANIFEST, stores: { ...MANIFEST.stores, 'vot-from-later': { a: 1 }, 'vot-also-later': [1] } }));
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(lastToast()).toBe('Restored, but not all of it: 2 parts made by a newer version of VOTReader were left out. Reloading…');
  });

  it('problems get reading time before the reload', async () => {
    globalThis.applyV3.mockResolvedValue({ importFailures: 2, writeFailures: 0, skippedStores: ['vot-links'], countMismatches: ['vot-notes'] });
    bridge.pickImportFile.mockResolvedValue(await votbakFile());
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(lastToast()).toBe("Restored, but not all of it: 2 errors; your links couldn’t be read, so what you had here stays; some of it couldn’t be restored. Reloading…");
    vi.advanceTimersByTime(4999);
    expect(reload).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('a restore with gaps says so first, in counts a reader knows (task-1720)', async () => {
    globalThis.applyV3.mockResolvedValue({ importFailures: 0, writeFailures: 0, skippedStores: [], countMismatches: ['media 1/2', 'vot-notes 3/5'] });
    bridge.pickImportFile.mockResolvedValue(await votbakFile());
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(lastToast()).toBe('Restored, but not all of it: 1 of 2 photos and voice notes couldn’t be restored; 2 of 5 notes couldn’t be restored. Reloading…');
    expect(lastToast()).not.toMatch(/complete/i);
  });

  it('a write that failed keeps the page up, the marker set and the writers live', async () => {
    globalThis.applyV3.mockResolvedValue({ importFailures: 0, writeFailures: 1, skippedStores: [], countMismatches: [] });
    bridge.pickImportFile.mockResolvedValue(await votbakFile());
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(lastToast()).toContain('The restore didn’t finish');
    expect(localStorage.getItem('vot-restore-inflight')).not.toBeNull();
    expect(ctx.reloadPendingRef.current).toBe(false);
    expect(globalThis.__freezePersistState).toHaveBeenLastCalledWith(false);
  });

  it('a store still loading refuses the import before any write', async () => {
    put('NoteStore', { getState: () => 'pending' });
    bridge.pickImportFile.mockResolvedValue(await votbakFile());
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(lastToast()).toContain('storage didn’t answer');
    expect(globalThis.applyV3).not.toHaveBeenCalled();
  });

  it('another tab importing: this tab restores the marker it displaced', async () => {
    localStorage.setItem('vot-restore-inflight', 'other-tab');
    globalThis.applyV3.mockRejectedValue(new Error('backup already in progress'));
    bridge.pickImportFile.mockResolvedValue(await votbakFile());
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(localStorage.getItem('vot-restore-inflight')).toBe('other-tab');
    expect(lastToast()).toContain('Another tab is busy with a backup');
  });

  it('files that are not backups are named as such', async () => {
    const flow = createBackupFlow(ctx);
    bridge.pickImportFile.mockResolvedValue(fileOf(['{"hello":1}'], 'x.json'));
    await flow.importPersonalData(); await settle();
    expect(lastToast()).toBe('This file isn’t a VOTReader backup. Pick another one.');
    bridge.pickImportFile.mockResolvedValue(fileOf(['{not json'], 'x.json'));
    await flow.importPersonalData(); await settle();
    expect(lastToast()).toBe('Couldn’t read this backup: the file is damaged or not complete. Try another copy.');
    bridge.pickImportFile.mockResolvedValue(await votbakFile({ hello: 1 }));
    await flow.importPersonalData(); await settle();
    expect(lastToast()).toBe('This file isn’t a VOTReader backup. Pick another one.');
    // A photo, or the notes saved as text, is no damaged backup; a .votbak that lost its beginning still is one.
    for (const [file, words] of /** @type {Array<[any, string]>} */ ([
      [fileOf(['# My notes\n\nThank You, Lord'], 'votreader-notes.md'), 'This file isn’t a VOTReader backup. Pick another one.'],
      [fileOf([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'photo.jpg'), 'This file isn’t a VOTReader backup. Pick another one.'],
      [fileOf(['CK1 and the rest'], 'votreader-backup-2026-12-26.votbak'), 'Couldn’t read this backup: the file is damaged or not complete. Try another copy.'],
      [fileOf([''], 'empty.txt'), 'Couldn’t read this backup: the file is damaged or not complete. Try another copy.'],
    ])) {
      bridge.pickImportFile.mockResolvedValue(file);
      await flow.importPersonalData(); await settle();
      expect(lastToast()).toBe(words);
      await flow.verifyBackupFile();
      expect(ctx.setVerifyReport.mock.calls.at(-1)[0].message).toBe(words);
    }
    const whole = await votbakFile();
    bridge.pickImportFile.mockResolvedValue(fileOf([whole.slice(0, 12)]));   // the magic, then nothing
    await flow.importPersonalData(); await settle();
    expect(lastToast()).toBe('Couldn’t read this backup: the file is damaged or not complete. Try another copy.');
    expect(globalThis.applyV3).not.toHaveBeenCalled();
    expect(globalThis.applyImportPayload).not.toHaveBeenCalled();
  });

  it('a legacy pick over 50 MB is refused unread', async () => {
    const big = { size: 51 * 1024 * 1024, slice: () => new Blob(['{']), text: vi.fn() };
    bridge.pickImportFile.mockResolvedValue(big);
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(big.text).not.toHaveBeenCalled();
    expect(lastToast()).toContain('That file is too large (over 50 MB)');
  });

  it('a cancelled picker does nothing', async () => {
    bridge.pickImportFile.mockResolvedValue(null);
    await createBackupFlow(ctx).importPersonalData();
    expect(ctx.confirmImport).not.toHaveBeenCalled();
    expect(toasts).toEqual([]);
  });
});

describe('Import (Android)', () => {
  beforeEach(() => { bridge.isAndroid = true; });

  it('a v3 stream applies, reports a cut file after the frames, and closes the stream', async () => {
    bridge.v3ImportBegin.mockReturnValue({ kind: 'v3', manifestJson: JSON.stringify(MANIFEST) });
    globalThis.v3AndroidImportEntries.mockImplementation(({ onDone }) => { onDone('truncated'); return (async function* () {})(); });
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(globalThis.applyV3).toHaveBeenCalled();
    expect(lastToast()).toContain('the file was cut short');
    expect(bridge.v3ImportClose).toHaveBeenCalled();
  });

  it('a legacy file routes to the v2 applier', async () => {
    bridge.v3ImportBegin.mockReturnValue({ kind: 'legacy', json: JSON.stringify(LEGACY) });
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(globalThis.applyImportPayload).toHaveBeenCalled();
  });

  it('every refusal closes the native stream', async () => {
    const flow = createBackupFlow(ctx);
    const cases = [
      [{ kind: 'error', reason: 'too_large' }, 'That file is too large (over 50 MB)'],
      [{ kind: 'error', reason: 'io' }, 'damaged or not complete'],
      [{ kind: 'other' }, 'isn’t a VOTReader backup'],
      [{ kind: 'v3', manifestJson: '{bad' }, 'damaged or not complete'],
      [{ kind: 'v3', manifestJson: '{"hello":1}' }, 'isn’t a VOTReader backup'],
    ];
    for (const [begin, msg] of cases) {
      bridge.v3ImportClose.mockClear();
      bridge.v3ImportBegin.mockReturnValue(begin);
      await flow.importPersonalData(); await settle();
      expect(lastToast()).toContain(msg);
      expect(bridge.v3ImportClose).toHaveBeenCalled();
    }
    bridge.v3ImportBegin.mockImplementation(() => { throw new Error('native'); });
    await flow.importPersonalData(); await settle();
    expect(lastToast()).toBe('Couldn’t read the file. Try again.');
    bridge.v3ImportOpen.mockImplementation(() => { window.__onV3ImportReady('denied'); });
    await flow.importPersonalData(); await settle();
    expect(lastToast()).toContain('Couldn’t open the file');
  });
});

describe('Verify a Backup', () => {
  it('a sound container reports what it holds, applying nothing', async () => {
    bridge.pickImportFile.mockResolvedValue(await votbakFile());
    await createBackupFlow(ctx).verifyBackupFile();
    const report = ctx.setVerifyReport.mock.calls.at(-1)[0];
    expect(report.level).toBe('ok');
    expect(globalThis.applyV3).not.toHaveBeenCalled();
  });

  it('a legacy file and a stranger are told apart', async () => {
    const flow = createBackupFlow(ctx);
    bridge.pickImportFile.mockResolvedValue(fileOf([JSON.stringify(LEGACY)]));
    await flow.verifyBackupFile();
    expect(ctx.setVerifyReport.mock.calls.at(-1)[0].level).toBe('ok');
    bridge.pickImportFile.mockResolvedValue(fileOf(['{"x":1}']));
    await flow.verifyBackupFile();
    expect(ctx.setVerifyReport.mock.calls.at(-1)[0]).toEqual({ message: 'This file isn’t a VOTReader backup. Pick another one.', level: 'warn' });
    bridge.pickImportFile.mockResolvedValue(fileOf(['{bad']));
    await flow.verifyBackupFile();
    expect(ctx.setVerifyReport.mock.calls.at(-1)[0].message).toContain('damaged or not complete');
    bridge.pickImportFile.mockResolvedValue({ size: 51 * 1024 * 1024, slice: () => new Blob(['{']) });
    await flow.verifyBackupFile();
    expect(ctx.setVerifyReport.mock.calls.at(-1)[0].message).toContain('over 50 MB');
  });

  it('Android: walks every frame to the trailing check, then closes', async () => {
    bridge.isAndroid = true;
    bridge.v3ImportBegin.mockReturnValue({ kind: 'v3', manifestJson: JSON.stringify(MANIFEST) });
    globalThis.v3AndroidImportEntries.mockImplementation(({ onDone }) => (async function* () { yield* []; onDone('ok'); })());
    await createBackupFlow(ctx).verifyBackupFile();
    expect(ctx.setVerifyReport.mock.calls.at(-1)[0].level).toBe('ok');
    expect(bridge.v3ImportClose).toHaveBeenCalled();
  });

  it('Android: a broken bridge session says so, and never calls the file corrupt', async () => {
    bridge.isAndroid = true;
    bridge.v3ImportBegin.mockReturnValue({ kind: 'v3', manifestJson: JSON.stringify(MANIFEST) });
    globalThis.v3AndroidImportEntries.mockImplementation(() => (async function* () { yield* []; throw new Error('no_session'); })());
    await createBackupFlow(ctx).verifyBackupFile();
    expect(ctx.setVerifyReport.mock.calls.at(-1)[0].message).toContain('couldn’t read the file to its end');
  });

  it('Android: legacy, refusals and a dismissed picker', async () => {
    bridge.isAndroid = true;
    const flow = createBackupFlow(ctx);
    bridge.v3ImportBegin.mockReturnValue({ kind: 'legacy', json: JSON.stringify(LEGACY) });
    await flow.verifyBackupFile();
    expect(ctx.setVerifyReport.mock.calls.at(-1)[0].level).toBe('ok');
    for (const [begin, msg] of [
      [{ kind: 'error', reason: 'too_large' }, 'over 50 MB'],
      [{ kind: 'error', reason: 'io' }, 'damaged or not complete'],
      [{ kind: 'legacy', json: '{bad' }, 'damaged or not complete'],
      [{ kind: 'other' }, 'isn’t a VOTReader backup'],
      [{ kind: 'v3', manifestJson: '{bad' }, 'damaged or not complete'],
    ]) {
      bridge.v3ImportBegin.mockReturnValue(begin);
      await flow.verifyBackupFile();
      expect(ctx.setVerifyReport.mock.calls.at(-1)[0].message).toContain(msg);
    }
    ctx.setVerifyReport.mockClear();
    bridge.v3ImportOpen.mockImplementation(() => { window.__onV3ImportReady('cancelled'); });
    await flow.verifyBackupFile();
    expect(ctx.setVerifyReport).not.toHaveBeenCalled();
  });
});

// rel17 (2026-11-17): a good backup was called corrupt. On Windows, Chrome writes the
// download's Zone.Identifier after the final rename; that moves the file's mtime, and the
// File the page picked before it then throws NotReadableError on every read. The bytes
// are fine. Each web read site says so, and nothing reaches stored data.
describe('a file that cannot be read is not called corrupt (NotReadableError)', () => {
  const UNREADABLE = 'Couldn’t read this file. It may have changed or moved. Pick it again.';
  const notReadable = () => new DOMException('The requested file could not be read, typically due to permission problems that have occurred after a reference to a file was acquired.', 'NotReadableError');
  /** A picked file whose reads succeed `okReads` times, then throw NotReadableError (Blink's stale snapshot). */
  function staleFile(real, okReads) {
    let reads = 0;
    const read = (p) => (reads++ < okReads ? p() : Promise.reject(notReadable()));
    const wrap = (blob) => ({
      size: blob.size,
      slice: (a, b) => wrap(blob.slice(a, b)),
      arrayBuffer: () => read(() => blob.arrayBuffer()),
      text: () => read(() => blob.text()),
    });
    return wrap(real);
  }
  const nothingStored = () => {
    expect(ctx.confirmImport).not.toHaveBeenCalled();
    expect(globalThis.applyV3).not.toHaveBeenCalled();
    expect(globalThis.applyImportPayload).not.toHaveBeenCalled();
    expect(globalThis.__freezePersistState).not.toHaveBeenCalled();
    expect(globalThis.setStoreWriteFence).not.toHaveBeenCalled();
    expect(localStorage.getItem('vot-restore-inflight')).toBeNull();
    expect(reload).not.toHaveBeenCalled();
  };

  it('Import: the first 8 bytes (the sniff), the container read, and a legacy text read', async () => {
    const v3 = await votbakFile();
    const legacy = fileOf([JSON.stringify(LEGACY)], 'old.json');
    for (const [what, file] of [
      ['sniff', staleFile(v3, 0)],                 // :930, the head slice
      ['container', staleFile(v3, 1)],             // :755, readContainer after a good sniff
      ['legacy text', staleFile(legacy, 1)],       // :930, file.text() after a good sniff
    ]) {
      toasts.length = 0;
      bridge.pickImportFile.mockResolvedValue(file);
      await createBackupFlow(ctx).importPersonalData();
      await settle();
      expect(lastToast(), what).toBe(UNREADABLE);
      expect(toasts.join(' '), what).not.toContain('corrupt');
      nothingStored();
    }
    vi.advanceTimersByTime(10000);
    expect(reload).not.toHaveBeenCalled();
  });

  it('Verify: the sniff, the container read, and a legacy text read', async () => {
    const v3 = await votbakFile();
    const legacy = fileOf([JSON.stringify(LEGACY)], 'old.json');
    const flow = createBackupFlow(ctx);
    for (const [what, file] of [
      ['sniff', staleFile(v3, 0)],                 // the outer catch
      ['container', staleFile(v3, 1)],             // verify container read
      ['legacy text', staleFile(legacy, 1)],       // verify legacy parse
    ]) {
      bridge.pickImportFile.mockResolvedValue(file);
      await flow.verifyBackupFile();
      await settle();
      const report = ctx.setVerifyReport.mock.calls.at(-1)[0];
      expect(report.message, what).toBe(UNREADABLE);
      nothingStored();
    }
  });

  it('a real parse failure is still called corrupt', async () => {
    bridge.pickImportFile.mockResolvedValue(fileOf(['{not json'], 'x.json'));
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(lastToast()).toBe('Couldn’t read this backup: the file is damaged or not complete. Try another copy.');
  });
});

// W10 (sweep 2026-10-13): a backup from a newer build was called "not a VOTReader
// backup", which tells a reader holding a good backup to throw it away; and a
// JSON file stamped v3 went to the v1/v2 applier, which read its media list as
// an id map and pruned every photo and memo on the device.
describe('Backups this build cannot read (W10)', () => {
  const NEWER_MSG = 'This backup was made by a newer version of VOTReader. Update the app, then try again.';
  const NEWER_JSON = JSON.stringify({ ...LEGACY, exportVersion: 4 });
  const NEWER_MANIFEST = { ...MANIFEST, exportVersion: 4 };
  const lastReport = () => ctx.setVerifyReport.mock.calls.at(-1)[0];

  it('web import: a newer JSON backup or container says to update the app', async () => {
    const flow = createBackupFlow(ctx);
    bridge.pickImportFile.mockResolvedValue(fileOf([NEWER_JSON], 'x.json'));
    await flow.importPersonalData(); await settle();
    expect(lastToast()).toBe(NEWER_MSG);
    bridge.pickImportFile.mockResolvedValue(await votbakFile(NEWER_MANIFEST));
    await flow.importPersonalData(); await settle();
    expect(lastToast()).toBe(NEWER_MSG);
    expect(ctx.confirmImport).not.toHaveBeenCalled();
    expect(globalThis.applyV3).not.toHaveBeenCalled();
    expect(globalThis.applyImportPayload).not.toHaveBeenCalled();
  });

  it('web import: a JSON file stamped v3 never reaches the v1/v2 applier', async () => {
    bridge.pickImportFile.mockResolvedValue(fileOf([JSON.stringify(MANIFEST)], 'x.json'));
    await createBackupFlow(ctx).importPersonalData(); await settle();
    expect(lastToast()).toBe('This file isn’t a VOTReader backup. Pick another one.');
    expect(ctx.confirmImport).not.toHaveBeenCalled();
    expect(globalThis.applyImportPayload).not.toHaveBeenCalled();
  });

  it('Android import: the same answers, and the stream is closed', async () => {
    bridge.isAndroid = true;
    const flow = createBackupFlow(ctx);
    for (const [begin, msg] of [
      [{ kind: 'legacy', json: NEWER_JSON }, NEWER_MSG],
      [{ kind: 'v3', manifestJson: JSON.stringify(NEWER_MANIFEST) }, NEWER_MSG],
      [{ kind: 'legacy', json: JSON.stringify(MANIFEST) }, 'This file isn’t a VOTReader backup. Pick another one.'],
    ]) {
      bridge.v3ImportClose.mockClear();
      bridge.v3ImportBegin.mockReturnValue(begin);
      await flow.importPersonalData(); await settle();
      expect(lastToast()).toBe(msg);
      expect(bridge.v3ImportClose).toHaveBeenCalled();
    }
    expect(globalThis.applyV3).not.toHaveBeenCalled();
    expect(globalThis.applyImportPayload).not.toHaveBeenCalled();
  });

  it('Verify a Backup gives the same answers on both platforms', async () => {
    const flow = createBackupFlow(ctx);
    bridge.pickImportFile.mockResolvedValue(fileOf([NEWER_JSON]));
    await flow.verifyBackupFile();
    expect(lastReport()).toEqual({ message: NEWER_MSG, level: 'warn' });
    bridge.pickImportFile.mockResolvedValue(await votbakFile(NEWER_MANIFEST));
    await flow.verifyBackupFile();
    expect(lastReport()).toEqual({ message: NEWER_MSG, level: 'warn' });
    bridge.pickImportFile.mockResolvedValue(fileOf([JSON.stringify(MANIFEST)]));
    await flow.verifyBackupFile();
    expect(lastReport().message).toBe('This file isn’t a VOTReader backup. Pick another one.');
    bridge.isAndroid = true;
    for (const [begin, msg] of [
      [{ kind: 'legacy', json: NEWER_JSON }, NEWER_MSG],
      [{ kind: 'v3', manifestJson: JSON.stringify(NEWER_MANIFEST) }, NEWER_MSG],
      [{ kind: 'legacy', json: JSON.stringify(MANIFEST) }, 'This file isn’t a VOTReader backup. Pick another one.'],
    ]) {
      bridge.v3ImportBegin.mockReturnValue(begin);
      await flow.verifyBackupFile();
      expect(lastReport().message).toBe(msg);
    }
  });
});

describe('Clear All Personal Data', () => {
  it('stops the player, deletes every database and vot- key, then reloads with the writers still frozen', async () => {
    const stop = vi.fn();
    put('AudioPlayer', { stop });
    localStorage.setItem('vot-state', '{}');
    localStorage.setItem('other', 'kept');
    await createBackupFlow(ctx).clearAllPersonalData();
    expect(stop).toHaveBeenCalled();
    expect(bridge.clearGardenCache).toHaveBeenCalled();
    expect(bridge.nativeClearRecordings).toHaveBeenCalled();   // the voice memos (cacheDir/recordings) go with the rest
    expect(globalThis.indexedDB.deleteDatabase.mock.calls.map((c) => c[0]))
      .toEqual(['votreader', 'vot-journal-media', 'vot-thumbs', 'vot-search-cache', 'vot-minisearch-cache', 'vot-merge-undo', 'votreader-mail']);
    expect(localStorage.getItem('vot-state')).toBeNull();
    expect(localStorage.getItem('other')).toBe('kept');
    // W9: the next boot meets the fresh database this wipe made; only Clear All's own token holds there.
    expect(localStorage.getItem('vot-health-skip')).toBe('clear-all');
    expect(globalThis.setStoreWriteFence).toHaveBeenCalledWith(true);
    expect(globalThis.setStoreWriteFence).not.toHaveBeenCalledWith(false);
    expect(lastToast()).toBe('All your data is deleted. Reloading…');
    vi.advanceTimersByTime(600);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  /* held4 (Corbin 11-28, the hub's ruling): "all" means all. The confirm's switch, on by default, takes the downloaded
     recordings and kept songs too; off, they stay. Taken only once the databases went, like the voice memos. */
  it('with the switch on, downloaded audio and kept songs go too; off (or not offered), they stay', async () => {
    clearDownloadedAudio.mockClear();
    await createBackupFlow(ctx).clearAllPersonalData({ removeAudio: clearDownloadedAudio });
    expect(clearDownloadedAudio).toHaveBeenCalledTimes(1);
    expect(lastToast()).toBe('All your data is deleted. Reloading…');
    clearDownloadedAudio.mockClear();
    await createBackupFlow(ctx).clearAllPersonalData({});
    await createBackupFlow(ctx).clearAllPersonalData();
    expect(clearDownloadedAudio).not.toHaveBeenCalled();
  });

  it('a failed wipe leaves the downloaded audio where it was', async () => {
    clearDownloadedAudio.mockClear();
    globalThis.indexedDB.deleteDatabase.mockImplementation((name) => {
      const req = {};
      queueMicrotask(() => (name === 'votreader' ? req.onerror() : req.onsuccess()));
      return req;
    });
    await createBackupFlow(ctx).clearAllPersonalData({ removeAudio: clearDownloadedAudio });
    expect(lastToast()).toBe('Not everything was deleted. Try again.');
    expect(clearDownloadedAudio).not.toHaveBeenCalled();
  });

  it('deletes the snapshots and the weekly copies in Downloads, and a weekly copy turned off stays off (vs3)', async () => {
    const clearSnapshots = vi.fn(async () => true);
    const clearWeeklyCopies = vi.fn(() => true);
    put('DataSafety', { clearSnapshots, clearWeeklyCopies });
    localStorage.setItem('vot-weekly-copy-off', '1');
    await createBackupFlow(ctx).clearAllPersonalData();
    expect(clearSnapshots).toHaveBeenCalledTimes(1);
    expect(clearWeeklyCopies).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('vot-weekly-copy-off')).toBe('1');
    expect(lastToast()).toBe('All your data is deleted. Reloading…');
  });

  it('a browser opted out of the website analytics stays opted out (data-rest-n3)', async () => {
    localStorage.setItem('vot-no-stats', '1');
    localStorage.setItem('vot-state', '{}');
    await createBackupFlow(ctx).clearAllPersonalData();
    expect(localStorage.getItem('vot-state')).toBeNull();
    expect(localStorage.getItem('vot-no-stats')).toBe('1');
  });

  it('a weekly copy that will not delete never blocks the wipe', async () => {
    put('DataSafety', { clearSnapshots: async () => true, clearWeeklyCopies: () => { throw new Error('binder'); } });
    await createBackupFlow(ctx).clearAllPersonalData();
    expect(lastToast()).toBe('All your data is deleted. Reloading…');
  });

  it('a user-data database that will not delete fails visibly and lifts the fence', async () => {
    globalThis.indexedDB.deleteDatabase.mockImplementation((name) => {
      const req = {};
      queueMicrotask(() => (name === 'votreader' ? req.onerror() : req.onsuccess()));
      return req;
    });
    await createBackupFlow(ctx).clearAllPersonalData();
    expect(lastToast()).toBe('Not everything was deleted. Try again.');
    expect(globalThis.setStoreWriteFence).toHaveBeenLastCalledWith(false);
    expect(ctx.reloadPendingRef.current).toBe(false);
  });

  it('a cache that will not delete is logged, and the wipe still finishes', async () => {
    const warn = vi.fn();
    put('DiagnosticLog', { warn });
    globalThis.indexedDB.deleteDatabase.mockImplementation((name) => {
      const req = {};
      queueMicrotask(() => (name === 'vot-thumbs' ? req.onerror() : req.onsuccess()));
      return req;
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await createBackupFlow(ctx).clearAllPersonalData();
    expect(warn).toHaveBeenCalledWith('settings', 'Clear All: failed to delete vot-thumbs');
    expect(lastToast()).toBe('All your data is deleted. Reloading…');
  });
});

/* sweep v033: 'blocked', or no answer within 3 s, does not cancel an IndexedDB delete. The
   request stays queued and deletes the database once the other connection closes, or once a
   slow delete of a large library on a budget phone finishes. Treating it as failed lifted the
   fence while the database was still going, and left the reader's vot-* keys behind it. */
describe('sweep v033: a user-data delete that is blocked or slow is still running, not failed', () => {
  /** deleteDatabase whose request for each name in `plan` is driven by plan[name](req); the rest succeed at once. */
  const planDeletes = (plan) => globalThis.indexedDB.deleteDatabase.mockImplementation((name) => {
    const req = {};
    queueMicrotask(() => (plan[name] ? plan[name](req) : req.onsuccess && req.onsuccess()));
    return req;
  });

  it('a slow delete (past 3 s on a budget phone) is waited for, and the wipe finishes', async () => {
    localStorage.setItem('vot-state', '{}');
    planDeletes({ 'vot-journal-media': (req) => setTimeout(() => req.onsuccess(), 5000) });
    const done = createBackupFlow(ctx).clearAllPersonalData();
    await vi.advanceTimersByTimeAsync(5000);
    await done;
    expect(lastToast()).toBe('All your data is deleted. Reloading…');
    expect(localStorage.getItem('vot-state')).toBeNull();
    expect(globalThis.setStoreWriteFence).not.toHaveBeenCalledWith(false);
  });

  it('a blocked delete goes through once the other tab lets go, and the reader is told what it waits on', async () => {
    planDeletes({ votreader: (req) => { req.onblocked(); setTimeout(() => req.onsuccess(), 2000); } });
    const done = createBackupFlow(ctx).clearAllPersonalData();
    await vi.advanceTimersByTimeAsync(0);
    expect(lastToast()).toMatch(/other tab/i);
    await vi.advanceTimersByTimeAsync(2000);
    await done;
    expect(lastToast()).toBe('All your data is deleted. Reloading…');
    expect(globalThis.setStoreWriteFence).not.toHaveBeenCalledWith(false);
  });

  it('a library delete still running at the deadline keeps every writer frozen and reloads; it never says "unchanged"', async () => {
    const said = [];
    put('announceLibraryChange', (kind) => said.push(kind));
    localStorage.setItem('vot-state', '{}');
    planDeletes({ votreader: (req) => req.onblocked() });   // the other connection never lets go
    const done = createBackupFlow(ctx).clearAllPersonalData();
    await vi.advanceTimersByTimeAsync(30000);
    await done;
    expect(lastToast()).toBe('Not everything was deleted. The app reloads now; then try again.');
    expect(globalThis.setStoreWriteFence).not.toHaveBeenCalledWith(false);
    expect(globalThis.__freezePersistState).not.toHaveBeenCalledWith(false);
    expect(ctx.reloadPendingRef.current).toBe(true);
    expect(said).toEqual(['changing', 'changed']);
    // Not a finished wipe: the next boot judges what it finds, so no Clear All token, keys kept.
    expect(localStorage.getItem('vot-health-skip')).toBeNull();
    expect(localStorage.getItem('vot-state')).toBe('{}');
    vi.advanceTimersByTime(2500);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('the same when only the journal media delete is still running', async () => {
    const said = [];
    put('announceLibraryChange', (kind) => said.push(kind));
    planDeletes({ 'vot-journal-media': () => {} });          // a very large media database, still going
    const done = createBackupFlow(ctx).clearAllPersonalData();
    await vi.advanceTimersByTimeAsync(30000);
    await done;
    expect(globalThis.setStoreWriteFence).not.toHaveBeenCalledWith(false);
    expect(ctx.reloadPendingRef.current).toBe(true);
    expect(said).toEqual(['changing', 'changed']);
  });

  it('a cache that is blocked never holds the wipe up', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    planDeletes({ 'vot-thumbs': (req) => req.onblocked() });
    await createBackupFlow(ctx).clearAllPersonalData();
    expect(lastToast()).toBe('All your data is deleted. Reloading…');
  });
});

/* sweep v034: Clear All deleted the automatic snapshots and the weekly copies in Downloads
   BEFORE the database deletes, which can still fail, and both calls marked DataSafety cleared
   for the rest of the session. So a failed Clear All left the library on the device with every
   safety copy of it gone, and no new one taken until a reload. */
describe('sweep v034: the safety copies go only once the library has', () => {
  let order;
  let ds;
  beforeEach(() => {
    order = [];
    ds = {
      beginClear: vi.fn(() => { order.push('beginClear'); }),
      abortClear: vi.fn(() => { order.push('abortClear'); }),
      clearSnapshots: vi.fn(async () => { order.push('clearSnapshots'); return true; }),
      clearWeeklyCopies: vi.fn(() => { order.push('clearWeeklyCopies'); return true; }),
    };
    put('DataSafety', ds);
    bridge.nativeClearRecordings.mockImplementation(() => { order.push('clearRecordings'); });
  });
  /** deleteDatabase answering answer(name) ('onsuccess' | 'onerror', or null for no answer at all). */
  const deletes = (answer) => globalThis.indexedDB.deleteDatabase.mockImplementation((name) => {
    order.push('delete ' + name);
    const req = {};
    queueMicrotask(() => { const a = answer(name); if (a) req[a](); });
    return req;
  });

  it('Clear All is marked before the first delete; the copies go after both user-data databases did', async () => {
    deletes(() => 'onsuccess');
    await createBackupFlow(ctx).clearAllPersonalData();
    expect(order).toEqual(['beginClear',
      'delete votreader', 'delete vot-journal-media', 'delete vot-thumbs', 'delete vot-search-cache', 'delete vot-minisearch-cache', 'delete vot-merge-undo', 'delete votreader-mail',
      'clearRecordings', 'clearSnapshots', 'clearWeeklyCopies']);
    expect(lastToast()).toBe('All your data is deleted. Reloading…');
  });

  /* 12-27: the journal's photos stand in the same kept place as the copies, and are the reader's own. */
  it('a kept place that would not go is said; what is deleted stays deleted', async () => {
    deletes(() => 'onsuccess');
    ds.clearSnapshots.mockResolvedValue(false);
    localStorage.setItem('vot-media-kept', '1');
    await createBackupFlow(ctx).clearAllPersonalData();
    expect(localStorage.getItem('vot-media-kept')).toBe('1');                 // what is left there is still seen, and swept (kept-step.js)
    expect(lastToast()).toBe('Not everything was deleted. The app reloads now; then try again.');
    expect(localStorage.getItem('vot-health-skip')).toBe('clear-all');        // the next start puts nothing back
    expect(ctx.reloadPendingRef.current).toBe(true);
  });

  it('a library that will not delete keeps its snapshots and weekly copies, and DataSafety saves again', async () => {
    deletes((name) => (name === 'votreader' ? 'onerror' : 'onsuccess'));
    await createBackupFlow(ctx).clearAllPersonalData();
    expect(lastToast()).toBe('Not everything was deleted. Try again.');
    expect(ds.clearSnapshots).not.toHaveBeenCalled();
    expect(ds.clearWeeklyCopies).not.toHaveBeenCalled();
    expect(ds.abortClear).toHaveBeenCalledTimes(1);
  });

  it('the voice memos go only once the library did: a library that will not delete keeps them', async () => {
    deletes((name) => (name === 'votreader' ? 'onerror' : 'onsuccess'));
    await createBackupFlow(ctx).clearAllPersonalData();
    expect(lastToast()).toBe('Not everything was deleted. Try again.');
    expect(bridge.nativeClearRecordings).not.toHaveBeenCalled();
  });

  it('media that will not delete keeps the copies too; the library went, so DataSafety stays marked', async () => {
    deletes((name) => (name === 'vot-journal-media' ? 'onerror' : 'onsuccess'));
    await createBackupFlow(ctx).clearAllPersonalData();
    expect(lastToast()).toBe('Not everything was deleted. The app reloads now; then try again.');
    // ds5 s33.1: the library database is gone, so the writers stay frozen until the reload:
    // lifting the fence let the next save recreate a partial 'votreader' from memory.
    expect(globalThis.setStoreWriteFence).not.toHaveBeenCalledWith(false);
    expect(ctx.reloadPendingRef.current).toBe(true);
    expect(ds.clearSnapshots).not.toHaveBeenCalled();
    expect(ds.clearWeeklyCopies).not.toHaveBeenCalled();
    expect(ds.abortClear).not.toHaveBeenCalled();
  });

  it('a delete still running at the deadline keeps the copies, and DataSafety marked until the reload', async () => {
    deletes((name) => (name === 'votreader' ? null : 'onsuccess'));
    const done = createBackupFlow(ctx).clearAllPersonalData();
    await vi.advanceTimersByTimeAsync(30000);
    await done;
    expect(ctx.reloadPendingRef.current).toBe(true);
    expect(ds.clearSnapshots).not.toHaveBeenCalled();
    expect(ds.clearWeeklyCopies).not.toHaveBeenCalled();
    expect(ds.abortClear).not.toHaveBeenCalled();
  });
});

/* W8 (sweep 2026-10-13): another open tab kept saving its old copy over a Clear All or an Import
   (an import writes into the same database, so the other tabs get no versionchange). This tab
   now tells them on a channel (utils/other-tabs.js): 'changing' before its first write, then
   'changed' - or 'unchanged' when it stopped before writing anything, so they save again. */
describe('W8: the other open tabs hear about Clear All and Import', () => {
  /** @type {string[]} */
  let said;
  beforeEach(() => { said = []; put('announceLibraryChange', (kind) => said.push(kind)); });

  it('Clear All: "changing" before the first delete, "changed" with the reload', async () => {
    globalThis.indexedDB.deleteDatabase.mockImplementation((name) => {
      said.push('delete ' + name);
      const req = {};
      queueMicrotask(() => req.onsuccess && req.onsuccess());
      return req;
    });
    await createBackupFlow(ctx).clearAllPersonalData();
    expect(said[0]).toBe('changing');
    expect(said).toContain('delete votreader');
    expect(said.at(-1)).toBe('changed');
  });

  it('a Clear All whose library delete did not go through: "unchanged" (the other tabs save again)', async () => {
    globalThis.indexedDB.deleteDatabase.mockImplementation((name) => {
      const req = {};
      queueMicrotask(() => (name === 'votreader' ? req.onerror() : req.onsuccess()));
      return req;
    });
    await createBackupFlow(ctx).clearAllPersonalData();
    expect(said).toEqual(['changing', 'unchanged']);
  });

  it('a Clear All whose library went but whose media did not: "changed"', async () => {
    globalThis.indexedDB.deleteDatabase.mockImplementation((name) => {
      const req = {};
      queueMicrotask(() => (name === 'vot-journal-media' ? req.onerror() : req.onsuccess()));
      return req;
    });
    await createBackupFlow(ctx).clearAllPersonalData();
    expect(lastToast()).toBe('Not everything was deleted. The app reloads now; then try again.');
    expect(said).toEqual(['changing', 'changed']);
  });

  it('Import: "changing" before the apply, "changed" with the reload', async () => {
    globalThis.applyV3.mockImplementation(async () => { said.push('apply'); return { importFailures: 0, writeFailures: 0, skippedStores: [], countMismatches: [] }; });
    bridge.pickImportFile.mockResolvedValue(await votbakFile());
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(said).toEqual(['changing', 'apply', 'changed']);
  });

  it('an import with a failed write keeps this page up, but part of it landed: "changed"', async () => {
    globalThis.applyV3.mockResolvedValue({ importFailures: 0, writeFailures: 1, skippedStores: [], countMismatches: [] });
    bridge.pickImportFile.mockResolvedValue(await votbakFile());
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(ctx.reloadPendingRef.current).toBe(false);
    expect(said).toEqual(['changing', 'changed']);
  });

  it('an import refused before its first write (a store still loading): "unchanged"', async () => {
    put('NoteStore', { getState: () => 'pending' });
    bridge.pickImportFile.mockResolvedValue(await votbakFile());
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(globalThis.applyV3).not.toHaveBeenCalled();
    expect(said).toEqual(['changing', 'unchanged']);
  });

  it('an import that met another tab\'s backup (nothing ran here): "unchanged"', async () => {
    globalThis.applyV3.mockRejectedValue(new Error('backup already in progress'));
    bridge.pickImportFile.mockResolvedValue(await votbakFile());
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(said).toEqual(['changing', 'unchanged']);
  });

  it('declining the sheet says nothing at all', async () => {
    ctx.confirmImport.mockResolvedValue(false);
    bridge.pickImportFile.mockResolvedValue(await votbakFile());
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(said).toEqual([]);
  });
});

/* W8 self-review: a tab held by another tab's change writes nothing (its saves are fenced), so an
   import there would report "Import complete" and reload with nothing imported. Refused instead. */
describe('W8: an import in a tab whose library another tab changed', () => {
  it('is refused before any write, with a reload hint, and says "unchanged"', async () => {
    const said = [];
    put('announceLibraryChange', (kind) => said.push(kind));
    put('heldByOtherTab', () => true);
    bridge.pickImportFile.mockResolvedValue(await votbakFile());
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(globalThis.applyV3).not.toHaveBeenCalled();
    expect(lastToast()).toMatch(/another tab/i);
    expect(lastToast()).toMatch(/reload/i);
    expect(localStorage.getItem('vot-restore-inflight')).toBeNull();
    expect(said).toEqual(['changing', 'unchanged']);
  });
});

describe('W8 refuter round 3: the end of an operation names the operation its start returned', () => {
  it('Import: the start\'s id comes back with "changed"', async () => {
    const calls = [];
    put('announceLibraryChange', (kind, op) => { calls.push([kind, op]); return kind === 'changing' ? 'op-7' : undefined; });
    bridge.pickImportFile.mockResolvedValue(await votbakFile());
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(calls).toEqual([['changing', undefined], ['changed', 'op-7']]);
  });
});

describe('data-2: before an import writes, the library is kept; the sheet shows this phone', () => {
  it('REPRO: savePreImport runs after the confirm and before the first write', async () => {
    const order = [];
    put('DataSafety', { savePreImport: vi.fn(async () => { order.push('pre'); return true; }) });
    globalThis.applyImportPayload.mockImplementation(async () => { order.push('apply'); return { importFailures: 0, writeFailures: 0, skippedStores: [], countMismatches: [] }; });
    bridge.pickImportFile.mockResolvedValue(fileOf([JSON.stringify(LEGACY)], 'old.json'));
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(order).toEqual(['pre', 'apply']);
  });

  it('a pre-import copy that fails does not stop the import', async () => {
    put('DataSafety', { savePreImport: vi.fn(async () => { throw new Error('quota'); }) });
    bridge.pickImportFile.mockResolvedValue(fileOf([JSON.stringify(LEGACY)], 'old.json'));
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(globalThis.applyImportPayload).toHaveBeenCalled();
  });

  it('declining the sheet keeps no copy', async () => {
    const savePreImport = vi.fn(async () => true);
    put('DataSafety', { savePreImport });
    ctx.confirmImport.mockResolvedValue(false);
    bridge.pickImportFile.mockResolvedValue(fileOf([JSON.stringify(LEGACY)], 'old.json'));
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(savePreImport).not.toHaveBeenCalled();
  });

  it('the confirm details carry this phone counted like the file, photos and recordings included', async () => {
    const disk = { 'vot-notes': { a: {}, b: {}, c: {} }, 'vot-bookmarks': [{ id: 'b1', hlKey: 'letter:x' }] };
    put('IDBAdapter', { get: async (name) => disk[name] });
    put('JournalMediaStore', { allIds: async () => ['m1', 'm2'] });
    bridge.pickImportFile.mockResolvedValue(fileOf([JSON.stringify(LEGACY)], 'old.json'));
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    const details = ctx.confirmImport.mock.calls[0][1];
    expect(details.here).toMatchObject({ notes: 3, bookmarks: 1, mediaCount: 2 });
    expect(details.summary).toMatchObject({ highlights: 2, mediaCount: 0 });
  });

  it('data-7: this phone\'s links, plans, notebooks and read marks are counted beside the file too', async () => {
    const disk = {
      'vot-links': [{ id: 'l1' }, { id: 'l2' }],
      'vot-reading-plans': [{ id: 'p1' }],
      'vot-journal-notebooks': { list: [{ id: 'j1' }] },
      'vot-state': { readItems: { 'v1:genesis:1': 1, 'v1:john:3': 1, 'v1:psalms:23': 1 }, settings: {} },
    };
    put('IDBAdapter', { get: async (name) => disk[name] });
    put('JournalMediaStore', { allIds: async () => [] });
    bridge.pickImportFile.mockResolvedValue(fileOf([JSON.stringify(LEGACY)], 'old.json'));
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    const details = ctx.confirmImport.mock.calls[0][1];
    expect(details.here).toMatchObject({ links: 2, plans: 1, notebooks: 0, journalNotebooks: 1, readMarks: 3 });
  });

  it('data-7: the confirm text (the sheet\'s fallback) names the kinds the counts sheet names', async () => {
    const file = {
      app: 'VOTReader', exportVersion: 2, exportDate: '2026-07-01T12:00:00.000Z', data: {},
      stores: {
        'vot-notes': { g1: {}, g2: {} },
        'vot-annotations': { k1: ['a1', 'a2', 'a3'].map((id) => ({ id, kind: 'highlight' })) },
        'vot-links': [{ id: 'l1' }],
        'vot-reading-plans': [{ id: 'p1' }, { id: 'p2' }],
        'vot-state': { readItems: { 'v1:genesis:1': 1, 'v1:john:3': 1 } },
      },
      media: { m1: { size: 1 } },
    };
    bridge.pickImportFile.mockResolvedValue(fileOf([JSON.stringify(file)], 'old.json'));
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(ctx.confirmImport.mock.calls[0][0]).toContain(
      ' It holds 2 notes, 3 highlights, 1 link, 2 reading plans, 2 places marked read, 1 photo or voice note.');
    expect(ctx.confirmImport.mock.calls[0][0]).not.toContain('annotated keys');
  });

  it('when the summary cannot be built, the confirm text falls back to its own count rather than naming nothing', async () => {
    globalThis.summarizeBackupManifest = () => { throw new Error('summary broke'); };
    try {
      bridge.pickImportFile.mockResolvedValue(fileOf([JSON.stringify(LEGACY)], 'old.json'));
      await createBackupFlow(ctx).importPersonalData();
      await settle();
      expect(ctx.confirmImport.mock.calls[0][0]).toContain(' It holds 2 marked passages.');
      expect(ctx.confirmImport.mock.calls[0][1]).toBeNull();   // no counts sheet: the text is what the reader sees
    } finally { globalThis.summarizeBackupManifest = summarizeBackupManifest; }
  });
});
