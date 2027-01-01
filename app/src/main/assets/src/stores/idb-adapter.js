/* The one way into the "votreader" IndexedDB database: an object store for each vot-* store. CachedStore stands on it.
   In bundle-b, through _entry-b.js. vot-journal-media and vot-thumbs are databases of their own.

   Everything rejects on failure and never swallows an error: what to do about it is CachedStore's to decide. An aborted
   put is tried once more, a full disk is not.

   The browser threw the database away: Chromium finds it corrupt at an open and makes a new empty one, saying so only
   on that upgradeneeded event (dataLoss, dataLossMessage). Every new or reset database goes into the data-health log
   with that reason, and openInfo() tells utils/data-safety.js.

   The browser ended the connection (the close event): an iPhone does so to an app in the background, and the database
   is whole. It is opened again through a new way in (stores/storage-door.js), and only the SAME database is taken back:
   a new or empty one would make a store's merge read every record missing there as a delete. An open that asks for an
   upgrade meets a new database (aborted, so none is made); another 'born' mark means that another tab made one. Then
   the onBrowserClose listeners are told (data-safety saves the library from memory), and saves fail until the app
   starts again. A read or write caught by the end runs once more on the new connection.

   onupgradeneeded only ever adds stores, and a sibling tab's upgrade closes this connection so that it is not blocked. */

import { DiagnosticLog } from '../utils/diagnostic-log.js';
import { writeValue, deleteValue, getValue, foldRows, writeQueue, runTx } from './idb-chunks.js';
import { isEnded, newDoor, onLive } from './storage-door.js';

/** @typedef {string} StoreName */

export const IDBAdapter = (function () {
  const DB_NAME = 'votreader';
  // Raised by every new store, which must also stand in STORE_NAMES: without it a CachedStore stays 'degraded' and
  // queues every write unseen. Additive: what is there is not touched.
  //   12: offline-songs, the one store of bytes that can be fetched again: not in the backup, nor in the size of "Your
  //   Data".
  //   13: no new store: a big value is stored in pieces (idb-chunks.js), which an older build must not read as the
  //   value.
  const DB_VERSION = 14;

  /**
   * The vot-* stores, and `meta` for the app's own marks. vot-state also keeps a few fields in localStorage, for
   * index.html's boot script (cached-store.js).
   */
  const STORE_NAMES = Object.freeze([
    'vot-welcomed',
    'vot-about-seen',
    'vot-garden-warning-acked',
    'vot-recent-nav',
    'vot-prophecy-cards',
    'vot-journal',
    'vot-journal-notebooks',
    'vot-journal-index',   // written by builds before 2026-12-31, read by nothing
    'vot-journal-stats',
    'vot-bookmarks',
    'vot-notebooks',
    'vot-history',
    'vot-state',
    'vot-annotations',
    'vot-notes',
    'vot-links',
    'vot-home-order',
    'vot-note-default',
    'vot-library-order',
    'vot-reading-streak',
    'vot-reading-stats',
    'vot-garden-pos',
    'vot-ann-hint-dismissed',
    'vot-audio-library',
    'vot-audio-positions',
    'vot-tour-done',
    'vot-reading-plans',
    'offline-songs',
    'meta',
  ]);
  const STORE_SET = new Set(STORE_NAMES);

  /** @type {Promise<IDBDatabase> | null} */
  let _dbPromise = null;
  /**
   * The open connection, the way it came in, the 'born' mark of its database (none in an old one), and whether the
   * browser has ended one. @type {IDBDatabase | null}
   */
  let _db = null;
  /** @type {IDBFactory} */
  let _from;
  /** null until it was read once. @type {number | null | undefined} */
  let _born = null;
  let _ended = false;

  /* Clear All's fence, at the door of every write: some writers call the adapter directly, and any of them would make
     the deleted database again. While it is up, put and delete resolve without opening anything. Raised only through
     CachedStore's setStoreWriteFence. */
  let _writeFence = false;

  /** @param {boolean} on */
  function setWriteFence(on) { _writeFence = !!on; }

  /* Another tab's Clear All, Import or Restore holds this page's writes (utils/other-tabs.js). Refused (WriteFenced),
     not resolved: nothing is being wiped, so a direct writer must hear that it did not land. A check that throws holds
     nothing. */
  /** @type {(() => boolean) | null} */
  let _holdCheck = null;

  /** @param {(() => boolean) | null} fn */
  function setHoldCheck(fn) { _holdCheck = typeof fn === 'function' ? fn : null; }

  /** @returns {boolean} */
  function _held() {
    if (!_holdCheck) return false;
    try { return !!_holdCheck(); } catch (_e) { return false; }
  }

  /** Either fence is up. Asked again right before each transaction: one can rise while a write waits for open(). */
  function _blocked() { return _writeFence || _held(); }

  /**
   * What this page's open met when the database was new or reset; else null.
   * @type {{ oldVersion: number, newVersion: number | null, dataLoss: string | null, dataLossMessage: string, at: number } | null}
   */
  let _openInfo = null;
  /** @type {Set<() => void>} */
  const _closeListeners = new Set();
  /** Told when another connection deletes or upgrades the database (versionchange). @type {Set<(ev: any) => void>} */
  const _versionListeners = new Set();

  /**
   * The data-health line of an upgradeneeded event; '' for an ordinary step.
   * @param {any} ev
   * @returns {string}
   */
  function describeUpgrade(ev) {
    const e = ev || {};
    const lost = !!e.dataLoss && e.dataLoss !== 'none';
    if (e.oldVersion !== 0 && !lost) return '';
    return (e.oldVersion === 0 ? 'database created fresh' : 'database reset by the browser') +
      ' (v' + e.oldVersion + ' -> v' + e.newVersion + '); dataLoss ' + (e.dataLoss || 'unreported') +
      (e.dataLossMessage ? ': ' + e.dataLossMessage : '');
  }

  /** The engine, for the data-health line: a Chromium version or the bare user agent's first word. */
  function _engine() {
    try {
      const ua = String(navigator.userAgent || '');
      const m = /Chrome\/[\d.]+/.exec(ua);
      return m ? m[0] : ua.split(' ')[0] || 'unknown engine';
    } catch (_e) { return 'unknown engine'; }
  }

  /** @returns {typeof _openInfo} */
  function openInfo() { return _openInfo; }

  /**
   * The browser ended the connection and the database did not open again. Returns the unsubscribe.
   * @param {() => void} fn
   */
  function onBrowserClose(fn) {
    _closeListeners.add(fn);
    return function () { _closeListeners.delete(fn); };
  }

  /**
   * Another connection deletes or upgrades the database: this page's copy is no longer the library. The event's
   * `newVersion` is null for a delete. Returns the unsubscribe.
   * @param {(ev: { newVersion?: number | null }) => void} fn
   */
  function onVersionChange(fn) {
    _versionListeners.add(fn);
    return function () { _versionListeners.delete(fn); };
  }

  /**
   * An IDBRequest as a Promise.
   * @template T
   * @param {IDBRequest<T>} req
   * @returns {Promise<T>}
   */
  function wrapRequest(req) {
    return new Promise(function (resolve, reject) {
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('IDB request failed')); };
    });
  }

  /**
   * Open the connection, or reuse it. Rejects when it cannot be had.
   * @returns {Promise<IDBDatabase>}
   */
  function open() {
    if (_dbPromise) return _dbPromise;
    const again = _ended && _born !== null;                      // ended before its mark was read: nothing is known of it yet, a first open again
    const p = new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined' || !indexedDB) {
        reject(new Error('IndexedDB is not available'));
        return;
      }
      let req;
      try {
        req = (_from = indexedDB).open(DB_NAME, DB_VERSION);
      } catch (e) {
        reject(e);
        return;
      }
      req.onupgradeneeded = function (e) {
        const db = /** @type {IDBOpenDBRequest} */ (e.target).result;
        const ev = /** @type {any} */ (e);
        if (!again) _openInfo = { oldVersion: ev.oldVersion, newVersion: ev.newVersion, dataLoss: ev.dataLoss || null, dataLossMessage: ev.dataLossMessage || '', at: Date.now() };
        const said = describeUpgrade(ev);
        const lost = !!ev.dataLoss && ev.dataLoss !== 'none';   // a first start's new database is no problem
        if (said) { try { DiagnosticLog[lost ? 'warn' : 'note']('data-health', said + ' [' + _engine() + ']'); } catch (_e) { /* logging never breaks an open */ } }
        const tx = /** @type {IDBTransaction} */ (req.transaction);
        if (again) { tx.abort(); return; }                       // not the database this page had (header)
        for (const name of STORE_NAMES) {
          if (!db.objectStoreNames.contains(name)) {
            db.createObjectStore(name);
          }
        }
        // 'new' stays until the health pass has judged this database (utils/data-safety.js), however many starts that takes.
        if (ev.oldVersion === 0) for (const [k, v] of [['born', Date.now()], ['new', 1]]) tx.objectStore('meta').put(v, k);
      };
      req.onsuccess = function (e) {
        const db = /** @type {IDBOpenDBRequest} */ (e.target).result;
        db.onversionchange = function (ev) {
          try { db.close(); } catch (_e) { /* best-effort close */ }
          if (_dbPromise === p) _dbPromise = _db = null;
          for (const fn of Array.from(_versionListeners)) { try { fn(ev || {}); } catch (_e) { /* one listener never stops the next */ } }
        };
        db.onclose = function () { _onEnded(db); };
        const born = new Promise(function (res) { res(getValue(db.transaction('meta').objectStore('meta'), 'born')); });
        if (!again) { _db = db; resolve(db); born.then(function (b) { _born = b; }, function () { /* no mark: not taken back later */ }); return; }
        born.then(function (b) {
          if (b !== _born || _dbPromise !== p) throw new Error('another database, or closed meanwhile');
          _db = db; resolve(db);
        }).catch(function (err) { db.close(); reject(err); });
      };
      req.onerror = function (e) {
        const err = /** @type {IDBOpenDBRequest} */ (e.target).error;
        reject(err || new Error('IDB open failed'));
      };
      req.onblocked = function () {
        reject(new Error('IDB open blocked'));   // another connection holds an older version
      };
    });
    // So that the next open() tries again; not when a newer one is already under way. Refused because the storage ended
    // meanwhile: this way in is dead too. (InvalidStateError at the first open is a browser that keeps no database for
    // this page.)
    p.catch(function (err) { if (_dbPromise === p) _dbPromise = null; if (isEnded(err) && (again || err.name !== 'InvalidStateError')) newDoor(null, _from); });
    _dbPromise = p;
    return p;
  }

  /**
   * The browser ended this connection: open the database again, or tell the listeners.
   * @param {IDBDatabase} db
   */
  function _onEnded(db) {
    if (_db !== db) return;                                      // an older connection, or already seen
    _db = _dbPromise = null;
    _ended = true;
    newDoor(db, _from);
    const say = function (level, what) { try { DiagnosticLog[level]('data-health', 'the browser closed the database; ' + what); } catch (_e) { /* logging never breaks a close */ } };
    onLive(open, _onEnded, function () {}).then(function () { say('note', 'it opened again, whole'); }, function (err) {
      say('warn', 'saves fail until it opens (' + err + ')');
      for (const fn of Array.from(_closeListeners)) { try { fn(); } catch (_e) { /* one listener never stops the next */ } }
    });
  }

  /**
   * Run on the open database. What comes in through a frame is of the frame's own kinds (`instanceof Blob` says no), so
   * the page gets its own copy.
   * @template T
   * @param {(db: IDBDatabase) => T | Promise<T>} run
   * @returns {Promise<T>}
   */
  function _live(run) {
    return onLive(open, _onEnded, run).then(function (v) { return v && !(_from instanceof IDBFactory) ? structuredClone(v) : v; });
  }

  /**
   * A store for reading; an unknown name rejects.
   * @template T
   * @param {StoreName} storeName
   * @param {(store: IDBObjectStore, tx: IDBTransaction) => T | Promise<T>} run
   * @returns {Promise<T>}
   */
  function _read(storeName, run) {
    if (!STORE_SET.has(storeName)) {
      return Promise.reject(new Error('Unknown IDB store: ' + storeName));
    }
    return _live(function (db) {
      const tx = db.transaction([storeName], 'readonly');
      return run(tx.objectStore(storeName), tx);
    });
  }

  /**
   * One value; undefined when there is none.
   * @param {StoreName} storeName
   * @param {IDBValidKey} key
   * @returns {Promise<any>}
   */
  function get(storeName, key) {
    return _read(storeName, function (store) {
      return getValue(store, key);                  // put back together when stored in pieces
    });
  }

  /** One write at a time on this database (idb-chunks.js header, 4). */
  const _queue = writeQueue();

  /**
   * It was waiting when Clear All's fence went up, and did not land. CachedStore saves it again if the fence comes
   * down.
   */
  function _fencedError() {
    const e = new Error('write held back by the Clear All fence');
    e.name = 'WriteFenced';
    return e;
  }

  /**
   * Write one value; `undefined` deletes it. Aborted: once more. Full disk: rejects. Goes through `_self`, so that a
   * test's spy is met.
   * @param {StoreName} storeName
   * @param {IDBValidKey} key
   * @param {any} value
   * @returns {Promise<void>}
   */
  function put(storeName, key, value) {
    if (_writeFence) return Promise.resolve();   // v04-02: nothing reopens a wiped database
    if (_held()) return Promise.reject(_fencedError());   // W8: another tab's change holds this page
    if (value === undefined) return _self.delete(storeName, key);
    return _queue(function () {
      if (_blocked()) return Promise.reject(_fencedError());   // a fence went up while this waited
      return _self._putOnce(storeName, key, value).catch(function (err) {
        if (err && err.name === 'AbortError') {
          return _self._putOnce(storeName, key, value);
        }
        throw err;
      });
    });
  }

  /**
   * One try. A big value goes in pieces (idb-chunks.js).
   * @param {StoreName} storeName
   * @param {IDBValidKey} key
   * @param {any} value
   * @returns {Promise<void>}
   */
  function _putOnce(storeName, key, value) {
    if (!STORE_SET.has(storeName)) {
      return Promise.reject(new Error('Unknown IDB store: ' + storeName));
    }
    return _live(function (db) {
      if (_blocked()) throw _fencedError();   // W8: a fence rose while the open was pending
      return writeValue(db, storeName, key, value);
    });
  }

  /**
   * Delete one key with its pieces; no error when there is none.
   * @param {StoreName} storeName
   * @param {IDBValidKey} key
   * @returns {Promise<void>}
   */
  function del(storeName, key) {
    if (_writeFence) return Promise.resolve();   // v04-02: nothing reopens a wiped database
    if (_held()) return Promise.reject(_fencedError());   // W8
    if (!STORE_SET.has(storeName)) {
      return Promise.reject(new Error('Unknown IDB store: ' + storeName));
    }
    return _queue(function () {
      if (_blocked()) return Promise.reject(_fencedError());
      return _live(function (db) {
        if (_blocked()) throw _fencedError();
        return deleteValue(db, storeName, key);
      });
    });
  }

  /**
   * Resolves once everything saved before stands on the disk itself: an ordinary save is called done while the phone
   * still has it in memory. A photo in its own database must not get ahead of the entry that names it.
   * @returns {Promise<void>}
   */
  function settle() {
    return _queue(function () {
      if (_blocked()) return Promise.reject(_fencedError());
      return _live(function (db) {
        return runTx(db, ['meta'], function (tx) { tx.objectStore('meta').put(1, 'settled'); }, { durability: 'strict' });
      });
    });
  }

  /**
   * Everything in a store, by key. By cursor: getAll() gives no keys.
   * @param {StoreName} storeName
   * @returns {Promise<Record<string, any>>}
   */
  function getAll(storeName) {
    return _read(storeName, function (store, tx) {
      return new Promise(function (resolve, reject) {
        /** @type {Array<[IDBValidKey, any]>} */
        const rows = [];
        const req = store.openCursor();
        req.onsuccess = function (e) {
          const cursor = /** @type {IDBRequest<IDBCursorWithValue | null>} */ (e.target).result;
          if (cursor) {
            rows.push([cursor.key, cursor.value]);
            cursor.continue();
          } else {
            // Pieces join their value and never show as keys; a value whose pieces
            // do not add up rejects (DataError), never reads as missing.
            try { resolve(foldRows(rows)); } catch (err) { reject(err); }
          }
        };
        req.onerror = function () { reject(req.error || new Error('cursor failed')); };
        tx.onabort = function () {
          reject(tx.error || req.error || _makeAbortError());
        };
      });
    });
  }

  /**
   * A newer VOTReader upgraded the database: this build can never open it.
   * @param {unknown} err
   * @returns {boolean}
   */
  function isVersionError(err) {
    return !!err && /** @type {any} */ (err).name === 'VersionError';
  }

  /** Build a synthetic AbortError for hosts whose tx.onabort fires
   *  without a populated tx.error. */
  function _makeAbortError() {
    if (typeof DOMException === 'function') {
      try { return new DOMException('Transaction aborted', 'AbortError'); }
      catch (_e) { /* fall through */ }
    }
    const e = new Error('Transaction aborted');
    /** @type {any} */ (e).name = 'AbortError';
    return e;
  }

  /** For tests only. */
  function _resetForTests() {
    _dbPromise = _db = null;
    _ended = false; _born = null;
    _openInfo = null;
  }

  const _self = {
    DB_NAME: DB_NAME,
    DB_VERSION: DB_VERSION,
    STORE_NAMES: STORE_NAMES,
    open: open,
    get: get,
    put: put,
    delete: del,
    getAll: getAll,
    settle: settle,
    setWriteFence: setWriteFence,
    setHoldCheck: setHoldCheck,
    isVersionError: isVersionError,
    openInfo: openInfo,
    onBrowserClose: onBrowserClose,
    onVersionChange: onVersionChange,
    describeUpgrade: describeUpgrade,
    _putOnce: _putOnce,
    _wrapRequest: wrapRequest,
    _resetForTests: _resetForTests,
  };
  return _self;
})();
