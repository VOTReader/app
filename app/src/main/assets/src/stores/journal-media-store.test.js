// @ts-nocheck — tests construct partial media records
/* JournalMediaStore — IDB-backed blob storage + orphan pruning.
   ────────────────────────────────────────────────────────────────
   This store uses its OWN IDB database (`vot-journal-media`,
   distinct from the main `votreader` database that idb-adapter
   serves). Tests need fake-indexeddb just like idb-adapter.test.js
   so the IIFE's internal `openDb()` resolves against an in-memory
   IDB instead of throwing.

   Test environment quirk: fake-indexeddb's structured-clone shim
   doesn't recognize jsdom's Blob — round-tripped blobs come back
   as empty `{}` objects, losing size + type + the instanceof check.
   Node's native Blob (`node:buffer`) round-trips correctly. The
   setup block below installs Node's Blob as the global before
   importing the store so its IIFE module-load + every test sees
   a working Blob type.

   The store closes its cached connection on versionchange so Clear All
   can delete this database. Per-test isolation is an UNCONDITIONAL wipe
   (allIds + delete), deliberately not `pruneOrphans([])`: prune is policy
   and the isolation reset must not be. journal-3 makes prune skip records
   carrying the `unlinked` marker, so a prune-based reset would silently
   stop clearing exactly the records these tests seed — and the leak would
   surface as a phantom failure in whichever case ran next in file order.
   An isolation reset may never share code with the thing under test.

   Per [[user-data-paramount]] orphan pruning is one of the most
   dangerous "user data deleter" surfaces in the app: a bug here
   silently deletes voice memos / captured images that the user
   trusted to be safe in their journal. The `pruneOrphans(set)`
   contract must:
     - Delete only blobs whose id is NOT in `set`.
     - Tolerate `set` containing unknown ids (they're just ignored).
     - Tolerate an empty `set` (deletes everything — used by Clear
       All Personal Data path).
     - Never throw on a malformed input (no `set` argument at all).
*/

import { Blob as NodeBlob } from 'node:buffer';
// Override jsdom's Blob with Node's native so fake-indexeddb's
// structured-clone shim preserves blob bytes + type on round-trip.
// MUST happen BEFORE fake-indexeddb/auto + before importing the
// store (whose IIFE captures the global Blob lazily, but openDb is
// also lazy so this is safe in practice).
/** @type {any} */ (globalThis).Blob = NodeBlob;

import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, beforeAll, afterEach, vi } from 'vitest';
import { JournalMediaStore } from './journal-media-store.js';

beforeAll(async () => {
  // One-time clean slate at suite start. After this the store's
  // private `_dbPromise` opens against the empty database and
  // holds the connection for the lifetime of the test process.
  await new Promise((resolve) => {
    const req = indexedDB.deleteDatabase('vot-journal-media');
    req.onsuccess = () => resolve(undefined);
    req.onerror = () => resolve(undefined);
    req.onblocked = () => resolve(undefined);
  });
});

// Per-test isolation: wipe every blob before each case so accumulated
// state from prior tests doesn't bleed into the next. Goes through the
// store's own delete path so the URL cache stays consistent with the
// underlying object store.
//
// NOT `pruneOrphans([])`, though it once was: prune carries policy
// (journal-3 makes it skip `unlinked` records) and an isolation reset
// must clear unconditionally, or the suite stops being isolated the day
// that policy changes.
beforeEach(async () => {
  await JournalMediaStore.abortImportReplace();
  var ids = await JournalMediaStore.allIds();
  await Promise.all(ids.map(function(id) { return JournalMediaStore.delete(id); }));
});

/* Helper: build a small Blob with deterministic bytes so we can
   assert size/type on round-trip without coupling to image/audio
   encoding. */
function makeBlob(bytes, type) {
  const buf = new Uint8Array(bytes);
  for (let i = 0; i < bytes; i++) buf[i] = i & 0xff;
  return new Blob([buf], { type });
}

/* ── Real image headers, for compressImage's size probe ─────────────────
   compressImage decides whether a resize hint can be applied WITHOUT
   upscaling by reading the source's own header. A blob of arbitrary bytes
   has no size to read, so these build the smallest genuinely valid headers
   for the two formats that carry every real case: a phone photo (JPEG) and
   a stitched screenshot (PNG). The parser under test reads these; nothing
   here is stubbed. */
function jpegHeader(w, h) {
  return new Uint8Array([
    0xFF, 0xD8,                                        // SOI
    0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46,    // APP0/JFIF, len 16
    0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xFF, 0xC0, 0x00, 0x11, 0x08,                      // SOF0, len 17, 8-bit
    (h >> 8) & 0xFF, h & 0xFF, (w >> 8) & 0xFF, w & 0xFF, 0x03,
    0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
  ]);
}
function pngHeader(w, h) {
  const u = new Uint8Array(24);
  u.set([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A], 0);
  const dv = new DataView(u.buffer);
  dv.setUint32(8, 13);                                 // IHDR length
  u.set([0x49, 0x48, 0x44, 0x52], 12);                 // 'IHDR'
  dv.setUint32(16, w);
  dv.setUint32(20, h);
  return u;
}
const jpegBlob = (w, h) => new Blob([jpegHeader(w, h)], { type: 'image/jpeg' });
/* A JPEG assembled from arbitrary segments, for the marker-walk cases below.
   SOI, the given segments in order, a frame header, EOI. */
function jpegOf(segments, w, h, sof) {
  const frame = [0xFF, sof || 0xC0, 0x00, 0x11, 0x08,
    (h >> 8) & 0xFF, h & 0xFF, (w >> 8) & 0xFF, w & 0xFF, 0x03,
    0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01];
  let flat = [0xFF, 0xD8];
  for (const seg of segments) flat = flat.concat(seg);
  return new Uint8Array(flat.concat(frame, [0xFF, 0xD9]));
}
/** An APP1 segment carrying [payload], length field included. */
function app1(payload) {
  const len = payload.length + 2;
  return [0xFF, 0xE1, (len >> 8) & 0xFF, len & 0xFF].concat(payload);
}
const jpegSegBlob = (segments, w, h, sof) => new Blob([jpegOf(segments, w, h, sof)], { type: 'image/jpeg' });


const pngBlob = (w, h) => new Blob([pngHeader(w, h)], { type: 'image/png' });

/* A createImageBitmap that behaves like a DECODER: it honours the resize
   hint it is handed, including by upscaling a source narrower than the hint,
   which is exactly what the spec mandates and what real Chromium does. The
   mock this replaces returned a fixed 1600x1200 whatever it was given, so
   the suite could only ever assert what was REQUESTED — never what a decoder
   does with it. That is how an upscale on every under-target photo passed
   4,509 tests. */
function decoderMock(srcW, srcH) {
  return vi.fn((_blob, opts) => {
    let w = srcW;
    let h = srcH;
    const rw = opts && opts.resizeWidth;
    const rh = opts && opts.resizeHeight;
    if (rw) { w = rw; h = Math.round(srcH * (rw / srcW)); }
    else if (rh) { h = rh; w = Math.round(srcW * (rh / srcH)); }
    return Promise.resolve({ width: w, height: h, close: vi.fn() });
  });
}

describe('JournalMediaStore — put() + get() round-trip', () => {
  it('stores a small image blob and reads it back with same size/type', async () => {
    const blob = makeBlob(128, 'image/jpeg');
    const id = await JournalMediaStore.put({ id: 'm_test_1', type: 'image', blob });
    expect(id).toBe('m_test_1');

    const rec = await JournalMediaStore.get('m_test_1');
    expect(rec).not.toBeNull();
    expect(rec.id).toBe('m_test_1');
    expect(rec.type).toBe('image');
    expect(rec.blob).toBeInstanceOf(Blob);
    expect(rec.blob.size).toBe(128);
    expect(rec.blob.type).toBe('image/jpeg');
  });

  it('auto-generates an id when not provided', async () => {
    const blob = makeBlob(64, 'audio/webm');
    const id = await JournalMediaStore.put({ type: 'audio', blob });
    expect(id).toMatch(/^m_\d+_[a-z0-9]+$/);

    const rec = await JournalMediaStore.get(id);
    expect(rec.type).toBe('audio');
    expect(rec.blob.size).toBe(64);
  });

  it('stamps `size` and `mime` from the blob when absent', async () => {
    const blob = makeBlob(200, 'audio/mp4');
    await JournalMediaStore.put({ id: 'm_stamp', type: 'audio', blob });
    const rec = await JournalMediaStore.get('m_stamp');
    expect(rec.size).toBe(200);
    expect(rec.mime).toBe('audio/mp4');
  });

  it('a blob stored without a type (an older restore) reads back as its own mime', async () => {
    const id = await JournalMediaStore.put({ type: 'audio', mime: 'audio/webm', blob: new Blob(['abc']) });
    const rec = await JournalMediaStore.get(id);
    expect(rec.blob.type).toBe('audio/webm');
    expect(rec.blob.size).toBe(3);
  });

  it('rejects when blob is missing', async () => {
    /** @type {any} */
    const bad = { id: 'm_x', type: 'image' };
    await expect(JournalMediaStore.put(bad)).rejects.toThrow(/Invalid media record/);
  });

  it('rejects when type is missing', async () => {
    /** @type {any} */
    const bad = { id: 'm_y', blob: makeBlob(10, 'image/jpeg') };
    await expect(JournalMediaStore.put(bad)).rejects.toThrow(/Invalid media record/);
  });

  it('get() returns null for an unknown id', async () => {
    const rec = await JournalMediaStore.get('m_never');
    expect(rec).toBeNull();
  });

  it('get() returns null for a falsy id', async () => {
    expect(await JournalMediaStore.get(null)).toBeNull();
    expect(await JournalMediaStore.get(undefined)).toBeNull();
    expect(await JournalMediaStore.get('')).toBeNull();
  });
});

describe('JournalMediaStore — delete()', () => {
  it('removes the entry (subsequent get() returns null)', async () => {
    await JournalMediaStore.put({ id: 'm_del', type: 'image', blob: makeBlob(32, 'image/jpeg') });
    expect(await JournalMediaStore.get('m_del')).not.toBeNull();

    await JournalMediaStore.delete('m_del');
    expect(await JournalMediaStore.get('m_del')).toBeNull();
  });

  it('is idempotent on unknown id', async () => {
    await expect(JournalMediaStore.delete('m_never')).resolves.toBeUndefined();
  });

  it('is a no-op on falsy id', async () => {
    await expect(JournalMediaStore.delete(null)).resolves.toBeUndefined();
    await expect(JournalMediaStore.delete(undefined)).resolves.toBeUndefined();
    await expect(JournalMediaStore.delete('')).resolves.toBeUndefined();
  });
});

describe('JournalMediaStore — allIds()', () => {
  it('returns an empty array when the store is empty', async () => {
    const ids = await JournalMediaStore.allIds();
    expect(ids).toEqual([]);
  });

  it('returns the ids of all stored media', async () => {
    await JournalMediaStore.put({ id: 'm_a', type: 'image', blob: makeBlob(16, 'image/jpeg') });
    await JournalMediaStore.put({ id: 'm_b', type: 'audio', blob: makeBlob(16, 'audio/webm') });
    await JournalMediaStore.put({ id: 'm_c', type: 'image', blob: makeBlob(16, 'image/jpeg') });

    const ids = await JournalMediaStore.allIds();
    expect(new Set(ids)).toEqual(new Set(['m_a', 'm_b', 'm_c']));
  });
});

describe('JournalMediaStore — atomic import replacement', () => {
  it('keeps staged records invisible and abort preserves the live set', async () => {
    await JournalMediaStore.put({ id: 'old', type: 'image', blob: makeBlob(8, 'image/jpeg') });
    await JournalMediaStore.beginImportReplace();
    await JournalMediaStore.stageImportRecord({ id: 'new', type: 'audio', blob: makeBlob(12, 'audio/webm') });

    expect(await JournalMediaStore.allIds()).toEqual(['old']);
    expect(await JournalMediaStore.get('new')).toBeNull();

    await JournalMediaStore.abortImportReplace();
    expect(await JournalMediaStore.allIds()).toEqual(['old']);
  });

  it('commits the fully staged set as an exact replacement', async () => {
    await JournalMediaStore.put({ id: 'stale', type: 'image', blob: makeBlob(8, 'image/jpeg') });
    await JournalMediaStore.beginImportReplace();
    await JournalMediaStore.stageImportRecord({ id: 'm1', type: 'image', blob: makeBlob(16, 'image/png') });
    await JournalMediaStore.stageImportRecord({ id: 'm2', type: 'audio', blob: makeBlob(24, 'audio/webm') });

    await JournalMediaStore.commitImportReplace();

    expect(new Set(await JournalMediaStore.allIds())).toEqual(new Set(['m1', 'm2']));
    expect(await JournalMediaStore.get('stale')).toBeNull();
    expect((await JournalMediaStore.get('m1')).blob.size).toBe(16);
    expect((await JournalMediaStore.get('m2')).blob.size).toBe(24);
  });

  it('merge commit lands staged records by id without deleting existing media', async () => {
    await JournalMediaStore.put({ id: 'keep', type: 'image', blob: makeBlob(8, 'image/jpeg') });
    await JournalMediaStore.put({ id: 'overwrite', type: 'image', blob: makeBlob(8, 'image/jpeg') });
    await JournalMediaStore.beginImportReplace();
    await JournalMediaStore.stageImportRecord({ id: 'overwrite', type: 'image', blob: makeBlob(16, 'image/png') });
    await JournalMediaStore.stageImportRecord({ id: 'added', type: 'audio', blob: makeBlob(24, 'audio/webm') });

    await JournalMediaStore.commitImportMerge();

    expect(new Set(await JournalMediaStore.allIds())).toEqual(new Set(['keep', 'overwrite', 'added']));
    expect((await JournalMediaStore.get('overwrite')).blob.size).toBe(16); // staged copy wins by id
    expect((await JournalMediaStore.get('keep')).blob.size).toBe(8);      // untouched
    // Staging emptied — a later exact replace can't resurrect these records.
    await JournalMediaStore.commitImportReplace();
    expect(await JournalMediaStore.allIds()).toEqual([]);
  });

  it('W7: a replace whose staging came up short (a second tab swept it) keeps live media and merges what is left', async () => {
    await JournalMediaStore.put({ id: 'live', type: 'image', blob: makeBlob(8, 'image/jpeg') });
    await JournalMediaStore.beginImportReplace();
    await JournalMediaStore.stageImportRecord({ id: 'm1', type: 'image', blob: makeBlob(16, 'image/png') });
    await JournalMediaStore.stageImportRecord({ id: 'm2', type: 'audio', blob: makeBlob(24, 'audio/webm') });
    await JournalMediaStore.abortImportReplace();          // the other tab's boot sweep
    await JournalMediaStore.stageImportRecord({ id: 'm3', type: 'image', blob: makeBlob(32, 'image/png') });

    const res = await JournalMediaStore.commitImportReplace(3);

    expect(res).toEqual({ mode: 'merge', landed: 1 });
    expect(new Set(await JournalMediaStore.allIds())).toEqual(new Set(['live', 'm3']));
  });

  it('W7: a replace with every staged record present still lands as an exact replacement', async () => {
    await JournalMediaStore.put({ id: 'stale', type: 'image', blob: makeBlob(8, 'image/jpeg') });
    await JournalMediaStore.beginImportReplace();
    await JournalMediaStore.stageImportRecord({ id: 'm1', type: 'image', blob: makeBlob(16, 'image/png') });

    expect(await JournalMediaStore.commitImportReplace(1)).toEqual({ mode: 'replace', landed: 1 });
    expect(await JournalMediaStore.allIds()).toEqual(['m1']);
  });
});

/* 2026-10-11: two readwrite transactions left uncommitted at a kill make the WebView
   destroy the origin's whole IndexedDB (stores/idb-chunks.js header). Every write path
   here commits explicitly once its last request is queued, so a page that freezes right
   after cannot leave one open. */
describe('JournalMediaStore — every write commits explicitly', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('put, delete, staging, clearing and the import commit each call commit()', async () => {
    const commit = vi.spyOn(IDBTransaction.prototype, 'commit');
    await JournalMediaStore.put({ id: 'c1', type: 'image', blob: makeBlob(8, 'image/jpeg') });
    expect(commit).toHaveBeenCalledTimes(1);
    await JournalMediaStore.delete('c1');
    expect(commit).toHaveBeenCalledTimes(2);
    await JournalMediaStore.beginImportReplace();
    await JournalMediaStore.stageImportRecord({ id: 'c2', type: 'image', blob: makeBlob(8, 'image/jpeg') });
    expect(commit).toHaveBeenCalledTimes(4);
    await JournalMediaStore.commitImportReplace();
    expect(commit).toHaveBeenCalledTimes(5);
    expect(await JournalMediaStore.allIds()).toEqual(['c2']);
  });
});

describe('JournalMediaStore — pruneOrphans() — the user-data deleter contract', () => {
  beforeEach(async () => {
    // Seed three media records before each pruneOrphans test.
    await JournalMediaStore.put({ id: 'm1', type: 'image', blob: makeBlob(8, 'image/jpeg') });
    await JournalMediaStore.put({ id: 'm2', type: 'audio', blob: makeBlob(8, 'audio/webm') });
    await JournalMediaStore.put({ id: 'm3', type: 'image', blob: makeBlob(8, 'image/jpeg') });
  });

  it('deletes unreferenced media, keeps referenced (the canonical case)', async () => {
    // Only m1 is referenced — m2 and m3 are orphans.
    const removed = await JournalMediaStore.pruneOrphans(['m1']);
    expect(removed).toBe(2);

    expect(await JournalMediaStore.get('m1')).not.toBeNull();
    expect(await JournalMediaStore.get('m2')).toBeNull();
    expect(await JournalMediaStore.get('m3')).toBeNull();
  });

  it('keeps every blob when all are referenced', async () => {
    const removed = await JournalMediaStore.pruneOrphans(['m1', 'm2', 'm3']);
    expect(removed).toBe(0);

    expect(await JournalMediaStore.get('m1')).not.toBeNull();
    expect(await JournalMediaStore.get('m2')).not.toBeNull();
    expect(await JournalMediaStore.get('m3')).not.toBeNull();
  });

  it('deletes everything when the referenced list is empty', async () => {
    // The "Clear All Personal Data" path — wipes every blob.
    const removed = await JournalMediaStore.pruneOrphans([]);
    expect(removed).toBe(3);

    expect(await JournalMediaStore.get('m1')).toBeNull();
    expect(await JournalMediaStore.get('m2')).toBeNull();
    expect(await JournalMediaStore.get('m3')).toBeNull();
  });

  /* R3 — journal-3 (b). The load-bearing RED of this batch: it fails on a
     VALUE, not on a missing symbol.

     P3, the loss this closes: `persistRecording` awaits `put`, then calls
     `onSave({mediaId})` for the editor to autosave into the entry. A crash
     between those two leaves a media record no entry references. Four seconds
     after the next boot the sweep prunes it — correctly by its own lights,
     because it cannot tell "the owner was deleted" from "the link never
     landed". The `unlinked` marker is exactly the bit that distinguishes
     them, so prune must leave a marked record alone and let the Hub offer it
     back. Per [[user-data-paramount]] this is the difference between a memo
     the user can recover with one tap and one that is simply gone. */
  it('R3: leaves an unreferenced record carrying the unlinked marker (a link that never landed)', async () => {
    await JournalMediaStore.put({ id: 'm_unlinked', type: 'audio', blob: makeBlob(8, 'audio/webm'), unlinked: true });
    const removed = await JournalMediaStore.pruneOrphans([]);

    expect(removed).toBe(3);                                        // m1/m2/m3 only
    expect(await JournalMediaStore.allIds()).toEqual(['m_unlinked']);
    expect((await JournalMediaStore.get('m_unlinked')).unlinked).toBe(true);
  });

  /* R4 — journal-3 (b). Weaker RED than R3 (a missing method, not a wrong
     value), but it pins the AND: the authoritative test for "unclaimed" is
     marker AND unreferenced, never the marker alone. The marker is written in
     one transaction and cleared in another, so it can go stale; AND-ing it
     with the referenced set the sweep already computes makes a failed
     markLinked cost nothing. */
  it('R4: unclaimed() returns marked-and-unreferenced only', async () => {
    await JournalMediaStore.put({ id: 'm_unlinked', type: 'audio', blob: makeBlob(8, 'audio/webm'), unlinked: true });
    await JournalMediaStore.put({ id: 'm_claimed', type: 'audio', blob: makeBlob(8, 'audio/webm'), unlinked: true });

    const out = await JournalMediaStore.unclaimed(['m_claimed']);

    expect(out.map(function(r) { return r.id; })).toEqual(['m_unlinked']);
    // m2 is an ordinary unmarked orphan — prune's business, never the banner's.
    expect(out.some(function(r) { return r.id === 'm2'; })).toBe(false);
    // Metadata projection, no blobs: the banner needs duration to render a row.
    expect(out[0].duration === undefined || typeof out[0].duration === 'number').toBe(true);
    expect(out[0].blob).toBeUndefined();
    expect(out[0].unlinked).toBe(true);
  });

  it('STORE-2: never prunes a record created AT/AFTER the sweep cutoff (TOCTOU guard)', async () => {
    // A photo captured AFTER the boot sweep's synchronous snapshot but read by
    // the async prune pass: durable in IDB, absent from `referencedIds`. Without
    // the cutoff it would be reclaimed (data loss). Stamp it in the far future to
    // stand in for "newer than the sweep started".
    await JournalMediaStore.put({ id: 'm_fresh', type: 'image', blob: makeBlob(8, 'image/jpeg'), created: 9_000_000_000_000 });
    const cutoff = 8_000_000_000_000; // after m1/m2/m3 (real now), before m_fresh
    const removed = await JournalMediaStore.pruneOrphans([], cutoff);
    expect(removed).toBe(3);                                         // m1/m2/m3 (pre-cutoff, unreferenced) pruned
    expect(await JournalMediaStore.get('m_fresh')).not.toBeNull();   // post-cutoff blob SURVIVES
    expect(await JournalMediaStore.get('m1')).toBeNull();
  });

  it('STORE-2: omitting the cutoff keeps the legacy prune-all-unreferenced behavior', async () => {
    await JournalMediaStore.put({ id: 'm_fresh', type: 'image', blob: makeBlob(8, 'image/jpeg'), created: 9_000_000_000_000 });
    const removed = await JournalMediaStore.pruneOrphans([]);        // no cutoff → no time guard
    expect(removed).toBe(4);                                         // m1/m2/m3 + m_fresh all pruned
    expect(await JournalMediaStore.get('m_fresh')).toBeNull();
  });

  it('does not crash when the referenced list includes unknown ids', async () => {
    // The set has 'm_never' which doesn't exist + 'm1' which does.
    // The unknown id is just ignored on the filter side; m2+m3 still get
    // deleted because they're not in the referenced set.
    const removed = await JournalMediaStore.pruneOrphans(['m1', 'm_never']);
    expect(removed).toBe(2);

    expect(await JournalMediaStore.get('m1')).not.toBeNull();
    expect(await JournalMediaStore.get('m2')).toBeNull();
    expect(await JournalMediaStore.get('m3')).toBeNull();
  });

  it('handles a null/undefined referenced list as if it were empty (delete all)', async () => {
    // The store guards with `(referencedIds || []).forEach(...)` so the
    // empty-array branch fires when callers pass null/undefined. This
    // is the documented behavior — important to pin because a wrong-shape
    // payload (e.g. JournalStore.collectAllMediaIds returning undefined
    // during a pending/degraded state) must NOT silently wipe every blob.
    // The current behavior IS "wipe everything" — if that changes to
    // be defensive (return early on null/undefined), this test will
    // need updating intentionally.
    /** @type {any} */
    const noList = null;
    const removed = await JournalMediaStore.pruneOrphans(noList);
    expect(removed).toBe(3);
  });
});

describe('JournalMediaStore — list() metadata-only reads', () => {
  it('returns metadata for every record without the blob field', async () => {
    await JournalMediaStore.put({ id: 'm_a', type: 'image', blob: makeBlob(64, 'image/jpeg') });
    await JournalMediaStore.put({ id: 'm_b', type: 'audio', blob: makeBlob(128, 'audio/webm') });

    const meta = await JournalMediaStore.list();
    expect(meta.length).toBe(2);
    const byId = Object.fromEntries(meta.map(m => [m.id, m]));
    expect(byId.m_a.type).toBe('image');
    expect(byId.m_a.size).toBe(64);
    expect(byId.m_a.mime).toBe('image/jpeg');
    // Crucially — no blob field on the metadata-only shape.
    expect(byId.m_a.blob).toBeUndefined();
    expect(byId.m_b.size).toBe(128);
    expect(byId.m_b.blob).toBeUndefined();
  });

  it('returns an empty array when the store is empty', async () => {
    const meta = await JournalMediaStore.list();
    expect(meta).toEqual([]);
  });
});

describe('JournalMediaStore — mediaId()', () => {
  it('returns a fresh unique id each call', () => {
    const a = JournalMediaStore.mediaId();
    const b = JournalMediaStore.mediaId();
    expect(a).toMatch(/^m_\d+_[a-z0-9]+$/);
    expect(a).not.toBe(b);
  });
});

describe('JournalMediaStore — objectUrl LRU cap (PERF2)', () => {
  it('evicts + revokes the least-recently-used URL once over the cap', async () => {
    const revoked = [];
    let n = 0;
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    URL.createObjectURL = () => 'blob:vot-' + (++n);
    URL.revokeObjectURL = (u) => { revoked.push(u); };
    try {
      // 30 distinct media > the 24-entry cap → the 6 oldest URLs are evicted + revoked
      // (each pins a blob in heap; the old code never freed one without a delete()).
      for (let i = 0; i < 30; i++) {
        await JournalMediaStore.put({ id: 'lru' + i, type: 'image', blob: new Blob([new Uint8Array([i & 255])]) });
      }
      expect(revoked.length).toBe(6);
      // Eviction is invisible: the blob is still in IDB, so objectUrl re-creates a URL.
      const url = await JournalMediaStore.objectUrl('lru0');
      expect(typeof url).toBe('string');
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
    }
  });

  it('releaseObjectUrls revokes every cached URL, empties the cache, and stays regenerable', async () => {
    // The memory-trim purge (window.__onTrimMemory → releaseObjectUrls). Each
    // cached URL pins a blob in heap; on an OS memory-pressure signal we revoke
    // them all. It must be a CACHE DROP (objectUrl re-creates from IDB), not data
    // loss, and must report how many it freed.
    const revoked = [];
    let n = 0;
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    URL.createObjectURL = () => 'blob:trim-' + (++n);
    URL.revokeObjectURL = (u) => { revoked.push(u); };
    try {
      // Clean slate, unconditional — same reason as the beforeEach above.
      var seeded = await JournalMediaStore.allIds();
      await Promise.all(seeded.map(function(id) { return JournalMediaStore.delete(id); }));
      await JournalMediaStore.put({ id: 't1', type: 'image', blob: new Blob([new Uint8Array([1])]) });
      await JournalMediaStore.put({ id: 't2', type: 'image', blob: new Blob([new Uint8Array([2])]) });
      const u1 = await JournalMediaStore.objectUrl('t1'); // populate the LRU
      const u2 = await JournalMediaStore.objectUrl('t2');
      expect(typeof u1).toBe('string');
      expect(typeof u2).toBe('string');

      const freed = JournalMediaStore.releaseObjectUrls();
      expect(freed).toBe(2);                 // reported both
      expect(revoked).toContain(u1);         // revoked both cached URLs
      expect(revoked).toContain(u2);

      // Regenerable: a fresh objectUrl() call re-creates a NEW url from IDB —
      // the blob was never deleted, only its in-memory URL dropped.
      const u1b = await JournalMediaStore.objectUrl('t1');
      expect(typeof u1b).toBe('string');
      expect(u1b).not.toBe(u1);

      // A second release with nothing new cached reports 0 (the fresh u1b aside).
      expect(JournalMediaStore.releaseObjectUrls()).toBe(1);
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
    }
  });
});

/* W17 (sweep 10-13): the 24-entry LRU and the Android memory-trim purge revoked
   URLs that mounted photo and memo blocks were still showing or playing (an entry
   with more than 24 media showed broken images; a trim could kill a memo mid-play),
   a re-put (markLinked) leaked the URL it replaced, and two first reads of one id
   minted two URLs. A block now HOLDS its URL (acquireUrl/releaseUrl): eviction and
   the trim skip held ids; a forced drop (delete, Clear All, import) tells holders
   through subscribeUrls so they fetch a fresh one. */
describe('JournalMediaStore — a URL on screen is never revoked under it (W17)', () => {
  let created; let revoked; let n; let origCreate; let origRevoke;
  beforeEach(() => {
    JournalMediaStore.releaseObjectUrls();
    created = []; revoked = []; n = 0;
    origCreate = URL.createObjectURL; origRevoke = URL.revokeObjectURL;
    URL.createObjectURL = () => { const u = 'blob:w17-' + (++n); created.push(u); return u; };
    URL.revokeObjectURL = (u) => { revoked.push(u); };
  });
  afterEach(() => {
    URL.createObjectURL = origCreate; URL.revokeObjectURL = origRevoke;
  });
  const live = () => created.filter((u) => !revoked.includes(u));

  it('a held URL outlives the LRU cap; unheld ones are evicted instead', async () => {
    await JournalMediaStore.put({ id: 'held0', type: 'image', blob: makeBlob(4, 'image/jpeg') });
    const u0 = await JournalMediaStore.acquireUrl('held0');
    try {
      for (let i = 0; i < 30; i++) {
        await JournalMediaStore.put({ id: 'w17lru' + i, type: 'image', blob: makeBlob(4, 'image/jpeg') });
      }
      expect(revoked).not.toContain(u0);
      expect(revoked.length).toBe(7);                     // 31 cached, 24 kept: the 7 oldest UNHELD went
      expect(await JournalMediaStore.objectUrl('held0')).toBe(u0);
    } finally { JournalMediaStore.releaseUrl('held0'); }
  });

  it('the memory-trim purge spares held URLs and frees the rest', async () => {
    await JournalMediaStore.put({ id: 'tA', type: 'audio', blob: makeBlob(4, 'audio/webm') });
    await JournalMediaStore.put({ id: 'tB', type: 'image', blob: makeBlob(4, 'image/jpeg') });
    const uA = await JournalMediaStore.acquireUrl('tA');            // a memo playing
    const uB = await JournalMediaStore.objectUrl('tB');
    try {
      expect(JournalMediaStore.releaseObjectUrls()).toBe(1);
      expect(revoked).toEqual([uB]);
      expect(await JournalMediaStore.objectUrl('tA')).toBe(uA);
    } finally { JournalMediaStore.releaseUrl('tA'); }
  });

  it('a re-put of a cached id (markLinked) leaves one live URL, not two', async () => {
    await JournalMediaStore.put({ id: 'rp1', type: 'audio', blob: makeBlob(4, 'audio/webm'), unlinked: true });
    await JournalMediaStore.markLinked('rp1');                       // get + put the same record again
    expect(live().length).toBe(1);
    expect(await JournalMediaStore.objectUrl('rp1')).toBe(live()[0]);
  });

  /* lw-data-13 refuter round 1: the memo draft puts a 4 s snapshot, then the
     finished take under the same id. Keeping the cached URL on that re-put
     played the 4 s snapshot of a longer take until reload. New bytes, new URL;
     only markLinked (same bytes) keeps it. */
  it('a re-put with NEW bytes replaces the cached URL (old revoked, holders told); markLinked then keeps it', async () => {
    const urlBlob = new Map();
    URL.createObjectURL = (b) => { const u = 'blob:w17-' + (++n); created.push(u); urlBlob.set(u, b); return u; };
    const heard = [];
    const off = JournalMediaStore.subscribeUrls((ids) => { heard.push(...ids); });
    try {
      await JournalMediaStore.put({ id: 'dr1', type: 'audio', blob: makeBlob(4, 'audio/webm'), unlinked: true, draftFor: 'e1' });
      const u1 = await JournalMediaStore.acquireUrl('dr1');
      await JournalMediaStore.put({ id: 'dr1', type: 'audio', blob: makeBlob(9, 'audio/webm'), unlinked: true, draftFor: 'e1' });
      const u2 = await JournalMediaStore.objectUrl('dr1');
      expect(u2).not.toBe(u1);
      expect(urlBlob.get(u2).size).toBe(9);
      expect(revoked).toContain(u1);
      expect(heard).toContain('dr1');
      expect(live()).toEqual([u2]);
      await JournalMediaStore.markLinked('dr1');                     // same bytes: keeps its URL
      expect(await JournalMediaStore.objectUrl('dr1')).toBe(u2);
      expect(live()).toEqual([u2]);
    } finally { off(); JournalMediaStore.releaseUrl('dr1'); }
  });

  it('two first reads of one id share one URL', async () => {
    await JournalMediaStore.put({ id: 'cc1', type: 'image', blob: makeBlob(4, 'image/jpeg') });
    JournalMediaStore.releaseObjectUrls();
    created.length = 0; revoked.length = 0;
    const [a, b] = await Promise.all([JournalMediaStore.objectUrl('cc1'), JournalMediaStore.objectUrl('cc1')]);
    expect(a).toBe(b);
    expect(live()).toEqual([a]);
  });

  it('a forced drop tells the holders: delete names the id, an import commit names every dropped id', async () => {
    const heard = [];
    const off = JournalMediaStore.subscribeUrls((ids) => { heard.push(ids.slice().sort()); });
    try {
      await JournalMediaStore.put({ id: 'fd1', type: 'image', blob: makeBlob(4, 'image/jpeg') });
      await JournalMediaStore.put({ id: 'fd2', type: 'image', blob: makeBlob(4, 'image/jpeg') });
      await JournalMediaStore.delete('fd1');
      expect(heard).toEqual([['fd1']]);
      await JournalMediaStore.beginImportReplace();
      await JournalMediaStore.stageImportRecord({ id: 'fd2', type: 'image', blob: makeBlob(8, 'image/jpeg') });
      await JournalMediaStore.commitImportReplace();
      expect(heard[1]).toContain('fd2');
    } finally { off(); }
  });

  it('releaseUrl below zero is harmless and an unheld id is evictable again', async () => {
    JournalMediaStore.releaseUrl('never-held');
    await JournalMediaStore.put({ id: 'rel1', type: 'image', blob: makeBlob(4, 'image/jpeg') });
    const u = await JournalMediaStore.acquireUrl('rel1');
    JournalMediaStore.releaseUrl('rel1');
    JournalMediaStore.releaseUrl('rel1');
    expect(JournalMediaStore.releaseObjectUrls()).toBe(1);
    expect(revoked).toEqual([u]);
  });
});

describe('JournalMediaStore — compressImage() (journal-5: decode-time downscale + byte ceiling)', () => {
  /** @type {any} */
  let fakeCanvas;
  /** @type {any} */
  let createElementSpy;

  /** Stub document.createElement('canvas') so encodeFrom's draw+encode step
   *  is observable without a real 2D context (jsdom has none). */
  function installFakeCanvas() {
    fakeCanvas = {
      width: 0, height: 0,
      getContext: vi.fn(() => ({ drawImage: vi.fn() })),
      toBlob: vi.fn((cb) => cb(new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }))),
    };
    const realCreate = document.createElement.bind(document);
    createElementSpy = vi.spyOn(document, 'createElement').mockImplementation((tag) => {
      if (tag === 'canvas') return fakeCanvas;
      return realCreate(tag);
    });
  }

  afterEach(() => {
    if (createElementSpy) { createElementSpy.mockRestore(); createElementSpy = null; }
    delete /** @type {any} */ (globalThis).createImageBitmap;
  });

  it('REPRO: passes resizeWidth + resizeQuality to createImageBitmap so the decoder never builds the full-resolution bitmap', async () => {
    installFakeCanvas();
    const cib = decoderMock(3000, 2250);
    /** @type {any} */ (globalThis).createImageBitmap = cib;

    // A source comfortably larger than maxDim on BOTH axes — the case where
    // the hint is unambiguously a downscale.
    await JournalMediaStore.compressImage(jpegBlob(3000, 2250), { maxDim: 1600, quality: 0.8 });

    expect(cib).toHaveBeenCalledTimes(1);
    const optsArg = cib.mock.calls[0][1];
    expect(optsArg.resizeWidth).toBe(1600);
    expect(optsArg.resizeQuality).toBe('high');
    // Orientation correction is still requested on the primary attempt.
    expect(optsArg.imageOrientation).toBe('from-image');
  });

  it('a decode that came back at full size anyway is downscaled, never refused', async () => {
    installFakeCanvas();
    // A 50 MP shot's raw dimensions, as if the resize hint had no effect: an
    // old host silently ignoring it, or a format headerPixelSize cannot read.
    //
    // journal-5 REJECTED this, with `terminal` set so nothing fell back — the
    // attach was dropped and the reader saw "Couldn’t save that photo. Try again." A
    // post-decode ceiling cannot prevent the allocation it names, because the
    // bitmap already exists when it fires; all it can do is refuse an image
    // the app is holding. Pre-journal-5 main accepted anything decodable and
    // downscaled it, which is what this asserts. The guard that actually
    // prevents the allocation runs before the decode and is journal-8.
    const bmp = { width: 8160, height: 6120, close: vi.fn() };
    /** @type {any} */ (globalThis).createImageBitmap = vi.fn().mockResolvedValue(bmp);

    const out = await JournalMediaStore.compressImage(makeBlob(10, 'image/jpeg'), { maxDim: 1600, quality: 0.8 });

    expect(out.width).toBe(1600);
    expect(out.height).toBe(1200);
    expect(bmp.close).toHaveBeenCalledTimes(1);   // still released, not leaked
  });

  it('a 12000x1000 panorama is accepted and downscaled, not rejected', async () => {
    installFakeCanvas();
    // The shape the conservative hint rule cannot optimise: the SHORT edge is
    // under maxDim, so no hint is applied and the decode is the full 12 Mpx.
    // 12 Mpx is over the ceiling journal-5 added, so this exact image was
    // refused on that branch. A new refusal of an image the app previously
    // took is user-content loss, and it is invisible to the person it happens
    // to (Architect, 2026-09-04).
    const cib = decoderMock(12000, 1000);
    /** @type {any} */ (globalThis).createImageBitmap = cib;

    const out = await JournalMediaStore.compressImage(jpegBlob(12000, 1000), { maxDim: 1600, quality: 0.8 });

    expect((cib.mock.calls[0][1] || {}).resizeWidth).toBeUndefined();  // un-hinted, as on main
    expect(out.width).toBe(1600);
    expect(out.height).toBe(133);
  });

  it('a properly downscaled bitmap (within the ceiling) still succeeds end to end', async () => {
    installFakeCanvas();
    const bmp = { width: 1600, height: 1200, close: vi.fn() };
    /** @type {any} */ (globalThis).createImageBitmap = vi.fn().mockResolvedValue(bmp);

    const out = await JournalMediaStore.compressImage(jpegBlob(3000, 2250), { maxDim: 1600, quality: 0.8 });

    expect(out.width).toBe(1600);
    expect(out.height).toBe(1200);
    expect(out.blob.type).toBe('image/jpeg');
    expect(bmp.close).toHaveBeenCalledTimes(1);
  });

  it('the imageOrientation retry (unsupported option) keeps the resize hint, only dropping orientation', async () => {
    installFakeCanvas();
    const bmp = { width: 1600, height: 1200, close: vi.fn() };
    const cib = vi.fn()
      .mockRejectedValueOnce(new Error('imageOrientation unsupported'))
      .mockResolvedValueOnce(bmp);
    /** @type {any} */ (globalThis).createImageBitmap = cib;

    await JournalMediaStore.compressImage(jpegBlob(3000, 2250), { maxDim: 1600, quality: 0.8 });

    expect(cib).toHaveBeenCalledTimes(2);
    const retryOpts = cib.mock.calls[1][1];
    expect(retryOpts.resizeWidth).toBe(1600);
    expect(retryOpts.resizeQuality).toBe('high');
    expect(retryOpts.imageOrientation).toBeUndefined();
  });
});

/* ═══════════════════════════════════════════════════════════════════════
   journal-5 follow-up: the resize hint SETS the decode width, it does not
   cap it.
   ─────────────────────────────────────────────────────────────────────────
   `createImageBitmap(blob, { resizeWidth: 1600 })` produces a bitmap of
   exactly 1600 px wide -- INCLUDING when the source is narrower, in which
   case the decoder upscales and encodeFrom then derives its scale from an
   inflated size it believes is the source. Measured in real Chromium on the
   unfixed tree: an 800x600 / 4,177 B photo came back 1600x1200 / 13,429 B,
   and a 1080x6000 stitched screenshot (6.5 Mpx, under the ceiling) was
   inflated to 14.2 Mpx and then REJECTED by the ceiling the same commit
   added -- terminal, so the attach is dropped with "Could not save that
   image."

   Every test above this block ran against a createImageBitmap stubbed to
   return a fixed 1600x1200 whatever options it was handed, so they asserted
   what was REQUESTED and never what a decoder does with it. These use
   decoderMock, which honours the hint, and real headers, which is how
   compressImage now learns whether the hint can be applied at all.
   ═══════════════════════════════════════════════════════════════════════ */
describe('JournalMediaStore — compressImage() never upscales a source below the target', () => {
  /** @type {any} */
  let fakeCanvas;
  /** @type {any} */
  let createElementSpy;

  function installFakeCanvas() {
    fakeCanvas = {
      width: 0, height: 0,
      getContext: vi.fn(() => ({ drawImage: vi.fn() })),
      toBlob: vi.fn((cb) => cb(new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }))),
    };
    const realCreate = document.createElement.bind(document);
    createElementSpy = vi.spyOn(document, 'createElement').mockImplementation((tag) => {
      if (tag === 'canvas') return fakeCanvas;
      return realCreate(tag);
    });
  }

  afterEach(() => {
    if (createElementSpy) { createElementSpy.mockRestore(); createElementSpy = null; }
    delete /** @type {any} */ (globalThis).createImageBitmap;
  });

  const hintOf = (cib) => {
    const opts = cib.mock.calls[0][1] || {};
    return opts.resizeWidth;
  };

  it('REPRO: an 800x600 photo is stored at 800x600, not decoded up to 1600x1200', async () => {
    installFakeCanvas();
    const cib = decoderMock(800, 600);
    /** @type {any} */ (globalThis).createImageBitmap = cib;

    const out = await JournalMediaStore.compressImage(jpegBlob(800, 600), { maxDim: 1600, quality: 0.8 });

    expect(out.width).toBe(800);
    expect(out.height).toBe(600);
    // The hint is what did the upscaling, so it must not be requested here.
    expect(hintOf(cib)).toBeUndefined();
  });

  it('REPRO: a 1080x6000 stitched screenshot still attaches, at 288x1600', async () => {
    installFakeCanvas();
    const cib = decoderMock(1080, 6000);
    /** @type {any} */ (globalThis).createImageBitmap = cib;

    // 1080*6000 = 6.48 Mpx, under the 10.24 Mpx ceiling. The hint inflated it
    // to 1600x8889 = 14.2 Mpx, and the ceiling then rejected the image the
    // hint had made oversized -- with `terminal` set, so no fallback ran.
    const out = await JournalMediaStore.compressImage(pngBlob(1080, 6000), { maxDim: 1600, quality: 0.8 });

    expect(out.width).toBe(288);
    expect(out.height).toBe(1600);
    expect(hintOf(cib)).toBeUndefined();
  });

  it('a portrait phone photo (3024x4032) still decodes small — the case the hint exists for', async () => {
    installFakeCanvas();
    const cib = decoderMock(3024, 4032);
    /** @type {any} */ (globalThis).createImageBitmap = cib;

    const out = await JournalMediaStore.compressImage(jpegBlob(3024, 4032), { maxDim: 1600, quality: 0.8 });

    expect(hintOf(cib)).toBe(1600);
    expect(out.width).toBe(1200);
    expect(out.height).toBe(1600);
  });

  it('a 50 MP flagship shot (8160x6120) is hinted down, not rejected', async () => {
    installFakeCanvas();
    const cib = decoderMock(8160, 6120);
    /** @type {any} */ (globalThis).createImageBitmap = cib;

    const out = await JournalMediaStore.compressImage(jpegBlob(8160, 6120), { maxDim: 1600, quality: 0.8 });

    expect(hintOf(cib)).toBe(1600);
    expect(out.width).toBe(1600);
    expect(out.height).toBe(1200);
  });

  it('a source whose header cannot be read is decoded un-hinted rather than guessed at', async () => {
    installFakeCanvas();
    const cib = decoderMock(900, 700);
    /** @type {any} */ (globalThis).createImageBitmap = cib;

    // 10 arbitrary bytes: no magic this parser knows. Guessing a hint here is
    // what produced the upscale; the post-decode ceiling is the guard instead.
    const out = await JournalMediaStore.compressImage(makeBlob(10, 'image/heic'), { maxDim: 1600, quality: 0.8 });

    expect(hintOf(cib)).toBeUndefined();
    expect(out.width).toBe(900);
    expect(out.height).toBe(700);
  });

  /* ── The marker walk, four cases the Verifier attacked it with ──────────
     These are regression pins rather than REDs: the shipped parser passes all
     four. They are here because the failure mode of getting any of them wrong
     is silent and catastrophic, and because the mocked decode that hid the
     original upscale would hide these too. Every source below is real bytes
     the parser walks; only the decoder is a stub.
     ────────────────────────────────────────────────────────────────────── */

  it('an EXIF thumbnail with its own SOF does not become the photo\'s size', async () => {
    installFakeCanvas();
    // Almost every phone photo carries a complete little JPEG inside APP1. A
    // walk that scans for the first FFC0-FFCF without skipping APP segments by
    // their length finds the THUMBNAIL's frame header first, reads 160x120,
    // and hints the decoder down to 160 px wide — so the reader's 2400x1800
    // photo would be stored as a thumbnail, silently, with no error anywhere.
    const thumbnail = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00].concat(  // "Exif\0\0"
      Array.from(jpegOf([], 160, 120)),                             // a whole JPEG
    );
    const cib = decoderMock(2400, 1800);
    /** @type {any} */ (globalThis).createImageBitmap = cib;

    const out = await JournalMediaStore.compressImage(
      jpegSegBlob([app1(thumbnail)], 2400, 1800), { maxDim: 1600, quality: 0.8 },
    );

    expect((cib.mock.calls[0][1] || {}).resizeWidth).toBe(1600);
    expect(out.width).toBe(1600);
    expect(out.height).toBe(1200);
  });

  it('a progressive JPEG (SOF2) is read, not skipped', async () => {
    installFakeCanvas();
    // SOF2 is 0xC2. A walk that special-cases SOF0 finds nothing here, and
    // "nothing" is only safe if it means NO HINT. If it ever meant a default,
    // every progressive photo would take the upscale.
    const cib = decoderMock(3000, 2000);
    /** @type {any} */ (globalThis).createImageBitmap = cib;

    const out = await JournalMediaStore.compressImage(
      jpegSegBlob([], 3000, 2000, 0xC2), { maxDim: 1600, quality: 0.8 },
    );

    expect((cib.mock.calls[0][1] || {}).resizeWidth).toBe(1600);
    expect(out.width).toBe(1600);
    expect(out.height).toBe(1067);
  });

  it('a DHT segment is not mistaken for a frame header', async () => {
    installFakeCanvas();
    // 0xC4 sits inside the FFC0-FFCF range and is not a frame header; it is
    // also the most common segment in a JPEG. A range match that forgets to
    // exclude it reads Huffman table bytes as a width.
    const dht = [0xFF, 0xC4, 0x00, 0x05, 0x00, 0x01, 0x02];
    const cib = decoderMock(2400, 1800);
    /** @type {any} */ (globalThis).createImageBitmap = cib;

    const out = await JournalMediaStore.compressImage(
      jpegSegBlob([dht], 2400, 1800), { maxDim: 1600, quality: 0.8 },
    );

    expect((cib.mock.calls[0][1] || {}).resizeWidth).toBe(1600);
    expect(out.width).toBe(1600);
    expect(out.height).toBe(1200);
  });

  it('a zero-length segment bails out instead of looping', async () => {
    installFakeCanvas();
    // len < 2 cannot advance the walk. Without the bail this is an infinite
    // loop on a corrupt file, inside the image-attach path.
    const cib = decoderMock(800, 600);
    /** @type {any} */ (globalThis).createImageBitmap = cib;

    const out = await JournalMediaStore.compressImage(
      jpegSegBlob([[0xFF, 0xE1, 0x00, 0x00]], 800, 600), { maxDim: 1600, quality: 0.8 },
    );

    // Unknown size, so no hint — and the decode is the source, not a guess.
    expect((cib.mock.calls[0][1] || {}).resizeWidth).toBeUndefined();
    expect(out.width).toBe(800);
    expect(out.height).toBe(600);
  });

  it('the imageOrientation retry carries the same hint decision, not a fresh guess', async () => {
    installFakeCanvas();
    const cib = vi.fn()
      .mockRejectedValueOnce(new Error('imageOrientation unsupported'))
      .mockResolvedValueOnce({ width: 800, height: 600, close: vi.fn() });
    /** @type {any} */ (globalThis).createImageBitmap = cib;

    const out = await JournalMediaStore.compressImage(jpegBlob(800, 600), { maxDim: 1600, quality: 0.8 });

    expect(cib).toHaveBeenCalledTimes(2);
    expect((cib.mock.calls[1][1] || {}).resizeWidth).toBeUndefined();
    expect(out.width).toBe(800);
  });
});

describe('JournalMediaStore connection lifecycle', () => {
  /* An iPhone ends Safari's storage process in the background (storage-door.js): a photo could not be saved, and one shown before
     had a dead address, until the app was opened again. */
  it('a connection the browser ended: photos are saved and read again, and what shows one is told to fetch its address anew', async () => {
    const made = [], open = indexedDB.open.bind(indexedDB);
    const spy = vi.spyOn(indexedDB, 'open').mockImplementation((...a) => { const r = open(...a); r.addEventListener('success', () => made.push(r.result)); return r; });
    await new Promise((res) => { indexedDB.deleteDatabase('vot-journal-media').onsuccess = res; });   // so the connection is one seen here
    let n = 0;
    const real = [URL.createObjectURL, URL.revokeObjectURL];
    URL.createObjectURL = () => 'blob:' + ++n;
    URL.revokeObjectURL = () => {};
    await JournalMediaStore.put({ id: 'before', type: 'image', blob: makeBlob(8, 'image/jpeg') });
    const first = await JournalMediaStore.acquireUrl('before');
    const told = vi.fn(), off = JournalMediaStore.subscribeUrls(told);
    const live = made[0];
    live.close();
    live.onclose(new Event('close'));
    live.onclose(new Event('close'));                            // said twice
    expect(told).toHaveBeenCalledTimes(1);
    expect(told.mock.calls[0][0]).toContain('before');
    expect(await JournalMediaStore.put({ id: 'after', type: 'image', blob: makeBlob(9, 'image/jpeg') })).toBeTruthy();
    expect(await JournalMediaStore.objectUrl('before')).not.toBe(first);
    expect((await JournalMediaStore.allIds()).sort()).toEqual(['after', 'before']);
    expect(made.length).toBe(2);
    made[1].close();                                             // dead again, and this time nothing says so
    expect((await JournalMediaStore.get('after')).size).toBe(9);
    off(); spy.mockRestore();
    JournalMediaStore.releaseUrl('before');
    [URL.createObjectURL, URL.revokeObjectURL] = real;
  });

  it('ended, and the database gone with the site’s data: no new, empty one is made under the open app (a backup would call it everything)', async () => {
    const made = [], open = indexedDB.open.bind(indexedDB), gone = () => new Promise((res) => { indexedDB.deleteDatabase('vot-journal-media').onsuccess = res; });
    const spy = vi.spyOn(indexedDB, 'open').mockImplementation((...a) => { const r = open(...a); r.addEventListener('success', () => made.push(r.result)); return r; });
    await gone();
    await JournalMediaStore.put({ id: 'before', type: 'image', blob: makeBlob(8, 'image/jpeg') });
    const live = made[0], ended = live.onclose;
    live.onversionchange = null; live.close();
    await gone();
    ended(new Event('close'));
    await expect(JournalMediaStore.allIds()).rejects.toBeTruthy();
    expect((await indexedDB.databases()).map((d) => d.name)).not.toContain('vot-journal-media');
    // Another page makes it again: then it is there to be used, and Clear All may take it away.
    await new Promise((res) => { const r = open('vot-journal-media', 2); r.onupgradeneeded = () => { r.result.createObjectStore('media', { keyPath: 'id' }); r.result.createObjectStore('import-staging', { keyPath: 'id' }); }; r.onsuccess = () => { r.result.close(); res(undefined); }; });
    expect(await JournalMediaStore.allIds()).toEqual([]);
    spy.mockRestore();
  });

  it('closes on versionchange so Clear All can delete and then reopen the database', async () => {
    await JournalMediaStore.put({ id: 'before-clear', type: 'image', blob: makeBlob(8, 'image/jpeg') });

    await new Promise((resolve, reject) => {
      const req = indexedDB.deleteDatabase('vot-journal-media');
      req.onsuccess = () => resolve(undefined);
      req.onerror = () => reject(req.error || new Error('delete failed'));
      req.onblocked = () => reject(new Error('delete was blocked by the cached connection'));
    });

    await JournalMediaStore.put({ id: 'after-clear', type: 'audio', blob: makeBlob(4, 'audio/webm') });
    expect(await JournalMediaStore.get('before-clear')).toBeNull();
    // The URL cache goes with the database: a URL cached before Clear All pins a
    // blob that no longer exists and would be handed out for an id that is gone
    // (and outlive every per-test reset, which deletes only ids still stored).
    expect(await JournalMediaStore.objectUrl('before-clear')).toBeNull();
    expect((await JournalMediaStore.get('after-clear')).type).toBe('audio');
  });
});

describe('JournalMediaStore — input guards and the link marker', () => {
  it('stageImportRecord rejects a record missing id, blob or type, and stages nothing', async () => {
    for (const bad of [null, { blob: makeBlob(4, 'image/jpeg'), type: 'image' },
      { id: 'x', type: 'image' }, { id: 'x', blob: makeBlob(4, 'image/jpeg') }]) {
      await expect(JournalMediaStore.stageImportRecord(bad)).rejects.toThrow('Invalid staged media record');
    }
    await JournalMediaStore.commitImportMerge();
    expect(await JournalMediaStore.allIds()).toEqual([]);
  });

  it('put keeps a caller-supplied created / size / mime', async () => {
    await JournalMediaStore.put({ id: 'kept', type: 'image', blob: makeBlob(8, 'image/jpeg'), created: 5, size: 99, mime: 'image/png' });
    const rec = await JournalMediaStore.get('kept');
    expect(rec).toMatchObject({ created: 5, size: 99, mime: 'image/png' });
  });

  it('objectUrl resolves null for a falsy or unknown id', async () => {
    expect(await JournalMediaStore.objectUrl('')).toBeNull();
    expect(await JournalMediaStore.objectUrl('never-stored')).toBeNull();
  });

  it('objectUrl resolves null when createObjectURL throws', async () => {
    await JournalMediaStore.put({ id: 'nourl', type: 'image', blob: makeBlob(8, 'image/jpeg') });
    JournalMediaStore.releaseObjectUrls();
    const orig = URL.createObjectURL;
    URL.createObjectURL = () => { throw new Error('unsupported'); };
    try {
      expect(await JournalMediaStore.objectUrl('nourl')).toBeNull();
    } finally { URL.createObjectURL = orig; }
  });

  it('markLinked drops the unlinked marker, and the record stops being unclaimed', async () => {
    await JournalMediaStore.put({ id: 'm_new', type: 'audio', blob: makeBlob(4, 'audio/webm'), unlinked: true });
    expect((await JournalMediaStore.unclaimed()).map((r) => r.id)).toEqual(['m_new']);
    await JournalMediaStore.markLinked('m_new');
    const rec = await JournalMediaStore.get('m_new');
    expect('unlinked' in rec).toBe(false);
    expect(rec.blob.size).toBe(4); // the bytes survive the re-put
    expect(await JournalMediaStore.unclaimed([])).toEqual([]);
  });

  it('markLinked is a quiet no-op for a falsy id, a missing record, or one already linked', async () => {
    await expect(JournalMediaStore.markLinked('')).resolves.toBeUndefined();
    await expect(JournalMediaStore.markLinked('gone')).resolves.toBeUndefined();
    await JournalMediaStore.put({ id: 'linked', type: 'image', blob: makeBlob(4, 'image/jpeg'), created: 7 });
    const putSpy = vi.spyOn(JournalMediaStore, 'put');
    try {
      await expect(JournalMediaStore.markLinked('linked')).resolves.toBeUndefined();
      expect(putSpy).not.toHaveBeenCalled(); // no needless rewrite of the blob
    } finally { putSpy.mockRestore(); }
  });

  it('pruneOrphans treats a record with no created stamp as old enough to prune', async () => {
    await JournalMediaStore.put({ id: 'undated', type: 'image', blob: makeBlob(4, 'image/jpeg') });
    // put() stamps created; strip it by staging + merging the raw record instead
    await JournalMediaStore.beginImportReplace();
    await JournalMediaStore.stageImportRecord({ id: 'undated', type: 'image', blob: makeBlob(4, 'image/jpeg') });
    await JournalMediaStore.commitImportMerge();
    expect((await JournalMediaStore.get('undated')).created).toBeUndefined();
    expect(await JournalMediaStore.pruneOrphans([], 1000)).toBe(1);
    expect(await JournalMediaStore.get('undated')).toBeNull();
  });
});

/* The header probe, format by format. The probe is private, so each case is
   read through the one decision it drives: a source whose header proves BOTH
   dimensions >= maxDim is decoded with the resize hint; anything else (small,
   unknown, unreadable) decodes un-hinted. Real bytes, stub decoder. */
describe('JournalMediaStore — compressImage() header probe across formats', () => {
  /** @type {any} */
  let createElementSpy;
  function installFakeCanvas() {
    const fakeCanvas = {
      width: 0, height: 0,
      getContext: vi.fn(() => ({ drawImage: vi.fn() })),
      toBlob: vi.fn((cb) => cb(new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }))),
    };
    const realCreate = document.createElement.bind(document);
    createElementSpy = vi.spyOn(document, 'createElement').mockImplementation((tag) => (tag === 'canvas' ? fakeCanvas : realCreate(tag)));
  }
  afterEach(() => {
    if (createElementSpy) { createElementSpy.mockRestore(); createElementSpy = null; }
    delete /** @type {any} */ (globalThis).createImageBitmap;
  });

  async function hintFor(bytes, type, srcW = 2000, srcH = 2000) {
    installFakeCanvas();
    const cib = decoderMock(srcW, srcH);
    /** @type {any} */ (globalThis).createImageBitmap = cib;
    const blob = bytes instanceof Blob ? bytes : new Blob([bytes], { type });
    await JournalMediaStore.compressImage(blob, { maxDim: 1600 });
    return (cib.mock.calls[0][1] || {}).resizeWidth;
  }

  function gif(w, h) {
    const u = new Uint8Array(13);
    u.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61], 0); // GIF89a
    const dv = new DataView(u.buffer);
    dv.setUint16(6, w, true); dv.setUint16(8, h, true);
    return u;
  }
  function riff(fourcc, fill) {
    const u = new Uint8Array(32);
    const dv = new DataView(u.buffer);
    u.set([0x52, 0x49, 0x46, 0x46], 0);   // RIFF
    u.set([0x57, 0x45, 0x42, 0x50], 8);   // WEBP
    dv.setUint32(12, fourcc);
    fill(u, dv);
    return u;
  }
  const vp8 = (w, h) => riff(0x56503820, (_u, dv) => { dv.setUint16(26, w, true); dv.setUint16(28, h, true); });
  const vp8l = (w, h) => riff(0x5650384C, (_u, dv) => { dv.setUint32(21, ((w - 1) & 0x3FFF) | (((h - 1) & 0x3FFF) << 14), true); });
  const vp8x = (w, h) => riff(0x56503858, (u) => {
    const a = w - 1, b = h - 1;
    u.set([a & 0xFF, (a >> 8) & 0xFF, (a >> 16) & 0xFF, b & 0xFF, (b >> 8) & 0xFF, (b >> 16) & 0xFF], 24);
  });

  it('GIF: reads the logical screen size', async () => {
    expect(await hintFor(gif(2000, 1800), 'image/gif')).toBe(1600);
    expect(await hintFor(gif(640, 480), 'image/gif', 640, 480)).toBeUndefined();
  });

  it('WebP lossy (VP8 ): reads the 14-bit frame size', async () => {
    expect(await hintFor(vp8(3000, 2000), 'image/webp')).toBe(1600);
    expect(await hintFor(vp8(800, 600), 'image/webp', 800, 600)).toBeUndefined();
  });

  it('WebP lossless (VP8L): reads the packed (w-1),(h-1)', async () => {
    expect(await hintFor(vp8l(4000, 3000), 'image/webp')).toBe(1600);
    expect(await hintFor(vp8l(1600, 1599), 'image/webp', 1600, 1599)).toBeUndefined(); // one pixel short
  });

  it('WebP extended (VP8X): reads the 24-bit canvas', async () => {
    expect(await hintFor(vp8x(5000, 4000), 'image/webp')).toBe(1600);
    expect(await hintFor(vp8x(1000, 5000), 'image/webp', 1000, 5000)).toBeUndefined();
  });

  it('WebP with an unknown chunk declines to guess', async () => {
    expect(await hintFor(riff(0x414C5048, () => {}), 'image/webp')).toBeUndefined(); // "ALPH"
  });

  it('a header shorter than 10 bytes is unknown', async () => {
    expect(await hintFor(new Uint8Array([0xFF, 0xD8, 0xFF]), 'image/jpeg')).toBeUndefined();
  });

  it('JPEG: fill bytes, standalone markers and junk between segments are walked past', async () => {
    const junkAndMarkers = [0x00, 0x12, 0xFF, 0xFF, 0xFF, 0x01, 0xFF, 0xD0];
    const blob = new Blob([jpegOf([junkAndMarkers], 3200, 2400)], { type: 'image/jpeg' });
    expect(await hintFor(blob)).toBe(1600);
  });

  it('JPEG with no frame header in the probe is unknown', async () => {
    const u = new Uint8Array([0xFF, 0xD8].concat(app1(new Array(20).fill(0)), [0xFF, 0xD9]));
    expect(await hintFor(u, 'image/jpeg')).toBeUndefined();
  });

  it('a source that cannot be sliced, or whose bytes cannot be read, decodes un-hinted', async () => {
    installFakeCanvas();
    const cib = decoderMock(3000, 3000);
    /** @type {any} */ (globalThis).createImageBitmap = cib;
    await JournalMediaStore.compressImage(/** @type {any} */ ({ size: 10 }), { maxDim: 1600 });
    expect((cib.mock.calls[0][1] || {}).resizeWidth).toBeUndefined();

    const noBuffer = /** @type {any} */ ({ size: 10, slice: () => ({}) });
    await JournalMediaStore.compressImage(noBuffer, { maxDim: 1600 });
    expect((cib.mock.calls[1][1] || {}).resizeWidth).toBeUndefined();

    const unreadable = /** @type {any} */ ({ size: 10, slice: () => ({ arrayBuffer: () => Promise.reject(new Error('NotReadableError')) }) });
    await JournalMediaStore.compressImage(unreadable, { maxDim: 1600 });
    expect((cib.mock.calls[2][1] || {}).resizeWidth).toBeUndefined();
  });

  it('uses the 1600 px / 0.8 quality defaults when no options are passed', async () => {
    installFakeCanvas();
    /** @type {any} */ (globalThis).createImageBitmap = decoderMock(4000, 3000);
    const out = await JournalMediaStore.compressImage(jpegBlob(4000, 3000));
    expect(out.width).toBe(1600);
    expect(out.height).toBe(1200);
  });
});

/* The encode step's failures are TERMINAL: a decoded bitmap that cannot be drawn
   or encoded will fail the <img> fallback the same way, so compressImage must
   reject at once rather than pay for another full-resolution decode. */
describe('JournalMediaStore — compressImage() encode failures and fallbacks', () => {
  /** @type {any} */
  let createElementSpy;
  /** @type {any} */
  let canvas;
  const realImage = globalThis.Image;
  function installCanvas(over) {
    canvas = {
      width: 0, height: 0,
      getContext: vi.fn(() => ({ drawImage: vi.fn() })),
      toBlob: vi.fn((cb) => cb(new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }))),
      ...over,
    };
    const realCreate = document.createElement.bind(document);
    createElementSpy = vi.spyOn(document, 'createElement').mockImplementation((tag) => (tag === 'canvas' ? canvas : realCreate(tag)));
  }
  afterEach(() => {
    if (createElementSpy) { createElementSpy.mockRestore(); createElementSpy = null; }
    delete /** @type {any} */ (globalThis).createImageBitmap;
    globalThis.Image = realImage;
  });
  const bitmap = (w, h) => ({ width: w, height: h, close: vi.fn() });

  it('rejects a 0-byte file before decoding anything', async () => {
    const cib = vi.fn();
    /** @type {any} */ (globalThis).createImageBitmap = cib;
    await expect(JournalMediaStore.compressImage(new Blob([], { type: 'image/jpeg' }))).rejects.toThrow('Image file is empty');
    expect(cib).not.toHaveBeenCalled();
  });

  it('a zero-dimension bitmap is terminal: rejected, released, and never retried', async () => {
    installCanvas();
    const bmp = bitmap(0, 0);
    const cib = vi.fn().mockResolvedValue(bmp);
    /** @type {any} */ (globalThis).createImageBitmap = cib;
    const err = await JournalMediaStore.compressImage(jpegBlob(800, 600)).catch((e) => e);
    expect(err.message).toBe('Image has zero dimensions');
    expect(err.terminal).toBe(true);
    expect(cib).toHaveBeenCalledTimes(1);
    expect(bmp.close).toHaveBeenCalledTimes(1);
  });

  it('no 2D context is terminal', async () => {
    installCanvas({ getContext: () => null });
    /** @type {any} */ (globalThis).createImageBitmap = vi.fn().mockResolvedValue(bitmap(800, 600));
    await expect(JournalMediaStore.compressImage(jpegBlob(800, 600))).rejects.toThrow('Canvas 2D unavailable');
  });

  it('a draw that throws is terminal', async () => {
    installCanvas({ getContext: () => ({ drawImage: () => { throw new Error('tainted'); } }) });
    /** @type {any} */ (globalThis).createImageBitmap = vi.fn().mockResolvedValue(bitmap(800, 600));
    await expect(JournalMediaStore.compressImage(jpegBlob(800, 600))).rejects.toThrow('Image draw failed');
  });

  it('an encoder that yields no bytes is terminal', async () => {
    installCanvas({ toBlob: (cb) => cb(null) });
    const cib = vi.fn().mockResolvedValue(bitmap(800, 600));
    /** @type {any} */ (globalThis).createImageBitmap = cib;
    const err = await JournalMediaStore.compressImage(jpegBlob(800, 600)).catch((e) => e);
    expect(err.message).toBe('Image encoding failed');
    expect(err.terminal).toBe(true);
    expect(cib).toHaveBeenCalledTimes(1);
  });

  it('a WebView without toBlob encodes through toDataURL', async () => {
    const bytes = [0xFF, 0xD8, 0xFF, 0xD9];
    installCanvas({ toBlob: undefined, toDataURL: vi.fn(() => 'data:image/jpeg;base64,' + btoa(String.fromCharCode(...bytes))) });
    const bmp = bitmap(800, 600);
    /** @type {any} */ (globalThis).createImageBitmap = vi.fn().mockResolvedValue(bmp);
    const out = await JournalMediaStore.compressImage(jpegBlob(800, 600), { quality: 0.5 });
    expect(canvas.toDataURL).toHaveBeenCalledWith('image/jpeg', 0.5);
    expect(out.blob.type).toBe('image/jpeg');
    expect(out.blob.size).toBe(4);
    expect(out).toMatchObject({ width: 800, height: 600 });
    expect(bmp.close).toHaveBeenCalledTimes(1);
  });

  it('a toDataURL that fails is terminal', async () => {
    installCanvas({ toBlob: undefined, toDataURL: () => 'not-a-data-url' });
    /** @type {any} */ (globalThis).createImageBitmap = vi.fn().mockResolvedValue(bitmap(800, 600));
    await expect(JournalMediaStore.compressImage(jpegBlob(800, 600))).rejects.toThrow('Image encoding failed');
  });

  it('a terminal failure on the retry decode does not fall through to <img>', async () => {
    installCanvas({ getContext: () => null });
    const cib = vi.fn()
      .mockRejectedValueOnce(new Error('imageOrientation unsupported'))
      .mockResolvedValueOnce(bitmap(800, 600));
    /** @type {any} */ (globalThis).createImageBitmap = cib;
    const imgCtor = vi.fn();
    globalThis.Image = /** @type {any} */ (imgCtor);
    await expect(JournalMediaStore.compressImage(jpegBlob(800, 600))).rejects.toThrow('Canvas 2D unavailable');
    expect(imgCtor).not.toHaveBeenCalled();
  });

  /** An <img> stand-in that "loads" (or fails) as soon as src is set. */
  function fakeImage({ fail = false, w = 1000, h = 500 } = {}) {
    return class {
      constructor() { this.naturalWidth = w; this.naturalHeight = h; }
      set src(_v) { queueMicrotask(() => (fail ? this.onerror() : this.onload())); }
    };
  }

  function stubUrls() {
    const created = [], revoked = [];
    const oc = URL.createObjectURL, orv = URL.revokeObjectURL;
    URL.createObjectURL = () => { const u = 'blob:img-' + created.length; created.push(u); return u; };
    URL.revokeObjectURL = (u) => { revoked.push(u); };
    return { created, revoked, restore() { URL.createObjectURL = oc; URL.revokeObjectURL = orv; } };
  }

  it('both bitmap decodes failing falls back to <img>, and its URL is revoked', async () => {
    installCanvas();
    /** @type {any} */ (globalThis).createImageBitmap = vi.fn().mockRejectedValue(new Error('decode failed'));
    globalThis.Image = /** @type {any} */ (fakeImage({ w: 3200, h: 1600 }));
    const urls = stubUrls();
    try {
      const out = await JournalMediaStore.compressImage(jpegBlob(3200, 1600));
      expect(out).toMatchObject({ width: 1600, height: 800 });
      expect(urls.revoked).toEqual(urls.created);
    } finally { urls.restore(); }
  });

  it('without createImageBitmap the <img> path is used directly', async () => {
    installCanvas();
    globalThis.Image = /** @type {any} */ (fakeImage({ w: 400, h: 300 }));
    const urls = stubUrls();
    try {
      const out = await JournalMediaStore.compressImage(jpegBlob(400, 300));
      expect(out).toMatchObject({ width: 400, height: 300 });
    } finally { urls.restore(); }
  });

  it('an <img> that cannot load rejects and still revokes its URL', async () => {
    installCanvas();
    globalThis.Image = /** @type {any} */ (fakeImage({ fail: true }));
    const urls = stubUrls();
    try {
      await expect(JournalMediaStore.compressImage(jpegBlob(400, 300))).rejects.toThrow('Image load failed');
      expect(urls.revoked).toEqual(urls.created);
    } finally { urls.restore(); }
  });
});

/* No IndexedDB (private mode / a blocked origin): every IDB-backed call rejects
   rather than hanging, and a later call retries the open instead of replaying
   the cached failure. Needs a fresh module instance (the connection promise is
   module-private). */
describe('JournalMediaStore — IndexedDB unavailable', () => {
  const realIDB = window.indexedDB;
  afterEach(() => {
    Object.defineProperty(window, 'indexedDB', { value: realIDB, configurable: true, writable: true });
    vi.resetModules();
  });

  async function freshStoreWith(idb) {
    vi.resetModules();
    Object.defineProperty(window, 'indexedDB', { value: idb, configurable: true, writable: true });
    return (await import('./journal-media-store.js')).JournalMediaStore;
  }

  it('rejects with a clear error when window.indexedDB is missing', async () => {
    const store = await freshStoreWith(undefined);
    await expect(store.allIds()).rejects.toThrow('IndexedDB not available');
    await expect(store.get('x')).rejects.toThrow('IndexedDB not available');
  });

  it('a blocked open rejects, and the next call opens again', async () => {
    let opens = 0;
    const store = await freshStoreWith({
      open: () => { opens++; const req = {}; queueMicrotask(() => req.onblocked()); return req; },
    });
    await expect(store.list()).rejects.toThrow('Journal media database open blocked');
    await expect(store.list()).rejects.toThrow('Journal media database open blocked');
    expect(opens).toBe(2); // the failed promise was not cached
  });

  it('an open error rejects with the request error', async () => {
    const boom = new Error('VersionError');
    const store = await freshStoreWith({
      open: () => { const req = {}; queueMicrotask(() => req.onerror({ target: { error: boom } })); return req; },
    });
    await expect(store.allIds()).rejects.toBe(boom);
  });
});

/* lw-data-13: a voice memo still recording is written down as ONE unlinked record, rewritten in place, on the
   real store (fake-indexeddb). The finished take reuses its id; a discard deletes it. */
describe('JournalMediaStore — a take kept while it records (lw-data-13)', () => {
  /** @param {number} n */
  const take = (n) => ({ blob: makeBlob(n, 'audio/webm'), durMs: n * 1000, mime: 'audio/webm' });

  it('rewrites one record in place, names its entry, and Finish leaves one record with no draft marker', async () => {
    const { createMemoDraft } = await import('../utils/memo-draft.js');
    let n = 0;
    const d = createMemoDraft({ store: JournalMediaStore, snapshot: () => take(n += 3), owner: 'j9', everyMs: 60000 });
    d.start();
    await d.flush();
    await d.flush();
    await d.flush();
    expect(await JournalMediaStore.allIds()).toHaveLength(1);
    const rows = await JournalMediaStore.unclaimed([]);
    expect(rows).toHaveLength(1);
    expect(rows[0].draftFor).toBe('j9');
    expect(rows[0].duration).toBe(9);                         // a length to show
    const id = await d.stop();
    const kept = await JournalMediaStore.get(id);
    expect(kept.blob.size).toBe(9);                           // the bytes as of the last write, whole
    expect(kept.unlinked).toBe(true);

    // Finish: the finished take under the same id, without draftFor (what the sheet's finalize puts).
    await JournalMediaStore.put({ id, type: 'audio', blob: makeBlob(12, 'audio/webm'), mime: 'audio/webm', duration: 12, unlinked: true });
    expect(await JournalMediaStore.allIds()).toEqual([id]);
    expect((await JournalMediaStore.get(id)).draftFor).toBeUndefined();
  });

  it('markLinked drops draftFor with the marker: an entry holds it now', async () => {
    await JournalMediaStore.put({ id: 'mk', type: 'audio', blob: makeBlob(4, 'audio/webm'), duration: 4, unlinked: true, draftFor: 'j9' });
    await JournalMediaStore.markLinked('mk');
    const rec = await JournalMediaStore.get('mk');
    expect(rec.unlinked).toBeUndefined();
    expect(rec.draftFor).toBeUndefined();
    expect(await JournalMediaStore.unclaimed([])).toEqual([]);
  });

  it('a discard deletes the take: the bytes are gone, not just hidden', async () => {
    const { createMemoDraft } = await import('../utils/memo-draft.js');
    const d = createMemoDraft({ store: JournalMediaStore, snapshot: () => take(5), owner: 'j9', everyMs: 60000 });
    d.start();
    await d.flush();
    expect(await JournalMediaStore.allIds()).toHaveLength(1);
    await d.discard();
    expect(await JournalMediaStore.allIds()).toEqual([]);
    await d.flush();                                          // and a late write after the discard writes nothing
    expect(await JournalMediaStore.allIds()).toEqual([]);
  });
});


/* tests-13 item 12: the branches the covering suites never took — sourceNames
   (the native-memo dedupe read) had no direct test at all, pruneOrphans'
   mayDelete hold-back and a null moreReferenced answer were unpinned, and a
   double-held URL released once (still held) was never exercised. */
describe('JournalMediaStore — sourceNames, mayDelete, double hold (tests-13 item 12)', () => {
  it('sourceNames is empty on an empty store', async () => {
    expect(await JournalMediaStore.sourceNames()).toEqual([]);
  });

  it('sourceNames returns only real served names, skipping absent, empty and non-string ones', async () => {
    await JournalMediaStore.put({ id: 'sn1', type: 'audio', blob: makeBlob(4, 'audio/webm'), sourceName: 'memo-a.webm' });
    await JournalMediaStore.put({ id: 'sn2', type: 'audio', blob: makeBlob(4, 'audio/webm'), sourceName: 'memo-b.webm' });
    await JournalMediaStore.put({ id: 'sn3', type: 'audio', blob: makeBlob(4, 'audio/webm') });
    await JournalMediaStore.put({ id: 'sn4', type: 'audio', blob: makeBlob(4, 'audio/webm'), sourceName: '' });
    await JournalMediaStore.put({ id: 'sn5', type: 'audio', blob: makeBlob(4, 'audio/webm'), sourceName: 42 });
    expect((await JournalMediaStore.sourceNames()).sort()).toEqual(['memo-a.webm', 'memo-b.webm']);
  });

  it('pruneOrphans deletes only what mayDelete lets go, and nothing when it answers null', async () => {
    for (const id of ['pd1', 'pd2', 'pd3']) {
      await JournalMediaStore.put({ id, type: 'audio', blob: makeBlob(4, 'audio/webm') });
    }
    const seen = [];
    const removed = await JournalMediaStore.pruneOrphans([], undefined, undefined, (ids) => {
      seen.push(...ids);
      return ids.filter((id) => id !== 'pd2');   // pd2 is held back (mark-then-sweep)
    });
    expect(seen.sort()).toEqual(['pd1', 'pd2', 'pd3']);
    expect(removed).toBe(2);
    expect(await JournalMediaStore.allIds()).toEqual(['pd2']);

    expect(await JournalMediaStore.pruneOrphans([], undefined, undefined, () => null)).toBe(0);
    expect(await JournalMediaStore.allIds()).toEqual(['pd2']);   // a null answer deletes nothing
  });

  it('pruneOrphans survives a moreReferenced that answers null: nothing extra is kept', async () => {
    await JournalMediaStore.put({ id: 'pm1', type: 'audio', blob: makeBlob(4, 'audio/webm') });
    expect(await JournalMediaStore.pruneOrphans([], undefined, async () => null)).toBe(1);
    expect(await JournalMediaStore.allIds()).toEqual([]);
  });

  it('a URL held twice stays held after one release, and acquireUrl with no id holds nothing', async () => {
    expect(await JournalMediaStore.acquireUrl(null)).toBeNull();
    const oc = URL.createObjectURL, orv = URL.revokeObjectURL;
    let minted = 0;
    URL.createObjectURL = () => 'blob:dh-' + (minted++);
    URL.revokeObjectURL = () => {};
    try {
      await JournalMediaStore.put({ id: 'dh1', type: 'audio', blob: makeBlob(4, 'audio/webm') });
      JournalMediaStore.releaseObjectUrls();        // clear put's pre-warm + any leftovers
      const u1 = await JournalMediaStore.acquireUrl('dh1');
      const u2 = await JournalMediaStore.acquireUrl('dh1');
      expect(u1).toBeTruthy();
      expect(u2).toBe(u1);
      JournalMediaStore.releaseUrl('dh1');          // one hold left: still held
      expect(JournalMediaStore.releaseObjectUrls()).toBe(0);   // trim must not revoke a held URL
      JournalMediaStore.releaseUrl('dh1');          // last hold gone
      expect(JournalMediaStore.releaseObjectUrls()).toBe(1);
    } finally {
      URL.createObjectURL = oc;
      URL.revokeObjectURL = orv;
    }
  });
});
