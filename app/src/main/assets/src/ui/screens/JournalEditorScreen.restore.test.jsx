// @ts-nocheck — test constructs partial JournalEntry / block literals
/* dl5 (2026-11-04) — Import & Overwrite restores an entry, and the editor opens the restored words.
   ─────────────────────────────────────────────────────────────────────────────────────────────
   The journal editor keeps a localStorage draft of the entry being written (JRNL-1) and takes it
   back on open when it is newer than the entry's last save and differs from it. An import put the
   backup's entry in the store under the backup's (older) stamp but left the device's draft in
   localStorage, so the first open of a restored entry showed the device's words, not the
   backup's, and the editor's exit save wrote them over the restore. The import now drops the
   drafts of every store it restores (utils/backup.js DRAFTS_OF_STORE); a backup that does not
   carry the journal leaves the journal's drafts alone. */

import 'fake-indexeddb/auto';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { describe, it, expect, beforeEach, afterAll, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import { JournalEditorScreen, restoreJournalDrafts } from './JournalEditorScreen.jsx';
import { JournalStore } from '../../stores/journal-store.js';
import { isStoreWriteFenced, setRemoteWriteFence } from '../../stores/cached-store.js';
import { NoteStore } from '../../stores/note-store.js';
import { JournalHelpers } from '../../data/journal-helpers.js';
import { createPressDrag } from '../../utils/press-drag.js';
import { applyImportPayload } from '../../utils/backup.js';
import { validateStorePayload, validateMediaRecord } from '../../utils/import-validators.js';
import { JOURNAL_DRAFT_KEY } from '../../utils/journal-drafts.js';
import { NOTE_DRAFT_KEY } from '../../utils/note-draft.js';
import { RESTORE_INFLIGHT_KEY, newRestoreMarker } from '../../utils/restore-marker.js';

vi.mock('../../data/journal-helpers.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get JournalHelpers() { return 'JournalHelpers' in globalThis ? /** @type {any} */ (globalThis).JournalHelpers : real.JournalHelpers; } }; });
vi.mock('../../stores/journal-stats-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get JournalStatsStore() { return /** @type {any} */ (globalThis).JournalStatsStore; } }; });
vi.mock('../../stores/journal-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get JournalStore() { return 'JournalStore' in globalThis ? /** @type {any} */ (globalThis).JournalStore : real.JournalStore; } }; });
vi.mock('../../utils/storage-health.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get StorageHealth() { return /** @type {any} */ (globalThis).StorageHealth; } }; });

const mediaStore = { allIds: async () => [], put: async () => {}, delete: async () => {} };
const entry = (title, text, updated) => ({ id: 'j1', title, blocks: [{ id: 'b1', type: 'p', text }], mood: null, tags: [], notebookIds: [], pinned: false, created: 1, updated });

beforeEach(() => {
  cleanup();
  localStorage.clear();
  JournalStore._resetForTests({ forceLoaded: true });
  NoteStore._resetForTests({ forceLoaded: true });
  globalThis.JournalStore = JournalStore;
  globalThis.JournalHelpers = JournalHelpers;
  globalThis.createPressDrag = createPressDrag;
  globalThis.JournalMediaStore = { compressImage: vi.fn(), put: vi.fn(), delete: vi.fn() };
  globalThis.showToast = () => {};
  globalThis.StorageHealth = { onWriteFailure: () => {}, onWriteSuccess: () => {} };
  globalThis.ScreenLayout = ({ navChildren, children }) => React.createElement('div', null, navChildren, children);
  globalThis.LibraryNav = () => null;
  globalThis.ConfirmStrip = () => null;
  globalThis.JournalImageBlock = () => null;
  globalThis.JournalAudioBlock = () => null;
  globalThis.JournalBlockView = () => null;
  globalThis.JournalInsertSheet = () => null;
  globalThis.JournalRecordingSheet = () => null;
});

// A write still on its way when the file ends would look for StorageHealth in a page that is gone.
afterAll(async () => { for (const s of [JournalStore, NoteStore]) await Promise.resolve(s._lastWrite).catch(() => {}); await new Promise((r) => setTimeout(r, 0)); });

describe('dl5 — an import restores what the editor then opens', () => {
  it('the restored entry opens with the backup\'s words, not the device\'s draft of it', async () => {
    JournalStore.replaceAll({ list: [entry('Device title', 'device words', 9000)] });
    // the device's own draft of j1, as the editor leaves it on background-hide
    localStorage.setItem('vot-journal-draft', JSON.stringify({ v: 2, drafts: { j1: { title: 'Device title', blocks: [{ id: 'b1', type: 'p', text: 'device words' }], mood: null, ts: 9000, durable: true } } }));
    localStorage.setItem('vot-journal-new-entry-stats', 'j1');

    const backup = { app: 'VOTReader', exportVersion: 2, data: {}, stores: { 'vot-journal': { list: [entry('Backup title', 'backup words', 100)] } }, media: {} };
    const res = await applyImportPayload(backup, {
      storesMap: { 'vot-journal': { store: JournalStore, method: 'replaceAll' } }, flagMap: {},
      mediaStore, validateStorePayload, validateMediaRecord,
    });
    expect(res.skippedStores).toEqual([]);

    render(<JournalEditorScreen entryId="j1" onBack={() => {}} />);
    expect(document.querySelector('.jrn-editor-title').value).toBe('Backup title');
    expect(document.querySelector('.jrn-block-textarea').value).toBe('backup words');
    cleanup();                                                 // the exit save writes nothing over the restore
    expect(JournalStore.get('j1').title).toBe('Backup title');
    expect(localStorage.getItem('vot-journal-new-entry-stats')).toBeNull();
  });

  it('a backup without the journal leaves the journal\'s drafts alone; one with notes drops the note drafts', async () => {
    const draft = JSON.stringify({ v: 2, drafts: { j1: { title: 't', blocks: [], mood: null, ts: 5 } } });
    localStorage.setItem('vot-journal-draft', draft);
    localStorage.setItem(NOTE_DRAFT_KEY, JSON.stringify({ v: 1, drafts: { g1: { body: 'device words', ts: 5 } } }));
    const backup = { app: 'VOTReader', exportVersion: 2, data: {}, stores: { 'vot-notes': {} }, media: {} };
    await applyImportPayload(backup, {
      storesMap: { 'vot-journal': { store: JournalStore, method: 'replaceAll' }, 'vot-notes': { store: NoteStore, method: 'replaceAll' } }, flagMap: {},
      mediaStore, validateStorePayload, validateMediaRecord,
    });
    expect(localStorage.getItem('vot-journal-draft')).toBe(draft);
    expect(localStorage.getItem(NOTE_DRAFT_KEY)).not.toContain('device words');
  });

  // Another tab saves nothing while the import runs (utils/other-tabs.js): an entry written there, and closed with Done, is
  // in its draft alone, and the import's end dropped that with the rest.
  it('what was written since the import began stays in its draft', async () => {
    const draft = (text, ts) => ({ title: '', blocks: [{ id: 'b_' + ts, type: 'p', text }], mood: null, ts, n: 'n' + ts });
    localStorage.setItem(RESTORE_INFLIGHT_KEY, newRestoreMarker('restore', 5000));
    localStorage.setItem('vot-journal-draft', JSON.stringify({ v: 2, drafts: { j1: draft('device words', 4999), j2: draft('written meanwhile', 5001) } }));
    const backup = { app: 'VOTReader', exportVersion: 2, data: {}, stores: { 'vot-journal': { list: [entry('Backup title', 'backup words', 100)] } }, media: {} };
    await applyImportPayload(backup, {
      storesMap: { 'vot-journal': { store: JournalStore, method: 'replaceAll' } }, flagMap: {},
      mediaStore, validateStorePayload, validateMediaRecord,
    });
    restoreJournalDrafts();   // the next start
    expect(JournalStore.all().map((e) => e.blocks[0].text).sort()).toEqual(['backup words', 'written meanwhile']);
  });

  it('the keys the import drops are the ones the editor writes (source pinned)', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const editor = readFileSync(join(here, 'JournalEditorScreen.jsx'), 'utf8');
    const backupSrc = readFileSync(join(here, '..', '..', 'utils', 'backup.js'), 'utf8');
    expect(JOURNAL_DRAFT_KEY).toBe('vot-journal-draft');
    expect(editor).toContain("var JRN_NEW_ENTRY_STATS_KEY = 'vot-journal-new-entry-stats';");
    expect(backupSrc).toContain("'vot-journal': ['vot-journal-draft', 'vot-journal-new-entry-stats'],");
    expect(backupSrc).toContain("'vot-notes': ['" + NOTE_DRAFT_KEY + "'],");
  });
});

// 2026-12-27: an entry lies open in one tab, and in another he deletes all his data, or puts a backup in its place. The first saves nothing
// from then on, so the draft it wrote as he reloaded it was never known to be on the disk: the next start put the deleted entry back, whole,
// and gave the one from the backup today's date.
describe('everything deleted or replaced in another tab, over an entry that is open here', () => {
  const saved = () => act(async () => { await JournalStore.whenSaved(); await Promise.resolve(); });
  const library = (list) => { JournalStore._resetForTests({ forceLoaded: true }); JournalStore.replaceExact('replaceAll', { list }); };
  beforeEach(async () => {
    globalThis.isStoreWriteFenced = isStoreWriteFenced;
    library([entry('Mine', 'words of mine', 9000)]);
    render(<JournalEditorScreen entryId="j1" onBack={() => {}} />);
    await saved();
  });
  afterEach(() => { cleanup(); setRemoteWriteFence(false); delete globalThis.isStoreWriteFenced; });
  /** The other tab's deed (the library is `list` now), what he does here after it, the reload, and the next start. */
  const after = async (list, here = () => {}) => {
    localStorage.clear(); setRemoteWriteFence(true);
    here();
    act(() => { window.dispatchEvent(new Event('pagehide')); });
    const draft = localStorage.getItem('vot-journal-draft');
    cleanup();                                                 // a reload unmounts nothing: what that writes is not there
    localStorage.clear(); if (draft) localStorage.setItem('vot-journal-draft', draft);
    setRemoteWriteFence(false);
    library(list);
    restoreJournalDrafts();
    return JournalStore.get('j1');
  };

  it('only read: the deleted entry stays deleted', async () => {
    expect(await after([])).toBeFalsy();
  });

  it('only read: the one from the backup is as the backup has it, its date too', async () => {
    expect(await after([entry('Of the backup', 'its words', 100)])).toMatchObject({ title: 'Of the backup', updated: 100, blocks: [{ text: 'its words' }] });
  });

  it('written in and saved before: the same', async () => {
    fireEvent.change(document.querySelector('.jrn-block-textarea'), { target: { value: 'words of mine, and more' } });
    act(() => { window.dispatchEvent(new Event('pagehide')); });
    await saved();
    expect(JournalStore.get('j1').blocks[0].text).toBe('words of mine, and more');
    expect(await after([])).toBeFalsy();
  });

  it('pinned from its menu, which changes the entry and none of its words: the same', async () => {
    JournalStore.togglePin('j1');
    await saved();
    expect(await after([])).toBeFalsy();
  });

  it('what he writes here after it is nowhere else, and comes back', async () => {
    const here = () => fireEvent.change(document.querySelector('.jrn-block-textarea'), { target: { value: 'words of mine, and new ones' } });
    expect((await after([], here)).blocks[0].text).toBe('words of mine, and new ones');
  });
});
