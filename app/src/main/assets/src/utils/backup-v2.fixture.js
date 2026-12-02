/* The v2 JSON backup every build before v3 wrote (audit data-8, 12-02). No build writes it any more: Back up
   writes v3 (buildV3Manifest + the container), and nothing in the app called this. A v2 FILE is still restored
   (applyImportPayload reads it), so the tests keep the writer here to make real v2 files; it ships in no bundle
   (backup-known-parts.test.js pins that no app source imports it). */
import {
  DEFAULT_MEDIA_LIMIT_BYTES, DEFAULT_DATA_LS_KEYS, COUNTS_VERSION, countStoreRecords,
  _collectStoresForExport, _defaultStorageEstimate,
} from './backup.js';
import { backupWarn } from './backup-warn.js';

/**
 * Encode a Blob to base64 by streaming it in small chunks — never
 * loads the whole blob into a single string via FileReader, which would
 * OOM on >1 MB media on budget devices (see CLAUDE.md rule 5). 8192 is
 * below the String.fromCharCode.apply argument-count limit on every
 * engine we target (chrome108+).
 * @param {Blob} blob
 * @returns {Promise<string>}
 */
export async function blobToBase64(blob) {
  const CHUNK = 8192;
  const reader = blob.stream().getReader();
  let binary = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    for (let i = 0; i < value.length; i += CHUNK) {
      const slice = value.subarray(i, Math.min(i + CHUNK, value.length));
      binary += String.fromCharCode.apply(null, /** @type {any} */ (slice));
    }
  }
  return btoa(binary);
}

/**
 * Read every store + flag + media blob into a V2 backup payload. Reads
 * stores STRAIGHT FROM IDB (the durable truth), not the in-memory cache.
 *
 * Fails LOUD (U6): if ANY store read or the media loop THROWS, returns
 * `{ ok:false, reason:'read-failure', problems }` instead of a
 * silently-incomplete-but-valid-looking payload — the caller must abort,
 * never write a half backup. Media over the limit returns
 * `{ ok:false, reason:'media-limit' }`.
 *
 * Loud, but never empty. A store whose write did not land (`whenSaved()`
 * false — the bounded write-retry exhausted or is still outstanding) and a
 * store still 'pending'/'degraded' are BOTH still exported: the IDB read
 * behind them succeeds and returns the durable truth, so the payload comes
 * back with `ok:true` and their names in `problems`, and the caller says
 * "Backup saved — 1 recent change may be missing" instead of "Backup saved."
 * Withholding the file here would be worse than a stale byte: a failed IDB
 * put is exactly what raises StorageHealthBanner's non-dismissable "Export
 * your data now", `_lastWrite` stays rejected until a later put SUCCEEDS, and
 * puts are failing because the disk is full — so an abort makes export/import,
 * the ONLY backup in this app, deterministically unavailable in the one state
 * the app itself calls an emergency, with "please try again" that cannot work.
 * A read that threw is different and still aborts: there the bytes really are
 * missing (Verifier, storage-backup-2 follow-up, 2026-09-04).
 *
 * @param {import('./backup.js').BuildExportCtx} ctx
 * @returns {Promise<import('./backup.js').BuildExportResult>}
 */
export async function buildExportPayload(ctx) {
  const {
    storesMap, flagMap, idbAdapter, mediaStore,
    diagnosticLog = [],
    mediaLimitBytes = DEFAULT_MEDIA_LIMIT_BYTES,
    dataLsKeys = DEFAULT_DATA_LS_KEYS,
    nowIso = () => new Date().toISOString(),
    storageEstimate = _defaultStorageEstimate,
  } = ctx;

  // (a) data (the LS boot-shim; V1 clients reading this file see just theme +
  // fontStyle restored, an intentional limitation) and (b) every store, read
  // straight from IDB after the durability barrier: _collectStoresForExport.
  const { staleProblems, exportProblems, data, stores, meta, unreadable } = await _collectStoresForExport(storesMap, flagMap, idbAdapter, dataLsKeys);

  // (c) media: encode JournalMediaStore blobs as base64.
  /** @type {Record<string, any>} */
  const media = {};
  let totalMediaBytes = 0;
  try {
    const ids = await mediaStore.allIds();
    for (const id of ids) {
      const rec = await mediaStore.get(id);
      if (!rec || !rec.blob) continue;
      totalMediaBytes += rec.blob.size || 0;
      if (totalMediaBytes > mediaLimitBytes) {
        return { ok: false, reason: 'media-limit' };
      }
      const b64 = await blobToBase64(rec.blob);
      media[id] = {
        type: rec.type, mime: rec.mime, size: rec.size,
        width: rec.width, height: rec.height, duration: rec.duration,
        created: rec.created,
        data: b64,
      };
    }
  } catch (e) {
    backupWarn('media export failed', e);
    exportProblems.push('journal media');
  }

  // W2.5 — storageQuota + storageUsed diagnostic fields (raw bytes).
  const { quota: storageQuota, usage: storageUsed } = await storageEstimate();

  // Abort loudly on any read failure rather than write a misleading,
  // incomplete-but-valid-looking backup file (U6).
  if (exportProblems.length) {
    return { ok: false, reason: 'read-failure', problems: exportProblems };
  }

  // Integrity manifest: per-store record count + media count, so an
  // import can verify the round-trip captured everything (U14 check).
  /** @type {Record<string, number>} */
  const counts = { _media: Object.keys(media).length };
  for (const name of Object.keys(stores)) counts[name] = countStoreRecords(stores[name]);

  const payload = {
    app: 'VOTReader',
    exportVersion: 2,
    exportDate: nowIso(),
    diagnosticLog: diagnosticLog,
    storageQuota: storageQuota,
    storageUsed: storageUsed,
    countsVersion: COUNTS_VERSION,
    counts: counts,
    data: data,
    stores: stores,
    media: media,
  };
  if (meta) /** @type {any} */ (payload).meta = meta;
  return { ok: true, payload, problems: staleProblems, unreadable };
}
