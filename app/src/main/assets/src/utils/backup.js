/* The data of a backup: what Export writes and what Import lands. Export and Import are the only full backup there is
   (Android's own carries the daily snapshot), so everything here gets its stores, validator and clock through ctx and
   reaches no global: backup.test.js runs a whole export → wipe → import → reload. The sheets, toasts and the reload are
   backup-flow.js's. */

import { validateV3MediaMetadata, findUnsafeKey } from './import-validators.js';
import { applyBackupMeta, readBackupMeta } from './song-votes-backup.js';
import { backupWarn } from './backup-warn.js';
import { BACKUP_LOCK, backupLockBusy, canQueryBackupLock, withBackupLockWithin } from './backup-lock.js';
import { storesSkippedWith } from './backup-related.js';
import { deviceCopy } from './device-word.js';
import { copyNoteDrafts } from './note-draft.js';
import { JOURNAL_DRAFT_KEY, journalDraftsSince, storeJournalDrafts } from './journal-drafts.js';
import { RESTORE_INFLIGHT_KEY, parseRestoreMarker } from './restore-marker.js';
import { isQuotaError, spaceCount } from './disk-full.js';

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

/**
 * By which rule a file's `counts` were written (its `countsVersion`): an import recounts by its writer's own. Absent is
 * 1, which counted a `{ list }` store's keys; 2 is countStoreRecords.
 */
export const COUNTS_VERSION = 2;

/**
 * Whether a version 1 or 2 restore writes the file's `stores` block, or its old `data` strings: asked by
 * applyImportPayload and by the counts sheet, so the sheet counts what will be written. No stamp is version 1.
 * @param {any} parsed
 * @returns {boolean}
 */
export function readsStoresBlock(parsed) {
  const exportVersion = (parsed && parsed.exportVersion !== undefined) ? parsed.exportVersion : 1;
  return !!(exportVersion >= 2 && parsed.stores && typeof parsed.stores === 'object');
}

/**
 * How many records a store carries in a backup: an array its items, a `{ list }` store its list, any other object its
 * keys, a single value 1.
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
 * The rule of files without `countsVersion`, only for recounting them.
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
  // The whole string: validateMediaRecord looks at the first 100 characters only.
  if (typeof b64 !== 'string' || b64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(b64)) {
    throw new Error('base64ToBlob: malformed base64 input');
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime || 'application/octet-stream' });
}

/**
 * The browser's quota and usage in bytes, or nulls.
 * @returns {Promise<{ quota: number | null, usage: number | null }>}
 */
export async function _defaultStorageEstimate() {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.estimate === 'function') {
      const est = await spaceCount();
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
 * `problems` on ok:true: the stores that may be one change behind. Something to say, no reason to keep the backup back.
 * @typedef {(
 * | { ok: true, payload: any, problems: string[], unreadable?: string[] }
 * | { ok: false, reason: 'media-limit' }
 * | { ok: false, reason: 'read-failure', problems: string[] }
 * )} BuildExportResult
 */

/**
 * The stores not 'loaded': what they got this session is only in memory, and a read from IndexedDB misses it. Without
 * getState() a store counts as loaded.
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
 * The stores as they stand in IndexedDB. First every save under way must land, or an edit made just before Export would
 * be missing.
 * A store that is not loaded, or whose last write failed, is named (`staleProblems`) and exported all the same.
 * A read that failed is the other kind (`exportProblems`): those bytes are missing, and the caller stops rather than
 * write a backup that only looks whole.
 * @param {Record<string, { store: any, method: string }>} storesMap
 * @param {Record<string, any>} flagMap
 * @param {any} idbAdapter
 * @param {string[]} dataLsKeys  the localStorage keys carried as `data` (the boot shim)
 * @param {{ libraryNotOpened?: boolean, deadline?: ReturnType<typeof _exportDeadline> }} [opts]  lw-engine-17d: the database refused
 * to open (a full phone); lw-engine-18: the export's shared read deadline (its own when none is given)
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
  /* A loaded store whose save failed is exported as the reader sees it, not as the older copy on the disk: "Back up
     now" is offered to keep just that. */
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
  /* On a full phone the browser closes the database and every read throws: then a loaded store's own copy is exported.
     One that never loaded has none. */
  const onScreenCopy = (/** @type {string} */ name, /** @type {any} */ s) => !staleProblems.includes(name) && !!s && typeof s.exportValue === 'function';
  /** @type {string[]} */
  const fromMemory = [];
  /* The database refused to open, so no store ever loaded: what was added this session is exported, and named as that
     (a Merge adds it back). */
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
  // Missing votes do not stop the backup, but are named: the file is not the whole library then.
  try { meta = await deadline.race(readBackupMeta(idbAdapter), 'song-votes'); } catch (e) { backupWarn('export: meta read failed', 'song-votes', e); unreadable.push('song-votes'); }
  // An unreadable store is named once, as unreadable, not also as a change that may be missing.
  return { staleProblems: staleProblems.filter((n) => !unreadable.includes(n) && !fromMemory.includes(n) && !sessionOnly.includes(n)), exportProblems, data, stores, meta, unreadable, fromMemory, sessionOnly };
  } finally { if (ownDeadline) deadline.stop(); }
}

/* On a full disk the database stops answering, and a wait for it would never end. So every wait has a limit: a save not
   landed in time counts as failed, a read not answered as a read failure, and after one such read the rest fail at
   once. */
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
 * Each read that has not answered in `ms` fails, and then every later one at once. A slow disk that does answer is read
 * in full.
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
 * whenSaved() of each; false once `ms` has passed.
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

/**
 * Can this photo or voice note be read to its end? Its record can stand while its file is gone or cut short. @param
 * {any} blob @returns {Promise<boolean>}
 */
export function readable(blob) {
  return !blob.size || !blob.slice ? Promise.resolve(true) : blob.slice(-1).arrayBuffer().then((/** @type {ArrayBuffer} */ b) => b.byteLength > 0, () => false);
}

/**
 * The manifest of a backup and its media in order. Of the media the manifest holds only the facts; writeContainer
 * streams the bytes one by one, so only one is in memory.
 * A read that fails gives { ok: false, reason: 'read-failure', problems }; a store that could not save comes back on
 * `problems` with ok: true (_collectStoresForExport).
 * @param {BuildExportCtx} ctx
 * @returns {Promise<{ ok:true, manifest:any, manifestBytes:number, mediaEntries: Array<{id:string, blob:Blob}>, problems:string[], unreadable?:string[], broken?:number }
 * | { ok:false, reason:'read-failure', problems:string[] }>}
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

  // In the same order as the blobs. `size` must be the real length: readContainer checks each piece against it.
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
    // With the database closed the media are out of reach too: everything else is worth keeping, and the reader is told
    // what it lacks.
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
  // The file says itself that it holds one session's additions, so that nobody takes it for the library.
  if (sessionOnly.length) /** @type {any} */ (manifest).sessionOnly = sessionOnly.slice();
  // For the warning while the data is still here: Android refuses a manifest over 16 MiB.
  const manifestBytes = new TextEncoder().encode(JSON.stringify(manifest)).length;
  return { ok: true, manifest, manifestBytes, mediaEntries, problems: staleProblems, unreadable, broken, ...(sessionOnly.length ? { sessionOnly } : {}) };
  } finally { deadline.stop(); }
}

/**
 * Has its last save landed? True for a store without whenSaved().
 * @param {any} s
 * @returns {Promise<boolean>}
 */
function _whenSaved(s) {
  return (s && typeof s.whenSaved === 'function') ? s.whenSaved() : Promise.resolve(true);
}

// ── What both ways of importing share: the localStorage fields, the stores and flags, and waiting for the writes ──

/**
 * Put back the localStorage fields the backup carries. Only the known ones: a version 1 file holds a copy of every
 * store, and left in localStorage it would bring the old library back after a later wipe.
 * @param {Record<string, any> | null | undefined} dataObj
 * @param {string[]} dataLsKeys
 */
function _reseedLsData(dataObj, dataLsKeys) {
  dataLsKeys.forEach((k) => {
    try { localStorage.removeItem(k); } catch (_e) { /* non-fatal */ }
  });
  // JOURNAL_REKEY_STAMP (stores/journal-mark-rekey.js): the restored marks get the first, position-aware pass.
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
 * As the backup has it (CachedStore.replaceExact): a merge would keep every record edited since.
 * @param {any} store
 * @param {string} method
 * @param {any} data
 */
function _restoreStore(store, method, data) {
  if (typeof store.replaceExact === 'function') store.replaceExact(method, data);
  else store[method](data);
}

/**
 * This device's own drafts of words in a store that was just replaced: newer than the restored entry, they would be
 * written over it. Dropped only for a store the backup carried. What another tab wrote since this restore began stays.
 * Keys: JournalEditorScreen.jsx JOURNAL_DRAFT_KEY and JRN_NEW_ENTRY_STATS_KEY, note-draft.js NOTE_DRAFT_KEY.
 * @type {Record<string, string[]>}
 */
const DRAFTS_OF_STORE = {
  'vot-journal': ['vot-journal-draft', 'vot-journal-new-entry-stats'],
  'vot-notes': ['vot-note-draft'],
};
/** Every localStorage key a Replace touches: Undo keeps them (merge-undo.js REPLACE_UNDO_LS_KEYS). */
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
 * The stores and flags. A section that fails its check is skipped, so that it cannot replace good data, and with it
 * what was computed from it (backup-related.js). Returns what failed.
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
  // Else it would describe records that never landed.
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
 * Merge a backup's Liked Songs into this device. 1 on a failed write, else 0.
 * @param {unknown} meta @param {any} idbAdapter
 * @returns {Promise<number>}
 */
async function _applyMeta(meta, idbAdapter) {
  if (!meta || !idbAdapter) return 0;
  try { await applyBackupMeta(idbAdapter, meta); return 0; }
  catch (e) { backupWarn('meta import failed', 'song-votes', e); return 1; }
}

/**
 * Wait until every store and flag has landed: the caller reloads next. The note drafts' copy follows the key that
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
 * The file's own counts against its own payload and the media that landed: what differs, in words; [] when all agrees
 * or there are no counts. Never a reason to fail the import. Each store is recounted by the file's own rule
 * (COUNTS_VERSION).
 * @param {any} manifest - the manifest/parsed envelope (has .counts, .stores)
 * @param {number} mediaApplied - media records successfully written this import
 * @returns {string[]}
 */
export function verifyImportCounts(manifest, mediaApplied) {
  const counts = manifest && manifest.counts;
  if (!counts || typeof counts !== 'object') return [];
  const stores = (manifest && manifest.stores) || {};
  // By today's rule an older file would seem to lack entries that are all there. A newer rule than this app knows is
  // not guessed at; `_media` is always checked.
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
 * `stores` are already the merged set. Nothing of the phone's is dropped: its editor drafts and boot shim stay, a
 * media id it holds keeps its copy, and no media is pruned. The caller passes the phone's media ids.
 * @property {boolean} [lockHeld] - lw-data-16: the caller already holds the import lock (withImportLock)
 * @property {boolean} [keepPhoneMedia] - lw-data-1 (audit data-2): a Replace that can be undone leaves the phone's photos
 * and voice notes the backup lacks where they are (no prune), so Undo (merge-undo.js) finds them. Nothing references
 * them once the restored journal lands; the orphan sweep reclaims them after its week's hold.
 */

/**
 * Land a version 1 or 2 file, and wait until every write has landed: the caller reloads next.
 * A section that fails its check is skipped. With one skipped, or no journal in the file, the media are merged and
 * nothing is deleted. The envelope, the question and the check of the stores are the caller's.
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

  // Only 1 and 2 are JSON files. A version 3 manifest's media is an array: read as a map it would end in pruning every
  // attachment here. No stamp is version 1; 0, null or '' is not.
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
  // Skipped, not written.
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
    // Version 1: each value in `data` is a store's JSON. What will not be written is found first, so that a store
    // computed from it is skipped with it.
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
      // One that did not parse is named as well, so that the reader hears the right reason for its stats.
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

  // The media: each record put by its id, with nothing cleared before, and only what the file does not mention pruned
  // at the end. A record that fails keeps the copy that is here.
  if (exportVersion >= 2 && parsed.media && typeof parsed.media === 'object') {
    const backupIds = Object.keys(parsed.media);
    // No backup of ours is bigger than DEFAULT_MEDIA_LIMIT_BYTES: past it nothing more is decoded, or a phone would run
    // out of memory. What is left out counts as failed.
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
    // Only ids the file does not mention, and only when every store landed and the journal is in it: a journal that
    // stays here still needs its media.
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
 * Held through the whole import. Released by itself when a tab dies.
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
 * The app's own tidying holds the lock for a moment after a start (media-heal.js, use-journal-media-sweep.js): wait for
 * that, but never for another tab's restore, which changes the library.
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
 * An update's reload in the middle would leave half an import (utils/update-hold.js).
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
 * The lock for a caller that does more under it: the restore writes Undo's copy first and its outcome last, and passes
 * `lockHeld: true` to the apply. Refuses at once while another tab holds it.
 * @template T @param {() => Promise<T>} operation @returns {Promise<T>}
 */
export function withImportLock(operation) {
  return _withImportLock(operation);
}

/**
 * The same lock for Export, Verify and Clear All. Never around an import: it takes the lock itself, and would find it
 * held.
 */
export async function withBackupLock(operation) {
  const locks = globalThis.navigator && globalThis.navigator.locks;
  if (!locks || typeof locks.request !== 'function') return _withUpdateHold(operation);
  // On a full phone Chrome refuses every request though nobody holds the lock. Refused with no holder (asked twice), it
  // runs as without Web Locks. An import still refuses: it writes the library.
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
 * Land a version 3 file. `entries` are readContainer()'s { id, meta, blob }, read one at a time, so the size does not
 * matter. Returns what applyImportPayload returns.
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

  // The manifest alone says which media there are: taken for an empty list, a broken one would prune every attachment
  // here.
  const mediaErrors = validateV3MediaMetadata(manifest && manifest.media);
  if (mediaErrors.length) throw new Error(`invalid v3 media manifest: ${mediaErrors.join('; ')}`);
  const merge = ctx.merge || null;
  const keepMedia = new Set(merge ? merge.keepMediaIds : []);
  // A merge lands only the file's media the phone does not hold; a frame of one it holds is passed over.
  const expectedMedia = merge ? manifest.media.filter((/** @type {any} */ m) => !keepMedia.has(m.id)) : manifest.media;
  const stores = (manifest && manifest.stores) || {};

  // A store that fails its check does not fail the restore, but then the media are merged and not replaced: the store
  // that stays may still need what is here.
  const invalidStores = [];
  for (const name of Object.keys(storesMap)) {
    if (!(name in stores)) continue;
    let violations;
    try { violations = validateStorePayload(name, stores[name]); }
    catch (_e) { violations = ['validation threw']; }
    if (violations.length) invalidStores.push(name);
  }
  // The same when there is no journal in the file: the one here stays, and its media with it.
  const missingJournalStore = Object.prototype.hasOwnProperty.call(storesMap, 'vot-journal')
    && !Object.prototype.hasOwnProperty.call(stores, 'vot-journal');

  // (1) The media first: only they can fail on a cut file, and the entries point at them. Each is staged on its own;
  // the live ones are untouched until the commit. Whole stream and every store valid: replaced in one transaction.
  // Anything less: what came is added and nothing deleted.
  let importFailures = 0;
  let mediaApplied = 0; // BAK3 — frames successfully staged (counts check)
  // What did not land, and whether the disk was full: the reader must hear that nothing was added.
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
        // Its own bytes, never a slice of the picked file: Safari stores the whole file behind a slice.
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

  // (2) The localStorage fields, once the media have landed. A merge keeps the phone's.
  if (!merge) _reseedLsData(manifest && manifest.data, dataLsKeys);

  // (3) The stores last, so that a cut file cannot leave them half replaced.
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

/** One version 3 restore under the lock between tabs. */
export async function applyV3(manifest, entries, ctx) {
  if (ctx && ctx.lockHeld) return _applyV3Unlocked(manifest, entries, ctx);   // lw-data-16: the caller holds withImportLock
  return _withImportLock(() => _applyV3Unlocked(manifest, entries, ctx));
}

/**
 * A warning only, when the file's media will hardly fit; '' when they do or nobody can say.
 * @param {number} mediaTotalBytes - sum of the backup's media sizes (manifest.media[].size)
 * @param {{ quota?: number, usage?: number } | null | undefined} estimate - a
 * navigator.storage.estimate() result (Chromium-61+)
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
