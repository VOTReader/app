// @ts-nocheck -- node:buffer's Blob and the stores' loose shapes, as backup-roundtrip-matrix.test.js
/* Merge through Restore's guarded write, on the real stores and a fake IndexedDB (ORDER-merge, Corbin 11-28).
   The phone holds a library and two photos; the file holds an older device's library, a photo under one of the
   phone's ids (other bytes) and one of its own. After the merge every record and photo the phone had is on disk as
   it was (bar rule 3's later edit), the file's are added, the phone's drafts, boot shim, tabs and settings stand,
   and Undo puts the disk back exactly as it was. Node's Blob replaces jsdom's before fake-indexeddb loads (as in
   backup-roundtrip-matrix.test.js) so the media keep their bytes. */
import { Blob as NodeBlob } from 'node:buffer';
/** @type {any} */ (globalThis).Blob = NodeBlob;

import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, beforeAll, afterAll, vi } from 'vitest';

import { applyV3, applyImportPayload, RESTORE_LS_KEYS_TOUCHED } from './backup.js';
import { validateStorePayload, validateMediaRecord } from './import-validators.js';
import { mergeBackup, backupStoresOf } from './backup-merge.js';
import { takeMergeUndo, saveMergeUndo, readMergeUndo, applyMergeUndo, dropMergeUndo, REPLACE_UNDO_LS_KEYS } from './merge-undo.js';
import { NOTE_DRAFT_KEY, copyNoteDrafts, bringBackNoteDrafts } from './note-draft.js';
import { IDBAdapter } from '../stores/idb-adapter.js';
import { hydrateAllStores } from '../stores/cached-store.js';
import { JournalMediaStore } from '../stores/journal-media-store.js';
import { AnnotationStore } from '../stores/annotation-store.js';
import { NoteStore } from '../stores/note-store.js';
import { BookmarkStore } from '../stores/bookmark-store.js';
import { LinkStore } from '../stores/link-store.js';
import { NotebookStore } from '../stores/notebook-store.js';
import { ReadingPlanStore } from '../stores/reading-plan-store.js';
import { JournalStore, JournalNotebookStore } from '../stores/journal-store.js';
import { JournalIndexStore } from '../stores/journal-index-store.js';
import { JournalStatsStore } from '../stores/journal-stats-store.js';
import { ReadingStreakStore } from '../stores/reading-streak-store.js';
import { ReadingStatsStore } from '../stores/reading-stats-store.js';
import { GardenPosStore } from '../stores/garden-pos-store.js';
import { RecentNavStore } from '../stores/recent-nav-store.js';
import { HistoryStore } from '../stores/history-store.js';
import { ProphecyCardsStore } from '../stores/prophecy-cards-store.js';
import { HomeOrderStore } from '../stores/home-order-store.js';
import { LibraryOrderStore } from '../stores/library-order-store.js';
import { NoteDefaultStore } from '../stores/note-default-store.js';
import { StateStore } from '../stores/state-store.js';
import { AudioLibraryStore } from '../stores/audio-library-store.js';
import { AudioPositionsStore } from '../stores/audio-positions-store.js';
import { WelcomedFlagStore, AboutSeenFlagStore, GardenWarningFlagStore, AnnHintDismissedFlagStore, TourDoneFlagStore } from '../stores/app-flag-stores.js';

const storesMap = () => ({
  'vot-annotations': { store: AnnotationStore, method: 'replaceAll' }, 'vot-notes': { store: NoteStore, method: 'replaceAll' },
  'vot-bookmarks': { store: BookmarkStore, method: 'replaceAll' }, 'vot-links': { store: LinkStore, method: 'replaceAll' },
  'vot-reading-plans': { store: ReadingPlanStore, method: 'replaceAll' }, 'vot-notebooks': { store: NotebookStore, method: 'replaceAll' },
  'vot-journal': { store: JournalStore, method: 'replaceAll' }, 'vot-journal-notebooks': { store: JournalNotebookStore, method: 'replaceAll' },
  'vot-journal-index': { store: JournalIndexStore, method: 'replaceAll' }, 'vot-journal-stats': { store: JournalStatsStore, method: 'replaceAll' },
  'vot-reading-streak': { store: ReadingStreakStore, method: 'replaceAll' }, 'vot-reading-stats': { store: ReadingStatsStore, method: 'replaceAll' },
  'vot-garden-pos': { store: GardenPosStore, method: 'replaceAll' }, 'vot-recent-nav': { store: RecentNavStore, method: 'replaceAll' },
  'vot-history': { store: HistoryStore, method: 'setAll' }, 'vot-prophecy-cards': { store: ProphecyCardsStore, method: 'setAll' },
  'vot-home-order': { store: HomeOrderStore, method: 'set' }, 'vot-library-order': { store: LibraryOrderStore, method: 'set' },
  'vot-note-default': { store: NoteDefaultStore, method: 'replaceAll' }, 'vot-state': { store: StateStore, method: 'set' },
  'vot-audio-library': { store: AudioLibraryStore, method: 'replaceAll' }, 'vot-audio-positions': { store: AudioPositionsStore, method: 'replaceAll' },
});
const flagMap = () => ({ 'vot-welcomed': WelcomedFlagStore, 'vot-about-seen': AboutSeenFlagStore, 'vot-garden-warning-acked': GardenWarningFlagStore, 'vot-ann-hint-dismissed': AnnHintDismissedFlagStore, 'vot-tour-done': TourDoneFlagStore });
const STORE_NAMES = Object.keys(storesMap());
const ALL = [...Object.values(storesMap()).map((e) => e.store), ...Object.values(flagMap())];
const flush = () => Promise.all(ALL.map((s) => s.whenSaved()));
const deleteDb = (/** @type {string} */ name) => new Promise((resolve) => { const req = indexedDB.deleteDatabase(name); req.onsuccess = req.onerror = req.onblocked = () => resolve(undefined); });
async function relaunch() { await flush(); ALL.forEach((s) => s._resetForTests()); IDBAdapter._resetForTests(); await hydrateAllStores(); await flush(); }
async function disk() {
  /** @type {Record<string, any>} */ const stores = {};
  for (const name of [...STORE_NAMES, ...Object.keys(flagMap())]) stores[name] = await IDBAdapter.get(name, 'v');
  /** @type {Record<string, any>} */ const media = {};
  for (const id of (await JournalMediaStore.allIds()).sort()) { const r = await JournalMediaStore.get(id); media[id] = Array.from(new Uint8Array(await r.blob.arrayBuffer())); }
  return { stores, media, votes: await IDBAdapter.get('meta', 'song-votes') };
}
const T = Date.UTC(2026, 9, 1);
const seg = (/** @type {string} */ id, /** @type {number} */ start, /** @type {number} */ end, /** @type {number} */ at, kind = 'highlight', color = 'yellow') => ({ id, groupId: id, kind, color, start, end, text: 'words', created: at, updated: at });
const entry = (/** @type {string} */ id, /** @type {number} */ at, /** @type {string} */ title, /** @type {string | null} */ mediaId) => ({ id, title, blocks: [{ id: 'b0', type: 'chapter-card', bookId: id === 'jo' ? 'gen' : 'john', chapter: 1 }, { id: 'b1', type: 'paragraph', text: 'Read today' }].concat(mediaId ? [{ id: 'b2', type: 'image', mediaId }] : []), mood: null, tags: [], notebookIds: [], pinned: false, created: at, updated: at });

const PHONE = {
  'vot-annotations': { 'bible:john:3:16': [seg('ph1', 0, 10, T + 50)], 'bible:ruth:1:1': [seg('shared', 2, 8, T + 10)] },
  'vot-notes': { ph1: { groupId: 'ph1', notebookIds: [], body: 'phone thought', color: 'yellow', fullText: 'words', keys: ['bible:john:3:16'], created: T + 50, updated: T + 60 } },
  'vot-bookmarks': [{ id: 'bk1', hlKey: 'bible:acts:2:1', label: 'Acts 2', created: T, updated: T }],
  'vot-journal': { list: [entry('jp', T + 40, 'Phone entry', 'm-shared')] },
  'vot-state': { tabs: [{ id: 'phone-tab', type: 'bible' }], activeTabIdx: 0, theme: 'dark', settings: { fontScale: '1.3' }, readItems: { 'bible:john:3': 1 }, lastReadChapters: { john: 3 }, lastReadLetterMap: {} },
  'vot-garden-pos': { page: 7 },
  'vot-reading-streak': { currentStreak: 2, longestStreak: 9, lastReadDate: '2026-11-27', totalDays: 30 },
};
const FILE = {
  'vot-annotations': { 'bible:ruth:1:1': [{ ...seg('shared', 2, 8, T + 90, 'underline', 'blue') }], 'bible:gen:1:1': [seg('old1', 0, 4, T - 90 * 86400000)], 'bible:john:3:16': [seg('twin-of-ph1', 0, 10, T + 1)] },
  'vot-notes': { old1: { groupId: 'old1', notebookIds: [], body: 'from the old phone', color: 'yellow', fullText: 'In the', keys: ['bible:gen:1:1'], created: T - 90 * 86400000, updated: T - 90 * 86400000 },
    'twin-of-ph1': { groupId: 'twin-of-ph1', notebookIds: [], body: 'phone thought', color: 'yellow', fullText: 'words', keys: ['bible:john:3:16'], created: T + 1, updated: T + 1 } },
  'vot-bookmarks': [{ id: 'bk-old', hlKey: 'bible:ps:23:1', label: 'Psalm 23', created: T - 9, updated: T - 9 }],
  'vot-journal': { list: [entry('jo', T - 30 * 86400000, 'Old entry', 'm-old')] },
  'vot-state': { tabs: [{ id: 'old-tab', type: 'letter' }], activeTabIdx: 0, theme: 'light', settings: { fontScale: '2' }, readItems: { 'bible:gen:1': 2, 'bible:john:3': 3 }, lastReadChapters: { john: 1, gen: 1 }, lastReadLetterMap: {} },
  'vot-garden-pos': { page: 200 },
  'vot-reading-streak': { currentStreak: 40, longestStreak: 41, lastReadDate: '2026-10-01', totalDays: 120 },
};
const png = (/** @type {number[]} */ bytes) => new NodeBlob([new Uint8Array(bytes)], { type: 'image/png' });

// The phone's streak fixture last read on 2026-11-27, and ReadingStreakStore breaks a streak two days old when it
// loads: pin the day after (noon local), or this file fails from 2026-11-29 on. Only Date is faked; IndexedDB and
// timers keep the real clock (the pattern of journal-stats-store.test.js).
beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-28T12:00:00') }); });
afterAll(() => { vi.useRealTimers(); });

beforeEach(async () => {
  await flush();
  ALL.forEach((s) => s._resetForTests());
  IDBAdapter._resetForTests();
  await deleteDb('votreader');
  await deleteDb(/** @type {string} */ ('vot-merge-undo'));
  await JournalMediaStore.pruneOrphans([]);
  localStorage.clear();
  for (const [name, v] of Object.entries(PHONE)) await IDBAdapter.put(name, 'v', v);
  await IDBAdapter.put('meta', 'song-votes', { s1: { v: 1, at: T } });
  await JournalMediaStore.put({ id: 'm-shared', type: 'image', blob: png([1, 2, 3]), mime: 'image/png', size: 3, created: T });
  await relaunch();
  localStorage.setItem('vot-state', JSON.stringify({ theme: 'dark', settings: { fontStyle: 'classic', fontScale: '1.3' } }));
  localStorage.setItem('vot-note-draft', JSON.stringify({ ph1: 'half a thought' }));
});

/** The file as a v3 container's manifest and frames: one photo under the phone's id (other bytes), one of its own. */
function v3File() {
  const media = [{ id: 'm-shared', type: 'image', mime: 'image/png', size: 4, created: T }, { id: 'm-old', type: 'image', mime: 'image/png', size: 2, created: T }];
  const manifest = { app: 'VOTReader', exportVersion: 3, exportDate: '2026-10-02T00:00:00.000Z', counts: { _media: 2 }, data: { 'vot-state': '{"theme":"light"}' }, stores: FILE, media,
    meta: { 'song-votes': { s2: { v: 1, at: T } } } };
  const bytes = { 'm-shared': [9, 9, 9, 9], 'm-old': [7, 7] };
  const entries = async function* () { for (const m of media) yield { id: m.id, meta: m, blob: png(bytes[/** @type {'m-shared' | 'm-old'} */ (m.id)]) }; };
  return { manifest, entries };
}

/** What the flow does: read the phone, merge, keep the Undo copy, write through Restore's path in merge mode. */
async function mergeIn(/** @type {any} */ manifest, /** @type {any} */ entries, apply = 'v3') {
  /** @type {Record<string, any>} */ const phone = {};
  for (const name of STORE_NAMES) { const v = await IDBAdapter.get(name, 'v'); if (v !== undefined) phone[name] = v; }
  const phoneMedia = await JournalMediaStore.allIds();
  const fileMedia = Array.isArray(manifest.media) ? manifest.media.map((/** @type {any} */ m) => m.id) : Object.keys(manifest.media || {});
  const res = mergeBackup(phone, backupStoresOf(manifest, STORE_NAMES), { validate: validateStorePayload, phoneMediaIds: phoneMedia, fileMediaIds: fileMedia });
  const names = Object.keys(res.stores).concat('vot-journal' in res.stores ? ['vot-journal-index'] : []);
  expect(await saveMergeUndo(await takeMergeUndo(names, { idb: IDBAdapter, mediaStore: JournalMediaStore }, T))).toBe(true);
  const ctx = { storesMap: storesMap(), flagMap: flagMap(), mediaStore: JournalMediaStore, idbAdapter: IDBAdapter, validateStorePayload, validateMediaRecord, merge: { keepMediaIds: phoneMedia } };
  const merged = { ...manifest, exportVersion: apply === 'v3' ? 3 : 2, stores: res.stores, counts: undefined };
  const out = apply === 'v3' ? await applyV3(merged, entries(), ctx) : await applyImportPayload(merged, ctx);
  await relaunch();
  return { res, out };
}

describe('Merge through the restore path (real stores)', () => {
  it('adds the file\'s records and photo; the phone\'s records, photo bytes, drafts, shim, tabs and settings stand', async () => {
    const { manifest, entries } = v3File();
    const { res, out } = await mergeIn(manifest, entries);
    expect(out).toMatchObject({ importFailures: 0, writeFailures: 0, skippedStores: [] });
    expect(res.counts.added).toMatchObject({ notes: 1, bookmarks: 1, journal: 1, readMarks: 1 });
    expect(res.counts.twins).toBe(1);   // twin-of-ph1: same range, same style, the same note words
    expect(res.counts.newer).toBe(1);   // 'shared' was restyled later on the old phone
    const d = await disk();
    const groups = Object.values(d.stores['vot-annotations']).flat().map((/** @type {any} */ s) => s.groupId);
    expect(groups.sort()).toEqual(['old1', 'ph1', 'shared']);
    expect(d.stores['vot-annotations']['bible:ruth:1:1'][0]).toMatchObject({ kind: 'underline', color: 'blue' });   // rule 3
    expect(Object.keys(d.stores['vot-notes']).sort()).toEqual(['old1', 'ph1']);
    expect(d.stores['vot-notes'].ph1.body).toBe('phone thought');
    expect(d.stores['vot-bookmarks'].map((/** @type {any} */ b) => b.id)).toEqual(['bk1', 'bk-old']);
    expect(d.stores['vot-journal'].list.map((/** @type {any} */ e) => e.id)).toEqual(['jp', 'jo']);
    // the journal index is rebuilt from the merged entries, not merged
    expect(d.stores['vot-journal-index']).toMatchObject({ 'chapter:gen:1': ['jo'] });
    // photos: the phone's bytes kept under its id; the file's own photo added; none removed
    expect(d.media).toEqual({ 'm-old': [7, 7], 'm-shared': [1, 2, 3] });
    // the phone's session and setup
    expect(d.stores['vot-state'].tabs).toEqual(PHONE['vot-state'].tabs);
    expect(d.stores['vot-state'].theme).toBe('dark');
    expect(d.stores['vot-state'].settings).toEqual({ fontScale: '1.3' });
    expect(d.stores['vot-state'].readItems).toEqual({ 'bible:john:3': 3, 'bible:gen:1': 2 });
    expect(d.stores['vot-state'].lastReadChapters).toEqual({ gen: 1, john: 3 });
    expect(d.stores['vot-garden-pos']).toEqual({ page: 7 });
    expect(d.stores['vot-reading-streak']).toMatchObject({ currentStreak: 2, lastReadDate: '2026-11-27', longestStreak: 41, totalDays: 120 });
    expect(localStorage.getItem('vot-state')).toContain('"fontScale":"1.3"');
    expect(localStorage.getItem('vot-note-draft')).toContain('half a thought');
    // Liked Songs join
    expect(Object.keys(d.votes).sort()).toEqual(['s1', 's2']);
  });

  it('a note half written stays as it is, and so does its copy in IndexedDB (note-draft.js), read yet or not', async () => {
    await IDBAdapter.put('meta', NOTE_DRAFT_KEY, 'what a browser that died left there');
    const { manifest, entries } = v3File();
    await mergeIn(manifest, entries);
    expect(await IDBAdapter.get('meta', NOTE_DRAFT_KEY)).toBe('what a browser that died left there');
  });

  it('Undo puts the disk back exactly as it was before the merge, photos included', async () => {
    await relaunch();   // the stores settle their own loaded shape first (reading stats fills its fields on a load)
    const before = await disk();
    const { manifest, entries } = v3File();
    await mergeIn(manifest, entries);
    expect(await disk()).not.toEqual(before);
    const copy = await readMergeUndo();
    expect(copy).toBeTruthy();
    await flush();
    await applyMergeUndo(/** @type {any} */ (copy), { idb: IDBAdapter, mediaStore: JournalMediaStore });
    await dropMergeUndo();
    await relaunch();
    expect(await disk()).toEqual(before);
    expect(await readMergeUndo()).toBeNull();
  });

  it('a v2 JSON file and an old v1 file merge too, and merging the same file twice adds nothing', async () => {
    const v2 = { app: 'VOTReader', exportVersion: 2, exportDate: '2026-10-02T00:00:00.000Z', data: {}, stores: FILE,
      media: { 'm-old': { type: 'image', mime: 'image/png', size: 2, created: T, data: btoa(String.fromCharCode(7, 7)) } } };
    await mergeIn(v2, null, 'v2');
    const once = await disk();
    expect(once.media['m-old']).toEqual([7, 7]);
    const again = await mergeIn(v2, null, 'v2');
    expect(Object.keys(again.res.stores)).toEqual([]);
    expect(await disk()).toEqual(once);
    /** @type {Record<string, string>} */ const data = {};
    for (const [k, v] of Object.entries(FILE)) data[k] = JSON.stringify(v);
    const v1 = { app: 'VOTReader', exportDate: '2026-01-01T00:00:00.000Z', data };
    const third = await mergeIn(v1, null, 'v2');
    expect(Object.keys(third.res.stores)).toEqual([]);
  });
});

/* lw-data-1 (audit data-2): Replace gets Merge's Undo. The flow keeps every part and flag a restore can write, the
   localStorage keys it rewrites or drops, the Liked Songs and the media ids before the first write, and Replace leaves
   the phone's photos the backup lacks on disk (keepPhoneMedia) so Undo finds them. */
describe('Replace with Undo (real stores)', () => {
  /** What the flow does for Replace: keep the copy, then today's restore with keepPhoneMedia. */
  async function replaceIn(/** @type {any} */ manifest, /** @type {any} */ entries, apply = 'v3') {
    const names = STORE_NAMES.concat(Object.keys(flagMap()));
    const copy = await takeMergeUndo(names, { idb: IDBAdapter, mediaStore: JournalMediaStore }, T, { kind: 'replace', lsKeys: REPLACE_UNDO_LS_KEYS });
    expect(await saveMergeUndo(copy)).toBe(true);
    const ctx = { storesMap: storesMap(), flagMap: flagMap(), mediaStore: JournalMediaStore, idbAdapter: IDBAdapter, validateStorePayload, validateMediaRecord, keepPhoneMedia: true };
    const out = apply === 'v3' ? await applyV3(manifest, entries(), ctx) : await applyImportPayload(manifest, ctx);
    await relaunch();
    return out;
  }
  const lsNow = () => Object.fromEntries(REPLACE_UNDO_LS_KEYS.map((k) => [k, localStorage.getItem(k)]));

  beforeEach(async () => {
    // a photo only this phone has, and a flag the file clears
    await JournalMediaStore.put({ id: 'm-phone-only', type: 'audio', blob: png([5, 5, 5, 5, 5]), mime: 'audio/webm', size: 5, created: T });
    TourDoneFlagStore.set();
    localStorage.setItem('vot-journal-draft', JSON.stringify({ title: 'half an entry' }));
    await relaunch();
  });

  it('the backup replaces the phone\'s records, yet the photos and voice notes only the phone had stay on disk', async () => {
    const { manifest, entries } = v3File();
    manifest.stores = { ...FILE, 'vot-tour-done': false };
    const out = await replaceIn(manifest, entries);
    expect(out).toMatchObject({ importFailures: 0, writeFailures: 0, skippedStores: [] });
    const d = await disk();
    expect(d.stores['vot-bookmarks'].map((/** @type {any} */ b) => b.id)).toEqual(['bk-old']);
    expect(d.stores['vot-journal'].list.map((/** @type {any} */ e) => e.id)).toEqual(['jo']);
    expect(d.stores['vot-tour-done']).toBe(false);
    expect(localStorage.getItem('vot-journal-draft')).toBeNull();
    // the file's photo bytes under the shared id, its own photo, and the phone's voice note kept for Undo
    expect(d.media).toEqual({ 'm-old': [7, 7], 'm-phone-only': [5, 5, 5, 5, 5], 'm-shared': [9, 9, 9, 9] });
  });

  for (const apply of ['v3', 'v2']) {
    it(`Undo puts the disk, the flags and the drafts back exactly as they were before the Replace (${apply})`, async () => {
      await relaunch();
      const before = await disk();
      const lsBefore = lsNow();
      let manifest, entries;
      if (apply === 'v3') ({ manifest, entries } = v3File());
      else {
        manifest = { app: 'VOTReader', exportVersion: 2, exportDate: '2026-10-02T00:00:00.000Z', data: { 'vot-state': '{"theme":"light"}' }, stores: { ...FILE, 'vot-tour-done': false },
          media: { 'm-old': { type: 'image', mime: 'image/png', size: 2, created: T, data: btoa(String.fromCharCode(7, 7)) } } };
        entries = null;
      }
      await replaceIn(manifest, entries, apply);
      expect(await disk()).not.toEqual(before);
      expect(lsNow()).not.toEqual(lsBefore);
      const copy = await readMergeUndo();
      expect(copy && copy.kind).toBe('replace');
      await flush();
      await applyMergeUndo(/** @type {any} */ (copy), { idb: IDBAdapter, mediaStore: JournalMediaStore });
      await dropMergeUndo();
      await relaunch();
      const after = await disk();
      // the shared id's bytes are the backup's: one id is one photo, and Replace takes the backup's copy of it
      expect({ ...after, media: { ...after.media, 'm-shared': null } }).toEqual({ ...before, media: { ...before.media, 'm-shared': null } });
      expect(Object.keys(after.media).sort()).toEqual(Object.keys(before.media).sort());
      expect(lsNow()).toEqual(lsBefore);
    });
  }

  // The drafts stand in IndexedDB too (note-draft.js, 2026-12-27), and each start makes one of the key and that copy.
  for (const apply of ['v3', 'v2']) {
    it(`a note half written on the phone is not offered over the restored note, and is there again after Undo (${apply})`, async () => {
      const words = JSON.stringify({ v: 1, drafts: { ph1: { body: 'half a thought', ts: T } } }), now = () => localStorage.getItem(NOTE_DRAFT_KEY);
      localStorage.setItem(NOTE_DRAFT_KEY, words);
      await copyNoteDrafts();
      const v3 = v3File();
      const v2 = { app: 'VOTReader', exportVersion: 2, exportDate: '2026-10-02T00:00:00.000Z', data: {}, stores: FILE, media: {} };
      await replaceIn(apply === 'v3' ? v3.manifest : v2, v3.entries, apply);
      expect(now()).not.toContain('half a thought');
      const replaced = /** @type {string} */ (now());
      await bringBackNoteDrafts();
      expect(now()).not.toContain('half a thought');
      localStorage.setItem(NOTE_DRAFT_KEY, words);   // the browser died before that was on the disk
      await bringBackNoteDrafts();
      expect(now()).not.toContain('half a thought');
      const undo = async () => { await applyMergeUndo(/** @type {any} */ (await readMergeUndo()), { idb: IDBAdapter, mediaStore: JournalMediaStore }); };
      await undo();
      expect(now()).toBe(words);
      localStorage.setItem(NOTE_DRAFT_KEY, replaced);   // it died again, and the disk has the Replace, not yet its Undo
      await bringBackNoteDrafts();
      expect(now()).toContain('half a thought');

      // and where the database refuses the copy that one time
      localStorage.setItem(NOTE_DRAFT_KEY, replaced); await IDBAdapter.put('meta', NOTE_DRAFT_KEY, replaced);
      const put = IDBAdapter.put;
      const refuses = vi.spyOn(IDBAdapter, 'put').mockImplementation(async (s, k, v) => { if (k === NOTE_DRAFT_KEY) throw new Error('refused'); return put.call(IDBAdapter, s, k, v); });
      await undo(); refuses.mockRestore();
      await bringBackNoteDrafts();
      expect(now()).toContain('half a thought');
    });
  }

  it('Undo keeps every localStorage key a restore rewrites or drops', () => {
    for (const k of RESTORE_LS_KEYS_TOUCHED) expect(REPLACE_UNDO_LS_KEYS).toContain(k);
  });
});
