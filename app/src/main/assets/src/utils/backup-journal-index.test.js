// @ts-nocheck
/* Which entries name a page was kept in a store of its own (vot-journal-index), written at every journal save and read by
   nothing. Nothing keeps it since 2026-12-31. A backup made before carries it: it restores as a whole one, and the
   phone's stored one, if it has one, is left where it is. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { applyImportPayload, applyV3 } from './backup.js';
import { validateStorePayload } from './import-validators.js';
import { summarizeBackupManifest, describeSkipped } from './backup-verify.js';
import { IDBAdapter } from '../stores/idb-adapter.js';
import { JournalStore } from '../stores/journal-store.js';

const noMedia = { allIds: async () => [], delete: async () => {}, put: async () => {},
  beginImportReplace: async () => {}, stageImportRecord: async () => {}, abortImportReplace: async () => {},
  commitImportReplace: async () => ({ mode: 'replace', landed: 0 }), commitImportMerge: async () => ({ mode: 'merge', landed: 0 }) };
async function* none() { /* no media frames */ }
const ctx = () => ({ storesMap: { 'vot-journal': { store: JournalStore, method: 'replaceAll' } }, flagMap: {}, mediaStore: noMedia,
  validateStorePayload, validateMediaRecord: () => [] });
const JOURNAL = { list: [{ id: 'b1', created: 1, updated: 1, blocks: [{ id: 'k', type: 'letter-card', volKey: 'one', letterId: 'x' }] }] };
const INDEXES = { good: { 'letter:one/x': ['b1'] }, junk: 'junk' };
const FILES = {
  v1: (index) => ({ exportVersion: 1, data: { 'vot-journal': JSON.stringify(JOURNAL), 'vot-journal-index': JSON.stringify(index) } }),
  v2: (index) => ({ exportVersion: 2, data: {}, stores: { 'vot-journal': JOURNAL, 'vot-journal-index': index }, media: {} }),
  v3: (index) => ({ app: 'VOTReader', exportVersion: 3, data: {}, media: [], stores: { 'vot-journal': JOURNAL, 'vot-journal-index': index } }),
};

beforeEach(async () => {
  await JournalStore.whenSaved();
  localStorage.clear();
  JournalStore._resetForTests({ forceLoaded: true });
});

it('writing, changing and deleting an entry saves the journal and no index', async () => {
  const put = vi.spyOn(IDBAdapter, 'put');
  const e = JournalStore.add({ title: 'a', blocks: JOURNAL.list[0].blocks });
  JournalStore.update(e.id, { blocks: [{ id: 'p', type: 'p', text: 'words' }] });
  await JournalStore.whenSaved();
  JournalStore.remove(e.id, { skipStats: true });
  await JournalStore.whenSaved();
  const names = new Set(put.mock.calls.map((c) => c[0]));
  put.mockRestore();
  expect(names.has('vot-journal')).toBe(true);
  expect(names.has('vot-journal-index')).toBe(false);
});

describe.each(Object.keys(FILES))('an older backup that carries the index (%s)', (v) => {
  it.each(Object.keys(INDEXES))('restores the journal, skips nothing and leaves the stored index alone (%s)', async (kind) => {
    await IDBAdapter.put('vot-journal-index', 'v', { 'letter:one/old': ['p1'] });
    const file = FILES[v](INDEXES[kind]);
    const res = v === 'v3' ? await applyV3(file, none(), ctx()) : await applyImportPayload(file, ctx());
    expect(res).toMatchObject({ importFailures: 0, writeFailures: 0, skippedStores: [] });
    expect(JournalStore.all().map((e) => e.id)).toEqual(['b1']);
    expect(await IDBAdapter.get('vot-journal-index', 'v')).toEqual({ 'letter:one/old': ['p1'] });
  });

  it.each(Object.keys(INDEXES))('Verify counts the entry and names no part it cannot read (%s)', (kind) => {
    const s = summarizeBackupManifest(FILES[v](INDEXES[kind]));
    expect(s).toMatchObject({ journal: 1, records: 1, storeCount: 1, skippedStores: [], newerParts: [] });
    expect(describeSkipped(s)).toBe('');
  });
});
