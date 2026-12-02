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
   When it goes: Done or Undo on the result sheet, the next merge (it replaces it), Clear all (the database is
   deleted with the rest), or MERGE_UNDO_KEEP_MS after the merge (the sheet then offers no Undo).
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

/** Keep the copy (replacing an older one). Resolves true only once it is durably written. @param {MergeUndoCopy} copy */
export async function saveMergeUndo(copy) {
  try { await _tx('readwrite', (s) => s.put(copy, KEY)); return true; } catch (_e) { return false; }
}

/** The copy, or null. @returns {Promise<MergeUndoCopy | null>} */
export async function readMergeUndo() {
  try { const v = await _tx('readonly', (s) => s.get(KEY)); return v && typeof v === 'object' ? v : null; } catch (_e) { return null; }
}

/** Drop the copy (Done, Undo, or too old). */
export async function dropMergeUndo() {
  try { await _tx('readwrite', (s) => s.delete(KEY)); } catch (_e) { /* nothing kept */ }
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
