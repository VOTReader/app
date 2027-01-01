/* Small values, small transactions, every write committed: how the 'votreader' database (idb-adapter.js) and
   'vot-thumbs' (thumb-store.js) are written. Imports only DiagnosticLog.

   Chromium threw a phone's whole IndexedDB away ("database was corrupt: Unknown corruption") after the app was killed
   in the middle of a write. Two things can do that: values over 65,536 bytes, which it keeps as blob files, and
   transactions over 1 MiB, which it writes in several steps with their locks on disk: two such killed before they
   commit, and the next open destroys the database. So:
   1. a value too big to be inline is stored as JSON text in pieces of at most CHUNK_CHARS (32,000 bytes at most);
   2. no transaction carries more than PIECES_PER_TX pieces. A bigger value is written in several, under a NEW
   generation; a small last one points the key at it, so a reader sees one whole value, old or new. The older
   generations go after that, in transactions of their own (sweep);
   3. every write is committed explicitly: a page frozen in the background cannot leave one hanging;
   4. one write at a time per database.

   Under key K: the value itself, or { __votChunks: 1, gen, n, len } with its pieces at K#chunk:<gen>:00000 ... Pieces
   of another generation are left over from a write cut short: never read, deleted by K's next write.

   Split is what JSON carries exactly (jsonExact) and is longer than INLINE_MAX_CHARS. Anything with a Blob, File, Date,
   Map, undefined, NaN or array hole in it is stored as it is.

   Pieces that do not add up are never returned as a value: a DataError, so the store goes 'degraded' and writes
   nothing, until data-safety.js (bringBack) puts its last copy back. A last transaction that finds its own generation
   incomplete (another tab swept it) aborts, and the caller tries again. */

import { DiagnosticLog } from '../utils/diagnostic-log.js';

/** The most JSON text a value may have and still be stored as it is. */
export const INLINE_MAX_CHARS = 16000;
/** The longest piece of JSON text in one record. */
export const CHUNK_CHARS = 16000;
/** The most pieces one transaction writes (~512 KB at two bytes a character). */
export const PIECES_PER_TX = 16;

const SEP = '#chunk:';
const MARK = '__votChunks';

/** @param {number} i */
const pad = (i) => String(i).padStart(5, '0');

let _genSeq = 0;
/** No ':' in it, and a random tail: two tabs writing one key in the same millisecond must not share one. */
function newGen() {
  _genSeq = (_genSeq + 1) % 1679616;
  return Date.now().toString(36) + _genSeq.toString(36).padStart(4, '0') + Math.random().toString(36).slice(2, 8);
}

/** True for a record that holds a piece of some other key's value. @param {IDBValidKey} key */
export function isChunkKey(key) {
  return typeof key === 'string' && key.indexOf(SEP) > 0;
}

/** The key whose value a piece belongs to. @param {string} key */
export function chunkOwner(key) {
  return key.slice(0, key.indexOf(SEP));
}

/** The generation a piece belongs to. @param {string} key */
function chunkGen(key) {
  const rest = key.slice(key.indexOf(SEP) + SEP.length);
  return rest.slice(0, rest.indexOf(':'));
}

/** @param {string} key @param {string} gen @param {number} i */
export function chunkKey(key, gen, i) {
  return key + SEP + gen + ':' + pad(i);
}

/** Every piece of `key`, any generation. @param {string} key */
function allPieces(key) {
  return IDBKeyRange.bound(key + SEP, key + SEP + '￿');
}

/** One generation's pieces. @param {string} key @param {string} gen */
function genPieces(key, gen) {
  return IDBKeyRange.bound(key + SEP + gen + ':', key + SEP + gen + ':￿');
}

/** @param {any} v */
export function isManifest(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v) && v[MARK] === 1 &&
    typeof v.gen === 'string' && typeof v.n === 'number' && typeof v.len === 'number';
}

/**
 * Does JSON carry it exactly? Plain objects, arrays, strings, finite numbers, booleans, null. A property that is
 * `undefined` counts as absent; in an array it would come back as null, so that refuses.
 * @param {any} v
 * @returns {boolean}
 */
export function jsonExact(v) {
  /** @type {any[]} */ const stack = [v];
  while (stack.length) {
    const x = stack.pop();
    if (x === null) continue;
    const t = typeof x;
    if (t === 'string' || t === 'boolean') continue;
    if (t === 'number') { if (!isFinite(x)) return false; continue; }
    if (t !== 'object') return false;                        // undefined, function, symbol, bigint
    if (Array.isArray(x)) {
      for (let i = 0; i < x.length; i++) {
        if (!(i in x)) return false;                         // a hole would come back as null
        stack.push(x[i]);
      }
      continue;
    }
    const proto = Object.getPrototypeOf(x);
    if (proto !== Object.prototype && proto !== null) return false;   // Blob, Date, Map, ArrayBuffer, a class
    for (const k of Object.keys(x)) if (x[k] !== undefined) stack.push(x[k]);
  }
  return true;
}

/**
 * `text`: the JSON to put in pieces, or null to store the value as it is. `inexact`: over the line, but JSON would not
 * carry it.
 * @param {any} value
 * @returns {{ text: string | null, inexact: boolean }}
 */
function plan(value) {
  let json;
  try { json = JSON.stringify(value); } catch (_e) { return { text: null, inexact: true }; }
  if (typeof json !== 'string' || json.length <= INLINE_MAX_CHARS) return { text: null, inexact: false };
  return jsonExact(value) ? { text: json, inexact: false } : { text: null, inexact: true };
}

/** Keys already reported as too big but not plain JSON (once a page each). */
const _toldInexact = new Set();

/** A synthetic AbortError for a transaction that aborted without saying why. */
function abortError() {
  if (typeof DOMException === 'function') {
    try { return new DOMException('Transaction aborted', 'AbortError'); } catch (_e) { /* fall through */ }
  }
  const e = new Error('Transaction aborted');
  e.name = 'AbortError';
  return e;
}

/**
 * When the browser closes the database under a transaction, Chrome may tell it nothing, and whoever waits would wait
 * for good: it gets its abort from the database's close event. The write may have landed all the same, so what runs it
 * again must bear it twice (puts and deletes by key do).
 * @param {IDBTransaction} tx
 */
function abortOnClose(tx) {
  const db = tx.db, closed = () => { tx.dispatchEvent(new Event('abort')); };
  db.addEventListener('close', closed);
  for (const end of ['complete', 'abort']) tx.addEventListener(end, () => db.removeEventListener('close', closed));
}

/**
 * Call it once the last request is queued: nothing can be added after it. Where there is no commit(), IndexedDB commits
 * by itself.
 * @param {IDBTransaction} tx
 */
export function commitNow(tx) {
  if (typeof (/** @type {any} */ (tx)).commit !== 'function') return;
  abortOnClose(tx);
  try { /** @type {any} */ (tx).commit(); } catch (_e) { /* already finishing */ }
}

/**
 * Run one write transaction. `body` queues its requests at once, and returns true when it will commit later itself.
 * Complete resolves, error or abort rejects.
 * @param {IDBDatabase} db @param {string[]} stores
 * @param {(tx: IDBTransaction) => boolean | void} body
 * @param {IDBTransactionOptions} [how]
 * @returns {Promise<void>}
 */
export function runTx(db, stores, body, how) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const settle = (/** @type {() => void} */ f) => { if (!settled) { settled = true; f(); } };
    let tx;
    try { tx = db.transaction(stores, 'readwrite', how); } catch (e) { reject(e); return; }
    const t = tx;
    t.oncomplete = () => settle(() => resolve(undefined));
    t.onerror = (e) => settle(() => reject(t.error || /** @type {any} */ (e && e.target)?.error || abortError()));   // Safari with its quota full: only the refused request names the cause
    t.onabort = () => settle(() => reject(t.error || abortError()));
    try {
      if (!body(t)) commitNow(t);
    } catch (e) {
      try { t.abort(); } catch (_e) { /* already done */ }
      settle(() => reject(e));
    }
  });
}

/** Keys (database/store/key) where this page looked for pieces, found none, and has written none since. */
const _bare = new Set();

/**
 * The value stands: the pieces of those before it go. Never in the transaction that writes it: when the page goes away
 * in the middle, Safari can carry out the deletes and drop the puts, and neither value is left. In batches (2 above).
 * When the key points at another tab's value nothing goes. A sweep that fails is no failed save.
 * @param {IDBDatabase} db @param {string} storeName @param {string} k @param {string | null} gen  null: the value lies whole at its key
 * @returns {Promise<void>}
 */
async function sweep(db, storeName, k, gen) {
  const id = db.name + '/' + storeName + '/' + k;
  if (gen !== null) _bare.delete(id);
  else if (_bare.has(id)) return;
  try {
    const old = await new Promise((/** @type {(keys: string[]) => void} */ resolve, reject) => {
      const tx = db.transaction([storeName], 'readonly'), rq = tx.objectStore(storeName).getAllKeys(allPieces(k));
      rq.onsuccess = () => resolve(/** @type {string[]} */ (rq.result).filter((key) => chunkGen(key) !== gen));
      tx.onabort = () => reject(tx.error || abortError());
      abortOnClose(tx);
    });
    if (gen === null && !old.length) _bare.add(id);
    for (let i = 0; i < old.length; i += PIECES_PER_TX) {
      await runTx(db, [storeName], (tx) => {
        const os = tx.objectStore(storeName), rq = os.get(k);
        rq.onsuccess = () => {
          const v = rq.result;
          if ((isManifest(v) ? v.gen : null) === gen) {
            // One request for a generation's run of pieces: one for each made a save of 400 KB take twice as long (WebKit).
            const part = old.slice(i, i + PIECES_PER_TX);
            for (const g of new Set(part.map(chunkGen))) {
              const its = part.filter((key) => chunkGen(key) === g);
              os.delete(IDBKeyRange.bound(its[0], its[its.length - 1]));
            }
          }
          commitNow(tx);
        };
        return true;
      });
    }
  } catch (_e) { /* the value stands; what is left over is never read */ }
}

/**
 * Store `value` under `key`. Resolves once committed.
 * @param {IDBDatabase} db @param {string} storeName @param {IDBValidKey} key @param {any} value
 * @returns {Promise<void>}
 */
export async function writeValue(db, storeName, key, value) {
  const p = typeof key === 'string' ? plan(value) : { text: null, inexact: false };
  const text = p.text;
  if (p.inexact && !_toldInexact.has(storeName + '/' + String(key))) {
    _toldInexact.add(storeName + '/' + String(key));
    try { DiagnosticLog.warn('store', storeName + '/' + String(key) + ' is too big and not plain JSON: stored whole'); } catch (_e) { /* logging never breaks a write */ }
  }
  if (text === null) {
    await runTx(db, [storeName], (tx) => { tx.objectStore(storeName).put(value, key); });
    if (typeof key === 'string') await sweep(db, storeName, key, null);
    return;
  }
  const k = /** @type {string} */ (key);
  const gen = newGen();
  const n = Math.ceil(text.length / CHUNK_CHARS);
  const piece = (/** @type {number} */ i) => text.slice(i * CHUNK_CHARS, (i + 1) * CHUNK_CHARS);
  let i = 0;
  try {
    while (n - i > PIECES_PER_TX) {
      const from = i;
      i += PIECES_PER_TX;
      await runTx(db, [storeName], (tx) => {
        const os = tx.objectStore(storeName);
        for (let j = from; j < from + PIECES_PER_TX; j++) os.put(piece(j), chunkKey(k, gen, j));
      });
    }
    const last = i;
    /** This generation's last pieces, the key pointed at it. @param {IDBObjectStore} os */
    const finish = (os) => {
      for (let j = last; j < n; j++) os.put(piece(j), chunkKey(k, gen, j));
      os.put({ [MARK]: 1, gen, n, len: text.length }, k);
    };
    await runTx(db, [storeName], (tx) => {
      const os = tx.objectStore(storeName);
      if (last === 0) { finish(os); return false; }   // every piece is in this transaction
      // Point the key at this generation only if its pieces are all still there. The count comes first and every write
      // follows it in one go: none waits on a callback that a stalled page may never run.
      const count = os.count(genPieces(k, gen));
      count.onsuccess = () => {
        if (count.result !== last) { try { tx.abort(); } catch (_e) { /* settling */ } return; }
        finish(os);
        commitNow(tx);
      };
      return true;
    });
  } catch (err) {
    if (i > 0) await runTx(db, [storeName], (tx) => { tx.objectStore(storeName).delete(genPieces(k, gen)); }).catch(() => {});
    throw err;
  }
  await sweep(db, storeName, k, gen);
}

/**
 * Delete `key` and its pieces. Resolves once committed.
 * @param {IDBDatabase} db @param {string} storeName @param {IDBValidKey} key
 * @returns {Promise<void>}
 */
export function deleteValue(db, storeName, key) {
  return runTx(db, [storeName], (tx) => {
    const os = tx.objectStore(storeName);
    if (typeof key === 'string') os.delete(allPieces(key));
    os.delete(key);
  });
}

/** @param {string} msg */
function chunkError(msg) {
  const e = new Error(msg);
  e.name = 'DataError';
  return e;
}

/**
 * The value of a manifest and its pieces. Throws a DataError when they do not agree.
 * @param {string} key @param {any} manifest @param {any[]} parts
 */
export function assemble(key, manifest, parts) {
  if (parts.length !== manifest.n || !parts.every((p) => typeof p === 'string')) {
    throw chunkError('chunked value ' + key + ': ' + parts.length + ' of ' + manifest.n + ' pieces');
  }
  const text = parts.join('');
  if (text.length !== manifest.len) throw chunkError('chunked value ' + key + ': ' + text.length + ' of ' + manifest.len + ' characters');
  return JSON.parse(text);
}

/**
 * Read `key`, put back together; undefined when absent. An error's `left` says how many pieces lie under the key, of
 * any generation: with none, nothing of the value is there.
 * @param {IDBObjectStore} os @param {IDBValidKey} key
 * @returns {Promise<any>}
 */
export function getValue(os, key) {
  return new Promise((resolve, reject) => {
    // The browser may end the storage between the two requests: the first answers, the second throws, and only this says so.
    os.transaction.addEventListener('abort', () => reject(os.transaction.error || abortError()));
    abortOnClose(os.transaction);
    const rq = os.get(key);
    rq.onerror = () => reject(rq.error || new Error('IDB get failed'));
    rq.onsuccess = () => {
      const v = rq.result;
      if (typeof key !== 'string' || !isManifest(v)) { resolve(v); return; }
      const all = os.getAll(genPieces(key, v.gen));
      all.onerror = () => reject(all.error || new Error('IDB getAll failed'));
      all.onsuccess = () => {
        try { resolve(assemble(key, v, all.result || [])); } catch (e) {
          const count = os.count(allPieces(key));
          count.onsuccess = () => reject(Object.assign(/** @type {Error} */ (e), { left: count.result }));
          count.onerror = () => reject(Object.assign(/** @type {Error} */ (e), { left: 1 }));
        }
      };
    };
  });
}

/**
 * The rows of a walk over a whole store as key → value, each put back together, leftovers dropped. A broken one throws,
 * unless `onBad` takes it.
 * @param {Array<[IDBValidKey, any]>} rows in key order, as a cursor walks them
 * @param {(key: string, err: Error) => void} [onBad]
 * @returns {Record<string, any>}
 */
export function foldRows(rows, onBad) {
  /** @type {Record<string, any>} */ const out = {};
  /** @type {Map<string, any[]>} */ const parts = new Map();
  for (const [key, value] of rows) {
    if (isChunkKey(key)) {
      const id = chunkOwner(/** @type {string} */ (key)) + '\u0000' + chunkGen(/** @type {string} */ (key));
      if (!parts.has(id)) parts.set(id, []);
      /** @type {any[]} */ (parts.get(id)).push(value);
    } else out[String(key)] = value;
  }
  for (const key of Object.keys(out)) {
    const m = out[key];
    if (!isManifest(m)) continue;
    try { out[key] = assemble(key, m, parts.get(key + '\u0000' + m.gen) || []); } catch (e) {
      if (!onBad) throw e;
      delete out[key];
      onBad(key, /** @type {Error} */ (e));
    }
  }
  return out;
}

/**
 * One write at a time per database: `task` runs after those before it, whether they failed or not. Returns the task's
 * own promise.
 * @returns {<T>(task: () => Promise<T>) => Promise<T>}
 */
export function writeQueue() {
  /** @type {Promise<any>} */ let tail = Promise.resolve();
  return function (task) {
    const run = tail.then(task, task);
    tail = run.then(() => undefined, () => undefined);
    return run;
  };
}
