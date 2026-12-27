// @ts-nocheck — tests build partial records and fake files
/* Address stage, proof 2b: a mark under a block id no block holds is KEPT, everywhere it is stored.
   ─────────────────────────────────────────────────────────────────────────────────────────────
   A reader's marks can name a block this build's corpus does not hold: a block a later corpus
   added (a backup made on a newer build, restored here), or one a corpus edit removed. Such a key
   (letter:<id>:999, wtlb:<id>:999, an Answers topic's wtlb:<topic>:999) must stay in storage and in
   every later backup, byte for byte, and simply paint nowhere; a later corpus that holds the block
   shows it again. Pushed here through every path that reads, rewrites or carries the stores:
     the corpus-mark remap (remapCorpusMarkData), the cross-tab merges (store-merge.js), the import
     validator (validateStorePayload), Restore from a v3, v2 and v1 file and the next export after,
     Merge a backup (backup-merge.js mergeBackup), the link store's load-time normalize, Saved
     answers (answers-extras.js), and the paint (annotation-engine applyDOMHighlights). */

import { Blob as NodeBlob } from 'node:buffer';
/** @type {any} */ (globalThis).Blob = NodeBlob;

import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';

import { applyImportPayload, buildV3Manifest, applyV3 } from './backup.js';
import { buildExportPayload } from './backup-v2.fixture.js';
import { writeContainer, readContainer } from './backup-container.js';
import { validateStorePayload, validateImportEnvelope, validateMediaRecord } from './import-validators.js';
import { mergeBackup, backupStoresOf } from './backup-merge.js';
import { answersSaved, answersIsTopicKey } from './answers-extras.js';

import { IDBAdapter } from '../stores/idb-adapter.js';
import { hydrateAllStores } from '../stores/cached-store.js';
import { JournalMediaStore } from '../stores/journal-media-store.js';
import { AnnotationStore } from '../stores/annotation-store.js';
import { NoteStore } from '../stores/note-store.js';
import { BookmarkStore } from '../stores/bookmark-store.js';
import { LinkStore } from '../stores/link-store.js';
import { mergeAnnotationsStore, mergeMapStore, mergeArrayStore, mergeListStore } from '../stores/store-merge.js';
import { remapCorpusMarkData } from '../stores/corpus-mark-remap.js';
import { MARK_SHIFTS } from '../stores/mark-shifts.js';
import { applyDOMHighlights } from '../renderer/annotation-engine.jsx';

/* ── the four stores that hold a block key, through the backup's own paths ── */
const storesMap = () => ({
  'vot-annotations': { store: AnnotationStore, method: 'replaceAll' },
  'vot-notes':       { store: NoteStore,       method: 'replaceAll' },
  'vot-bookmarks':   { store: BookmarkStore,   method: 'replaceAll' },
  'vot-links':       { store: LinkStore,       method: 'replaceAll' },
});
const NAMES = Object.keys(storesMap());
const ALL = Object.values(storesMap()).map((e) => e.store);
const importCtx = () => ({ storesMap: storesMap(), flagMap: {}, mediaStore: JournalMediaStore, validateStorePayload, validateMediaRecord, idbAdapter: IDBAdapter });
const exportCtx = () => ({
  storesMap: storesMap(), flagMap: {}, idbAdapter: IDBAdapter, mediaStore: JournalMediaStore,
  diagnosticLog: [], nowIso: () => '2026-12-15T08:00:00.000Z', storageEstimate: async () => ({ quota: null, usage: null }),
});
const CLEAN = { importFailures: 0, writeFailures: 0, skippedStores: [], countMismatches: [] };

const deleteDb = (name) => new Promise((resolve) => {
  const req = indexedDB.deleteDatabase(name);
  req.onsuccess = req.onerror = req.onblocked = () => resolve(undefined);
});
const flush = () => Promise.all(ALL.map((s) => s.whenSaved()));
async function relaunch() {
  await flush();
  ALL.forEach((s) => s._resetForTests());
  IDBAdapter._resetForTests();
  await hydrateAllStores();
  await flush();
}
async function wipeDevice() {
  await flush();
  IDBAdapter._resetForTests();
  await deleteDb('votreader');
  await JournalMediaStore.pruneOrphans([]);
  localStorage.clear();
  ALL.forEach((s) => s._resetForTests());
  await hydrateAllStores();
  await flush();
}
async function disk() {
  const out = {};
  for (const name of NAMES) out[name] = await IDBAdapter.get(name, 'v');
  return out;
}

/* ── a library holding keys no block of today's corpus carries, beside ones it does ── */
const T = Date.UTC(2026, 11, 15, 12, 0, 0);
const LETTER = 'letter:the-wide-path:';
const WTLB = 'wtlb:the-narrow-gate:';
const ANSWERS = 'wtlb:regarding-spiritual-gifts:';
const seg = (id, groupId, kind, text, start = 0) => ({ id, groupId, kind, color: 'yellow', start, end: start + text.length, text, created: T, updated: T });
const RECORDS = {
  'vot-annotations': {
    [LETTER + '1']:   [seg('a_known', 'a_known', 'highlight', 'the narrow way')],
    [LETTER + '999']: [seg('a_letter', 'a_letter', 'highlight', 'a block a newer corpus added'), seg('n_span_2', 'n_span', 'note', 'and its end')],
    [LETTER + '2']:   [seg('n_span_1', 'n_span', 'note', 'a note that starts here')],
    [WTLB + '999']:   [seg('a_wtlb', 'a_wtlb', 'underline', 'words to live by')],
    [ANSWERS + '999']: [seg('a_ans', 'a_ans', 'highlight', 'an answer not here yet')],
    [ANSWERS + '0']:  [seg('a_ans0', 'a_ans0', 'highlight', 'Thus says The Lord')],
  },
  'vot-notes': {
    n_span: { groupId: 'n_span', notebookIds: [], body: 'kept across blocks', color: 'yellow', fullText: 'a note that starts here and its end',
      keys: [LETTER + '2', LETTER + '999'], created: T, updated: T },
  },
  'vot-bookmarks': [
    { id: 'bkm_999', hlKey: LETTER + '999', label: 'The Wide Path ¶1000', created: T, updated: T },
    { id: 'bkm_ans', hlKey: ANSWERS + '999', label: 'Regarding Spiritual Gifts', created: T, updated: T },
  ],
  'vot-links': [
    { id: 'lnk_999', source: { type: 'letter', key: LETTER + '999', label: 'The Wide Path' },
      target: { type: 'wtlb', key: WTLB + '999:3-12', label: 'The Narrow Gate', excerpt: 'to live by' }, created: T },
  ],
};
const UNKNOWN = [LETTER + '999', WTLB + '999', ANSWERS + '999'];

async function fill() {
  for (const name of NAMES) await IDBAdapter.put(name, 'v', RECORDS[name]);
  await relaunch();
  expect(await disk()).toEqual(RECORDS);           // the app loads them as written: nothing dropped on load
}

beforeEach(async () => { await wipeDevice(); });

describe('a key whose block id no block holds is kept (address 2b)', () => {
  it('load: every store keeps it, and the link store\'s normalize leaves the link as it is', async () => {
    await fill();
    for (const k of UNKNOWN) expect(Object.keys(AnnotationStore.all())).toContain(k);
    expect(LinkStore.all()).toEqual(RECORDS['vot-links']);
    expect(BookmarkStore.records()).toEqual(RECORDS['vot-bookmarks']);
    expect(BookmarkStore.all().map((b) => b.hlKey)).toEqual([LETTER.slice(0, -1), ANSWERS.slice(0, -1)]);
  });

  it('the import validator passes it (shape only, never the key\'s block)', () => {
    for (const name of NAMES) expect({ name, errs: validateStorePayload(name, RECORDS[name]) }).toEqual({ name, errs: [] });
  });

  it('Restore from v3, then the next export: on disk and in the file, byte for byte', async () => {
    await fill();
    const first = await buildV3Manifest(exportCtx());
    expect(first.ok).toBe(true);
    for (const name of NAMES) expect(first.manifest.stores[name]).toEqual(RECORDS[name]);
    const chunks = [];
    await writeContainer(first.manifest, first.mediaEntries, (u8) => chunks.push(u8.slice()));
    await wipeDevice();
    const read = await readContainer(new NodeBlob(chunks));
    expect(validateImportEnvelope(read.manifest)).toEqual([]);
    expect(await applyV3(read.manifest, read.entries, importCtx())).toEqual(CLEAN);
    await relaunch();
    expect(await disk()).toEqual(RECORDS);
    const next = await buildV3Manifest(exportCtx());
    for (const name of NAMES) expect(next.manifest.stores[name]).toEqual(RECORDS[name]);
  }, 30000);

  it('Restore from v2 (JSON): on disk and in the next export', async () => {
    await fill();
    const built = await buildExportPayload(exportCtx());
    expect(built.ok).toBe(true);
    const text = JSON.stringify(built.payload);
    await wipeDevice();
    const parsed = JSON.parse(text);
    expect(validateImportEnvelope(parsed, { json: true })).toEqual([]);
    expect(await applyImportPayload(parsed, importCtx())).toEqual(CLEAN);
    await relaunch();
    expect(await disk()).toEqual(RECORDS);
    expect((await buildExportPayload(exportCtx())).payload.stores).toMatchObject(RECORDS);
  }, 30000);

  it('Restore from v1 (each store a JSON string under data): on disk', async () => {
    const v1 = { app: 'VOTReader', exportDate: '2026-05-01T10:00:00.000Z', data: {} };
    for (const name of NAMES) v1.data[name] = JSON.stringify(RECORDS[name]);
    expect(validateImportEnvelope(v1, { json: true })).toEqual([]);
    expect(await applyImportPayload(JSON.parse(JSON.stringify(v1)), importCtx())).toEqual(CLEAN);
    await relaunch();
    expect(await disk()).toEqual(RECORDS);
  }, 30000);

  it('Merge a backup: the file\'s unknown keys are added, the phone\'s stay', () => {
    const empty = { 'vot-annotations': {}, 'vot-notes': {}, 'vot-bookmarks': [], 'vot-links': [] };
    const into = mergeBackup(empty, backupStoresOf({ exportVersion: 3, stores: RECORDS }, NAMES), { validate: validateStorePayload });
    expect(into.skipped).toEqual([]);
    for (const name of NAMES) expect({ name, v: into.stores[name] }).toEqual({ name, v: RECORDS[name] });
    const keep = mergeBackup(RECORDS, backupStoresOf({ exportVersion: 3, stores: empty }, NAMES), { validate: validateStorePayload });
    expect(keep.stores).toEqual({});                // nothing to change: the phone's records stand
  });

  it('the cross-tab merges keep it whichever tab holds it', () => {
    const A = RECORDS['vot-annotations'];
    expect(mergeAnnotationsStore({}, A, {})).toEqual(A);
    expect(mergeAnnotationsStore({}, {}, A)).toEqual(A);
    expect(mergeMapStore({}, {}, RECORDS['vot-notes'])).toEqual(RECORDS['vot-notes']);
    expect(mergeArrayStore([], [], RECORDS['vot-bookmarks'])).toEqual(RECORDS['vot-bookmarks']);
    expect(mergeArrayStore([], RECORDS['vot-links'], [])).toEqual(RECORDS['vot-links']);
    expect(mergeListStore({ list: [] }, { list: [] }, { list: RECORDS['vot-bookmarks'] })).toEqual({ list: RECORDS['vot-bookmarks'] });
  });

  it('the corpus-mark remap moves none of it: unlisted, or listed with no block holding its words', () => {
    const view = (texts) => (n) => (texts[n] == null ? null : { text: texts[n], at: [...texts[n]].map((_, i) => i).concat(texts[n].length) });
    const entries = [
      { prefix: LETTER, count: 3, view: view(['Enter by the narrow gate.', 'the narrow way', 'a note that starts here']) },
      { prefix: ANSWERS, count: 1, view: view(['Thus says The Lord']) },
    ];
    const data = { annotations: RECORDS['vot-annotations'], notes: RECORDS['vot-notes'], bookmarks: RECORDS['vot-bookmarks'], links: RECORDS['vot-links'] };
    const same = (next) => {
      expect(next.moved).toBe(0);
      for (const f of ['annotations', 'notes', 'bookmarks', 'links']) if (next[f]) expect(next[f]).toEqual(data[f]);
    };
    same(remapCorpusMarkData(entries, data, { [LETTER]: [0, 1] }));          // 999 not listed
    same(remapCorpusMarkData(entries, data, { [LETTER]: [999, 0, 999, 1] }));  // listed, but no target holds its words
    expect(MARK_SHIFTS[ANSWERS].filter((_, i) => i % 2 === 0)).not.toContain(999);
    same(remapCorpusMarkData(entries, data));                                 // the shipped list
  });

  it('Saved answers lists it after the topic\'s paragraphs, by its words, and changes nothing; a later corpus that holds the id places it (REFUTE 3)', () => {
    const topic = (n) => ({ id: 'regarding-spiritual-gifts', title: 'Regarding Spiritual Gifts', paragraphs: Array.from({ length: n }, (_, i) => ({ text: 'p' + i })) });
    const all = JSON.parse(JSON.stringify(RECORDS['vot-annotations']));
    const today = answersSaved([topic(3)], all);
    expect(today.topics[0].items.map((x) => [x.gid, x.index])).toEqual([['a_ans0', 0], ['a_ans', 3 + 999]]);   // the live build listed it too (ruling 2026-12-15)
    expect(all).toEqual(RECORDS['vot-annotations']);
    expect(answersIsTopicKey([topic(3)], ANSWERS + '999')).toBeNull();
    const later = [{ ...topic(3), paragraphs: [...topic(3).paragraphs, { text: 'added', bid: 999 }] }];
    expect(answersSaved(later, all).topics[0].items.map((x) => x.gid)).toEqual(['a_ans0', 'a_ans']);
  });

  it('the paint: no block carries the key, so nothing is drawn and the store is not written', () => {
    document.body.innerHTML = '';
    for (const [k, text] of [[LETTER + '0', 'Enter by the narrow gate.'], [LETTER + '1', 'the narrow way']]) {
      const el = document.createElement('p');
      el.setAttribute('data-hl-key', k);
      el.setAttribute('data-hl-dom', '');
      el.textContent = text;
      document.body.appendChild(el);
    }
    const asked = [];
    const prev = globalThis.AnnotationStore;
    globalThis.AnnotationStore = { get: (k) => { asked.push(k); return RECORDS['vot-annotations'][k] || []; } };
    try { applyDOMHighlights(); } finally { globalThis.AnnotationStore = prev; }
    expect(asked).toEqual([LETTER + '0', LETTER + '1']);
    expect([...document.querySelectorAll('mark.hl-dom')].map((m) => m.textContent)).toEqual(['the narrow way']);
    document.body.innerHTML = '';
  });
});
