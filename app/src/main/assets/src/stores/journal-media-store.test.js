// @ts-nocheck
/* Photos and voice notes: a picture of any size goes in and comes back, a restore replaces them all or none, and the sweep
   takes only what no entry holds. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, beforeAll, afterEach, vi } from 'vitest';
import { Blob as NodeBlob } from 'node:buffer';
import { JournalMediaStore } from './journal-media-store.js';
import { JournalStore } from './journal-store.js';
import { IDBAdapter } from './idb-adapter.js';

describe('the media store', () => {
  // Override jsdom's Blob with Node's native so fake-indexeddb's
  // structured-clone shim preserves blob bytes + type on round-trip.
  // MUST happen BEFORE fake-indexeddb/auto + before importing the
  // store (whose IIFE captures the global Blob lazily, but openDb is
  // also lazy so this is safe in practice).
  /** @type {any} */ (globalThis).Blob = NodeBlob;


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

    it('a blob stored without a type (an older restore) reads back as its own mime', async () => {
      const id = await JournalMediaStore.put({ type: 'audio', mime: 'audio/webm', blob: new Blob(['abc']) });
      const rec = await JournalMediaStore.get(id);
      expect(rec.blob.type).toBe('audio/webm');
      expect(rec.blob.size).toBe(3);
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

    it('a question that hears only an error as the browser closes the database gets its no, and is not waited for forever', async () => {
      await JournalMediaStore.put({ id: 'one', type: 'image', blob: makeBlob(8, 'image/jpeg') });
      const t = Object.assign(new EventTarget(), { error: null, objectStore: () => ({ getAllKeys: () => ({}) }) });
      const spy = vi.spyOn(IDBDatabase.prototype, 'transaction').mockReturnValueOnce(t), asked = JournalMediaStore.allIds();
      await vi.waitFor(() => expect(spy).toHaveBeenCalled());
      t.dispatchEvent(new Event('error'));
      await expect(asked).rejects.toBeTruthy();
      spy.mockRestore();
      expect(await JournalMediaStore.allIds()).toContain('one');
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
    it('markLinked drops the unlinked marker, and the record stops being unclaimed', async () => {
      await JournalMediaStore.put({ id: 'm_new', type: 'audio', blob: makeBlob(4, 'audio/webm'), unlinked: true });
      expect((await JournalMediaStore.unclaimed()).map((r) => r.id)).toEqual(['m_new']);
      await JournalMediaStore.markLinked('m_new');
      const rec = await JournalMediaStore.get('m_new');
      expect('unlinked' in rec).toBe(false);
      expect(rec.blob.size).toBe(4); // the bytes survive the re-put
      expect(await JournalMediaStore.unclaimed([])).toEqual([]);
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
  });
});

describe('orphan sweep vs a sibling tab', () => {
  // Each case starts from the same disk: no media, a stored journal with no entries. The four share one fake
  // IndexedDB, so without this a case's leftovers (m7, p-old's sweep, e3) decide another's count, and the
  // marker case read an empty disk when it ran first (shuffled run, seed 20261206).
  beforeEach(async () => {
    await JournalMediaStore.abortImportReplace();
    const ids = await JournalMediaStore.allIds();
    await Promise.all(ids.map((id) => JournalMediaStore.delete(id)));
    await IDBAdapter.put('vot-journal', 'v', { list: [] });
  });

  it('keeps media another tab linked after this tab loaded the journal', async () => {
    // This tab boots: one entry, no media.
    await IDBAdapter.put('vot-journal', 'v', { list: [{ id: 'e1', created: 1, updated: 1, title: 'old', blocks: [{ id: 'b1', type: 'text', text: 'x' }] }] });
    await JournalStore._hydrate();
    expect(JournalStore.isReady()).toBe(true);
    // The sibling tab: photo stored, an entry naming it saved, the link marked.
    const created = Date.now() - 1000;
    await JournalMediaStore.put({ id: 'm1', type: 'image', blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }), mime: 'image/jpeg', size: 3, created, unlinked: true });
    const cur = await IDBAdapter.get('vot-journal', 'v');
    cur.list.push({ id: 'e2', created, updated: created, title: 'new', blocks: [{ id: 'b2', type: 'image', mediaId: 'm1' }] });
    await IDBAdapter.put('vot-journal', 'v', cur);
    await JournalMediaStore.markLinked('m1');
    // An orphan nobody names, for the sweep still to take.
    await JournalMediaStore.put({ id: 'm9', type: 'image', blob: new Blob([new Uint8Array([9])], { type: 'image/jpeg' }), mime: 'image/jpeg', size: 1, created });
    // This tab's sweep, as use-journal-media-sweep.js runs it.
    const referenced = JournalStore.collectAllMediaIds();
    expect(referenced).toEqual([]);
    const n = await JournalStore.withSavesHeld(() => JournalMediaStore.pruneOrphans(referenced, Date.now(), () => JournalStore.mediaIdsOnDisk()));
    expect(await JournalMediaStore.get('m1')).toBeTruthy();
    expect(await JournalMediaStore.get('m9')).toBeFalsy();
    expect(n).toBe(1);
  });

  it('deletes nothing when the stored journal cannot be read', async () => {
    const created = Date.now() - 1000;
    await JournalMediaStore.put({ id: 'm7', type: 'image', blob: new Blob([new Uint8Array([7])], { type: 'image/jpeg' }), mime: 'image/jpeg', size: 1, created });
    await expect(JournalMediaStore.pruneOrphans([], Date.now(), () => Promise.reject(new Error('read failed')))).rejects.toThrow('read failed');
    expect(await JournalMediaStore.get('m7')).toBeTruthy();
  });

  it('keeps a new photo whose entry has not reached the disk, and lets a week-old one go', async () => {
    const now = Date.now();
    const blob = () => new Blob([new Uint8Array([4])], { type: 'image/jpeg' });
    // A sibling tab's photo: stored and marked, its entry still only in that tab's memory.
    await JournalMediaStore.put({ id: 'p-new', type: 'image', blob: blob(), mime: 'image/jpeg', size: 1, created: now - 60 * 1000, unlinked: true });
    // A photo whose entry never saved at all, eight days ago, and a recording as old (offered back, never pruned).
    await JournalMediaStore.put({ id: 'p-old', type: 'image', blob: blob(), mime: 'image/jpeg', size: 1, created: now - 8 * 864e5, unlinked: true });
    await JournalMediaStore.put({ id: 'a-old', type: 'audio', blob: new Blob([new Uint8Array([5])], { type: 'audio/webm' }), mime: 'audio/webm', size: 1, created: now - 8 * 864e5, unlinked: true });
    await JournalMediaStore.pruneOrphans([], now, () => JournalStore.mediaIdsOnDisk());
    expect(await JournalMediaStore.get('p-new')).toBeTruthy();
    expect(await JournalMediaStore.get('p-old')).toBeFalsy();
    expect(await JournalMediaStore.get('a-old')).toBeTruthy();
    // Only recordings are offered back as unclaimed.
    expect((await JournalMediaStore.unclaimed([])).map((r) => r.id)).toEqual(['a-old']);
  });

  it('clears a marker only once the stored journal names the media', async () => {
    await JournalMediaStore.put({ id: 'p-link', type: 'image', blob: new Blob([new Uint8Array([6])], { type: 'image/jpeg' }), mime: 'image/jpeg', size: 1, unlinked: true });
    expect(await JournalStore.linkMediaWhenSaved(['p-link'])).toEqual([]);   // not on disk yet: stays marked
    expect((await JournalMediaStore.get('p-link'))?.unlinked).toBe(true);
    const cur = await IDBAdapter.get('vot-journal', 'v');
    cur.list.push({ id: 'e3', created: 1, updated: 1, title: 'p', blocks: [{ id: 'b3', type: 'image', mediaId: 'p-link' }] });
    await IDBAdapter.put('vot-journal', 'v', cur);
    expect(await JournalStore.linkMediaWhenSaved(['p-link'])).toEqual(['p-link']);
    expect((await JournalMediaStore.get('p-link'))?.unlinked).toBeUndefined();
  });
});
