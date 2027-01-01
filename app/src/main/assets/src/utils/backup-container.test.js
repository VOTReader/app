// @ts-nocheck
/* The backup file itself: what was written into a .votbak is read back byte for byte, on the web and through the phone app; a
   file cut short gives what it holds; a foreign or hostile one is refused; Check a backup tells the truth about it. */
import { describe, it, expect } from 'vitest';
import { writeContainer, readContainer, isContainerMagic, encodeUint64BE, decodeUint64BE, CONTAINER_MAGIC, crc32, MAX_V3_MANIFEST_BYTES } from './backup-container.js';
import { u8ToBase64, base64ToU8, runV3AndroidExport, classifyV3ImportBegin, v3AndroidImportEntries } from './backup-android.js';
import { validateStorePayload, validateImportEnvelope, validateV3MediaMetadata, validateMediaRecord } from './import-validators.js';
import { summarizeBackupManifest, formatVerifyReport } from './backup-verify.js';
import { buildV3Manifest } from './backup.js';
import { buildExportPayload } from './backup-v2.fixture.js';
import { formatBytes } from './format-bytes.js';

describe('the container', () => {
  // Collect writeContainer's streamed chunks into one Blob (copy each chunk so a
  // shared buffer can't alias).
  async function pack(manifest, mediaEntries) {
    const chunks = [];
    const res = await writeContainer(manifest, mediaEntries, (u8) => { chunks.push(u8.slice()); });
    return { blob: new Blob(chunks), res };
  }
  async function bytesOf(blob) { return new Uint8Array(await blob.arrayBuffer()); }
  function eqBytes(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) { if (a[i] !== b[i]) return false; }
    return true;
  }
  function pattern(n, seed = 0) {
    const u = new Uint8Array(n);
    for (let i = 0; i < n; i++) u[i] = (i * 31 + seed) & 0xFF;
    return u;
  }
  const blobOf = (u8) => new Blob([u8]);

  describe('uint64 BE codec (>4 GB length support — the whole point vs a 32-bit zip)', () => {
    it('round-trips values across the 32-bit boundary and far past 4 GB', () => {
      const cases = [0, 1, 255, 256, 65535, 0xFFFFFFFF, 0x100000000,
        5 * 1024 * 1024 * 1024 /* 5 GB */, 17 * 1024 * 1024 * 1024 /* 17 GB */, Number.MAX_SAFE_INTEGER];
      for (const n of cases) expect(decodeUint64BE(encodeUint64BE(n))).toBe(n);
    });
  });

  describe('writeContainer / readContainer round-trip', () => {
    it('round-trips a manifest + media byte-exact, preserving order + metadata', async () => {
      const m1 = pattern(2000, 1), m2 = pattern(50, 7);
      const manifest = {
        app: 'VOTReader', exportVersion: 3,
        stores: { 'vot-notes': { g1: { text: 'hello' } } },
        media: [
          { id: 'a', mime: 'image/png', size: m1.length },
          { id: 'b', mime: 'audio/webm', size: m2.length },
        ],
      };
      const { blob, res } = await pack(manifest, [{ blob: blobOf(m1) }, { blob: blobOf(m2) }]);
      expect(res.mediaCount).toBe(2);
      expect((await readContainer(blob)).entries.map((e) => e.blob.type)).toEqual(['image/png', 'audio/webm']);
      const { manifest: out, entries } = await readContainer(blob);
      expect(out).toEqual(manifest);                       // manifest survives JSON round-trip
      expect(entries.map((e) => e.id)).toEqual(['a', 'b']); // frame order == manifest order
      expect(entries[0].meta.mime).toBe('image/png');
      expect(eqBytes(await bytesOf(entries[0].blob), m1)).toBe(true);
      expect(eqBytes(await bytesOf(entries[1].blob), m2)).toBe(true);
    });

    it('round-trips a blob larger than the 1 MB read chunk (multi-chunk write path)', async () => {
      const big = pattern(1024 * 1024 + 123, 3); // > READ_CHUNK → ≥2 slices
      const manifest = { app: 'VOTReader', exportVersion: 3, media: [{ id: 'big', size: big.length }] };
      const { blob } = await pack(manifest, [{ blob: blobOf(big) }]);
      const { entries } = await readContainer(blob);
      expect(eqBytes(await bytesOf(entries[0].blob), big)).toBe(true);
    });

    it('round-trips a unicode manifest (UTF-8)', async () => {
      const manifest = { app: 'VOTReader', exportVersion: 3, stores: { n: { t: 'héllo 🌟 שלום' } }, media: [] };
      const { blob } = await pack(manifest, []);
      const { manifest: out } = await readContainer(blob);
      expect(out).toEqual(manifest);
    });
  });

  describe('BAK-INTEGRITY: manifest CRC-32 (corruption detection)', () => {
    it('crc32 matches the standard IEEE check value (byte-identical to java.util.zip.CRC32)', () => {
      // The canonical CRC-32 test vector: crc32("123456789") === 0xCBF43926.
      expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xCBF43926);
      expect(crc32(new Uint8Array(0))).toBe(0);            // empty input → 0
    });

    it('a corrupted CRC is reported "mismatch" — but the data STILL imports (warn-and-allow)', async () => {
      const manifest = { app: 'VOTReader', exportVersion: 3, media: [] };
      const all = await bytesOf((await pack(manifest, [])).blob);
      all[all.length - 1] ^= 0xFF;                          // flip one CRC byte → guaranteed mismatch
      const read = await readContainer(new Blob([all]));
      expect(read.integrity).toBe('mismatch');
      expect(read.manifest).toEqual(manifest);             // never blocks the restore
    });

    it('an older backup with no CRC trailer is "absent" (backward compatible)', async () => {
      const manifest = { app: 'VOTReader', exportVersion: 3, stores: {}, media: [] };
      const mBytes = new TextEncoder().encode(JSON.stringify(manifest));
      const legacy = new Blob([CONTAINER_MAGIC, encodeUint64BE(mBytes.length), mBytes]); // no trailer
      const read = await readContainer(legacy);
      expect(read.integrity).toBe('absent');
      expect(read.manifest).toEqual(manifest);
    });
  });

  describe('BAK-1 (storage-backup-1): a media-frame problem salvages the manifest instead of throwing it away', () => {
    it('REPRO: a fully intact manifest + earlier media survive when the LAST media frame is truncated', async () => {
      // The exact finding scenario: the manifest carries every structured store
      // (journal, notes, bookmarks — here represented by vot-notes/vot-journal)
      // and sits at the FRONT of the container, byte-complete; only the
      // TRAILING media frame (a truncated cloud-sync / full-SD-card copy) is
      // short. Losing the manifest to that would make the owner's 99%-
      // restorable backup unreachable.
      const good = pattern(500, 1);
      const bad = pattern(300, 2);
      const manifest = {
        app: 'VOTReader', exportVersion: 3,
        stores: { 'vot-notes': { g1: { text: 'hello' } }, 'vot-journal': { list: [{ id: 'j1' }] } },
        media: [{ id: 'good', size: good.length }, { id: 'bad', size: bad.length }],
      };
      const { blob } = await pack(manifest, [{ blob: blobOf(good) }, { blob: blobOf(bad) }]);
      const truncated = blob.slice(0, blob.size - 50); // cuts into the LAST (bad) frame only
      const read = await readContainer(truncated); // must NOT throw
      expect(read.integrity).toBe('truncated');
      expect(read.manifest).toEqual(manifest);                 // the manifest is fully intact
      expect(read.entries.map((e) => e.id)).toEqual(['good']); // the earlier, complete frame is salvaged
      expect(eqBytes(await bytesOf(read.entries[0].blob), good)).toBe(true);
    });

    it('a frame-length / manifest-size mismatch (corruption) salvages rather than discarding the manifest', async () => {
      const m1 = pattern(10, 2);
      const manifest = { app: 'VOTReader', exportVersion: 3, media: [{ id: 'a', size: 999 }] }; // lies: real frame is 10
      const { blob } = await pack(manifest, [{ blob: blobOf(m1) }]);
      const read = await readContainer(blob);
      expect(read.integrity).toBe('truncated');
      expect(read.manifest).toEqual(manifest);
      expect(read.entries).toEqual([]); // the check still fires — the bad entry is excluded, not trusted
    });
  });

  describe('integrity + error detection (only-backup path — must fail loud when NOTHING is recoverable)', () => {
    it('rejects an oversized declared manifest before reading it into memory', async () => {
      const blob = new Blob([CONTAINER_MAGIC, encodeUint64BE(MAX_V3_MANIFEST_BYTES + 1)]);
      await expect(readContainer(blob)).rejects.toThrow(/limit/);
    });

    it('throws on a truncated MANIFEST itself (unlike a truncated media frame, nothing here is salvageable)', async () => {
      const manifest = { app: 'VOTReader', exportVersion: 3, stores: {}, media: [] };
      const mBytes = new TextEncoder().encode(JSON.stringify(manifest));
      // Declare the full manifest length but supply fewer bytes than that.
      const blob = new Blob([CONTAINER_MAGIC, encodeUint64BE(mBytes.length), mBytes.slice(0, mBytes.length - 5)]);
      await expect(readContainer(blob)).rejects.toThrow(/truncated manifest/);
    });

    it('throws on bad magic (a legacy JSON file is not a v3 container)', async () => {
      const legacy = new Blob([new TextEncoder().encode('{"app":"VOTReader","exportVersion":2}      ')]);
      await expect(readContainer(legacy)).rejects.toThrow(/bad magic/);
    });
  });

  describe('isContainerMagic (format sniff for the import router)', () => {
    it('detects the v3 magic and rejects a legacy JSON head + a short head', () => {
      expect(isContainerMagic(CONTAINER_MAGIC)).toBe(true);
      expect(isContainerMagic(new TextEncoder().encode('{"app":'))).toBe(false);
      expect(isContainerMagic(new Uint8Array(2))).toBe(false);
      expect(isContainerMagic(null)).toBe(false);
    });
  });
});

describe('through the phone app', () => {
  /* Deterministic byte pattern (no RNG) so failures are reproducible. */
  const bytes = (n, seed = 0) => {
    const u8 = new Uint8Array(n);
    for (let i = 0; i < n; i++) u8[i] = (i * 31 + seed * 7 + 13) & 0xff;
    return u8;
  };
  const toArr = (u8) => Array.from(u8);
  /** A node-friendly slicer (avoids FileReader); reads a Blob slice → base64. */
  const sliceToBase64 = async (slice) => u8ToBase64(new Uint8Array(await slice.arrayBuffer()));

  /**
   * A fake native bridge that models the real StorageManager.kt: export decodes
   * each base64 chunk to raw bytes and appends to the current length-framed blob;
   * import replays those exact bytes back, base64-ing at the boundary. The shared
   * `state` IS the "on-disk" file, so export-then-import is a true round-trip.
   */
  function makeFakeNative() {
    const state = {
      manifestJson: null,
      blobs: /** @type {{size:number, bytes:number[]}[]} */ ([]),
      committed: false,
      finishCalls: /** @type {boolean[]} */ ([]),
      closed: false,
      readIdx: -1,
      readPos: 0,
    };
    const bridge = {
      // ── export ──
      v3ExportBegin(mj) { state.manifestJson = mj; return 'ok'; },
      v3ExportWriteBlob(sizeStr) { state.blobs.push({ size: Number(sizeStr), bytes: [] }); return 'ok'; },
      v3ExportChunk(b64) {
        const u8 = base64ToU8(b64);
        const cur = state.blobs[state.blobs.length - 1];
        for (let i = 0; i < u8.length; i++) cur.bytes.push(u8[i]);
        return 'ok';
      },
      v3ExportFinish(commit) {
        state.finishCalls.push(commit);
        if (commit) state.committed = true;
        return 'ok';
      },
      // ── import (replays exactly what export wrote) ──
      v3ImportBegin() { return 'v3:' + state.manifestJson; },
      v3ImportNextBlob() { state.readIdx += 1; state.readPos = 0; return String(state.blobs[state.readIdx].size); },
      v3ImportReadChunk(n) {
        const cur = state.blobs[state.readIdx];
        if (state.readPos >= cur.bytes.length) return '';
        const end = Math.min(state.readPos + n, cur.bytes.length);
        const slice = cur.bytes.slice(state.readPos, end);
        state.readPos = end;
        return u8ToBase64(Uint8Array.from(slice));
      },
      v3ImportClose() { state.closed = true; },
    };
    return { bridge, state };
  }

  describe('classifyV3ImportBegin', () => {
    it('classifies every native sniff result', () => {
      expect(classifyV3ImportBegin('error:too_large')).toEqual({ kind: 'error', reason: 'too_large' });
      expect(classifyV3ImportBegin('error:corrupt')).toEqual({ kind: 'error', reason: 'corrupt' });
      expect(classifyV3ImportBegin('legacy:{"a":1}')).toEqual({ kind: 'legacy', json: '{"a":1}' });
      expect(classifyV3ImportBegin('v3:{"media":[]}')).toEqual({ kind: 'v3', manifestJson: '{"media":[]}' });
      expect(classifyV3ImportBegin('not-a-backup')).toEqual({ kind: 'unknown' });
      expect(classifyV3ImportBegin('')).toEqual({ kind: 'unknown' });
      expect(classifyV3ImportBegin(/** @type {any} */ (null))).toEqual({ kind: 'unknown' });
    });
  });

  describe('round-trip export → import asserts byte-identity (multi-frame)', () => {
    it('preserves every blob bit-for-bit, including empty + exact-boundary + multi-chunk', async () => {
      const CH = 1024;   // tiny chunk forces multi-frame slicing without huge data
      // Sizes chosen to exercise the boundary arithmetic: empty, sub-chunk, exact
      // chunk, chunk+1 (the off-by-one), and several chunks + a partial tail.
      const sources = [
        { id: 'empty', mime: 'image/png', u8: bytes(0, 1) },
        { id: 'small', mime: 'audio/mp4', u8: bytes(10, 2) },
        { id: 'exact', mime: 'image/jpeg', u8: bytes(CH, 3) },
        { id: 'plus1', mime: 'image/jpeg', u8: bytes(CH + 1, 4) },
        { id: 'multi', mime: 'application/octet-stream', u8: bytes(CH * 3 + 7, 5) },
      ];
      const mediaEntries = sources.map((s) => ({ id: s.id, blob: new Blob([s.u8]) }));
      const manifest = {
        app: 'VOTReader', exportVersion: 3,
        media: sources.map((s) => ({ id: s.id, mime: s.mime, size: s.u8.length })),
      };

      const native = makeFakeNative();
      // No sliceToBase64 injection — exercises the PRODUCTION FileReader slicer
      // (the real export path; SettingsScreen calls runV3AndroidExport without one).
      await runV3AndroidExport({
        bridge: native.bridge,
        manifestJson: JSON.stringify(manifest),
        mediaEntries,
        chunkSize: CH,
      });
      expect(native.state.committed).toBe(true);
      expect(native.state.finishCalls).toEqual([true]);   // committed, never aborted

      // Import side: sniff → manifest → reassemble.
      const sniff = classifyV3ImportBegin(native.bridge.v3ImportBegin());
      expect(sniff.kind).toBe('v3');
      const parsed = JSON.parse(/** @type {any} */ (sniff).manifestJson);

      const out = [];
      for await (const entry of v3AndroidImportEntries({ bridge: native.bridge, media: parsed.media, chunkSize: CH })) {
        out.push({ id: entry.id, mime: entry.blob.type, u8: new Uint8Array(await entry.blob.arrayBuffer()) });
      }

      expect(out.map((o) => o.id)).toEqual(sources.map((s) => s.id));   // order + count preserved
      for (let i = 0; i < sources.length; i++) {
        expect(toArr(out[i].u8)).toEqual(toArr(sources[i].u8));         // BYTE-IDENTITY
        expect(out[i].mime).toBe(sources[i].mime);                      // mime carried from manifest
      }
    });
  });

  describe('export aborts the open sink on any bridge failure (no truncated backup)', () => {
    const failAt = (step) => {
      const calls = [];
      const ok = (name) => () => { calls.push(name); return name === step ? 'error' : 'ok'; };
      return {
        calls,
        bridge: {
          v3ExportBegin: ok('begin'),
          v3ExportWriteBlob: ok('writeBlob'),
          v3ExportChunk: ok('chunk'),
          v3ExportFinish: (commit) => { calls.push('finish:' + commit); return 'ok'; },
        },
      };
    };

    it.each(['begin', 'writeBlob', 'chunk', 'finish'])('a %s failure rejects AND aborts (finish(false))', async (step) => {
      const f = failAt(step === 'finish' ? '__never' : step);   // see note below
      // For the 'finish' case we need v3ExportFinish(true) to fail; override it.
      if (step === 'finish') {
        f.bridge.v3ExportFinish = (commit) => { f.calls.push('finish:' + commit); return commit ? 'error' : 'ok'; };
      }
      const manifest = { media: [{ id: 'x', size: 3 }] };
      const mediaEntries = [{ id: 'x', blob: new Blob([bytes(3, 9)]) }];
      await expect(runV3AndroidExport({
        bridge: /** @type {any} */ (f.bridge), manifestJson: JSON.stringify(manifest), mediaEntries, sliceToBase64, chunkSize: 1024,
      })).rejects.toThrow();
      // The abort MUST fire: a finish(false) call is present after the failure.
      expect(f.calls).toContain('finish:false');
    });
  });

  describe('backup-android-1: a container cut mid-frame salvages, it does not fail the read', () => {
    // The web reader already does this (storage-backup-1): a media-frame problem
    // stops enumeration and returns the manifest plus every frame read cleanly,
    // tagged integrity 'truncated'. The Android walk threw instead, so the SAME
    // damaged file reported "3 of 42 media files still readable" on the web and
    // "corrupt, could not be read" on Android — and the Android verdict is the one
    // that makes a reader delete a 99%-restorable backup and trust the source.
    const media42 = Array.from({ length: 42 }, (_, i) => ({ id: 'm' + i, mime: 'image/png', size: 10 }));

    /**
     * A bridge whose container is cut partway through frame `cutAt`.
     * `how` picks where the cut lands: 'data' = mid-frame bytes (readChunk stops
     * short), 'chunkEof' = the native reader hits EOF mid-frame (error:truncated),
     * 'header' = the cut lands inside the 8-byte frame length (nextBlob EOFs).
     */
    const cutBridge = (cutAt, how) => {
      let frame = -1;
      let servedThisFrame = false;
      return {
        v3ImportNextBlob: () => {
          frame += 1;
          servedThisFrame = false;
          if (frame === cutAt && how === 'header') return 'error:truncated';
          return '10';
        },
        v3ImportReadChunk: () => {
          if (frame === cutAt && how === 'chunkEof') return 'error:truncated';
          if (servedThisFrame) return '';
          servedThisFrame = true;
          // The cut frame yields fewer bytes than it declared, then ends.
          return u8ToBase64(bytes(frame === cutAt ? 4 : 10, frame));
        },
        v3ImportVerify: () => 'ok',
      };
    };

    const drain = async (bridge, media) => {
      const out = [];
      let done = null;
      let salvaged = null;
      for await (const e of v3AndroidImportEntries({
        bridge: /** @type {any} */ (bridge),
        media,
        chunkSize: 1024,
        onDone: (v, s) => { done = v; salvaged = s || null; },
      })) out.push(e);
      return { out, done, salvaged };
    };

    it.each(['data', 'chunkEof', 'header'])('a cut in the %s of frame 3 yields the 3 clean frames and reports truncated', async (how) => {
      const { out, done, salvaged } = await drain(cutBridge(3, how), media42);
      expect(out.map((e) => e.id)).toEqual(['m0', 'm1', 'm2']);
      expect(done).toBe('truncated');
      expect(salvaged).toEqual({ count: 3, bytes: 30 });
    });

    it('a whole file with a wrong sum at its end is told as such', async () => {
      const { out, done } = await drain({ ...cutBridge(-1, 'data'), v3ImportVerify: () => 'mismatch' }, media42);
      expect([out.length, done]).toEqual([42, 'mismatch']);
    });

    it('a broken bridge session still throws — it is not evidence about the file', async () => {
      // 'no_session' means the app lost its own import stream. Reporting "0 of 42
      // readable" for that would be a claim about the backup that nothing checked.
      const bridge = { v3ImportNextBlob: () => 'error:no_session', v3ImportReadChunk: () => '' };
      const gen = v3AndroidImportEntries({ bridge: /** @type {any} */ (bridge), media: media42, chunkSize: 1024 });
      await expect(gen.next()).rejects.toThrow(/nextBlob: no_session/);
    });
  });

  describe('import guards against a corrupt / truncated stream', () => {
    const baseManifestMedia = [{ id: 'a', mime: 'image/png', size: 10 }];

    // backup-android-1 changed the VERDICT on the three cases below, not the
    // detection: each is still caught at exactly the same point, but a damaged
    // media frame now ends the walk instead of failing the whole read, matching
    // what the web reader has done since storage-backup-1. With one frame in the
    // manifest and the damage in that frame, nothing is salvageable — so these
    // pin the floor of the salvage path: zero frames, still a report and not an
    // exception. The corresponding "some survived" cases are the 42-frame ones
    // above.
    const firstFrameDamaged = async (bridge, media) => {
      const out = [];
      let done = null;
      let salvaged = null;
      for await (const e of v3AndroidImportEntries({
        bridge: /** @type {any} */ (bridge), media, chunkSize: 1024,
        onDone: (v, sv) => { done = v; salvaged = sv || null; },
      })) out.push(e);
      expect(out).toEqual([]);
      expect(done).toBe('truncated');
      expect(salvaged).toEqual({ count: 0, bytes: 0 });
    };

    it('BAK2: salvages when a manifest media entry has no numeric size (parity with the web reader)', async () => {
      const bridge = { v3ImportNextBlob: () => '10', v3ImportReadChunk: () => '' };
      await firstFrameDamaged(bridge, [{ id: 'a', mime: 'image/png' }]);
    });

    it('salvages on a truncated frame (fewer bytes than declared)', async () => {
      let served = false;
      const bridge = {
        v3ImportNextBlob: () => '10',
        v3ImportReadChunk: () => { if (served) return ''; served = true; return u8ToBase64(bytes(4, 1)); }, // only 4 of 10
      };
      await firstFrameDamaged(bridge, baseManifestMedia);
    });
  });
});

describe('validateStorePayload', () => {
  it('tolerates unknown store names (forward-compat)', () => {
    expect(validateStorePayload('vot-future-store', { anything: true })).toEqual([]);
    expect(validateStorePayload('vot-future-store', 42)).toEqual([]);
  });

  describe('listObject (notebooks, journal, journal-notebooks)', () => {
    it('rejects when list is not an array', () => {
      expect(validateStorePayload('vot-journal', { list: {} })[0]).toContain('"list" must be an array');
    });
  });
});

describe('validateImportEnvelope', () => {
  it('accepts a valid V2 envelope', () => {
    expect(validateImportEnvelope({ app: 'VOTReader', exportVersion: 2, data: {}, stores: {}, media: {} })).toEqual([]);
  });
  it('accepts a v3 manifest envelope (media is an ARRAY of metadata)', () => {
    expect(validateImportEnvelope({
      app: 'VOTReader', exportVersion: 3, data: {}, stores: {},
      media: [{ id: 'm1', type: 'image', mime: 'image/png', size: 10 }],
    })).toEqual([]);
  });
  it('accepts a V1 envelope (no exportVersion)', () => {
    expect(validateImportEnvelope({ app: 'VOTReader', data: {} })).toEqual([]);
  });
  it('rejects a wrong app field', () => {
    expect(validateImportEnvelope({ app: 'SomethingElse', data: {} })[0]).toMatch(/not a .*backup/i);
  });
  it('fails closed on a newer backup format this client cannot safely interpret', () => {
    const errs = validateImportEnvelope({ app: 'VOTReader', exportVersion: 4, data: {}, stores: {}, media: [] });
    expect(errs.some((e) => e.includes('unsupported exportVersion 4'))).toBe(true);
  });
  // SE1 — prototype-pollution guard. JSON.parse stores "__proto__" as an OWN
  // property (not the setter), so the payloads are built via JSON.parse to mimic
  // a real imported file, not via object literals (which would set the proto).
  it('rejects a top-level __proto__ key (SE1)', () => {
    const p = JSON.parse('{"app":"VOTReader","data":{},"__proto__":{"polluted":true}}');
    expect(validateImportEnvelope(p).some((e) => e.includes('unsafe key'))).toBe(true);
  });
  it('rejects a nested __proto__ key, with its path (SE1)', () => {
    const p = JSON.parse('{"app":"VOTReader","data":{"x":{"__proto__":{"y":1}}}}');
    const errs = validateImportEnvelope(p);
    expect(errs.some((e) => e.includes('unsafe key') && e.includes('__proto__'))).toBe(true);
  });
});

describe('validateV3MediaMetadata', () => {
  it('rejects missing, malformed, and duplicate entries', () => {
    expect(validateV3MediaMetadata(undefined)[0]).toContain('array');
    expect(validateV3MediaMetadata([{ id: '', type: 'image', size: 1 }]).join(' ')).toContain('id');
    expect(validateV3MediaMetadata([{ id: 'm1', type: 'video', size: 1 }]).join(' ')).toContain('type');
    expect(validateV3MediaMetadata([{ id: 'm1', type: 'image', size: -1 }]).join(' ')).toContain('size');
    expect(validateV3MediaMetadata([{ id: 'm1', type: 'image', size: 1.5 }]).join(' ')).toContain('size');
    expect(validateV3MediaMetadata([
      { id: 'm1', type: 'image', size: 1 },
      { id: 'm1', type: 'audio', size: 2 },
    ]).join(' ')).toContain('duplicate');
  });
});

describe('validateMediaRecord', () => {
  it('rejects non-base64 data', () => {
    expect(validateMediaRecord('m1', { data: 'not valid base64!!' })[0]).toContain('not valid base64');
  });
  it('rejects data exceeding the size limit', () => {
    // 20 base64 chars → ~15 decoded bytes; limit 10 → over.
    const errs = validateMediaRecord('m1', { data: 'QUJD'.repeat(5) }, 10);
    expect(errs[0]).toMatch(/limit/);
  });
});

// W10 (sweep 2026-10-13): a v2 record is held to the rule the v3 manifest checks.
// A record this import accepts is written to the device as it is, and the next
// .votbak export writes its id, type and mime into the manifest; a value v3
// refuses there made every later backup unimportable.
describe('validateMediaRecord matches the v3 manifest rule (W10)', () => {
  const ok = { data: 'aGk=', type: 'image', mime: 'image/png', size: 2 };
  it('accepts what our own export writes, with or without mime and size', () => {
    expect(validateMediaRecord('m1', ok)).toEqual([]);
    expect(validateMediaRecord('m1', { data: 'aGk=', type: 'audio' })).toEqual([]);
  });
});

// W10: v3 is a .votbak container (the media bytes are frames after the
// manifest). A plain JSON file stamped 3 has an ARRAY for media, which the v1/v2
// applier read as an id map; every photo and memo on the device was then pruned.
describe('validateImportEnvelope on the JSON path (W10)', () => {
  const v3 = { app: 'VOTReader', exportVersion: 3, data: {}, stores: {}, media: [] };
  it('a JSON file stamped 3 is refused', () => {
    expect(validateImportEnvelope(v3, { json: true }).length).toBeGreaterThan(0);
  });
});

describe('Check a backup', () => {
  // Hand-written counts and no `stores` block, so the summary reads `counts`
  // (its fallback). What the real exporter writes is tested at the end of the file.
  const v3Manifest = {
    app: 'VOTReader',
    exportVersion: 3,
    exportDate: '2026-07-01T12:00:00.000Z',
    counts: {
      _media: 2,
      'vot-notes': 12,
      'vot-annotations': 40,
      'vot-journal': 5,
      'vot-bookmarks': 3,
      'vot-links': 7,
    },
    media: [
      { id: 'a', size: 1000 },
      { id: 'b', size: 2500 },
    ],
  };
  // The stores its counts describe: the restore writes `stores`, never `counts`, so a v3 summary counts these.
  {
    const objOf = (n, f) => Object.fromEntries(Array.from({ length: n }, (_, i) => ['k' + i, f(i)]));
    const listOf = (n) => Array.from({ length: n }, (_, i) => ({ id: 'x' + i, hlKey: 'letter:l' + i }));
    v3Manifest.stores = {
      'vot-notes': objOf(12, () => ({})), 'vot-annotations': objOf(40, (i) => [{ id: 'm' + i, kind: 'highlight' }]),
      'vot-journal': { list: listOf(5) }, 'vot-bookmarks': listOf(3), 'vot-links': listOf(7),
    };
  }

  describe('summarizeBackupManifest', () => {
    it('never throws on garbage — zeros out', () => {
      const s = summarizeBackupManifest({ exportVersion: 3, counts: { 'vot-notes': 'NaN?' }, media: 'nope' });
      expect(s.records).toBe(0);
      expect(s.storeCount).toBe(0);
      expect(s.mediaCount).toBe(0);
      expect(s.date).toBe(null);
      expect(summarizeBackupManifest(null).records).toBe(0);
    });
  });

  describe('formatVerifyReport', () => {
    const s = summarizeBackupManifest(v3Manifest);

    it('v3 with a passing CRC reads as intact', () => {
      const r = formatVerifyReport(s, 'ok', 'v3');
      expect(r.level).toBe('ok');
      expect(r.message).toContain('12 notes');
      expect(r.message).toContain('40 highlights');
      expect(r.message).toContain('5 journal entries');
      expect(r.message).toContain('7 links, plus 2 photos and voice notes');
      // id-datasafe 156: the CRC covers the records; media was only checked for size.
      expect(r.message).toMatch(/everything/i);
      expect(formatVerifyReport({ ...s, mediaCount: 0 }, 'ok', 'v3').message).not.toContain('Photos');
    });

    it('a CRC mismatch is a warning', () => {
      const r = formatVerifyReport(s, 'mismatch', 'v3');
      // id-datasafe 157: plain words, no 'imported-readable'.
      expect(r.message).toMatch(/damaged/i);
      expect(r.level).toBe('warn');
      expect(r.message).toMatch(/damaged/i);
    });
  });

  describe('a salvaged (truncated) container reports what it can give back', () => {
    async function pack(manifest, mediaEntries) {
      const chunks = [];
      await writeContainer(manifest, mediaEntries, (u8) => { chunks.push(u8.slice()); });
      return new Blob(chunks);
    }
    const fill = (n, v) => { const u = new Uint8Array(n); u.fill(v); return u; };

    /** Build a 2-media container and cut into the LAST frame. */
    async function truncatedRead() {
      const good = fill(500, 7);
      const bad = fill(300, 9);
      const manifest = {
        app: 'VOTReader', exportVersion: 3, exportDate: '2026-09-01T12:00:00.000Z',
        counts: { 'vot-notes': 4 },
        media: [{ id: 'good', size: good.length }, { id: 'bad', size: bad.length }],
      };
      const blob = await pack(manifest, [{ blob: new Blob([good]) }, { blob: new Blob([bad]) }]);
      return readContainer(blob.slice(0, blob.size - 50));
    }

    /** What SettingsScreen hands the report: the frames actually read back. */
    const salvagedOf = (read) => ({
      count: read.entries.length,
      bytes: read.entries.reduce((n, e) => n + ((e.meta && e.meta.size) || 0), 0),
    });

    it('REPRO: the report counts the media frames READ, not the number the manifest claims', async () => {
      const read = await truncatedRead();
      expect(read.integrity).toBe('truncated');
      expect(read.entries).toHaveLength(1);   // 1 of 2 is recoverable

      const r = formatVerifyReport(
        summarizeBackupManifest(read.manifest), read.integrity, 'v3', salvagedOf(read),
      );

      expect(r.level).toBe('warn');
      expect(r.message).not.toContain('plus 2 photos and voice notes');
      expect(r.message).toContain('1 of 2 photos and voice notes');
      // The byte figure follows the readable frames too, not the declared total.
      expect(r.message).toContain(formatBytes(500));
      expect(r.message).not.toContain(formatBytes(800));
    });
  });

  /* ─────────────────────────────────────────────────────────────────────────
     The journal store persists `{ list: [...] }` (journal-store.js), and until
     countsVersion 2 both exporters counted that object's KEYS: every backup
     declared 1 journal entry however many it held, and Verify printed the
     claim. The fixture at the top of this file hand-writes 'vot-journal': 5, a
     number the exporter could not produce, which is how the bug outlived its
     own test. These run the real builders; nothing below writes a count.
     ───────────────────────────────────────────────────────────────────────── */
  describe('Verify counts the journal a real export carries', () => {
    const entry = (n) => ({
      id: 'j' + n, title: 'Entry ' + n, blocks: [], mood: null, tags: [], notebookIds: [], pinned: false, created: n, updated: n,
    });
    // Each store in the shape it persists: the journal and its notebooks as
    // `{ list }`, notes as a groupId map, bookmarks as an array.
    const saved = {
      'vot-journal': { list: [1, 2, 3, 4, 5].map(entry) },
      'vot-journal-notebooks': { list: [
        { id: 'jnb1', name: 'Daily', sortIndex: 0, created: 1, updated: 1 },
        { id: 'jnb2', name: 'Prayer', sortIndex: 1, created: 2, updated: 2 },
      ] },
      'vot-notes': { g1: { groupId: 'g1', body: 'a' }, g2: { groupId: 'g2', body: 'b' } },
      'vot-bookmarks': [{ id: 'b1', hlKey: 'bible:genesis:1:1' }],
    };
    const exportCtx = () => ({
      storesMap: Object.fromEntries(Object.keys(saved).map((k) => [k, { store: {}, method: 'replaceAll' }])),
      flagMap: {},
      idbAdapter: { get: async (name) => saved[name] },
      mediaStore: { allIds: async () => [], get: async () => null },
      storageEstimate: async () => ({ quota: null, usage: null }),
      nowIso: () => '2026-09-25T12:00:00.000Z',
    });

    it('v3: buildV3Manifest → container → Verify reports all 5 journal entries', async () => {
      const built = await buildV3Manifest(exportCtx());
      if (!built.ok) throw new Error('export failed');
      const chunks = [];
      await writeContainer(built.manifest, built.mediaEntries, (u8) => { chunks.push(u8.slice()); });
      const read = await readContainer(new Blob(chunks));

      const s = summarizeBackupManifest(read.manifest);
      expect(s.journal).toBe(5);
      const r = formatVerifyReport(s, read.integrity, 'v3');
      expect(r.message).toContain('2 notes, 5 journal entries, 1 bookmark, 2 journal notebooks. ');   // data-7: notebooks named too
    });

    it('legacy v2: buildExportPayload → JSON → Verify reports all 5 journal entries', async () => {
      const built = await buildExportPayload(exportCtx());
      if (!built.ok) throw new Error('export failed');
      const r = formatVerifyReport(summarizeBackupManifest(JSON.parse(JSON.stringify(built.payload))), 'absent', 'legacy');
      expect(r.message).toContain('5 journal entries');
    });
  });

  /* A v1 backup keeps its stores in `data` as localStorage JSON strings and the restore reads them from there
     (applyImportPayload's V1 fallback), but the summary read only `stores` and `counts`: Verify said 0 records
     across 0 data stores and the restore sheet showed zeros for a file about to overwrite the library. */
  describe('summarizeBackupManifest: a v1 backup counted from its data block', () => {
    const v1 = {
      app: 'VOTReader',
      exportDate: '2025-03-01T12:00:00.000Z',
      data: {
        'vot-notes': JSON.stringify({ g1: { groupId: 'g1' }, g2: { groupId: 'g2' } }),
        'vot-bookmarks': JSON.stringify([{ id: 'b1', hlKey: 'bible:john:3:16' }, { id: 'b2', hlKey: 'bible:john:3:3' }]),   // one chapter: one bookmark, as the list shows it
        'vot-links': JSON.stringify([{ id: 'l1' }, { id: 'l2' }, { id: 'l3' }]),
        'vot-state': JSON.stringify({ readItems: { 'v1:genesis:1': 1, 'v1:john:3': 1 }, settings: {} }),
        'vot-welcomed': '1',
        'vot-broken': '{not json',
        'other-key': JSON.stringify([1, 2]),
      },
    };

    it('REPRO: counts what the restore would write, not 0 records across 0 stores', () => {
      const s = summarizeBackupManifest(v1);
      expect([s.notes, s.bookmarks, s.links, s.readMarks]).toEqual([2, 1, 3, 2]);
      expect(s.storeCount).toBe(4);   // notes, bookmarks, links, state; the flag, the broken string and the other key are not stores
      expect(s.records).toBe(2 + 2 + 3 + 2);   // every stored record
      expect(formatVerifyReport(s, 'absent', 'legacy').message).toContain(': 2 notes, 1 bookmark, 3 links, 2 places marked read. ');
    });
  });

  /* Second review of 213e39ce1: a store the restore will skip was told only to screen readers. A v2 file whose
     vot-journal is { list: 'oops' } verified as "contents read back correctly" with a plain dash on the sheet. */
  describe('a store the restore will skip is a visible warning, not a quiet dash', () => {
    const doc = { exportVersion: 2, exportDate: '2026-11-01T12:00:00.000Z', data: {},
      stores: { 'vot-notes': { n1: {}, n2: {} }, 'vot-journal': { list: 'oops' }, 'vot-history': 'junk' }, media: {} };

    it('REPRO: Verify warns and names the kinds that will not restore', () => {
      const s = summarizeBackupManifest(doc);
      const r = formatVerifyReport(s, 'absent', 'legacy');
      expect(r.level).toBe('warn');
      expect(r.message).toMatch(/journal/i);
      expect(r.message).not.toContain('damaged');
    });
  });

  /* ─────────────────────────────────────────────────────────────────────────
     lw-data-6: "are my photos and voice notes all inside?" The exporter skips a
     media record it cannot read (backup.js buildV3Manifest: `if (!rec || !rec.blob)
     continue`) while the journal entry still points at it, so a file can verify
     "intact" and restore an entry with an empty photo. The check compares the
     journal's own photo and voice-note blocks with the media the file carries,
     and names photos and voice notes in the app's words (intuit-fix #70).
     ───────────────────────────────────────────────────────────────────────── */
  describe('Check a backup: every photo and voice note the journal shows is inside (lw-data-6)', () => {
    const journalWith = (blocks) => ({ list: [{ id: 'j1', title: 'Entry', blocks, created: 1, updated: 1 }] });
    const img = (id) => ({ id: 'b-' + id, type: 'image', mediaId: id });
    const aud = (id) => ({ id: 'b-' + id, type: 'audio', mediaId: id });
    const file = (blocks, media) => ({ app: 'VOTReader', exportVersion: 3, exportDate: '2026-11-30T12:00:00.000Z',
      stores: { 'vot-journal': journalWith(blocks) }, media });

    it('a photo and a voice note the journal points to but the file lacks: a warning that names them', () => {
      const s = summarizeBackupManifest(file([img('p1'), img('p9'), aud('v7')], [{ id: 'p1', type: 'image', size: 1 }]));
      expect(s.missingPhotos).toBe(1);
      expect(s.missingVoiceNotes).toBe(1);
      const r = formatVerifyReport(s, 'ok', 'v3');
      expect(r.level).toBe('warn');
      expect(r.message).toContain('1 photo and 1 voice note your journal shows are not in this file');
      expect(r.message).not.toContain('Every photo');
    });
  });
});
