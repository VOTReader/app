// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   merge-undo — the phone's library as it was just before a merge, so Undo puts back exactly what was there
   (ORDER-merge, Corbin 11-28)
   ═══════════════════════════════════════════════════════════════════════
   Kept in its own IndexedDB database, `vot-merge-undo` (one record), written BEFORE the merge's first write:
   - `pre`: every part the merge writes, as IndexedDB held it (an export reads the same), null where the phone had none;
   - `mediaBefore`: the ids of the photos and voice notes the phone held (a merge only ADDS media and never replaces
     an id the phone holds, so Undo deletes the ids that are new and the phone's own bytes were never touched);
   - `votes`: the Liked Songs map as stored (a merge's votes join it).
   How big: the written parts as JSON, no media bytes; a heavy library is a few MB.
   When it goes (lw-data-16, one record per restore id, see below): a finished Undo, Done on a landed result (that
   record and older ones), Clear all (the database is deleted with the rest), or MERGE_UNDO_KEEP_MS after the
   first try (the sheet then offers no Undo).
   The result the sheet shows rides in localStorage (MERGE_RESULT_KEY), set only when the merge landed.
   Replace (lw-data-1) keeps the same record and sheet, with `kind: 'replace'` on both (see MergeUndoCopy).
   ═══════════════════════════════════════════════════════════════════════ */

import { readLsKeys, writeLsKeys } from './ls-keys-copy.js';

export const MERGE_UNDO_DB = 'vot-merge-undo';
const STORE = 'v';
const KEY = 'pre';
/** localStorage: the merge's result, shown as a sheet on the boot after its reload. */
export const MERGE_RESULT_KEY = 'vot-merge-result';
/** localStorage: "Merge undone", said once on the boot after an Undo. */
export const MERGE_UNDONE_KEY = 'vot-merge-undone';
/** The restore marker backup-flow.js sets (time:random) just after taking the copy; read here to settle an old build's try. */
const RESTORE_INFLIGHT_KEY = 'vot-restore-inflight';
/** How long Undo stays on offer after a merge. */
export const MERGE_UNDO_KEEP_MS = 24 * 3600 * 1000;
/** The meta record that holds the Liked Songs votes (song-votes-backup.js SONG_VOTES_META). */
const VOTES_META = 'song-votes';

/**
 * @typedef {{ token: string, at: number, names: string[], pre: Record<string, any>, mediaBefore: string[], votes: any,
 *   kind?: 'merge' | 'replace', ls?: Record<string, string | null> }} MergeUndoCopy
 * lw-data-1 (audit data-2): Replace keeps the same copy (kind 'replace'): every part and flag a restore can write, and
 * the localStorage keys it rewrites or drops (`ls`). Its media rule differs from a merge's only in what the restore
 * does: Replace no longer deletes the phone's photos and voice notes the backup lacks (backup.js `keepPhoneMedia`),
 * so Undo finds them where they were; nothing points at them once the restore lands, and the orphan sweep
 * (use-journal-media-sweep.js) reclaims them a week later, once Undo is long gone.
 */

/** The localStorage keys a Replace rewrites or drops (backup.js RESTORE_LS_KEYS_TOUCHED; merge-undo.test.js pins them together). */
export const REPLACE_UNDO_LS_KEYS = ['vot-state', 'vot.journalRekey', 'vot-journal-draft', 'vot-journal-new-entry-stats', 'vot-note-draft'];

/** @returns {Promise<IDBDatabase>} */
function _open() {
  return new Promise((resolve, reject) => {
    const idb = /** @type {any} */ (globalThis).indexedDB;
    if (!idb) { reject(new Error('no IndexedDB')); return; }
    const req = idb.open(MERGE_UNDO_DB, 1);
    req.onupgradeneeded = () => { const db = req.result; if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('open failed'));
    req.onblocked = () => reject(new Error('open blocked'));
  });
}

/** @param {'readonly' | 'readwrite'} mode @param {(s: IDBObjectStore) => IDBRequest} run @returns {Promise<any>} */
async function _tx(mode, run) {
  const db = await _open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      let value;
      req.onsuccess = () => { value = req.result; };
      tx.oncomplete = () => resolve(value);
      tx.onerror = () => reject(tx.error || new Error('transaction failed'));
      tx.onabort = () => reject(tx.error || new Error('transaction aborted'));
    });
  } finally { db.close(); }
}

/* ═══ lw-data-16: one record per restore id (lanes/lw-data/out/lw-data-15-undo.md) ═══════════════════════════════
   Each Replace or Merge has its own record, key = its id (= its `token`): the copy above plus
   - `at`: when its before-state was taken (the 24 h clock; a retry keeps it), `seq`: its latest try's start (order;
     the TOP record is the highest seq), `file`: the backup's exportDate, `status`: running | failed | landed, `tries`.
   Written only by the restore under the backup Web Lock (beginRestoreUndo before its first write, endRestoreUndo
   after its last), by Undo under the lock, and by settleDeadTries under the lock. A retry of the SAME file while the
   top record is unfinished IS that restore: same id, same before-state. Dropped only by: a finished Undo (its own),
   a landed restore the reader closed (its own and every older one: confirmRestoreUndo), or age. Sheets only read.
   The old single record (key 'pre', builds before lw-data-16) reads as a landed record with its token as id. */

/** @typedef {MergeUndoCopy & { id: string, seq: number, file?: string | null, status: 'running' | 'failed' | 'landed', tries: number }} UndoRecord */

/** @param {any} v @param {any} key @returns {UndoRecord | null} */
function _asRecord(v, key) {
  if (!v || typeof v !== 'object' || typeof v.token !== 'string') return null;
  const legacy = key === KEY;
  return { ...v, id: legacy ? v.token : String(key), seq: +v.seq || +v.at || 0, status: v.status || 'landed', tries: +v.tries || 1, file: v.file || null };
}

/** Every record with its key and stored value, oldest first. @returns {Promise<Array<{ key: any, raw: any, rec: UndoRecord }>>} */
async function _all() {
  const db = await _open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const s = tx.objectStore(STORE);
      /** @type {Array<{ key: any, raw: any, rec: UndoRecord }>} */ const out = [];
      const req = s.openCursor();
      req.onsuccess = () => {
        const c = req.result;
        if (!c) return;
        const rec = _asRecord(c.value, c.key);
        if (rec) out.push({ key: c.key, raw: c.value, rec });
        c.continue();
      };
      tx.oncomplete = () => resolve(out.sort((a, b) => a.rec.seq - b.rec.seq || (a.rec.id < b.rec.id ? -1 : 1)));
      tx.onerror = () => reject(tx.error || new Error('transaction failed'));
    });
  } finally { db.close(); }
}

/** Delete these keys in one transaction (at least one). @param {any[]} keys */
function _deleteKeys(keys) {
  return _tx('readwrite', (s) => { for (const k of keys.slice(0, -1)) s.delete(k); return s.delete(keys[keys.length - 1]); });
}

/** @param {UndoRecord | null | undefined} r @param {number} [now] */
export const isFreshUndo = (r, now = Date.now()) => !!r && now - (+r.at || 0) < MERGE_UNDO_KEEP_MS;

/** Every live record, oldest first (too-old ones are dropped on the way). @returns {Promise<UndoRecord[]>} */
export async function readUndoRecords() {
  try {
    const all = await _all();
    const old = all.filter((x) => !isFreshUndo(x.rec));
    if (old.length) await _deleteKeys(old.map((x) => x.key)).catch(() => {});
    return all.filter((x) => isFreshUndo(x.rec)).map((x) => x.rec);
  } catch (_e) { return []; }
}

/** Any boot (lw-data-17): drop the copies past their day. A cheap read with no lock wait; a phone that never kept a
 *  copy is not given an empty database. */
export async function dropOldUndo() {
  try {
    const idb = /** @type {any} */ (globalThis).indexedDB;
    if (idb && typeof idb.databases === 'function') {
      const dbs = await idb.databases();
      if (!dbs.some((/** @type {{ name?: string }} */ d) => d.name === MERGE_UNDO_DB)) return;
    }
    await readUndoRecords();
  } catch (_e) { /* kept until a later boot */ }
}

/** The newest record (the only one Undo may act on). @param {UndoRecord[]} recs */
export const topUndo = (recs) => (recs.length ? recs[recs.length - 1] : null);

/** Drop the records whose ids are given. @param {(rec: UndoRecord) => boolean} which */
async function _dropWhere(which) {
  const all = await _all();
  const gone = all.filter((x) => which(x.rec));
  if (!gone.length) return;
  await _deleteKeys(gone.map((x) => x.key));
}

/**
 * The restore's first step, under the backup lock and before its first write: a retry of the same file while the
 * top record is unfinished continues that record (its before-state kept; parts it lacks added as they are now, the
 * failed try never wrote them); otherwise a new record with a fresh copy goes on top. Throws when nothing was kept.
 * @param {readonly string[]} names
 * @param {{ idb: { get: (s: string, k: string) => Promise<any> }, mediaStore: { allIds: () => Promise<string[]> } }} env
 * @param {number} now
 * @param {{ kind?: 'merge' | 'replace', lsKeys?: readonly string[], file?: string | null }} [opts]
 * @returns {Promise<UndoRecord>}
 */
export async function beginRestoreUndo(names, env, now, opts = {}) {
  const top = topUndo(await readUndoRecords());
  const file = opts.file || null;
  /** @type {UndoRecord} */ let rec;
  if (top && top.status !== 'landed' && ((file && top.file === file) || top.file === ANY_FILE)) {
    // The lock is ours, so a `running` top is a try that died: this is its retry.
    const pre = { ...top.pre };
    const all = top.names.slice();
    for (const name of names) {
      if (all.indexOf(name) >= 0) continue;
      const v = await env.idb.get(name, 'v');
      pre[name] = v === undefined ? null : v;
      all.push(name);
    }
    rec = { ...top, pre, names: all, kind: opts.kind || top.kind || 'merge', status: 'running', seq: Math.max(now, top.seq + 1), tries: top.tries + 1 };
    if (opts.lsKeys) {
      const have = rec.ls && typeof rec.ls === 'object' ? rec.ls : {};
      const missing = opts.lsKeys.filter((k) => !(k in have));
      rec.ls = { ...readLsKeys(missing), ...have };
    }
  } else {
    const copy = await takeMergeUndo(names, env, now, opts);
    rec = { ...copy, id: copy.token, seq: Math.max(now, top ? top.seq + 1 : 0), file, status: 'running', tries: 1 };
  }
  const { id: _id, ...stored } = rec;
  await _tx('readwrite', (s) => s.put(stored, rec.id));
  return rec;
}

/** The restore's last step, under the same lock: landed or failed. @param {string} id @param {'failed' | 'landed'} status */
export async function endRestoreUndo(id, status) {
  const hit = (await _all()).find((x) => x.rec.id === id);
  if (!hit) return;
  await _tx('readwrite', (s) => s.put({ ...hit.raw, status }, hit.key));
}

/** Drop one restore's record (a finished Undo). @param {string} id */
export async function dropRestoreUndo(id) {
  try { await _dropWhere((r) => r.id === id); } catch (_e) { /* nothing kept */ }
}

/** A landed restore the reader closed: its record and every older one go (the reader kept a newer library). @param {string} id */
export async function confirmRestoreUndo(id) {
  try {
    const me = (await _all()).find((x) => x.rec.id === id);
    if (!me || me.rec.status !== 'landed') return;
    await _dropWhere((r) => r.seq <= me.rec.seq);
  } catch (_e) { /* the copy stays until it is too old */ }
}

/** An old build's copy of a try that did not finish names no file: a retry of any file continues it (refuter r1). */
const ANY_FILE = '*';

/** Under the backup lock (nobody is restoring): a `running` record is a try that died. Marks them failed; returns them.
 *  Also an old build's single copy (key 'pre') of a try that did not finish becomes a failed record of its own, so
 *  'Keep as it is' (which removes the note) cannot turn it back into a landed one: (1) its result note says failed;
 *  (2) refuter r2: it was killed mid-write, so no note of its own, but the restore marker it set just after taking
 *  the copy is still there (an old build's marker shape, marker time >= copy time; a finished restore removed its own
 *  marker; this build's markers have another shape, so a try of this build that failed never counts - refuter r3). The second is
 *  settled as a dead try, so the boot shows its 'did not finish' sheet.
 *  @param {string | null} [bootMarker] the restore marker as this page found it at boot (default: as it is now) */
export async function settleDeadTries(bootMarker) {
  try {
    const legacy = (await _all()).find((x) => x.key === KEY);
    /** @type {any} */ let note = null;
    try { note = JSON.parse(localStorage.getItem(MERGE_RESULT_KEY) || 'null'); } catch (_e) { /* no note */ }
    let marker = bootMarker;
    if (marker === undefined) { try { marker = localStorage.getItem(RESTORE_INFLIGHT_KEY); } catch (_e) { marker = null; } }
    // Only an old build's marker counts ('time:<random>', a digit after the colon): this build's restores write
    // 'time:n...' and its Undo 'time:undo', and either can be left behind by a try that failed (refuter r3).
    const markerAt = marker && /^\d+:\d/.test(String(marker)) ? parseInt(String(marker), 10) : NaN;
    const ownNote = !!(legacy && note && note.token === legacy.rec.id);
    const killed = !!(legacy && !ownNote && markerAt >= (+legacy.raw.at || Infinity));
    if (legacy && ((ownNote && note.failed) || killed)) {
      const moved = { ...legacy.raw, status: killed ? 'running' : 'failed', seq: legacy.rec.seq, tries: 1, file: ANY_FILE };
      await _tx('readwrite', (s) => { s.put(moved, legacy.rec.id); return s.delete(KEY); });
    }
    const dead = (await _all()).filter((x) => x.rec.status === 'running' && isFreshUndo(x.rec));
    for (const x of dead) await endRestoreUndo(x.rec.id, 'failed');
    return dead.map((x) => ({ ...x.rec, status: /** @type {'failed'} */ ('failed') }));
  } catch (_e) { return []; }
}

/** Keep a copy as a landed record of its own (tests and older callers). Resolves true once written. @param {MergeUndoCopy & Partial<UndoRecord>} copy */
export async function saveMergeUndo(copy) {
  try {
    const { id: _id, ...stored } = /** @type {any} */ ({ status: 'landed', tries: 1, seq: copy.at, ...copy });
    await _tx('readwrite', (s) => s.put(stored, copy.token));
    return true;
  } catch (_e) { return false; }
}

/** The top record whatever its age, or null (tests and older callers). @returns {Promise<UndoRecord | null>} */
export async function readMergeUndo() {
  try { return topUndo((await _all()).map((x) => x.rec)); } catch (_e) { return null; }
}

/** Drop every record (tests). */
export async function dropMergeUndo() {
  try { await _dropWhere(() => true); } catch (_e) { /* nothing kept */ }
}

/**
 * Put the phone's library back as the copy holds it: each part the merge wrote, the media ids it added taken off
 * again, the Liked Songs map as it was. Raw IndexedDB writes (the caller fences the stores and reloads after, as
 * the automatic snapshot's restore does).
 * @param {MergeUndoCopy} copy
 * @param {{ idb: { get: (s: string, k: string) => Promise<any>, put: (s: string, k: string, v: any) => Promise<any>, delete: (s: string, k: string) => Promise<any> },
 *   mediaStore: { allIds: () => Promise<string[]>, delete: (id: string) => Promise<any> } }} env
 * @returns {Promise<void>}
 */
export async function applyMergeUndo(copy, env) {
  for (const name of copy.names) {
    const v = copy.pre[name];
    if (v === null || v === undefined) await env.idb.delete(name, 'v');
    else await env.idb.put(name, 'v', v);
  }
  const before = new Set(copy.mediaBefore);
  for (const id of await env.mediaStore.allIds()) if (!before.has(id)) await env.mediaStore.delete(id);
  if (copy.votes === null || copy.votes === undefined) await env.idb.delete('meta', VOTES_META);
  else await env.idb.put('meta', VOTES_META, copy.votes);
  if (copy.ls && typeof copy.ls === 'object') writeLsKeys(copy.ls);
}

/**
 * Read what Undo needs before a merge's first write.
 * @param {readonly string[]} names the parts the merge will write
 * @param {{ idb: { get: (s: string, k: string) => Promise<any> }, mediaStore: { allIds: () => Promise<string[]> } }} env
 * @param {number} now
 * @param {{ kind?: 'merge' | 'replace', lsKeys?: readonly string[] }} [opts] a Replace's copy also keeps these localStorage keys
 * @returns {Promise<MergeUndoCopy>}
 */
export async function takeMergeUndo(names, env, now, opts = {}) {
  /** @type {Record<string, any>} */ const pre = {};
  for (const name of names) {
    const v = await env.idb.get(name, 'v');
    pre[name] = v === undefined ? null : v;
  }
  const votes = await env.idb.get('meta', VOTES_META);
  /** @type {MergeUndoCopy} */ const copy = {
    token: String(now) + ':' + Math.random().toString(36).slice(2),
    at: now, names: names.slice(), pre,
    mediaBefore: (await env.mediaStore.allIds()).slice(),
    votes: votes === undefined ? null : votes,
    kind: opts.kind || 'merge',
  };
  if (opts.lsKeys) copy.ls = readLsKeys(opts.lsKeys);
  return copy;
}
