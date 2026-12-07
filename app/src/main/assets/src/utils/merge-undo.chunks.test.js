// @vitest-environment jsdom
/* lw-data-25 (audit C1): the restore's copy is a few MB. In one record, one transaction, with no commit(), it is the
   shape idb-chunks.js's header says a kill turns into "Unknown corruption" (a LevelDB backing store holds every
   database of the origin, so its own database does not shield the library). These tests watch every readwrite
   transaction on vot-merge-undo: none may carry more than PIECES_PER_TX pieces' worth, each is committed, a status
   change or a retry never writes the copy again (the peak on a nearly full phone), and every copy an older build
   wrote still reads and still Undoes. */
import 'fake-indexeddb/auto';
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { beginRestoreUndo, endRestoreUndo, confirmRestoreUndo, dropRestoreUndo, settleDeadTries, readUndoRecords, topUndo, dropMergeUndo, MERGE_UNDO_DB } from './merge-undo.js';
import { PIECES_PER_TX, CHUNK_CHARS } from '../stores/idb-chunks.js';

const T = Date.now() - 60000;
/** The most JSON one transaction may put: its pieces plus a small head. */
const TX_MAX = PIECES_PER_TX * CHUNK_CHARS + 4000;
let LIB = /** @type {Record<string, any>} */ ({});
const env = { idb: { get: async (/** @type {string} */ s) => LIB[s] }, mediaStore: { allIds: async () => ['m1', 'm2'] } };

/** A store value of about `chars` characters of JSON, shaped like a real one (many small records). */
const big = (/** @type {string} */ tag, /** @type {number} */ chars) => ({ list: Array.from({ length: Math.ceil(chars / 60) }, (_, i) => ({ id: tag + i, t: 'x'.repeat(40) })) });
/** Characters a put stores: a piece (a string) as it is, anything else as its JSON. */
const size = (/** @type {any} */ v) => { if (typeof v === 'string') return v.length; try { return (JSON.stringify(v) || '').length; } catch (_e) { return 0; } };

/** @type {Array<{ chars: number, puts: number, deletes: number, ranges: number, committed: boolean }>} */
let txs = [];
/** The put (counted across vot-merge-undo's readwrite transactions) whose transaction a full disk aborts; 0 = none. */
let quotaAt = 0;
let putsSeen = 0;
beforeEach(async () => {
  txs = []; quotaAt = 0; putsSeen = 0;
  const db = await rawOpen();
  const TxP = Object.getPrototypeOf(db.transaction('v', 'readonly'));
  const OsP = Object.getPrototypeOf(db.transaction('v', 'readonly').objectStore('v'));
  const DbP = Object.getPrototypeOf(db);
  db.close();
  /** @type {WeakMap<any, any>} */ const of = new WeakMap();
  const realTx = DbP.transaction;
  vi.spyOn(DbP, 'transaction').mockImplementation(function (/** @type {any} */ stores, /** @type {any} */ mode) {
    const tx = realTx.call(this, stores, mode);
    if (mode === 'readwrite' && this.name === MERGE_UNDO_DB) { const s = { chars: 0, puts: 0, deletes: 0, ranges: 0, committed: false }; txs.push(s); of.set(tx, s); }
    return tx;
  });
  const realPut = OsP.put, realDel = OsP.delete;
  vi.spyOn(OsP, 'put').mockImplementation(function (/** @type {any} */ v, /** @type {any} */ k) {
    const s = of.get(this.transaction); if (s) { s.chars += size(v); s.puts++; }
    const req = realPut.call(this, v, k);
    if (s && quotaAt && ++putsSeen === quotaAt) this.transaction.abort();   // QuotaExceededError aborts the transaction
    return req;
  });
  vi.spyOn(OsP, 'delete').mockImplementation(function (/** @type {any} */ k) {
    const s = of.get(this.transaction); if (s) { s.deletes++; if (typeof k === 'object') s.ranges++; }
    return realDel.call(this, k);
  });
  if (typeof TxP.commit === 'function') {
    const realCommit = TxP.commit;
    vi.spyOn(TxP, 'commit').mockImplementation(function () { const s = of.get(this); if (s) s.committed = true; return realCommit.call(this); });
  }
});
afterEach(async () => { vi.restoreAllMocks(); await dropMergeUndo(); await rawClear(); LIB = {}; localStorage.clear(); });

/** @returns {Promise<IDBDatabase>} */
function rawOpen() {
  return new Promise((res, rej) => { const q = indexedDB.open(MERGE_UNDO_DB, 1); q.onupgradeneeded = () => q.result.createObjectStore('v'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
}
/** Put records as an older build did: one whole value per key, one transaction. @param {Record<string, any>} rows */
async function rawPut(rows) {
  const db = await rawOpen();
  await new Promise((res) => { const tx = db.transaction('v', 'readwrite'); for (const k of Object.keys(rows)) tx.objectStore('v').put(rows[k], k); tx.oncomplete = res; });
  db.close();
}
/** Every key in the database. */
async function rawKeys() {
  const db = await rawOpen();
  const keys = await new Promise((res) => { const q = db.transaction('v').objectStore('v').getAllKeys(); q.onsuccess = () => res(q.result); });
  db.close();
  return /** @type {string[]} */ (keys);
}
async function rawClear() {
  const db = await rawOpen();
  await new Promise((res) => { const tx = db.transaction('v', 'readwrite'); tx.objectStore('v').clear(); tx.oncomplete = res; });
  db.close();
}

/** Every readwrite transaction since the last call: small enough, and committed. */
function checkTxs() {
  const seen = txs; txs = [];
  for (const t of seen) {
    expect(t.chars).toBeLessThanOrEqual(TX_MAX);
    expect(t.deletes).toBeLessThanOrEqual(PIECES_PER_TX + 2);
    if (!t.puts) expect(t.ranges).toBe(0);                // a delete-only transaction names its keys, at most a batch
    if (typeof (/** @type {any} */ (globalThis).IDBTransaction?.prototype?.commit) === 'function') expect(t.committed).toBe(true);
  }
  return seen.reduce((n, t) => n + t.chars, 0);
}

const HEAVY = () => ({ AnnotationStore: big('a', 900000), HistoryStore: big('h', 1200000), JournalStore: big('j', 700000), NoteStore: { n: 1 } });

describe('lw-data-25: the copy is written in small committed transactions', () => {
  it('a heavy library\'s copy: no transaction over the line, each committed, written once, and it reads back whole', async () => {
    LIB = HEAVY();
    const copyChars = size(LIB);
    const rec = await beginRestoreUndo(Object.keys(LIB), env, T + 1000, { kind: 'replace', file: 'F', lsKeys: ['vot-state'] });
    const written = checkTxs();
    expect(written).toBeGreaterThanOrEqual(copyChars);
    expect(written).toBeLessThan(copyChars * 1.1);           // once, not twice
    const top = topUndo(await readUndoRecords());
    expect(top?.id).toBe(rec.id);
    expect(top?.pre).toEqual(LIB);
    expect(top?.mediaBefore).toEqual(['m1', 'm2']);
    expect(top?.status).toBe('running');
  });

  it('landed / failed and Undo\'s bookkeeping never write the copy again', async () => {
    LIB = HEAVY();
    const rec = await beginRestoreUndo(Object.keys(LIB), env, T + 1000, { file: 'F' });
    checkTxs();
    await endRestoreUndo(rec.id, 'failed');
    expect(checkTxs()).toBeLessThan(4000);
    expect(topUndo(await readUndoRecords())).toMatchObject({ id: rec.id, status: 'failed', pre: LIB });
  });

  it('a retry of the same file writes only the parts the first try lacked; the first try\'s before-state stays', async () => {
    const first = HEAVY();
    LIB = { ...first };
    const rec = await beginRestoreUndo(['AnnotationStore', 'HistoryStore'], env, T + 1000, { file: 'F' });
    await endRestoreUndo(rec.id, 'failed');
    checkTxs();
    LIB = { AnnotationStore: big('half', 900000), HistoryStore: { gone: 1 }, NoteStore: { n: 2 } };
    const again = await beginRestoreUndo(['AnnotationStore', 'HistoryStore', 'NoteStore'], env, T + 2000, { file: 'F' });
    expect(checkTxs()).toBeLessThan(4000);
    expect(again.id).toBe(rec.id);
    expect(again.tries).toBe(2);
    const top = topUndo(await readUndoRecords());
    expect(top?.pre).toEqual({ AnnotationStore: first.AnnotationStore, HistoryStore: first.HistoryStore, NoteStore: { n: 2 } });
    expect(top?.names).toEqual(['AnnotationStore', 'HistoryStore', 'NoteStore']);
  });

  it('a dropped copy leaves nothing behind, deleted in small committed transactions', async () => {
    LIB = HEAVY();
    const a = await beginRestoreUndo(Object.keys(LIB), env, T + 1000, { file: 'A' });
    await endRestoreUndo(a.id, 'landed');
    const b = await beginRestoreUndo(Object.keys(LIB), env, T + 2000, { file: 'B' });
    checkTxs();
    await dropRestoreUndo(b.id);
    checkTxs();
    expect((await readUndoRecords()).map((r) => r.id)).toEqual([a.id]);
    await confirmRestoreUndo(a.id);
    checkTxs();
    expect(await rawKeys()).toEqual([]);
  });

  it('an open tab of an older build (which takes any value with a string token for a whole copy) finds none, so never Undoes from a head without its parts', async () => {
    LIB = HEAVY();
    const rec = await beginRestoreUndo(Object.keys(LIB), env, T + 1000, { kind: 'replace', file: 'F', lsKeys: ['vot-state'] });
    await endRestoreUndo(rec.id, 'failed');
    const db = await rawOpen();
    const vals = await new Promise((res) => { const q = db.transaction('v').objectStore('v').getAll(); q.onsuccess = () => res(q.result); });
    db.close();
    expect(/** @type {any[]} */ (vals).filter((v) => v && typeof v === 'object' && typeof v.token === 'string')).toEqual([]);
  });

  it('a copy with a part missing (a store that lost it) is never offered: Undo would empty that part', async () => {
    LIB = HEAVY();
    const rec = await beginRestoreUndo(Object.keys(LIB), env, T + 1000, { file: 'F' });
    const keys = await rawKeys();
    const part = keys.find((k) => k !== rec.id && k.indexOf('HistoryStore') >= 0 && k.indexOf('#chunk:') < 0);
    expect(part).toBeTruthy();
    const db = await rawOpen();
    await new Promise((res) => { const tx = db.transaction('v', 'readwrite'); tx.objectStore('v').delete(/** @type {string} */ (part)); tx.oncomplete = res; });
    db.close();
    expect((await readUndoRecords()).map((r) => r.id)).not.toContain(rec.id);
  });
});

describe('refute-undo-1 MED: a copy a full disk cuts short leaves nothing behind', () => {
  it('a new copy that fails part way is taken back: no pieces stay in vot-merge-undo, and the error reaches the restore', async () => {
    LIB = HEAVY();
    quotaAt = 40;                                     // past the first store's pieces, before the head
    await expect(beginRestoreUndo(Object.keys(LIB), env, T + 1000, { kind: 'replace', file: 'F' })).rejects.toBeTruthy();
    quotaAt = 0;
    expect(await rawKeys()).toEqual([]);
  });

  it('a retry that fails adding parts takes back the parts it added; the first try stays as it was, readable', async () => {
    const first = HEAVY();
    LIB = { ...first };
    const rec = await beginRestoreUndo(['AnnotationStore'], env, T + 1000, { file: 'F' });
    await endRestoreUndo(rec.id, 'failed');
    const before = (await rawKeys()).slice().sort();
    putsSeen = 0; quotaAt = 110;                      // HistoryStore's part commits, JournalStore's is cut short
    await expect(beginRestoreUndo(['AnnotationStore', 'HistoryStore', 'JournalStore'], env, T + 2000, { file: 'F' })).rejects.toBeTruthy();
    quotaAt = 0;
    expect((await rawKeys()).slice().sort()).toEqual(before);
    expect(topUndo(await readUndoRecords())).toMatchObject({ id: rec.id, status: 'failed', tries: 1, names: ['AnnotationStore'], pre: { AnnotationStore: first.AnnotationStore } });
  });

  it('pieces a killed copy left with no head are swept by a later boot when no restore holds the lock', async () => {
    await rawPut({ 'r9:x#p:pre:HistoryStore': { a: 1 }, 'r9:x#p:media#chunk:g:00000': 'zz' });
    const { dropOldUndo } = await import('./merge-undo.js');
    await dropOldUndo();
    expect(await rawKeys()).toEqual([]);
  });

  it('...but not while a restore holds the lock: those are the pieces it is writing', async () => {
    await rawPut({ 'r9:x#p:pre:HistoryStore': { a: 1 } });
    const nav = /** @type {any} */ (globalThis.navigator);
    const had = Object.getOwnPropertyDescriptor(nav, 'locks');
    Object.defineProperty(nav, 'locks', { configurable: true, value: { request: async (/** @type {any} */ _n, /** @type {any} */ _o, /** @type {any} */ fn) => fn(null) } });   // ifAvailable: another tab has it
    try {
      const { dropOldUndo } = await import('./merge-undo.js');
      await dropOldUndo();
    } finally { if (had) Object.defineProperty(nav, 'locks', had); else delete nav.locks; }
    expect(await rawKeys()).toEqual(['r9:x#p:pre:HistoryStore']);
  });
});

describe('lw-data-25: copies an older build wrote (one whole record) still work', () => {
  it('today\'s build: a whole record under its id (a failed try) reads, its retry continues it without rewriting it, Undo gets the first before-state', async () => {
    const pre = HEAVY();
    await rawPut({ 'r1:abc': { token: 'r1:abc', at: T + 1000, names: Object.keys(pre), pre, mediaBefore: ['m1'], votes: { s: 1 }, kind: 'replace', ls: { 'vot-state': 'S' }, seq: T + 1000, file: 'F', status: 'failed', tries: 1 } });
    expect(topUndo(await readUndoRecords())).toMatchObject({ id: 'r1:abc', status: 'failed', pre, votes: { s: 1 }, ls: { 'vot-state': 'S' } });
    txs = [];
    LIB = { ...pre, AnnotationStore: { half: 1 }, Extra: { e: 1 } };
    const again = await beginRestoreUndo([...Object.keys(pre), 'Extra'], env, T + 2000, { kind: 'replace', file: 'F' });
    expect(checkTxs()).toBeLessThan(4000);
    expect(again.id).toBe('r1:abc');
    expect(again.pre).toEqual({ ...pre, Extra: { e: 1 } });
    await endRestoreUndo(again.id, 'landed');
    expect(checkTxs()).toBeLessThan(4000);
    expect(topUndo(await readUndoRecords())).toMatchObject({ id: 'r1:abc', status: 'landed', tries: 2, pre: { ...pre, Extra: { e: 1 } } });
    await dropRestoreUndo('r1:abc');
    expect(await rawKeys()).toEqual([]);
  });

  it('a pre-lw-data-16 copy (key pre) of a try that failed is settled without moving it in one big transaction; a retry continues it', async () => {
    const pre = HEAVY();
    await rawPut({ pre: { token: 'old', at: Date.now(), names: Object.keys(pre), pre, mediaBefore: [], votes: null, kind: 'replace' } });
    localStorage.setItem('vot-merge-result', JSON.stringify({ kind: 'replace', token: 'old', at: Date.now(), failed: true }));
    txs = [];
    await settleDeadTries();
    checkTxs();
    localStorage.removeItem('vot-merge-result');   // 'Keep as it is'
    expect(topUndo(await readUndoRecords())).toMatchObject({ id: 'old', status: 'failed', pre });
    await settleDeadTries();                         // a later boot changes nothing
    LIB = { ...pre, HistoryStore: { half: 1 } };
    const retry = await beginRestoreUndo(Object.keys(pre), env, Date.now(), { kind: 'replace', file: '2026-12-01T00:00:00.000Z' });
    expect(checkTxs()).toBeLessThan(4000);
    expect(retry.id).toBe('old');
    expect(retry.pre).toEqual(pre);
    expect((await readUndoRecords()).length).toBe(1);
    await dropRestoreUndo('old');
    expect(await rawKeys()).toEqual([]);
  });

  it('a pre-lw-data-16 copy that landed reads as landed under its token and is dropped by Done', async () => {
    await rawPut({ pre: { token: 'land', at: Date.now(), names: ['a'], pre: { a: 1 }, mediaBefore: [], votes: null } });
    expect(topUndo(await readUndoRecords())).toMatchObject({ id: 'land', status: 'landed', pre: { a: 1 } });
    await confirmRestoreUndo('land');
    expect(await rawKeys()).toEqual([]);
  });
});
