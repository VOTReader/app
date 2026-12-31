// @ts-nocheck — installs the bundle globals backup-flow.js and data-safety.js read
/* Every backup a reader ever made still opens (lw-data-11, 2026-12-02).
   ─────────────────────────────────────────────────────────────────────────────────
   The files in tools/fixtures/backups/ were written by the app's OWN old exporters, each run at its
   own commit on a seeded library (tools/fixtures/backups/gen/: a scratch copy of that commit, the
   seed through that commit's store writers, its Export run as it was): nothing in them is written by
   hand. Each one goes through today's Settings flows, with today's real stores under them:

     Check a backup  verifyBackupFile: the verdict, never a refusal, and the counts it names
     Replace         importPersonalData, answered "Replace": every record the file holds is on the
                     device after the reload, store by store, photos and voice notes byte for byte,
                     and nothing the phone held before is left in a store the file carried
     Merge           importPersonalData, answered "merge": every record of the file AND of the phone

   and the automatic snapshot (OPFS on the web, SnapshotStore.kt on the phone: the same string) through
   the boot Restore, which is the only way a reader reaches one.

   Counted here, not by the app's own counter, so a store the reader and the counter both forget
   cannot pass. What a format never carried is listed in NEVER_CARRIED and checked to be absent. */

import { Blob as NodeBlob, File as NodeFile, Buffer } from 'node:buffer';
import process from 'node:process';
globalThis.Blob = NodeBlob;
globalThis.File = NodeFile;
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const DIR = resolve(process.cwd(), 'tools/fixtures/backups');

/* The bundle's global scope: every module the app bundles, its exports as globals (what bundle-b/-d do). */
const utilMods = import.meta.glob(['./*.js', '!./*.test.js', '!./*.fixture.js'], { eager: true });
const storeMods = import.meta.glob(['../stores/*.js', '!../stores/*.test.js'], { eager: true });
const G = {};
for (const m of [...Object.values(storeMods), ...Object.values(utilMods)]) for (const [k, v] of Object.entries(m)) if (!(k in G)) G[k] = v;
const INSTALLED = [];
for (const [k, v] of Object.entries(G)) if (!(k in globalThis)) { globalThis[k] = v; INSTALLED.push(k); }

const { IDBAdapter, JournalMediaStore, createBackupFlow, hydrateAllStores, setStoreWriteFence, DataSafety, StorageHealth, snapshotTime, PlatformBridge } = G;
const ALL_STORES = Object.values(G).filter((v) => v && typeof v === 'object' && typeof v._resetForTests === 'function' && typeof v.whenSaved === 'function');

/* ── the files, and what each format never carried ── */
const FILES = {
  'v1-bea5877d6.json':         { written: 'bea5877d6 2026-05-27', kind: 'v1 JSON (every store a localStorage string)' },
  'v2-ef8834b90.json':         { written: 'ef8834b90 2026-06-02', kind: 'v2 JSON (stores + base64 media)' },
  'v3-33cbc23d3-first.votbak': { written: '33cbc23d3 2026-06-02', kind: 'v3 .votbak, the first' },
  'v3-a1b87380e-nocrc.votbak': { written: 'a1b87380e 2026-07-22', kind: 'v3 .votbak, the last without a checksum' },
  'v3-7bcef9e66-crc.votbak':   { written: '7bcef9e66 2026-09-25', kind: 'v3 .votbak with checksum, counts before countsVersion' },
  'v3-ea11d0f33-counts1.votbak': { written: 'ea11d0f33 2026-11-04', kind: 'v3 .votbak, countsVersion 1' },
  'v3-97bda7084-songs.votbak': { written: '97bda7084 2026-12-03', kind: 'v3 .votbak with song playlists, kept songs and Liked Songs (meta)' },
  'weekly-02424434d.json':     { written: '02424434d 2026-10-05', kind: 'weekly copy in Downloads (v2 JSON, weeklyCopy)' },
  'weekly-ea11d0f33.json':     { written: 'ea11d0f33 2026-11-04', kind: 'weekly copy in Downloads (v2 JSON, weeklyCopy)' },
};
const SNAPSHOTS = {
  'snapshot-02424434d.json': { written: '02424434d 2026-10-05' },
  'snapshot-ea11d0f33.json': { written: 'ea11d0f33 2026-11-04' },
};
/** The seeded photo and voice note, exactly as the generators wrote them. */
const SEEDED_MEDIA = {
  m_img: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 250, 0, 7]),
  m_aud: Buffer.from(new Uint8Array(4000).map((_, i) => i % 251)),
};

/* ── reading a file the way a person would count it ── */
const isMap = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** The stores block of a file: v1 from its localStorage strings, the rest from `stores` (a v3 manifest via the container). */
async function fileParts(name) {
  const bytes = readFileSync(resolve(DIR, name));
  if (bytes.subarray(0, 8).toString('latin1') === 'VOTBACK1') {
    const read = await G.readContainer(new NodeBlob([bytes]));
    const media = {};
    for await (const e of read.entries) media[e.meta.id] = Buffer.from(await e.blob.arrayBuffer());
    return { bytes, manifest: read.manifest, stores: read.manifest.stores, media };
  }
  const parsed = JSON.parse(bytes.toString('utf8'));
  let stores = parsed.stores;
  if (parsed.exportVersion === 1) {
    stores = {};
    for (const [k, v] of Object.entries(parsed.data)) {
      let x; try { x = JSON.parse(v); } catch (_e) { continue; }
      if (x && typeof x === 'object') stores[k] = x;
    }
  }
  const media = {};
  if (isMap(parsed.media)) for (const [id, m] of Object.entries(parsed.media)) media[id] = Buffer.from(m.data, 'base64');
  return { bytes, manifest: parsed, stores, media };
}

/** lw-data-17: the Liked Songs a file carries beside its stores (top-level meta, 11-26), and those on the device. */
const fileVotes = (f) => (f.manifest.meta && f.manifest.meta['song-votes']) || {};
const diskVotes = async () => (await IDBAdapter.get('meta', 'song-votes')) || {};

/** A store's records as ids: a person's count of what is in it. */
function recordIds(name, v) {
  if (v === undefined || v === null) return [];
  if (name === 'vot-annotations') return Object.values(v).flat().map((a) => 'ann:' + a.id);
  if (Array.isArray(v)) return v.map((x, i) => (x && typeof x === 'object' ? (x.id || x.key + '@' + (x.ts || i)) : String(x)));
  if (isMap(v) && Array.isArray(v.list)) return v.list.map((x) => x.id);
  if (['vot-notes', 'vot-prophecy-cards', 'vot-journal-index'].includes(name)) return Object.keys(v);
  return null;            // one value (settings, stats, a flag): compared field by field instead
}

/** Each top-level field the file holds is on disk with the same value (a store may add its own empty defaults). */
function expectFields(name, disk, file) {
  if (typeof file !== 'object' || file === null) { expect({ store: name, value: disk }).toEqual({ store: name, value: file }); return; }
  for (const k of Object.keys(file)) expect({ store: name, field: k, value: disk && disk[k] }).toEqual({ store: name, field: k, value: file[k] });
}

/* ── the device ── */
const deleteDb = (n) => new Promise((r) => { const q = indexedDB.deleteDatabase(n); q.onsuccess = q.onerror = q.onblocked = () => r(undefined); });
const flush = () => Promise.all(ALL_STORES.map((s) => s.whenSaved()));
async function relaunch() {
  await flush();
  setStoreWriteFence(false);
  ALL_STORES.forEach((s) => s._resetForTests());
  IDBAdapter._resetForTests();
  await hydrateAllStores();
  await flush();
}
async function wipe() {
  await flush();
  IDBAdapter._resetForTests();
  await deleteDb('votreader');
  await deleteDb('vot-merge-undo');
  await JournalMediaStore.pruneOrphans([]);
  localStorage.clear();
  ALL_STORES.forEach((s) => s._resetForTests());
  await hydrateAllStores();
  await flush();
}
/** The phone's own library before the file comes in: ids no file uses. */
const PHONE = {
  'vot-bookmarks': [{ id: 'bk_phone', hlKey: 'bible:genesis:1:1', label: 'Genesis 1:1', created: 5, updated: 5 }],
  'vot-annotations': { 'bible:genesis:1:1': [{ id: 'ann_phone', groupId: 'ann_phone', kind: 'highlight', color: 'yellow', start: 0, end: 2, text: 'In', created: 5, updated: 5 }] },
  'vot-journal': { list: [{ id: 'j_phone', title: 'Phone entry', blocks: [{ id: 'bp', type: 'image', mediaId: 'm_phone', caption: '' }], mood: null, tags: [], notebookIds: [], pinned: false, created: 5, updated: 5 }] },
};
const PHONE_MEDIA = Buffer.from([0x89, 0x50, 0x4e, 0x47, 9, 9]);
async function phoneLibrary() {
  for (const [k, v] of Object.entries(PHONE)) await IDBAdapter.put(k, 'v', v);
  await JournalMediaStore.put({ id: 'm_phone', type: 'image', blob: new NodeBlob([PHONE_MEDIA], { type: 'image/png' }), mime: 'image/png', size: PHONE_MEDIA.length, width: 1, height: 1, created: 5 });
  await relaunch();
}
async function disk(names) {
  const out = {};
  for (const n of names) out[n] = await IDBAdapter.get(n, 'v');
  return out;
}
async function diskMedia() {
  const out = {};
  for (const id of await JournalMediaStore.allIds()) out[id] = Buffer.from(await (await JournalMediaStore.get(id)).blob.arrayBuffer());
  return out;
}

/* ── the Settings flow, as the screen builds it ── */
let toasts; let report; let flowCtx;
function flowFor(name, answer) {
  const bytes = readFileSync(resolve(DIR, name));
  PlatformBridge.pickImportFile = async () => new NodeFile([bytes], name);
  return createBackupFlow(flowCtx = {
    busyRef: { current: false }, reloadPendingRef: { current: false }, reloadTimerRef: { current: 0 },
    setBusy: () => {}, setVerifyReport: (r) => { report = r; }, confirmImport: async () => answer, diagnosticLog: [],
  });
}
/** Run an import to its scheduled reload (the flow reloads the page; here: its reload timer is taken off the page,
    then a relaunch). Watched through the flow's own reload refs, never by redefining window.location: in the hook's
    fast pool (vmThreads) the global IS jsdom's window, whose location is unforgeable, and the redefine threw before
    every test (lw-data-11b, 2026-12-02). */
async function importAndReload(name, answer) {
  const flow = flowFor(name, answer);
  await flow.importPersonalData();
  const { reloadPendingRef, reloadTimerRef } = flowCtx;
  for (let i = 0; i < 400 && !reloadPendingRef.current; i++) await new Promise((r) => setTimeout(r, 25));
  expect({ file: name, reloadScheduled: reloadPendingRef.current && !!reloadTimerRef.current, toasts }).toMatchObject({ reloadScheduled: true });
  window.clearTimeout(reloadTimerRef.current);
  await relaunch();
}

beforeAll(() => {
  globalThis.__flushPersistState = () => {};
  globalThis.__freezePersistState = () => {};
});
beforeEach(async () => {
  toasts = []; report = null;
  globalThis.showToast = (o) => { toasts.push((o && (o.text || o.html)) || String(o)); return 'id'; };
  globalThis.hideToast = () => {};
  await wipe();
});
afterEach(() => { setStoreWriteFence(false); vi.restoreAllMocks(); });

describe('every backup a reader ever made still opens on today\'s build', () => {
  for (const [name, info] of Object.entries(FILES)) {
    describe(name + ' (' + info.kind + ', written by ' + info.written + ')', () => {
      it('Check a backup reads it and names what it holds', async () => {
        const f = await fileParts(name);
        await flowFor(name, true).verifyBackupFile();
        for (let i = 0; i < 200 && !report; i++) await new Promise((r) => setTimeout(r, 10));
        expect({ file: name, report: report && report.message, toasts }).toMatchObject({ report: expect.stringMatching(/^Backup from /) });
        expect(report.summary.mediaCount || 0).toBe(Object.keys(f.media).length);
        expect(report.summary.skippedStores || []).toEqual([]);
      }, 30000);

      it('Replace: every record of the file is on the device, store by store, photos and voice notes byte for byte', async () => {
        const f = await fileParts(name);
        await phoneLibrary();
        await importAndReload(name, true);
        const after = await disk(Object.keys(f.stores));
        for (const [store, value] of Object.entries(f.stores)) {
          if (store === 'vot-ann-migrated' || store === 'vot-journal-index') continue;   // kept by no build any more
          const ids = recordIds(store, value);
          if (ids) expect({ store, ids: recordIds(store, after[store]).sort() }).toEqual({ store, ids: [...ids].sort() });
          else expectFields(store, after[store], value);
        }
        const votes = await diskVotes();
        for (const [id, vote] of Object.entries(fileVotes(f))) expect({ likedSong: id, vote: votes[id] }).toEqual({ likedSong: id, vote });
        const media = await diskMedia();
        for (const [id, b] of Object.entries(f.media)) {
          expect(SEEDED_MEDIA[id]).toBeDefined();
          expect({ id, same: Buffer.compare(b, SEEDED_MEDIA[id]) === 0 }).toEqual({ id, same: true });        // the file holds what was seeded
          expect({ id, onDevice: !!media[id] && Buffer.compare(media[id], SEEDED_MEDIA[id]) === 0 }).toEqual({ id, onDevice: true });
        }
      }, 60000);

      it('Merge: every record of the file and every record of the phone', async () => {
        const f = await fileParts(name);
        await phoneLibrary();
        await importAndReload(name, 'merge');
        const after = await disk([...new Set([...Object.keys(f.stores), ...Object.keys(PHONE)])]);
        for (const [store, value] of Object.entries(f.stores)) {
          const ids = recordIds(store, value);
          if (!ids) continue;                             // one value: a merge keeps the newer of the two
          // backup-merge.js rule 9 and import-validators.js: the phone's own setup stays the phone's, and nothing keeps a journal index any more.
          if (G.MERGE_PHONE_ONLY.includes(store) || store === 'vot-journal-index') continue;
          const have = new Set(recordIds(store, after[store]));
          expect({ store, missing: ids.filter((x) => !have.has(x)) }).toEqual({ store, missing: [] });
        }
        for (const [store, value] of Object.entries(PHONE)) {
          const have = new Set(recordIds(store, after[store]));
          expect({ store, phoneMissing: recordIds(store, value).filter((x) => !have.has(x)) }).toEqual({ store, phoneMissing: [] });
        }
        const votes = await diskVotes();
        for (const [id, vote] of Object.entries(fileVotes(f))) expect({ likedSong: id, vote: votes[id] }).toEqual({ likedSong: id, vote });
        const media = await diskMedia();
        expect(Object.keys(media).sort()).toEqual([...new Set(['m_phone', ...Object.keys(f.media)])].sort());
      }, 60000);
    });
  }
});

describe('the automatic snapshots (OPFS / SnapshotStore.kt) restore on today\'s build', () => {
  for (const [name, info] of Object.entries(SNAPSHOTS)) {
    it(name + ' (written by ' + info.written + '): a library that came back empty gets every record back', async () => {
      const f = await fileParts(name);
      expect(f.manifest.media).toEqual([]);              // a snapshot never carried photos or voice notes
      const json = readFileSync(resolve(DIR, name), 'utf8');
      const snapName = 'snap-20261104-080000.json';
      const sink = { kind: 'android', save: async () => true, read: async () => json, clear: async () => true,
        list: async () => [{ name: snapName, at: snapshotTime(snapName), size: json.length }] };
      vi.spyOn(IDBAdapter, 'openInfo').mockReturnValue(null);
      DataSafety._resetForTests();
      StorageHealth.setDataMissing({ name: snapName, at: snapshotTime(snapName), then: {}, now: {} });
      try {
        const r = vi.fn();
        expect(await DataSafety.restoreMissing({ sink, reload: r })).toBe(true);
        expect(r).toHaveBeenCalledTimes(1);
        await relaunch();
        const after = await disk(Object.keys(f.stores));
        for (const [store, value] of Object.entries(f.stores)) {
          if (store === 'vot-journal-index') continue;   // kept by no build any more
          const ids = recordIds(store, value);
          if (ids) expect({ store, ids: recordIds(store, after[store]).sort() }).toEqual({ store, ids: [...ids].sort() });
          else expectFields(store, after[store], value);
        }
      } finally {
        StorageHealth.setDataMissing(null);
        DataSafety._resetForTests();
      }
    }, 60000);
  }
});

describe('what each format never carried', () => {
  it('the 12-03 file (97bda7084) carries the song playlists, kept songs and Liked Songs the 11-04 file lacks', async () => {
    const f = await fileParts('v3-97bda7084-songs.votbak');
    expect(f.stores['vot-audio-library'].songSets.map((s) => s.k)).toEqual(['theme:morning']);
    expect(f.stores['vot-audio-library'].songKept.length).toBe(2);
    expect(Object.keys(fileVotes(f)).sort()).toEqual(['0b7e44a1c9f3', '5a1f0c3e9b2d']);
    const old = await fileParts('v3-ea11d0f33-counts1.votbak');
    expect(old.stores['vot-audio-library'].songSets).toBeUndefined();
    expect(old.manifest.meta).toBeUndefined();
  });
  it('v1 never carried photos or voice notes (they lived in their own database), nor the stores added after 05-27', async () => {
    const f = await fileParts('v1-bea5877d6.json');
    expect(f.media).toEqual({});
    expect(Object.keys(f.stores).sort()).toEqual(['vot-annotations', 'vot-bookmarks', 'vot-history', 'vot-journal', 'vot-journal-notebooks',
      'vot-journal-stats', 'vot-links', 'vot-notebooks', 'vot-notes', 'vot-recent-nav', 'vot-state']);
  });
  it('the weekly copy and the snapshot never carried photos or voice notes', async () => {
    for (const n of ['weekly-02424434d.json', 'weekly-ea11d0f33.json']) expect((await fileParts(n)).manifest.media).toBeUndefined();
  });
});
