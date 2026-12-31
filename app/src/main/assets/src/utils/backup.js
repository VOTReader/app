/* Backup data plane — export-payload build + import-apply (U1/U14).
   ──────────────────────────────────────────────────────────────────
   Export/Import is the only FULL backup in VOTReader (no cloud sync,
   no account; Android's Google backup carries only the daily
   SnapshotStore JSON, ds-backup 2026-10-23). Per
   [[user-data-paramount]] this is one of the most load-bearing
   surfaces in the codebase, so the DATA path is extracted here as
   pure, dependency-injected functions that can be exercised
   end-to-end against the real stores + a fake IndexedDB — a true
   export → wipe → import → reload round-trip (backup.test.js).

   SettingsScreen owns only the UI ORCHESTRATION around these:
   the "Preparing…/Importing…" toasts, the confirm dialog + summary,
   the degraded-store precondition guard, the completion toast, the
   reload timer, and the PlatformBridge.saveToFile / pickImportFile
   wiring. Everything that touches user DATA lives here.

   Nothing in this module reaches a global: every store, adapter,
   media store, validator, and clock is passed in via the ctx object.
   That is what makes the round-trip test possible without loading the
   whole bundle-b global surface — and it keeps the data path honest
   about exactly what it depends on.
*/

import { validateV3MediaMetadata, findUnsafeKey } from './import-validators.js';
import { applyBackupMeta, readBackupMeta } from './song-votes-backup.js';
import { backupWarn } from './backup-warn.js';
import { BACKUP_LOCK, backupLockBusy, canQueryBackupLock, withBackupLockWithin } from './backup-lock.js';
import { storesSkippedWith } from './backup-related.js';
import { deviceCopy } from './device-word.js';
import { copyNoteDrafts } from './note-draft.js';
import { JOURNAL_DRAFT_KEY, journalDraftsSince, storeJournalDrafts } from './journal-drafts.js';
import { RESTORE_INFLIGHT_KEY, parseRestoreMarker } from './restore-marker.js';
import { isQuotaError } from './disk-full.js';

/**
 * @typedef {{ store: any, method: string }} ExportableEntry
 * @typedef {Record<string, ExportableEntry>} StoresMap
 * @typedef {Record<string, any>} FlagMap
 */

/** 100 MB hard guard — a backup larger than this is refused (the JSON
 *  base64 round-trip would OOM a budget device). */
export const DEFAULT_MEDIA_LIMIT_BYTES = 100 * 1024 * 1024;

/** localStorage keys carried verbatim in the payload's `data` block
 *  (the boot-shim StateStore mirror; a V1 client restores theme +
 *  fontStyle from this). */
export const DEFAULT_DATA_LS_KEYS = ['vot-state'];

/** The rule a payload's `counts` block was written with, stamped on it as
 *  `countsVersion` so an import recounts each file by its own writer's rule.
 *  Absent = 1: every backup written before 2026-09-25 counted a `{ list }`
 *  store's keys, so it declares 1 journal entry however many it holds.
 *  2 = countStoreRecords. */
export const COUNTS_VERSION = 2;

/**
 * Whether a v1/v2 restore writes this file's `stores` block, or (false) its V1 `data` strings: the one test
 * applyImportPayload makes, shared with the counts sheet (backup-verify summarizeBackupManifest) so the sheet
 * counts what the restore will write. An ABSENT stamp is v1, as validateImportEnvelope reads it.
 * @param {any} parsed
 * @returns {boolean}
 */
export function readsStoresBlock(parsed) {
  const exportVersion = (parsed && parsed.exportVersion !== undefined) ? parsed.exportVersion : 1;
  return !!(exportVersion >= 2 && parsed.stores && typeof parsed.stores === 'object');
}

/**
 * How many records one store carries in a backup: the rule behind the
 * `counts` block both builders write, BAK3's import reconciliation
 * (verifyImportCounts) and Verify's summary (backup-verify.js). An array
 * counts its items; a `{ list: [...] }` store (vot-journal,
 * vot-journal-notebooks, vot-notebooks) counts its list, not its one key; any
 * other object counts its keys; a flag or other scalar counts 1.
 * @param {any} value  one entry of a payload's `stores` block
 * @returns {number}
 */
export function countStoreRecords(value) {
  if (value == null) return 0;
  if (Array.isArray(value)) return value.length;
  if (typeof value === 'object') return Array.isArray(value.list) ? value.list.length : Object.keys(value).length;
  return 1;
}

/**
 * countsVersion 1, the rule a payload without `countsVersion` was written
 * with. Kept only so verifyImportCounts can recount those files the way their
 * writer did; nothing writes it any more.
 * @param {any} value
 * @returns {number}
 */
function _countsV1(value) {
  return Array.isArray(value) ? value.length : (value && typeof value === 'object' ? Object.keys(value).length : 1);
}

/**
 * Decode a base64 string to a Blob. Caller owns the lifetime.
 * @param {string} b64
 * @param {string} [mime]
 * @returns {Blob}
 */
export function base64ToBlob(b64, mime) {
  // U19: validate the FULL base64 string up front. validateMediaRecord only
  // sniffs the first ~100 chars (import-validators), so a record can pass that
  // yet carry corruption deeper in. atob throws on bad input anyway (the import
  // media loop catches it), but a precise check gives a clear error + defends
  // any future caller that doesn't wrap this in try/catch.
  if (typeof b64 !== 'string' || b64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(b64)) {
    throw new Error('base64ToBlob: malformed base64 input');
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime || 'application/octet-stream' });
}

/**
 * Best-effort storage-estimate read, feature-detected. Returns raw
 * bytes (quota + usage) or nulls if the API is unavailable / throws.
 * @returns {Promise<{ quota: number | null, usage: number | null }>}
 */
export async function _defaultStorageEstimate() {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.estimate === 'function') {
      const est = await navigator.storage.estimate();
      return {
        quota: est && typeof est.quota === 'number' ? est.quota : null,
        usage: est && typeof est.usage === 'number' ? est.usage : null,
      };
    }
  } catch (_e) { /* best-effort diagnostic; null on failure */ }
  return { quota: null, usage: null };
}

/**
 * @typedef {Object} BuildExportCtx
 * @property {StoresMap} storesMap   store-name → { store, method }
 * @property {FlagMap}   flagMap     store-name → flag store
 * @property {{ get(name: string, key: string): Promise<any> }} idbAdapter
 * @property {{ allIds(): Promise<string[]>, get(id: string): Promise<any> }} mediaStore
 * @property {any[]} [diagnosticLog] diagnostic ring-buffer entries to embed
 * @property {number} [mediaLimitBytes]
 * @property {string[]} [dataLsKeys]
 * @property {() => string} [nowIso]
 * @property {boolean} [libraryNotOpened]  lw-engine-17e: the database refused to open (a full phone): export session copies
 * @property {() => Promise<{ quota: number | null, usage: number | null }>} [storageEstimate]
 */

/**
 * `problems` on an `ok:true` result names the stores whose CONTENT may be one
 * change behind — not a reason to withhold the backup, only to say so.
 * @typedef {(
 *   | { ok: true, payload: any, problems: string[], unreadable?: string[] }
 *   | { ok: false, reason: 'media-limit' }
 *   | { ok: false, reason: 'read-failure', problems: string[] }
 * )} BuildExportResult
 */

/**
 * Names of stores/flags NOT in the 'loaded' state (still 'pending' or
 * dropped to 'degraded') — a store in either state keeps this session's
 * writes ONLY in its in-memory overlay/queue (cached-store.js
 * `_shouldDefer`), so a builder that reads straight from IDB after the
 * durability barrier would miss them and ship a stale-but-valid-looking
 * snapshot. No `getState()` counts as loaded (LS-only stores, plain test
 * fakes never model hydration state).
 *
 * These names ride out on `problems` with `ok:true`: hydration failing is not
 * a reason to refuse the only backup this app has (see the builders' doc).
 * @param {StoresMap} storesMap
 * @param {FlagMap} flagMap
 * @returns {string[]}
 */
function _unloadedStores(storesMap, flagMap) {
  /** @type {string[]} */
  const bad = [];
  for (const [name, entry] of Object.entries(storesMap)) {
    if (typeof entry.store.getState === 'function' && entry.store.getState() !== 'loaded') bad.push(name);
  }
  for (const [name, s] of Object.entries(flagMap)) {
    if (typeof s.getState === 'function' && s.getState() !== 'loaded') bad.push(name);
  }
  return bad;
}

/**
 * The half of an export v2 and v3 share (v15-code-health-07: it was two copies).
 *
 * U6/W2.2: a store still 'pending' or 'degraded' keeps this session's writes
 * only in its overlay/queue, and the reads below go STRAIGHT TO IDB — so the
 * exported bytes are the durable truth minus this session's edits. Name it,
 * ship it: `staleProblems` travels out on the ok:true result.
 *
 * S1: flush any in-flight store writes to IDB BEFORE reading. Stores _save()
 * fire-and-forget and the loops below read STRAIGHT FROM IDB (the durable
 * truth), so an edit made moments before Export could otherwise be missed from
 * the ONLY backup. whenSaved() resolves false when that store's last put
 * REJECTED (never rejects itself) — a store in that state is one change behind
 * on disk, which is a caption on the backup, not a reason to refuse it. Mirrors
 * the import durability barrier (applyImportPayload).
 *
 * Read failures are the separate, fatal kind (`exportProblems`): the bytes are
 * genuinely absent, and the caller aborts rather than write a backup that LOOKS
 * complete but dropped a store — the worst failure for the ONLY backup.
 *
 * @param {Record<string, { store: any, method: string }>} storesMap
 * @param {Record<string, any>} flagMap
 * @param {any} idbAdapter
 * @param {string[]} dataLsKeys  the localStorage keys carried as `data` (the boot shim)
 * @param {{ libraryNotOpened?: boolean, deadline?: ReturnType<typeof _exportDeadline> }} [opts]  lw-engine-17d: the database refused
 *   to open (a full phone); lw-engine-18: the export's shared read deadline (its own when none is given)
 * @returns {Promise<{ staleProblems: string[], exportProblems: string[], data: Record<string, string>, stores: Record<string, any>, meta: Record<string, any> | null, unreadable: string[], fromMemory: string[], sessionOnly: string[] }>}
 */
export async function _collectStoresForExport(storesMap, flagMap, idbAdapter, dataLsKeys, opts) {
  const staleProblems = _unloadedStores(storesMap, flagMap);
  const ownDeadline = !(opts && opts.deadline);
  const deadline = (opts && opts.deadline) || _exportDeadline(EXPORT_READ_WAIT_MS);
  try {

  const _saveNames = [...Object.keys(storesMap), ...Object.keys(flagMap)];
  const _saveTargets = [...Object.values(storesMap).map(({ store }) => store), ...Object.values(flagMap)];
  // lw-engine-18: a save that has not landed in EXPORT_SAVE_WAIT_MS is one that failed (a full disk stops answering).
  const saveResults = await _allSavedWithin(_saveTargets, EXPORT_SAVE_WAIT_MS);
  /* lw-engine-16: a store whose save failed (a full disk) is exported as the reader sees it - what its save would have
     written - not as the older copy on disk: the banner offers Back up now to keep exactly that work. Only a loaded
     store (an unloaded one's session edits sit in its queue: staleProblems above) that can say so. */
  /** @type {Set<string>} */
  const fromScreen = new Set();
  saveResults.forEach((ok, i) => {
    const s = _saveTargets[i];
    if (!ok && !staleProblems.includes(_saveNames[i]) && s && typeof s.exportValue === 'function') fromScreen.add(_saveNames[i]);
  });
  saveResults.forEach((ok, i) => {
    if (!ok && !staleProblems.includes(_saveNames[i]) && !fromScreen.has(_saveNames[i])) {
      backupWarn('export: store write not durable', _saveNames[i]);
      staleProblems.push(_saveNames[i]);
    }
  });

  /** @type {string[]} */
  const exportProblems = [];

  /** @type {Record<string, string>} */
  const data = {};
  for (const k of dataLsKeys) {
    const v = localStorage.getItem(k);
    if (v != null) data[k] = v;
  }

  /** @type {Record<string, any>} */
  const stores = {};
  /** data-3: stores whose record is broken (a DataError): the backup goes on without them and says so. @type {string[]} */
  const unreadable = [];
  /* lw-engine-17: a full phone ends with the browser force-closing the database, and a restart cannot open it with no
     room: every read below throws, and what is on screen is the whole library. A loaded store's own copy is exported
     then (unmerged: there is no disk copy), so Back up now still writes it. A store that never loaded has no copy worth
     the name (its edits sit in a queue over an unread disk): that stays the loud abort. */
  const onScreenCopy = (/** @type {string} */ name, /** @type {any} */ s) => !staleProblems.includes(name) && !!s && typeof s.exportValue === 'function';
  /** @type {string[]} */
  const fromMemory = [];
  /* lw-engine-17d: the database refused to open (a phone full when the app opened): no store ever loaded, and what is
     on screen is what the reader added since. Each store's session copy is exported then, named session-only, so the
     reader keeps it when the app closes (restore with Merge adds it back). Without the refusal it stays the abort. */
  const sessionCopy = (/** @type {string} */ name, /** @type {any} */ s) => !!(opts && opts.libraryNotOpened) && staleProblems.includes(name) && !!s && typeof s.exportValue === 'function';
  /** @type {string[]} */
  const sessionOnly = [];
  for (const name of Object.keys(storesMap)) {
    try {
      const v = await deadline.race(idbAdapter.get(name, 'v'), name);
      if (fromScreen.has(name)) stores[name] = storesMap[name].store.exportValue(v);
      else if (v !== undefined) stores[name] = v;
    } catch (e) {
      backupWarn('export: store read failed', name, e);
      if (e && /** @type {any} */ (e).name === 'DataError') unreadable.push(name);
      else if (onScreenCopy(name, storesMap[name].store)) { stores[name] = storesMap[name].store.exportValue(undefined, { noDisk: true }); fromMemory.push(name); }
      else if (sessionCopy(name, storesMap[name].store)) { stores[name] = storesMap[name].store.exportValue(undefined, { noDisk: true }); sessionOnly.push(name); }
      else exportProblems.push(name);
    }
  }
  for (const name of Object.keys(flagMap)) {
    try {
      const v = await deadline.race(idbAdapter.get(name, 'v'), name);
      if (fromScreen.has(name)) stores[name] = !!flagMap[name].exportValue(v);
      else if (v !== undefined) stores[name] = !!v;
    } catch (e) {
      backupWarn('export: flag read failed', name, e);
      if (onScreenCopy(name, flagMap[name])) { stores[name] = !!flagMap[name].exportValue(undefined, { noDisk: true }); fromMemory.push(name); }
      else if (sessionCopy(name, flagMap[name])) { stores[name] = !!flagMap[name].exportValue(undefined, { noDisk: true }); sessionOnly.push(name); }
      else exportProblems.push(name);
    }
  }
  // data-rest-n1: Liked Songs (IDB meta's votes map) ride beside the stores.
  /** @type {Record<string, any> | null} */
  let meta = null;
  // Best effort: an unreadable votes map never costs the reader the rest of the backup.
  // lw-data-18 (refuter): still best effort, but NAMED: a file without the Liked Songs is not the whole library, and
  // a caller that gates Delete everything on 'saved' must hear so ('partial').
  try { meta = await deadline.race(readBackupMeta(idbAdapter), 'song-votes'); } catch (e) { backupWarn('export: meta read failed', 'song-votes', e); unreadable.push('song-votes'); }
  // An unreadable store is named once, as unreadable, not also as a change that may be missing.
  return { staleProblems: staleProblems.filter((n) => !unreadable.includes(n) && !fromMemory.includes(n) && !sessionOnly.includes(n)), exportProblems, data, stores, meta, unreadable, fromMemory, sessionOnly };
  } finally { if (ownDeadline) deadline.stop(); }
}

/* lw-engine-18 (APK on vot_play36, the phone full when the app opened): Back up now stayed on 'Preparing export…' for
   good. On a full disk the database stops answering: a merge save waits inside its store lock on a read or put that
   never settles, so whenSaved() never settles, and every read after it waits the same way. Each wait on the disk in an
   export is bounded: a save not landed by EXPORT_SAVE_WAIT_MS counts as failed (the store goes out as the reader sees
   it), and every read after is bounded by EXPORT_READ_WAIT_MS (a read that has not answered counts as a read
   failure: the on-screen or session copy, else the loud abort). After one read has gone unanswered the rest fail at
   once, so twenty stores that never answer cost one wait, not twenty. */
/** How long the export waits for the stores' last saves to land. */
export const EXPORT_SAVE_WAIT_MS = 5000;
/** How long one read of an export may wait on the database. */
export const EXPORT_READ_WAIT_MS = 10000;

/** @param {string} what */
function _exportTimeout(what) {
  const e = new Error(what + ': the database did not answer in time (a full disk?)');
  e.name = 'TimeoutError';
  return e;
}

/**
 * The bound on an export's reads: each read that has not answered in `ms` fails, and once one has, the database is
 * taken as not answering and every later read fails at once. A slow disk that does answer is read in full, however
 * many photos it holds; a disk that never answers costs one wait, not one per store.
 * @param {number} ms
 * @returns {{ race: <T>(p: Promise<T>, what: string) => Promise<T>, stop: () => void }}
 */
export function _exportDeadline(ms) {
  let gone = false;
  /** @type {Set<any>} */ const timers = new Set();
  return {
    race: (p, what) => {
      if (gone) { Promise.resolve(p).catch(() => {}); return Promise.reject(_exportTimeout(what)); }
      /** @type {any} */ let timer = null;
      const late = new Promise((_resolve, reject) => {
        timer = setTimeout(() => { gone = true; reject(_exportTimeout(what)); }, ms);
        timers.add(timer);
      });
      return /** @type {any} */ (Promise.race([p, late]).finally(() => { clearTimeout(timer); timers.delete(timer); }));
    },
    stop: () => { for (const t of timers) clearTimeout(t); timers.clear(); },
  };
}

/**
 * whenSaved() for every target, each false once `ms` has passed without an answer.
 * @param {any[]} targets
 * @param {number} ms
 * @returns {Promise<boolean[]>}
 */
async function _allSavedWithin(targets, ms) {
  /** @type {any} */ let timer = null;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve(false), ms); });
  try {
    return await Promise.all(targets.map((s) => Promise.race([_whenSaved(s), late])));
  } finally { clearTimeout(timer); }
}

/** Whether a photo or voice note can be read to its end: its record can stand while its file is gone or cut short (the power went
 *  while it was being written). @param {any} blob @returns {Promise<boolean>} */
export function readable(blob) {
  return !blob.size || !blob.slice ? Promise.resolve(true) : blob.slice(-1).arrayBuffer().then((/** @type {ArrayBuffer} */ b) => b.byteLength > 0, () => false);
}

/**
 * Build a v3 streaming-export MANIFEST + the ordered media blob list
 * (BACKUP-STREAMING-PLAN.txt). Unlike the v2 writer (backup-v2.fixture.js), media is NOT
 * base64-inlined: the manifest carries per-blob METADATA only, and the blobs are
 * returned separately for the container codec (writeContainer) to stream as raw
 * frames — so peak memory is the (small) store data + one blob at a time, which
 * is what makes GB-scale export safe.
 *
 * Same loud-abort contract as the v2 writer had (U6): any store/media read
 * failure returns { ok:false, reason:'read-failure', problems } so the caller
 * never writes a silently-incomplete backup. And the same never-empty rule: a
 * store still 'pending'/'degraded', or whose write did not land, still exports
 * and comes back on `problems` with `ok:true` (see the v2 writer's doc in backup-v2.fixture.js for
 * why refusing there would strand the reader). The two share `_unloadedStores`
 * + the whenSaved-capture and the whole store read (_collectStoresForExport).
 *
 * The flush + store/data read is _collectStoresForExport, shared with
 * the v2 writer in backup-v2.fixture.js (the P5 fold, BACKUP-STREAMING-PLAN.txt; v15-code-health-07):
 * only the media half differs.
 *
 * @param {BuildExportCtx} ctx
 * @returns {Promise<{ ok:true, manifest:any, manifestBytes:number, mediaEntries: Array<{id:string, blob:Blob}>, problems:string[], unreadable?:string[], broken?:number }
 *   | { ok:false, reason:'read-failure', problems:string[] }>}
 */
export async function buildV3Manifest(ctx) {
  const {
    storesMap, flagMap, idbAdapter, mediaStore,
    diagnosticLog = [],
    dataLsKeys = DEFAULT_DATA_LS_KEYS,
    nowIso = () => new Date().toISOString(),
    storageEstimate = _defaultStorageEstimate,
  } = ctx;

  // The same durability barrier, data and store read as v2 (_collectStoresForExport).
  const deadline = _exportDeadline(EXPORT_READ_WAIT_MS);   // lw-engine-18: every read of this export shares it
  try {
  const { staleProblems, exportProblems, data, stores, meta, unreadable, fromMemory, sessionOnly } = await _collectStoresForExport(storesMap, flagMap, idbAdapter, dataLsKeys, { libraryNotOpened: !!ctx.libraryNotOpened, deadline });

  // Media: per-blob METADATA for the manifest + the blob refs (SAME order) for
  // the container to stream. No base64, no size cap (streaming is bounded). The
  // manifest `size` is the ACTUAL blob byte length — readContainer checks each
  // frame's length against it, so it must be the real size.
  /** @type {Array<any>} */
  const mediaMeta = [];
  /** @type {Array<{id:string, blob:Blob}>} */
  const mediaEntries = [];
  /** Those left out because the disk gives them back broken: one of them stopped every backup, for good. */
  let broken = 0;
  try {
    /** Adds one; false when it cannot be read. @param {string} id */
    const add = async (id) => {
      const rec = await deadline.race(mediaStore.get(id), 'journal media');
      if (!rec || !rec.blob) return true;
      if (!(await deadline.race(readable(rec.blob), 'journal media'))) return false;
      // All it says but the bytes, the mark of a recording in no entry too: without it a restore left it to the weekly sweep, never offered.
      mediaMeta.push({ ...rec, id, size: rec.blob.size, blob: undefined });
      mediaEntries.push({ id: id, blob: rec.blob });
      return true;
    };
    /** @type {string[]} */ let ids = await deadline.race(mediaStore.allIds(), 'journal media');
    // Safari refuses a file for some seconds now and then (4.5 s measured): asked for again before it is left out.
    for (const wait of [0, 1000, 2000, 4000]) {
      if (wait && ids.length) await new Promise((ok) => setTimeout(ok, wait));
      /** @type {string[]} */ const refused = [];
      for (const id of ids) if (!(await add(id))) refused.push(id);
      ids = refused;
    }
    broken = ids.length;
  } catch (e) {
    backupWarn('media export failed', e);
    // lw-engine-17: with the database closed (the stores came from the screen) the photos and memos are out of reach
    // too; the backup of everything else is worth more than none, and the toast names what it lacks.
    if (fromMemory.length || sessionOnly.length) { mediaMeta.length = 0; mediaEntries.length = 0; unreadable.push('journal media'); }
    else exportProblems.push('journal media');
  }

  // Best effort, as the estimate always was: past the deadline it is unknown.
  const { quota: storageQuota, usage: storageUsed } = await deadline.race(storageEstimate(), 'storage estimate').catch(() => ({ quota: null, usage: null }));

  if (exportProblems.length) {
    return { ok: false, reason: 'read-failure', problems: exportProblems };
  }

  /** @type {Record<string, number>} */
  const counts = { _media: mediaMeta.length };
  for (const name of Object.keys(stores)) counts[name] = countStoreRecords(stores[name]);

  const manifest = {
    app: 'VOTReader',
    exportVersion: 3,
    exportDate: nowIso(),
    diagnosticLog: diagnosticLog,
    storageQuota: storageQuota,
    storageUsed: storageUsed,
    countsVersion: COUNTS_VERSION,
    counts: counts,
    data: data,
    stores: stores,
    media: mediaMeta,
  };
  if (meta) /** @type {any} */ (manifest).meta = meta;
  // lw-engine-19 (review MED 2): a file of one session's additions (the library refused at open) says so itself, so
  // Verify and the restore sheet never take it for the whole library, and Replace with it is not offered.
  if (sessionOnly.length) /** @type {any} */ (manifest).sessionOnly = sessionOnly.slice();
  // UTF-8 size of the manifest frame as it will be written. Android's native
  // import refuses a manifest over StorageManager.MAX_V3_MANIFEST_SIZE (16 MiB);
  // exposing the size lets the export UI warn while the data still lives on
  // this device instead of at restore time on a wiped phone.
  const manifestBytes = new TextEncoder().encode(JSON.stringify(manifest)).length;
  return { ok: true, manifest, manifestBytes, mediaEntries, problems: staleProblems, unreadable, broken, ...(sessionOnly.length ? { sessionOnly } : {}) };
  } finally { deadline.stop(); }
}

/**
 * Resolve a store's durability barrier without throwing. `true` for a
 * store with no whenSaved() (LS-mode / never-written); the store's own
 * promise otherwise.
 * @param {any} s
 * @returns {Promise<boolean>}
 */
function _whenSaved(s) {
  return (s && typeof s.whenSaved === 'function') ? s.whenSaved() : Promise.resolve(true);
}

// ── Shared import apply (folds the v2 applyImportPayload + the v3 applyV3) ──
// The LS reseed, the v2-shape store/flag apply, and the U1 durability barrier
// were duplicated verbatim across both appliers (only the MEDIA handling — v2
// base64 decode vs v3 streamed frames — and applyImportPayload's V1 fallback
// genuinely differ). These three helpers are the single source of truth for the
// shared parts (the BACKUP-STREAMING-PLAN P5 fold). Module-private; covered by
// the applyImportPayload + applyV3 integration tests.

/**
 * Reseed the localStorage shim keys from a backup's `data` map: clear each known
 * key, then restore the string value of each one the backup carries.
 * W10: only those keys. A v1 file carries every vot-* key of its day; writing
 * them all back left an old copy of each store in localStorage for good, and the
 * stores seed from that copy when IndexedDB comes back empty, so a later wipe
 * revived the old library instead of the auto-restore. The stores get their
 * records from the backup itself (the V1 fallback below).
 * @param {Record<string, any> | null | undefined} dataObj
 * @param {string[]} dataLsKeys
 */
function _reseedLsData(dataObj, dataLsKeys) {
  dataLsKeys.forEach((k) => {
    try { localStorage.removeItem(k); } catch (_e) { /* non-fatal */ }
  });
  // n4-03: the journal re-key's stamp (JOURNAL_REKEY_STAMP, stores/journal-mark-rekey.js;
  // backup.test.js pins the two spellings together). A restored backup's position
  // keys get the first, position-aware pass on the boot after the reload.
  try { localStorage.removeItem('vot.journalRekey'); } catch (_e) { /* non-fatal */ }
  const lsData = dataObj || {};
  dataLsKeys.forEach((k) => {
    if (!Object.prototype.hasOwnProperty.call(lsData, k)) return;
    const v = lsData[k];
    if (typeof v === 'string') {
      try { localStorage.setItem(k, v); } catch (e) { backupWarn('LS write failed for', k, e); }
    }
  });
}

/**
 * n4-01: an import RESTORES. A merge store writes the backup as it is
 * (CachedStore.replaceExact) instead of merging it newest-wins with the
 * device's copy, which kept every record edited since the backup. Every
 * import path (v1, v2, v3) comes through here.
 * @param {any} store
 * @param {string} method
 * @param {any} data
 */
function _restoreStore(store, method, data) {
  if (typeof store.replaceExact === 'function') store.replaceExact(method, data);
  else store[method](data);
}

/**
 * dl5 (2026-11-04): the device's own localStorage copies of words in a store the
 * import has just replaced. They belong to the old library, and they outlived the
 * restore: the journal editor takes a draft back when it is newer than the entry
 * it names (JRNL-1), and a restored entry carries the backup's older stamp, so the
 * first open of it showed the device's words and its exit save wrote them over the
 * restore; a note draft (utils/note-draft.js) was offered over the restored note the
 * same way; the New-Entry marker counted a restored entry a second time on its next
 * save. Dropped only for a store this backup restored: a store it does not carry is
 * left as it is, its drafts with it. What another tab wrote down since this restore began
 * (its marker) stays. Keys: JournalEditorScreen.jsx JOURNAL_DRAFT_KEY
 * and JRN_NEW_ENTRY_STATS_KEY, note-draft.js NOTE_DRAFT_KEY
 * (ui/screens/JournalEditorScreen.restore.test.jsx pins the spellings together).
 * @type {Record<string, string[]>}
 */
const DRAFTS_OF_STORE = {
  'vot-journal': ['vot-journal-draft', 'vot-journal-new-entry-stats'],
  'vot-notes': ['vot-note-draft'],
};
/** Every localStorage key a Replace rewrites or drops (the shim, the re-key stamp, the drafts): Undo keeps them
 *  (merge-undo.js REPLACE_UNDO_LS_KEYS; merge-undo.test.js pins the two together). */
export const RESTORE_LS_KEYS_TOUCHED = DEFAULT_DATA_LS_KEYS.concat(['vot.journalRekey'], ...Object.values(DRAFTS_OF_STORE));

/** @param {string} name a store the import just restored */
function _dropDraftsOf(name) {
  for (const k of DRAFTS_OF_STORE[name] || []) {
    try {
      const began = k === JOURNAL_DRAFT_KEY && parseRestoreMarker(localStorage.getItem(RESTORE_INFLIGHT_KEY));
      if (began) storeJournalDrafts(journalDraftsSince(began.at)); else localStorage.removeItem(k);
    } catch (_e) { /* non-fatal */ }
  }
}

/**
 * Apply a v2-shape `stores` object to the IDB-backed stores + flags: SKIP any
 * section that fails shape validation (so a corrupt section can't overwrite good
 * data), and any section computed from a skipped one (backup-related.js: a skipped
 * journal keeps its stats too), call the store's import method otherwise,
 * set/clear each flag. Returns
 * the failure tallies for the caller to fold into its running totals (its media
 * step also contributes to importFailures).
 * @param {Record<string, any>} storesObj
 * @param {StoresMap} storesMap
 * @param {FlagMap} flagMap
 * @param {(name: string, payload: any) => string[]} validateStorePayload
 * @returns {{ importFailures: number, skippedStores: string[] }}
 */
function _applyStoresAndFlags(storesObj, storesMap, flagMap, validateStorePayload, keepDrafts = false) {
  let importFailures = 0;
  /** @type {string[]} */
  const skippedStores = [];
  /** @type {string[]} */
  const invalid = [];
  for (const name of Object.keys(storesMap)) {
    if (!(name in storesObj)) continue;
    const violations = validateStorePayload(name, storesObj[name]);
    if (violations.length) {
      invalid.push(name);
      backupWarn('skipping store with invalid payload:', name, violations);
    }
  }
  // Review 11-26: a part computed from a skipped part's records goes with it, or it would describe records that
  // never landed (only ever fewer writes: each one is a part that passed its own check, now not written).
  const withThem = storesSkippedWith(invalid, (name) => name in storesObj && name in storesMap);
  if (withThem.length) backupWarn('skipping stores computed from a skipped store:', withThem);
  for (const name of Object.keys(storesMap)) {
    if (!(name in storesObj)) continue;
    if (invalid.indexOf(name) >= 0 || withThem.indexOf(name) >= 0) { skippedStores.push(name); continue; }
    const { store, method } = storesMap[name];
    try { _restoreStore(store, method, storesObj[name]); if (!keepDrafts) _dropDraftsOf(name); }
    catch (e) { importFailures += 1; backupWarn('store import failed for', name, e); }
  }
  for (const name of Object.keys(flagMap)) {
    if (!(name in storesObj)) continue;
    const truthy = !!storesObj[name];
    try { if (truthy) flagMap[name].set(); else flagMap[name].clear(); }
    catch (e) { importFailures += 1; backupWarn('flag import failed for', name, e); }
  }
  return { importFailures, skippedStores };
}

/**
 * data-rest-n1: merge a backup's `meta` (Liked Songs) into this device. 1 on a failed write, else 0.
 * @param {unknown} meta @param {any} idbAdapter
 * @returns {Promise<number>}
 */
async function _applyMeta(meta, idbAdapter) {
  if (!meta || !idbAdapter) return 0;
  try { await applyBackupMeta(idbAdapter, meta); return 0; }
  catch (e) { backupWarn('meta import failed', 'song-votes', e); return 1; }
}

/**
 * The U1 durability barrier: wait for every store + flag write to durably land in
 * IDB before returning (the caller reloads right after, and `_save` is
 * fire-and-forget — returning early would drop the just-imported data). Media is
 * already durable (its put() is awaited by the caller). whenSaved never rejects;
 * `false` means that store's write failed. The note drafts' copy follows the key
 * _dropDraftsOf took away, or the next start would bring them back (note-draft.js).
 * @param {StoresMap} storesMap
 * @param {FlagMap} flagMap
 * @param {boolean} keepDrafts a merge: it took none away
 * @returns {Promise<number>} writeFailures
 */
async function _awaitDurability(storesMap, flagMap, keepDrafts) {
  const saveResults = await Promise.all(
    Object.values(storesMap).map(({ store }) => _whenSaved(store))
      .concat(Object.values(flagMap).map((s) => _whenSaved(s)))
  );
  if (!keepDrafts) await copyNoteDrafts();
  return saveResults.filter((ok) => !ok).length;
}

/**
 * BAK3 — verify the manifest's `counts` integrity block against what actually
 * landed during import. The counts (per-store record counts + `_media`) are
 * written at export but, before this, nothing read them: a truncated container,
 * a partial media decode, or a hand-edited manifest could import with a silent
 * shortfall on the user's ONLY backup.
 *
 * Returns a list of human-readable mismatch strings (empty when everything
 * reconciles). Pure + side-effect-free so the data path stays testable; the
 * caller surfaces/logs the result. ADVISORY — a mismatch never fails the import
 * (a forward-compat store the importer doesn't apply still reconciles here,
 * because we compare the manifest's counts to the manifest's own payload, not to
 * the live store). Absent/legacy `counts` (v1 backups) → [] (nothing to verify).
 * Each store is recounted by the rule its file was written with
 * (`countsVersion`, see COUNTS_VERSION).
 *
 * @param {any} manifest - the manifest/parsed envelope (has .counts, .stores)
 * @param {number} mediaApplied - media records successfully written this import
 * @returns {string[]}
 */
export function verifyImportCounts(manifest, mediaApplied) {
  const counts = manifest && manifest.counts;
  if (!counts || typeof counts !== 'object') return [];
  const stores = (manifest && manifest.stores) || {};
  // Recounted by today's rule, a backup written before countsVersion existed
  // would read "vot-journal 5/1" and tell the reader that journal entries which
  // all restored did not. A rule newer than this app cannot be recounted, so
  // its store counts go unchecked rather than guessed at; `_media` counts
  // frames under every rule and is always checked.
  const version = manifest.countsVersion === undefined ? 1 : manifest.countsVersion;
  const recount = version === COUNTS_VERSION ? countStoreRecords : (version === 1 ? _countsV1 : null);
  /** @type {string[]} */
  const mismatches = [];
  for (const name of Object.keys(counts)) {
    if (name === '_media') {
      if (typeof counts._media === 'number' && mediaApplied !== counts._media) {
        mismatches.push(`media ${mediaApplied}/${counts._media}`);
      }
      continue;
    }
    const declared = counts[name];
    if (typeof declared !== 'number' || !recount) continue;
    const actual = Object.prototype.hasOwnProperty.call(stores, name) ? recount(stores[name]) : 0;
    if (declared !== actual) mismatches.push(`${name} ${actual}/${declared}`);
  }
  return mismatches;
}

/**
 * @typedef {Object} ApplyImportCtx
 * @property {StoresMap} storesMap
 * @property {FlagMap}   flagMap
 * @property {{ allIds(): Promise<string[]>, delete(id: string): Promise<any>, get(id: string): Promise<any>, put(rec: any): Promise<any>, beginImportReplace(): Promise<any>, stageImportRecord(rec: any): Promise<any>, commitImportReplace(expected?: number): Promise<any>, commitImportMerge(): Promise<any>, abortImportReplace(): Promise<any> }} mediaStore
 * @property {(name: string, payload: any) => string[]} validateStorePayload
 * @property {(id: string, record: any) => string[]} validateMediaRecord
 * @property {string[]} [dataLsKeys]
 * @property {number} [mediaTotalLimitBytes] - aggregate decoded-media ceiling (S5)
 * @property {any} [idbAdapter] - data-rest-n1: where a backup's Liked Songs (`meta`) merge in
 * @property {{ keepMediaIds: readonly string[] } | null} [merge] - Merge (backup-merge.js; Corbin 11-28): the payload's
 *   `stores` are already the merged set. Nothing of the phone's is dropped: its editor drafts and boot shim stay, a
 *   media id it holds keeps its copy, and no media is pruned. The caller passes the phone's media ids.
 * @property {boolean} [lockHeld] - lw-data-16: the caller already holds the import lock (withImportLock)
 * @property {boolean} [keepPhoneMedia] - lw-data-1 (audit data-2): a Replace that can be undone leaves the phone's photos
 *   and voice notes the backup lacks where they are (no prune), so Undo (merge-undo.js) finds them. Nothing references
 *   them once the restored journal lands; the orphan sweep reclaims them after its week's hold.
 */

/**
 * Apply a parsed backup payload to the live stores, then WAIT for every
 * write to durably land in IDB before returning (U1 barrier). Because
 * `_save()` is fire-and-forget, returning before the writes flush would
 * let the caller's reload tear down the page mid-transaction and
 * silently drop the just-imported data — and this is the only backup.
 *
 * A store/media section that fails shape validation is SKIPPED (never
 * written) so a corrupt section can't overwrite good data. A skipped store,
 * or a backup with no journal section, turns the media replace into a
 * no-delete merge (v04-05, as applyV3). Caller is responsible for the
 * envelope check, the confirm dialog, and the degraded-store precondition
 * guard.
 *
 * @param {any} parsed                 the parsed backup envelope
 * @param {ApplyImportCtx} ctx
 * @returns {Promise<{ importFailures: number, writeFailures: number, skippedStores: string[], countMismatches: string[], mediaFailed?: number, mediaNoRoom?: boolean }>}
 */
async function _applyImportPayloadUnlocked(parsed, ctx) {
  const {
    storesMap, flagMap, mediaStore,
    validateStorePayload, validateMediaRecord,
    dataLsKeys = DEFAULT_DATA_LS_KEYS,
    mediaTotalLimitBytes = DEFAULT_MEDIA_LIMIT_BYTES,
  } = ctx;

  // W10: only v1 and v2 are JSON files. A v3 manifest's media is an ARRAY that the
  // media step below would read as an id map ('0', '1', ...) and then prune every
  // attachment the device has; v3 goes through applyV3, newer ones nowhere. An
  // ABSENT stamp is v1, as validateImportEnvelope reads it; 0, null or '' is not.
  const exportVersion = (parsed && parsed.exportVersion !== undefined) ? parsed.exportVersion : 1;
  if (exportVersion !== 1 && exportVersion !== 2) {
    throw new Error(`applyImportPayload: exportVersion ${JSON.stringify(exportVersion)} is not a v1/v2 backup`);
  }
  const merge = ctx.merge || null;
  const keepMedia = new Set(merge ? merge.keepMediaIds : []);
  let importFailures = 0;
  let mediaApplied = 0; // BAK3 — media records successfully written (counts check)
  let mediaFailed = 0;   // lw-data-9 (as applyV3): photos and voice notes that did not land
  let mediaNoRoom = false;
  // Stores whose payload failed shape validation — skipped (not written)
  // so a corrupt section can't overwrite good data or, for the
  // non-coercing stores (state, home-order), persist garbage.
  /** @type {string[]} */
  const skippedStores = [];

  // (1) Reseed the LS shim keys from `data`. A merge keeps the phone's (its vot-state session is the phone's).
  if (!merge) _reseedLsData(parsed && parsed.data, dataLsKeys);

  // (2) Apply stores → IDB-backed stores.
  if (merge && !readsStoresBlock(parsed)) throw new Error('applyImportPayload: a merge writes a stores block');
  if (readsStoresBlock(parsed)) {
    const applied = _applyStoresAndFlags(parsed.stores, storesMap, flagMap, validateStorePayload, !!merge);
    importFailures += applied.importFailures;
    skippedStores.push(...applied.skippedStores);
  } else {
    // V1 fallback: parse each LS-shape value in `data` and call the
    // store's replaceAll/setAll/set with the parsed object.
    // Review 11-26: first find every store this file carries but will not write (refused by the shape check, or a
    // string that does not parse), so a store computed from one of them is skipped with it.
    /** @type {string[]} */ const invalid = [];
    /** @type {string[]} */ const unparsed = [];
    /** @type {Record<string, any>} */ const objs = {};
    for (const name of Object.keys(storesMap)) {
      const raw = parsed && parsed.data && parsed.data[name];
      if (typeof raw !== 'string') continue;
      let obj;
      try { obj = JSON.parse(raw); } catch (e) { importFailures += 1; unparsed.push(name); backupWarn('V1 import parse failed for', name, e); continue; }
      const unsafe = findUnsafeKey(obj);
      if (unsafe) {
        invalid.push(name);
        backupWarn('skipping V1 store with unsafe key:', name, unsafe);
        continue;
      }
      const violations = validateStorePayload(name, obj);
      if (violations.length) {
        invalid.push(name);
        backupWarn('skipping V1 store with invalid payload:', name, violations);
        continue;
      }
      objs[name] = obj;
    }
    const withThem = storesSkippedWith(invalid.concat(unparsed), (name) => name in objs);
    if (withThem.length) backupWarn('skipping V1 stores computed from a skipped store:', withThem);
    for (const name of Object.keys(storesMap)) {
      // An unparsed string is named too (it is already counted as an error): Verify lists it as skipped, and the
      // result toast needs the journal in the list to say its stats went "with them", not "invalid".
      if (invalid.indexOf(name) >= 0 || unparsed.indexOf(name) >= 0 || withThem.indexOf(name) >= 0) { skippedStores.push(name); continue; }
      if (!(name in objs)) continue;
      try {
        const { store, method } = storesMap[name];
        _restoreStore(store, method, objs[name]);
        _dropDraftsOf(name);
      } catch (e) { importFailures += 1; backupWarn('V1 import failed for', name, e); }
    }
    for (const name of Object.keys(flagMap)) {
      if (parsed && parsed.data && (parsed.data[name] === '1' || parsed.data[name] === 1)) {
        flagMap[name].set();
      }
    }
  }

  // (3) Apply media → JournalMediaStore (v2 only). BAK-1 FAIL-SAFE REPLACE
  //     (mirror applyV3): decode + put each record (put = overwrite by id)
  //     WITHOUT clearing existing media up front, then PRUNE only the ids ABSENT
  //     from this backup AFTER the loop. The pre-fix order (clear ALL media, THEN
  //     decode) destroyed the user's prior media whenever ANY single per-record
  //     base64 decode failed — the only backup must never lose data on a partial /
  //     corrupt import. Now a validation / cap / decode failure leaves that id's
  //     existing copy intact (the backup MENTIONS the id, so it's never pruned);
  //     only ids the backup OMITS are removed, an exact REPLACE for the clean case.
  if (exportVersion >= 2 && parsed.media && typeof parsed.media === 'object') {
    const backupIds = Object.keys(parsed.media);
    // S5: aggregate decoded-byte guard. validateMediaRecord caps EACH record
    // (100 MB), but a hand-edited backup can carry many sub-cap records that sum
    // to GBs; our own export refuses a backup whose TOTAL decoded media exceeds
    // DEFAULT_MEDIA_LIMIT_BYTES (the v2 writer's media guard), so anything past that
    // isn't a backup we produced. Stop decoding once the running total would
    // exceed the cap so the base64->Blob decode can't OOM a budget device. (The
    // raw import FILE is also size-capped upstream — platform-bridge /
    // StorageManager — so this is defense-in-depth for the decode phase + any
    // path that bypasses that file cap.) Skipped records count as importFailures
    // so the caller's summary toast reports them.
    let totalMediaBytes = 0;
    let mediaCapHit = false;
    for (const id of backupIds) {
      if (keepMedia.has(id)) continue;   // a merge keeps the phone's copy of an id it holds
      const record = parsed.media[id];
      const mediaViolations = validateMediaRecord(id, record);
      if (mediaViolations.length) {
        importFailures += 1;
        mediaFailed += 1;
        backupWarn('skipping invalid media record:', id, mediaViolations);
        continue;
      }
      // 4 base64 chars -> 3 bytes (same estimate validateMediaRecord uses).
      const approxBytes = Math.floor((record.data.length * 3) / 4);
      if (totalMediaBytes + approxBytes > mediaTotalLimitBytes) {
        importFailures += 1;
        mediaFailed += 1;
        mediaCapHit = true;
        backupWarn('skipping media past aggregate cap:', id);
        continue;
      }
      totalMediaBytes += approxBytes; // count what we're about to decode
      try {
        const blob = base64ToBlob(record.data, record.mime);
        await mediaStore.put({
          id: id, type: record.type, blob: blob,
          mime: record.mime, size: record.size,
          width: record.width, height: record.height, duration: record.duration,
          created: record.created,
        });
        mediaApplied += 1;
      } catch (e) {
        importFailures += 1;
        mediaFailed += 1;
        if (isQuotaError(e)) mediaNoRoom = true;
        backupWarn('media import failed for', id, e);
      }
    }
    if (mediaCapHit) {
      backupWarn('import: media aggregate cap (' + mediaTotalLimitBytes + ' bytes) reached; some media skipped');
    }
    // Prune stale media — present on the device but NOT mentioned by this backup —
    // for an exact REPLACE. An id the backup mentions is NEVER pruned (its existing
    // copy survives even if the new record failed to decode), so a corrupt backup
    // can't wipe data.
    // v04-05: the same demotion as applyV3's exactRestore. A skipped (kept-old)
    // store, or a journal this backup does not carry (Settings promises to leave
    // it unchanged), may still reference device media, so either one makes this a
    // no-delete MERGE: pruning would strand those attachments for good.
    const missingJournalStore = Object.prototype.hasOwnProperty.call(storesMap, 'vot-journal')
      && !(parsed.stores && typeof parsed.stores === 'object'
        && Object.prototype.hasOwnProperty.call(parsed.stores, 'vot-journal'));
    if (!merge && !ctx.keepPhoneMedia && skippedStores.length === 0 && !missingJournalStore) {
      try {
        const inBackup = new Set(backupIds);
        const existingIds = await mediaStore.allIds();
        for (const id of existingIds) { if (!inBackup.has(id)) await mediaStore.delete(id); }
      } catch (e) { backupWarn('prune stale media failed', e); }
    }
  }

  // data-rest-n1: Liked Songs merge in (newest vote per song wins); awaited, so durable here.
  if (exportVersion >= 2) importFailures += await _applyMeta(parsed && parsed.meta, ctx.idbAdapter);

  // (4) U1 DURABILITY BARRIER — wait for every imported store's IDB write to land
  // before returning (the caller reloads right after; media is already durable).
  const writeFailures = await _awaitDurability(storesMap, flagMap, !!merge);

  // A merge's payload carries the merged stores, not the file's counts: its own report says what landed.
  return { importFailures, writeFailures, skippedStores, countMismatches: merge ? [] : verifyImportCounts(parsed, mediaApplied), ...(mediaFailed ? { mediaFailed, mediaNoRoom } : {}) };
}

/**
 * Hold the destructive-import mutex across the complete apply operation. Web
 * Locks is available on the Chromium-108 floor and releases automatically if a
 * tab or renderer dies; the fallback retains compatibility in non-window tests.
 * @template T
 * @param {() => Promise<T>} operation
 * @returns {Promise<T>}
 */
function _withImportLock(operation) {
  const locks = globalThis.navigator && globalThis.navigator.locks;
  if (!locks || typeof locks.request !== 'function') return _withUpdateHold(operation);
  /** @type {any} */ const REFUSED = {};
  return locks.request(BACKUP_LOCK, { mode: 'exclusive', ifAvailable: true }, (lock) => (lock ? _withUpdateHold(operation) : REFUSED))
    .then((out) => (out === REFUSED ? _afterTidying(operation) : out));
}

/** How long a backup or a restore waits for the lock when something holds it. */
export const LOCK_WAIT_MS = 8000;
/**
 * The app's own tidying holds the lock for a moment after a start (media-heal.js, use-journal-media-sweep.js), and a
 * restore pressed then was told another tab was busy: it waits instead. Never for another tab's restore, which changes
 * the library this one was reckoned from.
 * @template T
 * @param {() => Promise<T>} operation
 * @returns {Promise<T>}
 */
async function _afterTidying(operation) {
  const busy = () => new Error('another backup import is already in progress');
  const held = () => typeof heldByOtherTab === 'function' && heldByOtherTab();
  /** @type {any} */ let out;
  const ran = !held() && await withBackupLockWithin(async () => { if (held()) throw busy(); out = await _withUpdateHold(operation); }, LOCK_WAIT_MS);
  if (!ran) throw busy();
  return out;
}

/**
 * ds2: an app-update reload mid-apply aborts an import, or leaves the media replaced
 * and the stores still old; it waits until the operation settles (utils/update-hold.js,
 * a bundle-b global; absent in a bare test, where there is no reload to hold).
 * @template T
 * @param {() => Promise<T>} operation
 * @returns {Promise<T>}
 */
async function _withUpdateHold(operation) {
  const hold = /** @type {any} */ (globalThis).holdUpdateReload;
  const release = typeof hold === 'function' ? hold('backup') : null;
  try { return await operation(); } finally { if (release) release(); }
}

/** Apply a legacy v1/v2 import under the same cross-tab lock as v3. */
export function applyImportPayload(parsed, ctx) {
  if (ctx && ctx.lockHeld) return _applyImportPayloadUnlocked(parsed, ctx);   // lw-data-16: the caller holds withImportLock
  return _withImportLock(() => _applyImportPayloadUnlocked(parsed, ctx));
}

/**
 * lw-data-16: the import lock for a caller that must do more under it than the apply: the restore flow writes Undo's
 * record before the first write and its outcome after the last (merge-undo.js), and passes `lockHeld: true` to the
 * apply inside. Refuses at once ('already in progress') while another tab holds it, as the apply alone does.
 * @template T @param {() => Promise<T>} operation @returns {Promise<T>}
 */
export function withImportLock(operation) {
  return _withImportLock(operation);
}

/**
 * Run a NON-import backup operation (export / verify / clear-all) under the
 * same cross-tab lock the apply paths take internally, so e.g. an export in a
 * second PWA tab can't read a half-replaced state mid-import. Do NOT wrap an
 * import with this — Web Locks are not reentrant, so the apply function's own
 * acquisition would see the lock held and refuse.
 */
export async function withBackupLock(operation) {
  const locks = globalThis.navigator && globalThis.navigator.locks;
  if (!locks || typeof locks.request !== 'function') return _withUpdateHold(operation);
  // lw-engine-17 (vot_play36, /data at 0 KB when the app opens): Chrome refused every ifAvailable request while
  // query() showed nothing held or pending; its lock manager had no storage to stand on, and Back up now said
  // "another tab" and wrote nothing. A refusal with no holder (asked twice, in case one had just let go) runs as a
  // browser without Web Locks does; a holder, a waiter, or a browser that cannot say still refuses. Imports keep
  // _withImportLock's plain refusal: they write the library.
  const REFUSED = {};
  for (let ask = 0; ask < 2; ask++) {
    const out = await locks.request(BACKUP_LOCK, { mode: 'exclusive', ifAvailable: true }, (lock) => (lock ? _withUpdateHold(operation) : REFUSED));
    if (out !== REFUSED) return out;
    if (!canQueryBackupLock() || await backupLockBusy()) return _afterTidying(operation);
  }
  backupWarn('backup lock refused with no holder (a full device?): running without it');
  return _withUpdateHold(operation);
}

/**
 * Apply a v3 STREAMING import to the live stores: reseed LS data, apply the
 * manifest's stores + flags (validated, skip-on-violation like applyImportPayload),
 * REPLACE media by streaming each container frame's Blob straight to IDB (no
 * base64 — the frame already IS a Blob), then await the U1 durability barrier.
 *
 * `entries` are readContainer()'s lazy {id, meta, blob} frames (in manifest.media
 * order); each blob's bytes are read only when JournalMediaStore.put consumes it,
 * one at a time — bounded memory, GB-scale safe. No aggregate media cap (S5) is
 * needed on this path: streaming never holds more than one blob, so the OOM that
 * cap defends against cannot happen. The container reader already integrity-checked
 * each frame's length against the manifest.
 *
 * Returns the SAME shape as applyImportPayload so SettingsScreen treats v3 and the
 * legacy v1/v2 path identically. The LS reseed, the v2-shape store/flag apply, and
 * the durability barrier are SHARED with applyImportPayload via the _reseedLsData /
 * _applyStoresAndFlags / _awaitDurability helpers (the P5 fold); only the MEDIA
 * handling differs — v3 streams frame Blobs (below), v2 base64-decodes a media map.
 *
 * @param {any} manifest - the v3 manifest (readContainer().manifest)
 * @param {Iterable<{id:any, meta:any, blob:Blob}> | AsyncIterable<{id:any, meta:any, blob:Blob}>} entries
 * @param {ApplyImportCtx} ctx
 * @returns {Promise<{ importFailures: number, writeFailures: number, skippedStores: string[], countMismatches: string[], mediaFailed?: number, mediaNoRoom?: boolean }>}
 */
async function _applyV3Unlocked(manifest, entries, ctx) {
  const {
    storesMap, flagMap, mediaStore,
    validateStorePayload,
    dataLsKeys = DEFAULT_DATA_LS_KEYS,
  } = ctx;

  // The manifest is the only proof of which media this backup contains. Refuse
  // a missing/malformed table before reseeding LS or touching IndexedDB: treating
  // it as an empty stream would otherwise prune every existing attachment.
  const mediaErrors = validateV3MediaMetadata(manifest && manifest.media);
  if (mediaErrors.length) throw new Error(`invalid v3 media manifest: ${mediaErrors.join('; ')}`);
  const merge = ctx.merge || null;
  const keepMedia = new Set(merge ? merge.keepMediaIds : []);
  // A merge lands only the file's media the phone does not hold; a frame of one it holds is passed over.
  const expectedMedia = merge ? manifest.media.filter((/** @type {any} */ m) => !keepMedia.has(m.id)) : manifest.media;
  const stores = (manifest && manifest.stores) || {};

  // Preflight every recognized store. This does NOT fail the restore (owner call
  // 2026-08-02: a 99%-restorable backup must restore its 99%) — it decides the
  // media commit mode below. With any invalid store we MERGE media instead of
  // REPLACE, so a skipped (kept-old) store can never point at blobs a replace
  // just deleted. The store itself is skipped by _applyStoresAndFlags as usual.
  const invalidStores = [];
  for (const name of Object.keys(storesMap)) {
    if (!(name in stores)) continue;
    let violations;
    try { violations = validateStorePayload(name, stores[name]); }
    catch (_e) { violations = ['validation threw']; }
    if (violations.length) invalidStores.push(name);
  }
  // Journal entries are the only structured records that reference journal
  // media. If that recognized store is absent, Settings promises it will be
  // left unchanged; replacing media would strand its old attachments.
  const missingJournalStore = Object.prototype.hasOwnProperty.call(storesMap, 'vot-journal')
    && !Object.prototype.hasOwnProperty.call(stores, 'vot-journal');

  // (1) Media FIRST (BAK1) — the media stream is the only step that can fail on
  // a truncated/corrupt container (the Android path reads frames straight off
  // the file; the web readContainer pre-validates every frame). Landing media
  // before the store apply is the correct dependency order: import the referent
  // (blobs) before the referrer (journal entries that point at them).
  //
  // FAIL-SAFE within media too: stream each frame into a separate persistent IDB
  // staging store; live media is untouched until the commit at the end. Frames
  // are matched to the manifest BY ID and validated per-frame; a frame that
  // mismatches or fails to stage is SKIPPED (counted in importFailures), and a
  // container that dies mid-read keeps everything staged so far. Commit mode:
  //   - PERFECT stream + every store valid → atomic REPLACE (exact restore,
  //     stale device media pruned in the same transaction).
  //   - anything less → MERGE (staged frames land by id, NOTHING is deleted) —
  //     a damaged backup salvages what it can and can never destroy existing
  //     media or leave a kept-old store pointing at pruned blobs.
  // No base64 or aggregate cap: one Blob is staged per transaction, preserving
  // the GB-scale streaming bound.
  let importFailures = 0;
  let mediaApplied = 0; // BAK3 — frames successfully staged (counts check)
  // lw-data-9: the photos and voice notes that did not land, and whether the disk was full for any: a Merge said
  // "Added 3 photos" and "3 errors" when none was saved (driven in Chrome under a squeezed quota).
  let mediaFailed = 0;
  let mediaNoRoom = false;
  /** @type {Map<string, any>} */
  const metaById = new Map(expectedMedia.map((m) => [m.id, m]));
  /** @type {Set<string>} */
  const stagedIds = new Set();
  let streamBroken = false;
  await mediaStore.beginImportReplace();
  try {
    for await (const entry of entries) {
      if (merge && entry && keepMedia.has(entry.id)) continue;
      const m = (entry && entry.meta) || {};
      const expected = entry && metaById.get(entry.id);
      const blob = /** @type {any} */ (entry && entry.blob);
      const blobSize = blob && Number.isSafeInteger(blob.size)
        ? blob.size
        : blob && Number.isSafeInteger(blob.byteLength)
          ? blob.byteLength
          : -1;
      if (!expected
        || stagedIds.has(entry.id)
        || m.type !== expected.type
        || m.size !== expected.size
        || blobSize !== expected.size) {
        importFailures += 1;
        mediaFailed += 1;
        backupWarn('skipping v3 media frame that does not match the manifest:', entry && entry.id);
        continue;
      }
      try {
        // Its own bytes, never the slice of the picked file: Safari writes the whole file behind a slice into the
        // database, and every photo of a restored backup was the backup itself.
        const rec = { ...m, id: entry.id, blob: new Blob([blob.arrayBuffer ? await blob.arrayBuffer() : blob], { type: m.mime || blob.type || '' }) };
        // A backup made while it was being recorded has its beginning; the phone has it all, and Undo brings no bytes back.
        const mine = m.type === 'audio' && await mediaStore.get(entry.id).catch(() => null);
        await mediaStore.stageImportRecord(mine && mine.blob.size > rec.blob.size && await readable(mine.blob) ? { ...rec, ...mine } : rec);
        stagedIds.add(entry.id);
        mediaApplied += 1;
      } catch (e) {
        importFailures += 1;
        mediaFailed += 1;
        if (isQuotaError(e)) mediaNoRoom = true;
        backupWarn('media staging failed for', entry.id, e);
      }
    }
  } catch (e) {
    // The container read itself broke (truncated/corrupt tail). Frames already
    // staged are still salvageable; the shortfall surfaces via countMismatches.
    streamBroken = true;
    backupWarn('v3 media stream broke mid-read; salvaging staged frames', e);
  }

  const exactRestore = !merge && !ctx.keepPhoneMedia && !streamBroken
    && mediaApplied === expectedMedia.length
    && invalidStores.length === 0
    && !missingJournalStore;
  let commit;
  try {
    if (exactRestore) commit = await mediaStore.commitImportReplace(stagedIds.size);
    else commit = await mediaStore.commitImportMerge();
  } catch (e) {
    // Commit is a single IDB transaction — a failure rolled it back, so live
    // media is untouched. Staging cleanup is best-effort (invisible to reads).
    try { await mediaStore.abortImportReplace(); }
    catch (cleanupError) { backupWarn('media import staging cleanup failed', cleanupError); }
    throw e;
  }
  // W7: staging can lose records after they were staged (a second tab's boot
  // sweep). The commit then merged instead of replacing; report what is missing.
  const landed = commit && typeof commit.landed === 'number' ? commit.landed : mediaApplied;
  const stagedCount = mediaApplied;
  if (landed < mediaApplied) {
    backupWarn('media staging lost', mediaApplied - landed, 'record(s) before the commit; kept the existing media');
    importFailures += mediaApplied - landed;
    mediaFailed += mediaApplied - landed;
    mediaApplied = landed;
  }

  // (2) Reseed the LS shim only after the media commit lands. This keeps even
  // the small boot-state mirror unchanged when the media phase throws outright. A merge keeps the phone's.
  if (!merge) _reseedLsData(manifest && manifest.data, dataLsKeys);

  // (3) Apply stores + flags — only AFTER media fully landed, so a media truncation
  // can't leave stores half-overwritten (BAK1). v3 is always v2-shape (no V1
  // fallback; SHARED with applyImportPayload's v2 branch via _applyStoresAndFlags).
  const applied = _applyStoresAndFlags(stores, storesMap, flagMap, validateStorePayload, !!merge);
  importFailures += applied.importFailures;
  const skippedStores = applied.skippedStores;
  importFailures += await _applyMeta(manifest && manifest.meta, ctx.idbAdapter);   // data-rest-n1

  // (4) U1 DURABILITY BARRIER — media already durable (JournalMediaStore.put is
  // awaited above), stores' _save fired synchronously in (3). whenSaved never rejects.
  const writeFailures = await _awaitDurability(storesMap, flagMap, !!merge);

  const countMismatches = merge ? [] : verifyImportCounts(manifest, mediaApplied);
  // W7 round 3: a manifest without a counts block still names the media that left staging.
  if (landed < stagedCount && !countMismatches.some((m) => m.startsWith('media '))) {
    countMismatches.push(`media ${landed}/${stagedCount}`);
  }
  // lw-data-9: the media fields only when a photo or voice note did not land (a clean import keeps its old shape).
  return { importFailures, writeFailures, skippedStores, countMismatches, ...(mediaFailed ? { mediaFailed, mediaNoRoom } : {}) };
}

/**
 * Apply one v3 restore under a cross-tab exclusive lock. Settings already blocks
 * re-entrancy within one renderer; Web Locks closes the remaining PWA multi-tab
 * race where two streams could otherwise share the staging store or interleave
 * their media and structured-store commits.
 */
export async function applyV3(manifest, entries, ctx) {
  if (ctx && ctx.lockHeld) return _applyV3Unlocked(manifest, entries, ctx);   // lw-data-16: the caller holds withImportLock
  return _withImportLock(() => _applyV3Unlocked(manifest, entries, ctx));
}

/**
 * Soft, ADVISORY free-space check for an import (P4). v3 streaming removed the hard
 * import/export caps (they existed only to dodge OOM, which streaming makes
 * impossible — the v3 path is now uncapped on both platforms; the legacy 50 MB caps
 * correctly remain only on the non-streaming whole-file v1/v2 read). In their place,
 * this returns a human-readable heads-up string IF the backup's media likely won't
 * fit in the device's remaining IndexedDB budget, or '' if it should fit / can't be
 * determined. ADVISORY ONLY — the caller surfaces it in the confirm dialog but never
 * blocks; the user owns their device's limits, and a genuine write failure is still
 * caught + reported (S3 / the U1 barrier).
 *
 * @param {number} mediaTotalBytes - sum of the backup's media sizes (manifest.media[].size)
 * @param {{ quota?: number, usage?: number } | null | undefined} estimate - a
 *   navigator.storage.estimate() result (Chromium-61+)
 * @returns {string} a warning to append to the confirm message, or ''
 */
export function formatImportSpaceWarning(mediaTotalBytes, estimate) {
  if (!mediaTotalBytes || mediaTotalBytes <= 0 || !estimate) return '';
  // ds5 s34.3: a missing number is unknown (no warning); a reported quota already used up
  // is the device being full, the case the warning is for.
  const quota = estimate.quota, usage = estimate.usage;
  if (typeof quota !== 'number' || !(quota > 0) || typeof usage !== 'number' || !isFinite(usage)) return '';
  const free = quota - usage;
  const mb = (n) => (n / (1024 * 1024)).toFixed(n >= 1024 * 1024 * 1024 ? 0 : 1) + ' MB';
  if (free <= 0) {
    return '\n\nThe photos and voice notes in this backup take about ' + mb(mediaTotalBytes) +
      deviceCopy(', and this phone has no free space for them. Free some space first, or the restore may not finish.');
  }
  if (mediaTotalBytes <= free) return '';
  return '\n\nThe photos and voice notes in this backup take about ' + mb(mediaTotalBytes) +
    deviceCopy(', but only about ' + mb(free) + ' is free on this phone. Free some space first, or the restore may not finish.');
}
