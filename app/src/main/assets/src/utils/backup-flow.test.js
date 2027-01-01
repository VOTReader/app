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
import { createBackupFlow, canSendBackup, LAST_EXPORT_KEY } from './backup-flow.js';
import { IDBFactory, IDBKeyRange as FakeKeyRange } from 'fake-indexeddb';
import { readMergeUndo, MERGE_RESULT_KEY } from './merge-undo.js';
// held4: Clear all's downloaded-audio switch passes the remover in
const clearDownloadedAudio = vi.fn(async () => {});
import { writeContainer, readContainer, isContainerMagic } from './backup-container.js';
import { validateImportEnvelope, isNewerBackup } from './import-validators.js';
import { summarizeBackupManifest, formatVerifyReport, describeBackupKinds } from './backup-verify.js';
import { formatImportSpaceWarning } from './backup.js';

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

/** An import with the real clock (the file is read and Undo's copy kept in real time), the moment before the reload over at once. */
async function importNow() {
  vi.useRealTimers();
  const real = window.setTimeout, soon = vi.spyOn(window, 'setTimeout').mockImplementation((fn, ms, ...a) => real(fn, ms < 500 ? ms : 0, ...a));
  try { await createBackupFlow(ctx).importPersonalData(); } finally { soon.mockRestore(); }
}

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
  const run = importNow;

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
    expect(lastToast()).toMatch(/added/i);
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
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
    expect(lastToast()).toMatch(/nothing/i);
    expect(localStorage.getItem('vot-restore-inflight')).toBeNull();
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
  const run = importNow;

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
    expect(lastToast()).toMatch(/^backup restored/i);
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  });

  it('with no copy for Undo nothing is replaced', async () => {
    put('indexedDB', { deleteDatabase: vi.fn(), open: () => { throw new Error('quota'); } });
    await run();
    expect(globalThis.applyImportPayload).not.toHaveBeenCalled();
    expect(lastToast()).toMatch(/nothing.*room/i);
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

  it('another tab holding the backup lock gets its own message', async () => {
    put('withBackupLock', () => Promise.reject(new Error('backup already in progress')));
    const flow = createBackupFlow(ctx);
    await flow._runLockedBackupOperation(async () => {});
    expect(lastToast()).toMatch(/another tab/i);
  });
});

describe('Export (web)', () => {
  it('flushes the pending state, streams the container and says it saved', async () => {
    const written = [];
    bridge.openExportSink.mockResolvedValue({ write: async (c) => { written.push(c); }, close: vi.fn(() => Promise.resolve()) });
    await createBackupFlow(ctx).exportPersonalData();
    expect(globalThis.__flushPersistState).toHaveBeenCalled();
    expect(globalThis.buildV3Manifest.mock.calls[0][0].storesMap['vot-state'].method).toBe('set');
    expect(bridge.openExportSink.mock.calls[0][0]).toMatch(/^votreader-backup-\d{4}-\d\d-\d\d\.votbak$/);
    expect(written.length).toBeGreaterThan(0);
    expect(lastToast()).toMatch(/saved/i);
  });

  it('a store read that threw aborts, naming it', async () => {
    globalThis.buildV3Manifest.mockResolvedValue({ ok: false, problems: ['vot-notes'] });
    await createBackupFlow(ctx).exportPersonalData();
    expect(bridge.openExportSink).not.toHaveBeenCalled();
    expect(lastToast()).toContain('couldn’t read your notes');
  });

  it('a cancelled save picker stays quiet', async () => {
    bridge.openExportSink.mockResolvedValue(null);
    await createBackupFlow(ctx).exportPersonalData();
    expect(toasts).toHaveLength(1);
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
    expect(toasts.some((t) => /choose/i.test(t))).toBe(true);
    expect(escape).toHaveBeenCalledTimes(1);
  });

  it('a failed write discards the partial file', async () => {
    const abort = vi.fn(() => Promise.resolve());
    bridge.openExportSink.mockResolvedValue({ write: () => Promise.reject(new Error('disk full')), close: vi.fn(), abort });
    await createBackupFlow(ctx).exportPersonalData();
    expect(abort).toHaveBeenCalled();
    expect(lastToast()).toMatch(/couldn.t save/i);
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
    expect(lastToast()).toMatch(/backup went/i);
    expect(Number(localStorage.getItem(LAST_EXPORT_KEY))).toBeGreaterThan(0);
  });

  it('a backup that took longer than the tap lasts asks for another tap, and sends the same file', async () => {
    share.mockRejectedValueOnce(refusal('NotAllowedError'));
    put('showToast', (o) => {
      toasts.push(o.text || o.html);
      if (o.html) { const el = document.createElement('div'); el.id = o.id; el.innerHTML = o.html; document.body.appendChild(el); }
    });
    await createBackupFlow(ctx).sendPersonalData();
    expect(lastToast()).toMatch(/ready/i);
    document.querySelector('.vot-escape-btn').click();
    await settle();
    expect(share).toHaveBeenCalledTimes(2);
    expect(share.mock.calls[1][0].files[0]).toBe(share.mock.calls[0][0].files[0]);
    expect(lastToast()).toMatch(/backup went/i);
  });
});

describe('Export (Android)', () => {
  beforeEach(() => { bridge.isAndroid = true; });

  it('streams through the native bridge', async () => {
    await createBackupFlow(ctx).exportPersonalData();
    expect(bridge.v3ExportOpen).toHaveBeenCalled();
    expect(globalThis.runV3AndroidExport).toHaveBeenCalledWith(expect.objectContaining({ manifestJson: JSON.stringify(MANIFEST) }));
    expect(lastToast()).toMatch(/saved/i);
  });

  it('a dismissed picker writes nothing', async () => {
    bridge.v3ExportOpen.mockImplementation(() => { window.__onV3ExportReady('cancelled'); });
    await createBackupFlow(ctx).exportPersonalData();
    expect(globalThis.runV3AndroidExport).not.toHaveBeenCalled();
  });

  it('a picker error fails loud', async () => {
    bridge.v3ExportOpen.mockImplementation(() => { window.__onV3ExportReady('error'); });
    await createBackupFlow(ctx).exportPersonalData();
    expect(lastToast()).toMatch(/couldn.t save/i);
  });
});

describe('Import (web)', () => {
  it('a legacy backup asks first, then applies, clears the restore marker and reloads', async () => {
    bridge.pickImportFile.mockResolvedValue(fileOf([JSON.stringify(LEGACY)], 'old.json'));
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(ctx.confirmImport).toHaveBeenCalledTimes(1);
    expect(ctx.confirmImport.mock.calls[0][0]).toMatch(/restore/i);
    expect(ctx.confirmImport.mock.calls[0][0]).toContain(' It holds 2 highlights.');   // was '2 marked passages'
    expect(globalThis.applyImportPayload).toHaveBeenCalled();
    expect(globalThis.__freezePersistState).toHaveBeenCalledWith(true);
    expect(localStorage.getItem('vot-restore-inflight')).toBeNull();
    expect(lastToast()).toMatch(/^backup restored/i);
    expect(ctx.reloadPendingRef.current).toBe(true);
    vi.advanceTimersByTime(600);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('a file far too large to be a backup is not read, and he is told', async () => {
    const file = fileOf(['{"app":"something else"}'], 'film.json');
    Object.defineProperty(file, 'size', { value: 60 * 1024 * 1024 });
    bridge.pickImportFile.mockResolvedValue(file);
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(lastToast()).toMatch(/too large/i);
    expect(globalThis.applyImportPayload).not.toHaveBeenCalled();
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

  // Chrome that has cleared the site under the open page answers no estimate() until it is started again: the restore of a backup with a photo waited for it for good (12-31).
  it('a backup with a photo is asked about though the browser never says how much room there is', async () => {
    put('formatImportSpaceWarning', formatImportSpaceWarning);
    Object.defineProperty(navigator, 'storage', { configurable: true, value: { estimate: () => new Promise(() => {}) } });
    ctx.confirmImport.mockResolvedValue(false);
    bridge.pickImportFile.mockResolvedValue(await votbakFile({ ...MANIFEST, media: [{ id: 'm1', type: 'image', mime: 'image/jpeg', size: 10 }] }));
    const done = createBackupFlow(ctx).importPersonalData();
    for (let i = 0; i < 60 && !ctx.confirmImport.mock.calls.length; i++) { await new Promise((r) => { globalThis.setImmediate(r); }); vi.advanceTimersByTime(100); }
    delete navigator.storage;
    expect(ctx.confirmImport).toHaveBeenCalledTimes(1);
    await done;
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
    expect(lastToast()).toMatch(/couldn.t read.*again/i);
    expect(ctx.reloadPendingRef.current).toBe(false);
  });

  it('a v3 container applies through applyV3', async () => {
    bridge.pickImportFile.mockResolvedValue(await votbakFile());
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(globalThis.applyV3).toHaveBeenCalled();
    expect(lastToast()).toMatch(/^backup restored/i);
  });

  it('data-4: a Replace from a backup a newer version made says what it left out', async () => {
    bridge.pickImportFile.mockResolvedValue(await votbakFile({ ...MANIFEST, stores: { ...MANIFEST.stores, 'vot-from-later': { a: 1 }, 'vot-also-later': [1] } }));
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(lastToast()).toMatch(/\b2\b.*newer/i);
  });

  it('a write that failed keeps the page up, the marker set and the writers live', async () => {
    globalThis.applyV3.mockResolvedValue({ importFailures: 0, writeFailures: 1, skippedStores: [], countMismatches: [] });
    bridge.pickImportFile.mockResolvedValue(await votbakFile());
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(lastToast()).toMatch(/didn.t finish/i);
    expect(localStorage.getItem('vot-restore-inflight')).not.toBeNull();
    expect(ctx.reloadPendingRef.current).toBe(false);
    expect(globalThis.__freezePersistState).toHaveBeenLastCalledWith(false);
  });

  it('a store still loading refuses the import before any write', async () => {
    put('NoteStore', { getState: () => 'pending' });
    bridge.pickImportFile.mockResolvedValue(await votbakFile());
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(lastToast()).toMatch(/didn’t answer/i);
    expect(globalThis.applyV3).not.toHaveBeenCalled();
  });

  it('files that are not backups are named as such', async () => {
    const flow = createBackupFlow(ctx);
    bridge.pickImportFile.mockResolvedValue(fileOf(['{"hello":1}'], 'x.json'));
    await flow.importPersonalData(); await settle();
    expect(lastToast()).toMatch(/isn.t a .*backup/i);
    bridge.pickImportFile.mockResolvedValue(fileOf(['{not json'], 'x.json'));
    await flow.importPersonalData(); await settle();
    expect(lastToast()).toMatch(/couldn.t read.*damaged/i);
    bridge.pickImportFile.mockResolvedValue(await votbakFile({ hello: 1 }));
    await flow.importPersonalData(); await settle();
    expect(lastToast()).toMatch(/isn.t a .*backup/i);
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
    expect(lastToast()).toMatch(/couldn.t read.*damaged/i);
    expect(globalThis.applyV3).not.toHaveBeenCalled();
    expect(globalThis.applyImportPayload).not.toHaveBeenCalled();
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
    expect(lastToast()).toMatch(/cut short/i);
    expect(bridge.v3ImportClose).toHaveBeenCalled();
  });

  it('a legacy file routes to the v2 applier', async () => {
    bridge.v3ImportBegin.mockReturnValue({ kind: 'legacy', json: JSON.stringify(LEGACY) });
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(globalThis.applyImportPayload).toHaveBeenCalled();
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
});

// W10 (sweep 2026-10-13): a backup from a newer build was called "not a VOTReader
// backup", which tells a reader holding a good backup to throw it away; and a
// JSON file stamped v3 went to the v1/v2 applier, which read its media list as
// an id map and pruned every photo and memo on the device.
describe('Backups this build cannot read (W10)', () => {
  const NEWER_MSG = 'This backup was made by a newer version of VOTReader. Update the app, then try again.';
  const NEWER_JSON = JSON.stringify({ ...LEGACY, exportVersion: 4 });
  const NEWER_MANIFEST = { ...MANIFEST, exportVersion: 4 };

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
    expect(lastToast()).toMatch(/^all .*deleted/i);
    vi.advanceTimersByTime(600);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  /* held4 (Corbin 11-28, the hub's ruling): "all" means all. The confirm's switch, on by default, takes the downloaded
     recordings and kept songs too; off, they stay. Taken only once the databases went, like the voice memos. */
  it('with the switch on, downloaded audio and kept songs go too; off (or not offered), they stay', async () => {
    clearDownloadedAudio.mockClear();
    await createBackupFlow(ctx).clearAllPersonalData({ removeAudio: clearDownloadedAudio });
    expect(clearDownloadedAudio).toHaveBeenCalledTimes(1);
    expect(lastToast()).toMatch(/^all .*deleted/i);
    clearDownloadedAudio.mockClear();
    await createBackupFlow(ctx).clearAllPersonalData({});
    await createBackupFlow(ctx).clearAllPersonalData();
    expect(clearDownloadedAudio).not.toHaveBeenCalled();
  });

  it('a user-data database that will not delete fails visibly and lifts the fence', async () => {
    globalThis.indexedDB.deleteDatabase.mockImplementation((name) => {
      const req = {};
      queueMicrotask(() => (name === 'votreader' ? req.onerror() : req.onsuccess()));
      return req;
    });
    await createBackupFlow(ctx).clearAllPersonalData();
    expect(lastToast()).toMatch(/not everything/i);
    expect(globalThis.setStoreWriteFence).toHaveBeenLastCalledWith(false);
    expect(ctx.reloadPendingRef.current).toBe(false);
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
    expect(lastToast()).toMatch(/^all .*deleted/i);
    expect(localStorage.getItem('vot-state')).toBeNull();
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
    expect(lastToast()).toMatch(/not everything.*reload/i);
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
    expect(lastToast()).toMatch(/^all .*deleted/i);
  });

  it('a library that will not delete keeps its snapshots and weekly copies, and DataSafety saves again', async () => {
    deletes((name) => (name === 'votreader' ? 'onerror' : 'onsuccess'));
    await createBackupFlow(ctx).clearAllPersonalData();
    expect(lastToast()).toMatch(/not everything/i);
    expect(ds.clearSnapshots).not.toHaveBeenCalled();
    expect(ds.clearWeeklyCopies).not.toHaveBeenCalled();
    expect(ds.abortClear).toHaveBeenCalledTimes(1);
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

  it('Import: "changing" before the apply, "changed" with the reload', async () => {
    globalThis.applyV3.mockImplementation(async () => { said.push('apply'); return { importFailures: 0, writeFailures: 0, skippedStores: [], countMismatches: [] }; });
    bridge.pickImportFile.mockResolvedValue(await votbakFile());
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(said).toEqual(['changing', 'apply', 'changed']);
  });

  it('an import refused before its first write (a store still loading): "unchanged"', async () => {
    put('NoteStore', { getState: () => 'pending' });
    bridge.pickImportFile.mockResolvedValue(await votbakFile());
    await createBackupFlow(ctx).importPersonalData();
    await settle();
    expect(globalThis.applyV3).not.toHaveBeenCalled();
    expect(said).toEqual(['changing', 'unchanged']);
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
});
