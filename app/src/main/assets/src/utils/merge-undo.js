// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   merge-undo — the phone's library as it was just before a merge, so Undo puts back exactly what was there
   (ORDER-merge, Corbin 11-28)
   ═══════════════════════════════════════════════════════════════════════
   Kept in its own IndexedDB database, `vot-merge-undo` (one record per restore, stored in small pieces: lw-data-25
   below), written BEFORE the merge's first write:
   - `pre`: every part the merge writes, as IndexedDB held it (an export reads the same), null where the phone had none;
   - `mediaBefore`: the ids of the photos and voice notes the phone held (a merge only ADDS media and never replaces
     an id the phone holds, so Undo deletes the ids that are new and the phone's own bytes were never touched);
   - `votes`: the Liked Songs map as stored (a merge's votes join it).
   How big: the written parts as JSON, no media bytes; a heavy library is a few MB.
   When it goes (lw-data-16, one record per restore id, see below): a finished Undo, Done on a landed result (that
   record and older ones), Clear all (the database is deleted with the rest), or MERGE_UNDO_KEEP_MS after the
   first try (the sheet then offers no Undo).
   The result the sheet shows rides in localStorage (MERGE_RESULT_KEY), set only when the merge landed, and in the
   record as its `note`: Chrome writes localStorage to the disk seconds later, and a phone can die in them.
   Replace (lw-data-1) keeps the same record and sheet, with `kind: 'replace'` on both (see MergeUndoCopy).
   ═══════════════════════════════════════════════════════════════════════ */

import { readLsKeys, writeLsKeys } from './ls-keys-copy.js';
import { writeValue, foldRows, commitNow, PIECES_PER_TX } from '../stores/idb-chunks.js';
import { RESTORE_INFLIGHT_KEY, parseRestoreMarker } from './restore-marker.js';
import { withBackupLockIfFree } from './backup-lock.js';
import { copyNoteDrafts } from './note-draft.js';
import { journalDraftsSince, readJournalDrafts, storeJournalDrafts } from './journal-drafts.js';
import { isQuotaError } from './disk-full.js';

export const MERGE_UNDO_DB = 'vot-merge-undo';
const STORE = 'v';
const KEY = 'pre';
/** localStorage: the merge's result, shown as a sheet on the boot after its reload. */
export const MERGE_RESULT_KEY = 'vot-merge-result';
/** localStorage: "Merge undone", said once on the boot after an Undo. */
export const MERGE_UNDONE_KEY = 'vot-merge-undone';
/** How long Undo stays on offer after a merge. */
export const MERGE_UNDO_KEEP_MS = 24 * 3600 * 1000;
/** How often, and how many times, an Undo on a full phone looks whether the room its photos left is there yet. */
const ROOM_WAIT_MS = 500, ROOM_TRIES = 24;
/** A write refused for want of room (Safari says no more than that the transaction was aborted). @param {any} e */
const _noRoom = (e) => isQuotaError(e) || (!!e && e.name === 'AbortError');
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

/* ═══ lw-data-25 (audit C1): how a copy is stored ═══════════════════════════════════════════════════════════════
   A copy is a few MB. Written as one record in one transaction it is the shape stores/idb-chunks.js's header says a
   kill turns into "Unknown corruption" (a LevelDB backing store holds every database of the origin, this one too),
   so it goes through idb-chunks: every value in pieces under the flush line, every readwrite transaction committed.
   And it is never written twice (a phone nearly full must not need room for two). For record key K:
     K                 the head: { undo: 2, tok, at, names, kind, seq, file, status, tries, lsKeys? } (small)
     K#p:pre:<part>    that part as the phone held it         K#p:media  mediaBefore        K#p:votes  votes
     K#p:ls:<key>      one localStorage key (a Replace)        K#st       what changed since: status, seq, tries,
                                                                          names/kind/lsKeys a retry added, file
   Parts are written first and the head last, so a reader never meets a head without its parts. A status change
   writes K#st alone; a retry writes only the parts the first try lacked and those the reader wrote in since
   (_keepWritten), then K#st. The head says 'tok', not 'token',
   so an open tab of an older build (which takes any record with a token for a whole copy) passes over it.
   A whole record an older build wrote (under its id, or the single key 'pre') stays where it is and reads as before,
   with K#st and K#p: entries layered over it. A record a part of which cannot be read is never offered (its Undo
   would empty that part) and goes. Deleting: the head (or whole record) first, so the record is gone at once, then
   the rest at most PIECES_PER_TX keys a transaction. Entries left with no head (a kill mid-write or mid-delete) are
   swept by the next restore, under the backup lock. */

const HEAD = 'undo';
const PART = '#p:';
const ST = '#st';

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

/** Run fn with the database open. @template T @param {(db: IDBDatabase) => Promise<T>} fn @returns {Promise<T>} */
async function _withDb(fn) {
  const db = await _open();
  try { return await fn(db); } finally { db.close(); }
}

/** Delete these keys, at most PIECES_PER_TX a transaction, each committed. @param {IDBDatabase} db @param {string[]} keys */
async function _deleteBatched(db, keys) {
  for (let i = 0; i < keys.length; i += PIECES_PER_TX) {
    const batch = keys.slice(i, i + PIECES_PER_TX);
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.oncomplete = () => resolve(undefined);
      tx.onerror = () => reject(tx.error || new Error('transaction failed'));
      tx.onabort = () => reject(tx.error || new Error('transaction aborted'));
      const s = tx.objectStore(STORE);
      for (const k of batch) s.delete(k);
      commitNow(tx);
    });
  }
}

/** @param {any} v */
const _isHead = (v) => !!v && typeof v === 'object' && v[HEAD] === 2 && typeof v.tok === 'string';

/** @param {any} v @param {any} key @returns {UndoRecord | null} */
function _asRecord(v, key) {
  if (!v || typeof v !== 'object' || typeof v.token !== 'string') return null;
  const legacy = key === KEY;
  return { ...v, id: legacy ? v.token : String(key), seq: +v.seq || +v.at || 0, status: v.status || 'landed', tries: +v.tries || 1, file: v.file || null };
}

/** @typedef {{ key: string, rec: UndoRecord, st: Record<string, any> | null, keys: string[], broken: boolean }} Entry */

/** Every record with its storage keys, oldest first, and the keys that belong to no record.
 *  @returns {Promise<{ entries: Entry[], orphans: string[] }>} */
async function _scan() {
  /** @type {Array<[IDBValidKey, any]>} */
  const rows = await _withDb((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    /** @type {Array<[IDBValidKey, any]>} */ const out = [];
    const req = tx.objectStore(STORE).openCursor();
    req.onsuccess = () => { const c = req.result; if (!c) return; out.push([c.key, c.value]); c.continue(); };
    tx.oncomplete = () => resolve(out);
    // The browser closing the database can end a read whose last request was answered: abort, and no error (2026-12-31).
    tx.onerror = tx.onabort = () => reject(tx.error || new Error('transaction failed'));
  }));
  /** @type {Set<string>} */ const bad = new Set();
  const vals = foldRows(rows, (k) => { bad.add(k); });
  /** @type {Map<string, string[]>} */ const keysOf = new Map();
  for (const [k] of rows) {
    const ks = String(k), cut = ks.indexOf('#'), owner = cut > 0 ? ks.slice(0, cut) : ks;
    if (!keysOf.has(owner)) keysOf.set(owner, []);
    /** @type {string[]} */ (keysOf.get(owner)).push(ks);
  }
  /** @type {Entry[]} */ const entries = [];
  /** @type {string[]} */ const orphans = [];
  for (const [owner, keys] of keysOf) {
    if (!(owner in vals) && !bad.has(owner)) { orphans.push(...keys); continue; }
    const base = vals[owner];
    const head = _isHead(base);
    const stv = vals[owner + ST];
    const st = stv && typeof stv === 'object' ? stv : null;
    const rec0 = _asRecord(head ? { ...base, token: base.tok } : base, owner);
    if (!rec0) {
      // A whole value that is no record: an old build's stray, or a head a store could not read back.
      if (bad.has(owner)) entries.push({ key: owner, rec: /** @type {any} */ ({ id: owner, at: 0, seq: 0, names: [] }), st, keys, broken: true });
      continue;
    }
    let broken = bad.has(owner + ST) || (owner + ST in vals && !st);
    const { undo: _u, tok: _t, lsKeys: baseLs, ...fields } = /** @type {any} */ (rec0);
    const rec = /** @type {any} */ ({ ...fields, ...(st || {}), id: rec0.id, token: rec0.token });
    const part = (/** @type {string} */ name) => owner + PART + name;
    const have = (/** @type {string} */ name) => part(name) in vals && !bad.has(part(name));
    /** @type {Record<string, any>} */ const pre = head ? {} : { ...((base && base.pre) || {}) };
    for (const name of Array.isArray(rec.names) ? rec.names : []) {
      if (have('pre:' + name)) pre[name] = vals[part('pre:' + name)];
      else if (head || !(name in pre)) broken = true;
    }
    rec.pre = pre;
    if (have('media')) rec.mediaBefore = vals[part('media')]; else if (head) broken = true;
    if (have('votes')) rec.votes = vals[part('votes')]; else if (head) broken = true;
    const lsKeys = (st && st.lsKeys) || baseLs;
    delete rec.lsKeys;
    if (Array.isArray(lsKeys)) {
      /** @type {Record<string, string | null>} */ const ls = { ...(!head && base.ls && typeof base.ls === 'object' ? base.ls : {}) };
      for (const k of lsKeys) {
        if (have('ls:' + k)) ls[k] = vals[part('ls:' + k)];
        else if (!(k in ls)) broken = true;
      }
      rec.ls = ls;
    }
    if (!Array.isArray(rec.names) || !Array.isArray(rec.mediaBefore)) broken = true;
    entries.push({ key: owner, rec, st, keys, broken });
  }
  entries.sort((a, b) => a.rec.seq - b.rec.seq || (a.rec.id < b.rec.id ? -1 : 1));
  return { entries, orphans };
}

/** Every usable record, oldest first. @returns {Promise<Entry[]>} */
async function _all() {
  return (await _scan()).entries.filter((x) => !x.broken);
}

/** Drop these records: each head first (gone at once), then the rest in small transactions. @param {Entry[]} list */
async function _dropEntries(list) {
  if (!list.length) return;
  await _withDb(async (db) => {
    await _deleteBatched(db, list.map((x) => x.key));
    await _deleteBatched(db, list.flatMap((x) => x.keys.filter((k) => k !== x.key)));
  });
}

/** Under the backup lock only (no restore is writing parts): sweep what a kill left with no head. */
async function _sweepOrphans() {
  const { orphans } = await _scan();
  if (orphans.length) await _withDb((db) => _deleteBatched(db, orphans));
}

/** Every stored key of these values: each value's own key and its pieces (idb-chunks' K#chunk:...).
 *  @param {IDBDatabase} db @param {string[]} vkeys @returns {Promise<string[]>} */
function _keysOf(db, vkeys) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const os = tx.objectStore(STORE);
    /** @type {string[]} */ const out = [];
    for (const k of vkeys) {
      const q = os.getAllKeys(IDBKeyRange.bound(k, k + '\uffff'));
      q.onsuccess = () => { for (const x of q.result) { const s = String(x); if (s === k || s.indexOf(k + '#chunk:') === 0) out.push(s); } };
    }
    tx.oncomplete = () => resolve(out);
    tx.onerror = tx.onabort = () => reject(tx.error || new Error('transaction failed'));
  });
}

/** A copy a full disk (or any error) cut short: take back what it wrote, then let the error reach the restore, which
 *  stops before its first write (refute-undo-1: on a full phone the pieces would stay until the next restore).
 *  @param {string[]} vkeys @param {any} err @returns {Promise<never>} */
async function _takeBack(vkeys, err) {
  await _withDb(async (db) => _deleteBatched(db, await _keysOf(db, vkeys))).catch(() => { /* swept under the lock later */ });
  throw err;
}

/** Write a new record: its parts, then its head; on a failure, none of it stays. @param {string} key @param {UndoRecord} rec */
async function _writeNew(key, rec) {
  /** @type {string[]} */ const wrote = [];
  /** @param {IDBDatabase} db @param {string} k @param {any} v */
  const put = (db, k, v) => { wrote.push(k); return writeValue(db, STORE, k, v); };
  await _withDb(async (db) => {
    for (const name of rec.names) { const v = rec.pre[name]; await put(db, key + PART + 'pre:' + name, v === undefined ? null : v); }
    await put(db, key + PART + 'media', rec.mediaBefore || []);
    await put(db, key + PART + 'votes', rec.votes === undefined ? null : rec.votes);
    const ls = rec.ls && typeof rec.ls === 'object' ? rec.ls : null;
    if (ls) for (const k of Object.keys(ls)) await put(db, key + PART + 'ls:' + k, ls[k] === undefined ? null : ls[k]);
    /** @type {Record<string, any>} */ const head = { [HEAD]: 2, tok: rec.token, at: rec.at, names: rec.names.slice(), kind: rec.kind || 'merge', seq: rec.seq, file: rec.file || null, status: rec.status, tries: rec.tries };
    if (ls) head.lsKeys = Object.keys(ls);
    if (rec.took) head.took = rec.took;
    await put(db, key, head);
  }).catch((e) => _takeBack(wrote, e));
}

/** Write K#st (small). @param {string} key @param {Record<string, any>} st */
function _writeSt(key, st) {
  return _withDb((db) => writeValue(db, STORE, key + ST, st));
}

/** Write one part of a record that already has its head. @param {string} key @param {string} name @param {any} v */
function _writePart(key, name, v) {
  return _withDb((db) => writeValue(db, STORE, key + PART + name, v === undefined ? null : v));
}

/* ═══ lw-data-16: one record per restore id (lanes/lw-data/out/lw-data-15-undo.md) ═══════════════════════════════
   Each Replace or Merge has its own record, key = its id (= its token): the copy above plus
   - at: when its before-state was taken (the 24 h clock; a retry keeps it), seq: its latest try's start (order;
     the TOP record is the highest seq), file: the backup's exportDate, status: running | failed | landed, tries.
   Written only by the restore under the backup Web Lock (beginRestoreUndo before its first write, endRestoreUndo
   after its last), by Undo under the lock, and by settleDeadTries under the lock. A retry of the SAME file while the
   top record is unfinished IS that restore: same id, same before-state. Dropped only by: a finished Undo (its own),
   a landed restore the reader closed (its own and every older one: confirmRestoreUndo), or age. Sheets only read.
   An Undo that runs is 'undoing', one that died 'cut': no restore to go on with. Its sheet comes at every boot until it
   is answered, whatever its age; kept as it is, the library is the reader's, and the copy goes as a landed one's does.
   The old single record (key 'pre', builds before lw-data-16) reads as a landed record with its token as id. */

/** `took`: his entries and notes in whose place an Add put the backup's newer copy, by id; not there where that is not
 *  known (a Replace, a copy an older build made): it may be every one.
 *  @typedef {MergeUndoCopy & { id: string, seq: number, file?: string | null, status: 'running' | 'failed' | 'landed' | 'undoing' | 'cut', tries: number, note?: any, took?: string[] }} UndoRecord */

/** @param {UndoRecord | null | undefined} r */
export const isFreshUndo = (r) => !!r && Date.now() - (+r.at || 0) < MERGE_UNDO_KEEP_MS;

/** An Undo that died keeps its copy until the reader has answered for it, however late he comes: half of each library
 *  stands there. Any other copy has its day. @param {UndoRecord} r */
const _keeps = (r) => r.status === 'undoing' || r.status === 'cut' || isFreshUndo(r);

/** Every live record, oldest first (too-old ones, and ones a part of which is lost, are dropped on the way). @returns {Promise<UndoRecord[]>} */
export async function readUndoRecords() {
  try { return (await _readLive()).recs; } catch (_e) { return []; }
}

/** readUndoRecords, and the keys that belong to no record. @returns {Promise<{ recs: UndoRecord[], orphans: string[] }>} */
async function _readLive() {
  const { entries, orphans } = await _scan();
  const gone = entries.filter((x) => x.broken || !_keeps(x.rec));
  if (gone.length) await _dropEntries(gone).catch(() => {});
  return { recs: entries.filter((x) => !x.broken && _keeps(x.rec)).map((x) => x.rec), orphans };
}

/** Any boot (lw-data-17): drop the copies past their day. A cheap read with no lock wait; a phone that never kept a
 *  copy is not given an empty database. True when a copy says its try or its Undo still runs (another tab's, or one that
 *  died), or the newest holds the words of a landed restore nobody has closed.
 *  @returns {Promise<boolean>} */
export async function dropOldUndo() {
  try {
    const idb = /** @type {any} */ (globalThis).indexedDB;
    if (idb && typeof idb.databases === 'function') {
      const dbs = await idb.databases();
      if (!dbs.some((/** @type {{ name?: string }} */ d) => d.name === MERGE_UNDO_DB)) return false;
    }
    const { recs, orphans } = await _readLive();
    // refute-undo-1: pieces of a copy that never got its head (a kill, or a full disk before its take-back ran) are
    // swept only while no restore holds the lock (one that runs is writing exactly such pieces).
    if (orphans.length) await withBackupLockIfFree(_sweepOrphans);
    return recs.some((r) => /^(running|undoing|cut)$/.test(r.status)) || !!(topUndo(recs) || {}).note;
  } catch (_e) { return false; /* kept until a later boot */ }
}

/** The newest record (the only one Undo may act on). @param {UndoRecord[]} recs */
export const topUndo = (recs) => (recs.length ? recs[recs.length - 1] : null);

/** Drop the records that match. @param {(rec: UndoRecord) => boolean} which */
async function _dropWhere(which) {
  await _dropEntries((await _all()).filter((x) => which(x.rec)));
}

/** The parts a reader writes in. The rest (places, streaks, settings) goes back as it was. */
const WRITTEN = ['vot-annotations', 'vot-notes', 'vot-bookmarks', 'vot-links', 'vot-notebooks', 'vot-journal', 'vot-journal-notebooks', 'vot-reading-plans'];

/** Of a part as it stands, the records `is` says yes to, in the part's own shape (a list, or a map of records or lists);
 *  null when there are none.
 *  @param {any} v @param {(r: any, id: string) => boolean} is @returns {any} */
function _those(v, is) {
  if (Array.isArray(v)) { const got = v.filter((r) => r && is(r, r.id)); return got.length ? got : null; }
  /** @type {Record<string, any>} */ const out = {};
  for (const [k, r] of Object.entries(v && typeof v === 'object' ? v : {})) {
    const got = r && (r.updated || r.created) ? (is(r, k) ? r : null) : _those(r, is);
    if (got) out[k] = got;
  }
  return Object.keys(out).length ? out : null;
}

/** What was written after `t`. A restore writes the backup's records with the times they came with; only a plan of the
 *  oldest kind is dated by the start after it, which makes a run of it (plan-catalog.js migrateRp1).
 *  @param {any} v @param {number} t */
const _since = (v, t) => _those(v, (r) => (+r.updated || +r.created) > t && !(r.from === 'rp1' && r.created > t));

/** The entries of his own he has deleted since the latest try began go from the copy too.
 *  @param {MergeUndoCopy & { seq?: number, took?: string[] }} rec @param {any} now the journal as it stands @param {string[]} changed */
function _dropDeleted(rec, now, changed) {
  const { list = [], gone = {} } = now || {}, took = rec.took, his = rec.pre['vot-journal'];
  const stays = (/** @type {string} */ id) => !(gone[id] > (rec.seq || rec.at)) || !took || took.indexOf(id) >= 0 || list.some((/** @type {any} */ e) => e.id === id);
  if (!his || !Array.isArray(his.list) || his.list.every((/** @type {any} */ e) => stays(e.id))) return;
  rec.pre['vot-journal'] = { ...his, list: his.list.filter((/** @type {any} */ e) => stays(e.id)) };
  changed.push('vot-journal');
}

/** After a try that did not finish: the entries and notes the backup's copy stands in the place of. One that is on the disk as
 *  the copy holds it was never reached: what he writes in it goes on from his own words, and those of the copy are not joined
 *  to them again (a sentence he took out was back, 12-31). @param {UndoRecord} r @param {{ get: (s: string, k: string) => Promise<any> }} idb */
async function _tookInFact(r, idb) {
  /** @type {string[]} */ const took = [];
  for (const name of ['vot-journal', 'vot-notes']) {
    /** @type {Record<string, any>} */ const his = {};
    _those(r.pre[name], (x, id) => { his[id] = x.updated; return false; });
    _those(await idb.get(name, 'v'), (x, id) => { if (id in his && his[id] !== x.updated && (!r.took || r.took.indexOf(id) >= 0)) took.push(id); return false; });
  }
  return took;
}

/** What the reader wrote since this restore's latest try began is his, not the backup's: it is joined to the library
 *  the copy holds, as one he picks himself is (`join`: data-safety.js mergeForRestore), before a retry writes over it and
 *  before an Undo does. Where the backup's copy of an entry or a note stood in the place of his own, he wrote on in that
 *  one: the words of both stay. In one the restore never touched, his last word on it does, and one he deleted stays so.
 *  @param {MergeUndoCopy & { seq?: number, took?: string[] }} rec its `pre` changes
 *  @param {{ idb: { get: (s: string, k: string) => Promise<any> }, join?: (name: string, ours: any, theirs: any, opts?: any) => any }} env
 *  @returns {Promise<string[]>} the parts that changed */
async function _keepWritten(rec, env) {
  /** @type {string[]} */ const changed = [];
  if (!env.join) return changed;
  const has = (/** @type {string} */ name, among = rec.names) => among.indexOf(name) >= 0;
  /** @param {string} name @param {any} mine @param {boolean} [before] */
  const put = (name, mine, before) => {
    if (!mine) return;
    rec.pre[name] = /** @type {any} */ (env).join(name, mine, rec.pre[name], { before });
    if (!has(name, changed)) changed.push(name);
  };
  const theirs = (/** @type {any} */ _r, /** @type {string} */ id) => !rec.took || has(id, rec.took);
  for (const name of WRITTEN) {
    if (!has(name)) continue;
    const mine = _since(await env.idb.get(name, 'v'), rec.seq || rec.at);
    put(name, _those(mine, theirs), true);
    put(name, _those(mine, (r, id) => !theirs(r, id)));
    if (name === 'vot-journal') _dropDeleted(rec, await env.idb.get(name, 'v'), changed);
  }
  return changed;
}

/**
 * The restore's first step, under the backup lock and before its first write: a retry of the same file while the
 * top record is unfinished continues that record (its before-state kept, with what was written since; parts it lacks
 * added as they are now, the failed try never wrote them); otherwise a new record with a fresh copy goes on top. Throws
 * when nothing was kept.
 * @param {readonly string[]} names
 * @param {{ idb: { get: (s: string, k: string) => Promise<any> }, mediaStore: { allIds: () => Promise<string[]> }, join?: (name: string, ours: any, theirs: any, opts?: any) => any }} env
 * @param {number} now
 * @param {{ kind?: 'merge' | 'replace', lsKeys?: readonly string[], file?: string | null, took?: string[] }} [opts]
 * @returns {Promise<UndoRecord>}
 */
export async function beginRestoreUndo(names, env, now, opts = {}) {
  await _sweepOrphans().catch(() => {});
  const live = new Set((await readUndoRecords()).map((r) => r.id));
  const entries = (await _all()).filter((x) => live.has(x.rec.id));
  const topEntry = entries.length ? entries[entries.length - 1] : null;
  const top = topEntry ? topEntry.rec : null;
  const file = opts.file || null;
  if (topEntry && top && (top.status === 'running' || top.status === 'failed') && ((file && top.file === file) || top.file === ANY_FILE)) {
    // The lock is ours, so a 'running' top is a try that died: this is its retry. Only what it lacked is written.
    const pre = top.pre;
    const all = top.names.slice();
    // What this retry adds: taken back if it cannot finish, so the next retry never writes a second copy beside it.
    /** @type {string[]} */ const added = [];
    /** @param {string} name @param {any} v */
    const addPart = (name, v) => { added.push(topEntry.key + PART + name); return _writePart(topEntry.key, name, v); };
    try {
      // Each in place of the part it was (writeValue points the key at the new pieces last): never one to take back.
      for (const name of await _keepWritten(top, env)) await _writePart(topEntry.key, 'pre:' + name, pre[name]);
      for (const name of names) {
        if (all.indexOf(name) >= 0) continue;
        const v = await env.idb.get(name, 'v');
        pre[name] = v === undefined ? null : v;
        all.push(name);
        await addPart('pre:' + name, pre[name]);
      }
      const took = top.took && opts.took && [...new Set([...top.took, ...opts.took])];
      /** @type {UndoRecord} */ const rec = { ...top, pre, names: all, kind: opts.kind || top.kind || 'merge', status: 'running', seq: Math.max(now, top.seq + 1), tries: top.tries + 1, took };
      /** @type {Record<string, any>} */ const st = { ...(topEntry.st || {}), names: all, kind: rec.kind, status: 'running', seq: rec.seq, tries: rec.tries, file: top.file, took };
      if (opts.lsKeys) {
        const have = rec.ls && typeof rec.ls === 'object' ? rec.ls : {};
        const got = readLsKeys(opts.lsKeys.filter((k) => !(k in have)));
        for (const k of Object.keys(got)) await addPart('ls:' + k, got[k]);
        rec.ls = { ...got, ...have };
        st.lsKeys = Object.keys(rec.ls);
      }
      await _writeSt(topEntry.key, st);
      return rec;
    } catch (e) { return _takeBack(added, e); }
  }
  const copy = await takeMergeUndo(names, env, now, opts);
  /** @type {UndoRecord} */ const rec = { ...copy, id: copy.token, seq: Math.max(now, top ? top.seq + 1 : 0), file, status: 'running', tries: 1, took: opts.took };
  await _writeNew(rec.id, rec);
  return rec;
}

/** The restore's last step, under the same lock: landed or failed. An Undo's first: undoing, so the next boot finds one
 *  the phone died in. `note`: what the sheet says of a landed one, kept here too, for the phone that dies before
 *  localStorage is on its disk. @param {string} id @param {UndoRecord['status']} status @param {any} [note] @param {string[]} [took] */
export async function endRestoreUndo(id, status, note, took) {
  const hit = (await _all()).find((x) => x.rec.id === id);
  if (!hit) return;
  await _writeSt(hit.key, { ...(hit.st || {}), status, ...(note ? { note } : null), ...(took ? { took } : null) });
}

/** Drop one restore's record (a finished Undo). @param {string} id */
export async function dropRestoreUndo(id) {
  try { await _dropWhere((r) => r.id === id); } catch (_e) { /* nothing kept */ }
}

/** A landed restore, or a cut Undo, the reader closed: its record and every older one go (the reader kept a newer library). @param {string} id */
export async function confirmRestoreUndo(id) {
  try {
    const me = (await _all()).find((x) => x.rec.id === id);
    if (!me || (me.rec.status !== 'landed' && me.rec.status !== 'cut')) return;
    await _dropWhere((r) => r.seq <= me.rec.seq);
  } catch (_e) { /* the copy stays until it is too old */ }
}

/** An old build's copy of a try that did not finish names no file: a retry of any file continues it (refuter r1). */
const ANY_FILE = '*';

/** Under the backup lock (nobody is restoring): a 'running' record is a try that died, an 'undoing' one an Undo that did.
 *  Marks them failed and cut; returns them. One whose note says it landed did: only its last word here was refused.
 *  Also an old build's single copy (key 'pre') of a try that did not finish becomes a failed record of its own, so
 *  'Keep as it is' (which removes the note) cannot turn it back into a landed one: (1) its result note says failed;
 *  (2) refuter r2: it was killed mid-write, so no note of its own, but the restore marker it set just after taking
 *  the copy is still there (an old build's marker shape, marker time >= copy time; a finished restore removed its own
 *  marker; this build's markers have another shape, so a try of this build that failed never counts - refuter r3). The second is
 *  settled as a dead try, so the boot shows its 'did not finish' sheet. lw-data-25: the copy stays under 'pre' (moving
 *  a few MB is the one big transaction this file must not write); pre#st says what it is now.
 *  @param {string | null} [bootMarker] the restore marker as this page found it at boot (default: as it is now)
 *  @param {{ get: (s: string, k: string) => Promise<any> }} [idb] the library as that try left it (_tookInFact) */
export async function settleDeadTries(bootMarker, idb) {
  try {
    await _sweepOrphans().catch(() => {});
    const legacy = (await _all()).find((x) => x.key === KEY && !x.st);
    /** @type {any} */ let note = null;
    try { note = JSON.parse(localStorage.getItem(MERGE_RESULT_KEY) || 'null'); } catch (_e) { /* no note */ }
    let marker = bootMarker;
    if (marker === undefined) { try { marker = localStorage.getItem(RESTORE_INFLIGHT_KEY); } catch (_e) { marker = null; } }
    // Only an old build's marker counts (version 1, the builds that kept their copy under 'pre'): a later build's
    // restore or Undo marker can be left behind by a try that failed (refuter r3). restore-marker.js has the versions.
    const m = parseRestoreMarker(marker);
    const markerAt = m && m.v === 1 ? m.at : NaN;
    const ownNote = !!(legacy && note && note.token === legacy.rec.id);
    const killed = !!(legacy && !ownNote && markerAt >= (+legacy.rec.at || Infinity));
    if (legacy && ((ownNote && note.failed) || killed)) {
      await _writeSt(KEY, { status: killed ? 'running' : 'failed', seq: legacy.rec.seq, tries: 1, file: ANY_FILE });
    }
    const recs = (await _all()).map((x) => x.rec).filter(_keeps);
    const dead = recs.filter((r) => r.status === 'running' || r.status === 'undoing');
    for (const r of recs) {
      const was = r.status;
      if (was === 'landed' || was === 'cut') continue;
      r.status = was === 'undoing' ? 'cut' : note && note.token === r.id && !note.failed ? 'landed' : 'failed';
      const took = r.status === 'failed' && idb ? await _tookInFact(r, idb).catch(() => r.took) : r.took;
      if (r.status !== was || String(took) !== String(r.took)) await endRestoreUndo(r.id, r.status, null, took).catch(() => { /* a full disk: offered all the same */ });
    }
    return dead;
  } catch (_e) { return []; }
}

/** Keep a copy as a landed record of its own (tests and older callers). Resolves true once written. @param {MergeUndoCopy & Partial<UndoRecord>} copy */
export async function saveMergeUndo(copy) {
  try {
    const rec = /** @type {UndoRecord} */ ({ status: 'landed', tries: 1, seq: copy.at, file: null, ...copy, id: copy.token });
    await _writeNew(copy.token, rec);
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
 * Put the phone's library back as the copy holds it, with what the reader wrote since (_keepWritten): each part the
 * merge wrote, the media ids it added taken off again, the Liked Songs map as it was. Raw IndexedDB writes (the caller
 * fences the stores and reloads after, as the automatic snapshot's restore does).
 * @param {MergeUndoCopy} copy
 * @param {{ idb: { get: (s: string, k: string) => Promise<any>, put: (s: string, k: string, v: any) => Promise<any>, delete: (s: string, k: string) => Promise<any> },
 *   mediaStore: { list: () => Promise<any[]>, delete: (id: string) => Promise<any> }, onWrite?: () => void,
 *   join?: (name: string, ours: any, theirs: any, opts?: any) => any }} env
 * @returns {Promise<void>}
 */
export async function applyMergeUndo(copy, env) {
  await _keepWritten(copy, env);
  // Never a photo or voice note that an entry it puts back holds.
  const before = new Set(copy.mediaBefore);
  for (const e of ((copy.pre['vot-journal'] || {}).list || [])) for (const b of (e && e.blocks) || []) if (b && b.mediaId) before.add(b.mediaId);
  const wrote = () => { if (env.onWrite) env.onWrite(); };   // after it: a refused write (a full disk) changed nothing
  const library = async () => {
    for (const name of copy.names) {
      const v = copy.pre[name];
      if (v === null || v === undefined) await env.idb.delete(name, 'v');
      else await env.idb.put(name, 'v', v);
      wrote();
    }
    if (copy.votes === null || copy.votes === undefined) await env.idb.delete('meta', VOTES_META);
    else await env.idb.put('meta', VOTES_META, copy.votes);
    wrote();
  };
  let gone = 0;
  // A copy without the '+' in its token (takeMergeUndo) did not see the photos and voice notes in the kept place (journal-media-store.js, TWO
  // PLACES: an older build's, or it could not say) and would have them deleted: what its restore brought is left to the weekly sweep.
  const sawAll = copy.token.includes('+') || !(/** @type {any} */ (navigator).storageBuckets);
  // What was made after the copy is the reader's own (a voice note recorded in another tab), which no restore brought.
  const photos = async () => { if (sawAll) for (const { id, created } of await env.mediaStore.list()) if (!before.has(id) && !(created > copy.at)) { await env.mediaStore.delete(id); gone++; wrote(); } };
  // The library first: an Undo cut short after it leaves photos nothing points at, never entries without their photos.
  // Only on a phone those photos have filled do they go first, for no other write is let in until they are gone; and
  // then the browser gives their room back late, so the library is tried again for a while.
  // A photo that will not go does not hold up the library; it fails the Undo at the end.
  /** @type {any} */ let stuck = null;
  try { await library(); } catch (full) {
    if (!_noRoom(full)) throw full;
    try { await photos(); } catch (e) { stuck = e; }
    if (!gone) throw full;
    for (let tries = ROOM_TRIES; ; tries--) {
      try { await library(); break; } catch (e) { if (tries <= 1) throw e; await new Promise((r) => { setTimeout(r, ROOM_WAIT_MS); }); }
    }
  }
  if (stuck) throw stuck;
  await photos();
  if (copy.ls && typeof copy.ls === 'object') {
    const since = journalDraftsSince(/** @type {any} */ (copy).seq || copy.at);
    writeLsKeys(copy.ls);
    if (Object.keys(since).length) try { storeJournalDrafts({ ...readJournalDrafts(), ...since }); } catch (_e) { /* no room: the ones put back alone */ }
    await copyNoteDrafts();
  }
}

/**
 * Read what Undo needs before a merge's first write.
 * @param {readonly string[]} names the parts the merge will write
 * @param {{ idb: { get: (s: string, k: string) => Promise<any> }, mediaStore: { allIds: () => Promise<string[]>, remind?: () => Promise<boolean> } }} env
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
  // The mark of the kept place can be lost. Where that place cannot say what stands in it, the '+' is left out: this copy did not see all.
  const all = !env.mediaStore.remind || await env.mediaStore.remind();
  /** @type {MergeUndoCopy} */ const copy = {
    token: now + (all ? ':+' : ':') + Math.random().toString(36).slice(2),
    at: now, names: names.slice(), pre,
    mediaBefore: (await env.mediaStore.allIds()).slice(),
    votes: votes === undefined ? null : votes,
    kind: opts.kind || 'merge',
  };
  if (opts.lsKeys) copy.ls = readLsKeys(opts.lsKeys);
  return copy;
}
