/* The journal's photos and voice notes, in IndexedDB (not a CachedStore). In bundle-b, through _entry-b.js.

   A record: { id, type: 'image'|'audio', blob, mime, size, width?, height?, duration?, created, unlinked?, draftFor? }

   `unlinked`: true from the moment the bytes are stored until the entry that owns them has saved (markLinked). An
   unreferenced record without it was deleted with its entry and may go; one with it was never linked (the app was
   killed in between): a recording is offered back and never pruned. Always asked together with the set of referenced
   ids, for the mark alone can be stale. Records from before the mark have none.
   `draftFor`: the entry a voice memo was recorded in, while it is written down under one id as it goes
   (utils/memo-draft.js) and until markLinked. Only the editor's offer reads it.

   Blob addresses are cached by id; never revoke one. A block that shows or plays one holds it: acquireUrl(id) /
   releaseUrl(id). The cap and the memory trim spare a held one; a delete, Clear All or an import does not, and tells
   the holders through subscribeUrls(fn).

   TWO PLACES. On a phone that is nearly full Chrome throws a site's whole storage away, except a storage bucket it
   granted to be kept (utils/snapshot-sink.js). Where it did, new media go to a database of the same name in that
   bucket, and older ones are moved over one by one (utils/media-move.js). Elsewhere there is only the site's own
   database.
   - stores/kept-step.js switches both; its mark in localStorage says that something may stand in the kept place.
   Without it that place is not asked.
   - Everything asked for is looked for in both. A place that cannot be read is an error, never "there is none":
   "missing" only when both have said so, and no list is given in part (Undo deletes by it). What one place has is
   shown, whatever the other does.
   - The same id in both (a move cut short) is one item: of a recording the longer is played, and it is unlinked if
   either says so.
   - A delete takes both, the old place first, and leaves its id in the kept one's `gone` (a Replace leaves '*'), so
   that a move under way does not bring it back.
   - An import is staged and committed in one place, in one transaction.
   Nothing here raises DB_VERSION. */

import { commitNow, writeQueue } from './idb-chunks.js';
import { newDoor, onLive } from './storage-door.js';
import { keptBucket, buckets } from '../utils/snapshot-sink.js';
import { NEW_ONES_KEPT, KEPT_SINCE_KEY, KEPT_AFTER_MS } from './kept-step.js';

/**
 * @typedef {{
 *   id: string,
 *   type: 'image' | 'audio',
 *   blob: Blob,
 *   mime?: string,
 *   size?: number,
 *   width?: number,
 *   height?: number,
 *   duration?: number,
 *   created?: number,
 *   unlinked?: boolean,
 *   sourceName?: string,
 *   draftFor?: string
 * }} MediaRecord
 */

/**
 * What list() returns: a record without its blob.
 * @typedef {Omit<MediaRecord, 'blob'>} MediaMetadata
 */

/* How many bytes are read to size a picture: past any EXIF block before the JPEG's frame header. */
var HEADER_PROBE_BYTES = 64 * 1024;

/**
 * The size a picture's own header says, or null (HEIC, AVIF, a damaged file): compressImage then decodes it whole.
 * Known without decoding.
 * @param {Uint8Array} b  the first bytes of the file
 * @returns {{ width: number, height: number } | null}
 */
function headerPixelSize(b) {
  if (!b || b.length < 10) return null;
  var dv = new DataView(b.buffer, b.byteOffset, b.byteLength);

  // PNG: 8-byte signature, then an IHDR chunk carrying w,h as big-endian u32.
  if (b.length >= 24 && dv.getUint32(0) === 0x89504E47 && dv.getUint32(12) === 0x49484452) {
    return { width: dv.getUint32(16), height: dv.getUint32(20) };
  }
  // GIF: "GIF" then the logical screen size as little-endian u16.
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) {
    return { width: dv.getUint16(6, true), height: dv.getUint16(8, true) };
  }
  // WebP: RIFF....WEBP, then one of three chunk layouts.
  if (b.length >= 30 && dv.getUint32(0) === 0x52494646 && dv.getUint32(8) === 0x57454250) {
    var fourcc = dv.getUint32(12);
    if (fourcc === 0x56503820) {          // "VP8 " lossy: 14-bit dims after the start code
      return { width: dv.getUint16(26, true) & 0x3FFF, height: dv.getUint16(28, true) & 0x3FFF };
    }
    if (fourcc === 0x5650384C) {          // "VP8L" lossless: 14-bit (w-1),(h-1) packed
      var bits = dv.getUint32(21, true);
      return { width: (bits & 0x3FFF) + 1, height: ((bits >>> 14) & 0x3FFF) + 1 };
    }
    if (fourcc === 0x56503858) {          // "VP8X" extended: 24-bit canvas (w-1),(h-1)
      return {
        width: (b[24] | (b[25] << 8) | (b[26] << 16)) + 1,
        height: (b[27] | (b[28] << 8) | (b[29] << 16)) + 1,
      };
    }
    return null;
  }
  // JPEG: to the first frame header (SOF0..SOF15 without DHT/JPG/DAC, which share the range).
  if (b[0] === 0xFF && b[1] === 0xD8) {
    var i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xFF) { i++; continue; }                    // resync
      var marker = b[i + 1];
      if (marker === 0xFF) { i++; continue; }                  // fill byte
      if (marker === 0x01 || (marker >= 0xD0 && marker <= 0xD9)) { i += 2; continue; }
      var len = dv.getUint16(i + 2);
      if (len < 2) return null;
      if (marker >= 0xC0 && marker <= 0xCF && marker !== 0xC4 && marker !== 0xC8 && marker !== 0xCC) {
        return { height: dv.getUint16(i + 5), width: dv.getUint16(i + 7) };
      }
      i += 2 + len;
    }
  }
  return null;
}

/**
 * headerPixelSize of a Blob; null when it cannot be read.
 * @param {File | Blob} blob
 * @returns {Promise<{ width: number, height: number } | null>}
 */
function sourcePixelSize(blob) {
  if (!blob || typeof blob.slice !== 'function') return Promise.resolve(null);
  var head = blob.slice(0, HEADER_PROBE_BYTES);
  if (!head || typeof head.arrayBuffer !== 'function') return Promise.resolve(null);
  return head.arrayBuffer().then(function(buf) {
    try { return headerPixelSize(new Uint8Array(buf)); } catch (_e) { return null; }
  }, function() { return null; });
}

/* Every write here is committed as soon as its last request is queued (commitNow): two left open when the app is killed
   make the WebView throw the whole database away (stores/idb-chunks.js header). */
/** A marked photo older than this goes like any orphan: its entry never saved. */
var STALE_PHOTO_MS = 7 * 24 * 60 * 60 * 1000;

export var JournalMediaStore = (function() {
  var DB_NAME = 'vot-journal-media';
  var DB_VERSION = 2;
  var STORE = 'media';
  var IMPORT_STORE = 'import-staging';
  /** The kept place only: ids deleted since the mover last began ('*': all of them, a Replace). */
  var GONE = 'gone';
  // The live blob addresses, the oldest used first. Each holds its blob in memory until revoked; past the cap the
  // oldest goes, and objectUrl() makes it again when asked.
  /** @type {Map<string, string>} */
  var _urlCache = new Map();
  var URL_CACHE_MAX = 24;
  // How many mounted blocks hold each address: a held one is never revoked by the cap or the trim.
  /** @type {Map<string, number>} */
  var _holds = new Map();
  /** @type {Set<(ids: string[]) => void>} */
  var _urlSubs = new Set();
  /** Tell holders these ids' URLs were revoked under them (they fetch fresh ones). */
  function _notifyDropped(/** @type {string[]} */ ids) {
    if (!ids.length) return;
    _urlSubs.forEach(function(fn) { try { fn(ids.slice()); } catch (_e) { /* a listener never breaks a drop */ } });
  }
  /** Revoke + forget the least-recently-used UNHELD URLs until within the cap. */
  function _evict() {
    if (_urlCache.size <= URL_CACHE_MAX) return;
    /** @type {string[]} */
    var victims = [];
    var over = _urlCache.size - URL_CACHE_MAX;
    _urlCache.forEach(function(_url, id) {          // insertion order = LRU order
      if (victims.length < over && !_holds.has(id)) victims.push(id);
    });
    victims.forEach(function(id) {
      var victim = _urlCache.get(id);
      _urlCache.delete(id);
      try { URL.revokeObjectURL(/** @type {string} */ (victim)); } catch (_e) { /* best-effort */ }
    });
  }
  function _cacheUrl(id, url) {
    var old = _urlCache.get(id);
    _urlCache.delete(id);                           // (re)insert at the MRU end
    _urlCache.set(id, url);
    if (old && old !== url) {                       // never two live URLs for one id
      try { URL.revokeObjectURL(old); } catch (_e) { /* best-effort */ }
      _notifyDropped([id]);
    }
    _evict();
  }
  /**
   * Revoke the cached addresses; how many went. `keepHeld` (the memory trim) spares the held ones; else all go and the
   * holders are told.
   * @param {boolean} [keepHeld]
   * @returns {number}
   */
  function _dropUrls(keepHeld) {
    /** @type {string[]} */
    var gone = [];
    _urlCache.forEach(function(url, id) {
      if (keepHeld && _holds.has(id)) return;
      try { URL.revokeObjectURL(url); } catch (_e) { /* best-effort */ }
      gone.push(id);
    });
    gone.forEach(function(id) { _urlCache.delete(id); });
    if (!keepHeld) _notifyDropped(gone);
    return gone.length;
  }
  function _touchUrl(id) {
    var url = /** @type {string} */ (_urlCache.get(id));   // callers touch only a cached id
    _urlCache.delete(id);
    _urlCache.set(id, url);
  }
  /**
   * A blob stored without its type gets it from the record: Safari plays no recording of no kind.
   * @param {MediaRecord | null} rec
   * @returns {MediaRecord | null}
   */
  function typed(rec) {
    if (rec && rec.blob && !rec.blob.type) rec.blob = new Blob([rec.blob], { type: rec.mime });
    return rec || null;
  }
  /**
   * put() at place `p`. Under a cached id these are new bytes: the old address is revoked and its holders told. Settles
   * only once the write has committed, or a full disk would leave an address to a blob that was never stored.
   * @param {Place} p
   * @param {MediaRecord} record
   * @returns {Promise<string>}
   */
  function _put(p, record) {
    return ask(p, (t) => t.objectStore(STORE).put(record), true, true).then(() => {
      try {
        _cacheUrl(record.id, URL.createObjectURL(record.blob));
      } catch (_e) { /* best-effort; degrade silently if unsupported or quota hit */ }
      return record.id;
    });
  }

  /**
   * One database the media stand in: its connection, and its writes one at a time. `door` is the way in, asked each
   * time it opens: a storage-door.js frame's, or the bucket's.
   * @typedef {{ q: (job: () => Promise<any>) => Promise<any>, live: <T>(run: (db: IDBDatabase) => T | Promise<T>, anew?: any) => Promise<T>, all: string[], lacks: () => boolean }} Place
   * `wait`: how long an opening may take (ms).
   * @param {() => any} door
   * @param {string[]} all  its stores
   * @param {number} [wait]
   * @returns {Place}
   */
  function place(door, all, wait) {
    /** @type {Promise<IDBDatabase> | null} */
    var opening = null;
    /** The open connection and the way it came in. @type {IDBDatabase | null} */
    var open = null;
    var ended = false;
    /** The site's data was cleared under this page: what the new database lacks is no answer here. */
    var lacks = false;
    /**
     * The open connection's factory, held on purpose: once Chrome has collected a bucket's, no request of that
     * connection is answered. @type {IDBFactory}
     */
    var from;
    /**
     * Open (or reuse) the connection. Rejects without IndexedDB. `anew`: make it again, should it be gone.
     * @param {any} [anew] @returns {Promise<IDBDatabase>}
     */
    function openDb(anew) {
      if (opening) return opening;
      var p = Promise.resolve().then(door).then(function(factory) { return new Promise(function(resolve, reject) {
        if (!factory) {
          reject(new Error('IndexedDB not available'));
          return;
        }
        var req = (from = factory).open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = function() {
          var db = req.result;
          if (ended && !anew) { /** @type {IDBTransaction} */ (req.transaction).abort(); return; }   // a new, empty one: not the one this page had
          lacks = ended;
          all.forEach((name) => {
            if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
          });
        };
        req.onsuccess = function() {
          var db = open = req.result;
          db.onclose = () => { onEnded(db); };
          db.onversionchange = function() {
            try { db.close(); } catch (_e) { /* best-effort close */ }
            if (opening === p) opening = null;
            ended = lacks = false;                                 // deleted on purpose: the next one is new by right
            // Clear All deletes this database under us, and the cached addresses point at blobs that are gone.
            _dropUrls();
          };
          resolve(db);
        };
        req.onerror = (e) => { reject(/** @type {IDBOpenDBRequest} */ (e.target).error); };
        req.onblocked = () => { reject(new Error('Journal media database open blocked')); };
      }); });
      p.catch(() => { if (opening === p) opening = null; });
      return (opening = p);
    }
    /**
     * The browser ended the connection, and every blob address with it: the next use opens it again.
     * @param {IDBDatabase} db
     */
    function onEnded(db) {
      if (open !== db) return;
      ended = true;
      open = opening = null;
      newDoor(db, from);
      _dropUrls();
    }
    /** @param {any} anew */
    var way = (anew) => (anew && ended && !open ? openDb().catch(() => openDb(1)) : openDb());
    return { q: writeQueue(), live: (run, anew) => onLive(() => (wait && !open ? within(wait, openDb()) : way(anew)), onEnded, run), all, lacks: () => lacks };
  }
  /**
   * `p`, or a refusal when it takes longer. @template T @param {number} ms @param {Promise<T>} p @returns {Promise<T>}
   */
  function within(ms, p) { return Promise.race([p, new Promise((_ok, no) => { setTimeout(no, ms, new Error('no answer')); })]); }
  /** The site's own database. */
  var OLD = place(() => window.indexedDB, [STORE, IMPORT_STORE]);
  /** The one in the bucket. One that does not answer is one that cannot be had. */
  var KEPT_WAIT = 8000;
  var KEPT = place(() => Promise.resolve(keptBucket()).then((b) => b.indexedDB), [STORE, IMPORT_STORE, GONE], KEPT_WAIT);

  /** Something was found there, though the mark was gone. */
  var _found = 0;
  /** Since when something may stand in the kept place (kept-step.js); 0: nothing was ever brought there. */
  function since() { try { return Number(localStorage.getItem(KEPT_SINCE_KEY)) || _found; } catch (_e) { return _found; } }
  /**
   * Write that mark down. `bare`: nothing stands there yet; the weekly sweep's list (use-journal-media-sweep.js) says
   * so with its '+', or it would keep what it first meets there for good. @param {number} at @param {boolean} [bare]
   */
  function begin(at, bare) {
    try {
      localStorage.setItem(KEPT_SINCE_KEY, String(at));
      if (bare) localStorage.setItem('vot-media-orphans-seen', JSON.stringify({ ...JSON.parse(localStorage.getItem('vot-media-orphans-seen') || '{}'), '+': 1 }));
    } catch (_e) { /* nothing goes there, then */ }
  }
  /**
   * The mark can be lost (on a full disk Chromium throws localStorage away): what stands in the kept place says so
   * itself. None is made for the question. @returns {Promise<boolean>} false: it cannot say
   */
  async function remind() {
    if (since() || !buckets()) return true;
    try {
      var b = await within(KEPT_WAIT, Promise.resolve(keptBucket())), from = b.indexedDB;
      var all = await within(KEPT_WAIT, from.databases());
      if (all.some((d) => d.name === DB_NAME) && from && (await within(KEPT_WAIT, idsAt(KEPT))).length) begin(_found = 1);   // `from` is held, as in place()
      return true;
    } catch (_e) { return false; /* asked again at the next start */ }
  }

  /**
   * Whether the browser granted the kept place. Yes stays yes; no is asked again. One that cannot say, or refused a
   * photo, is left alone for a minute, or each new photo would wait for it. @type {Promise<boolean> | null}
   */
  var _keeps = null;
  function keeps() {
    if (!_keeps) {
      _keeps = within(KEPT_WAIT, Promise.resolve().then(keptBucket).then((b) => !!b && b.persisted()));
      _keeps.then((yes) => { if (!yes) _keeps = null; }, doubt);
    }
    return _keeps;
  }
  function doubt() { _keeps = Promise.resolve(false); setTimeout(() => { _keeps = null; }, 60000); }
  /**
   * `run` at the kept place; null where nothing was ever brought there. Rejects when it cannot be had.
   * @template T @param {(p: Place) => T | Promise<T>} run @returns {Promise<T | null>}
   */
  function inKept(run) { return since() ? Promise.resolve(run(KEPT)) : Promise.resolve(null); }
  /**
   * `run` at both in the same moment: the page may be gone in the next, and one that refuses or never answers keeps
   * nothing from the other. Rejects afterwards with what was refused.
   * @param {(p: Place) => Promise<any>} run
   * @returns {Promise<void>}
   */
  function both(run) {
    /** @type {any[]} */
    var bad = [];
    var miss = (e) => { bad.push(e); };
    return Promise.all([run(OLD).catch(miss), inKept(run).catch(miss)]).then(() => { if (bad.length) throw bad[0]; });
  }
  /**
   * Where new media go: the kept place, once the browser has granted it and the mark is on the disk.
   * @returns {Promise<Place>}
   */
  function home() {
    return NEW_ONES_KEPT ? keeps().then(async (yes) => {
      if (yes && !since()) { var bare = await remind(); if (!since()) begin(Date.now(), bare); }
      return yes && since() && Math.abs(Date.now() - since()) > KEPT_AFTER_MS ? KEPT : OLD;
    }).catch(() => OLD) : Promise.resolve(OLD);
  }

  /**
   * One transaction at a place; resolves with the result of the request `run` returns. A write waits for the place's
   * other writes and is committed explicitly; a `run` that returns no request queues more as it goes and commits by
   * itself.
   * It settles on the transaction, not on the request: that can succeed before a commit that fails. At a full disk
   * Safari's transaction has no error of its own, the refused request has.
   * Every write takes all of the place's stores, so two tabs never have one open each (see commitNow above). In Chrome
   * it is on the disk itself when it resolves, or a phone losing its power would keep an entry without its voice note.
   * @param {Place} p
   * @param {(t: IDBTransaction) => IDBRequest | void} run
   * After Chrome's clearing under this page a new recording (`anew`) makes the site's own database again; a read of it finds that, or rejects.
   * @param {boolean} [write]
   * @param {boolean} [anew]
   * @returns {Promise<any>}
   */
  function ask(p, run, write, anew) {
    var go = () => p.live((db) => new Promise((resolve, reject) => {
      var t = db.transaction(write ? p.all : STORE, write ? 'readwrite' : 'readonly', buckets() ? { durability: 'strict' } : undefined);
      /** @type {any} */ var bad = null;
      var req = run(t);
      var ended = () => { reject(t.error || bad || new Error('media transaction aborted')); };
      t.addEventListener('abort', ended);
      // An error is the end as well: a connection that Chrome closes may never say "abort".
      t.addEventListener('error', (e) => { bad = bad || /** @type {IDBRequest} */ (e.target).error; ended(); });
      t.addEventListener('complete', () => {
        var got = req && req.result;
        if (write || !p.lacks() || (got && got.blob)) resolve(got); else reject(new Error('cleared under this page'));
      });
      if (write && req) commitNow(t);
    }), anew);
    return write ? p.q(go) : go();
  }

  /** @param {Place} p @returns {Promise<string[]>} */
  var idsAt = (p) => ask(p, (t) => t.objectStore(STORE).getAllKeys());
  /** Deletes at one place. `mark`: for a move that has read it in the old place. @param {Place} p @param {string} id @param {boolean} [mark] */
  var drop = (p, id, mark) => ask(p, (t) => { if (mark) t.objectStore(GONE).put({ id: id }); return t.objectStore(STORE).delete(id); }, true);

  /**
   * Change what a record says of itself. Read and written in one transaction, or a delete in between would be undone.
   * In the place it stands in: only the mover moves.
   * @param {string} id
   * @param {(rec: any) => any} change  falsy: nothing to write
   * @returns {Promise<void>}
   */
  function remark(id, change) {
    return both((p) => ask(p, (t) => {
      var req = t.objectStore(STORE).get(id);
      req.onsuccess = () => {
        if (req.result && change(req.result)) t.objectStore(STORE).put(req.result);
        commitNow(t);
      };
    }, true));
  }

  /**
   * The record of an id. Both places are asked at once, and a photo is shown as soon as one has it. Of a recording one
   * may have only the beginning: the other gets a moment, and the longer is played. Null only when both have said so,
   * the kept one a second time (it may have been moved in between), and asked too where the mark says nothing is there:
   * that can be lost.
   * @param {string} id
   * @returns {Promise<MediaRecord | null>}
   */
  function find(id) {
    /** @param {Place} p @returns {Promise<MediaRecord | null>} */
    var look = (p) => ask(p, (t) => t.objectStore(STORE).get(id)).then(typed);
    if (!since()) return look(OLD).then((rec) => rec || (buckets() ? look(KEPT).then((there) => { if (there) begin(_found = 1); return there; }) : null));
    return new Promise((ok, no) => {
      /** @type {MediaRecord | null} */ var best = null;
      /** @type {any} */ var bad;
      var left = 2;
      var end = () => { if (best) ok(best); else if (bad) no(bad); else look(KEPT).then(ok, no); };
      /** @param {MediaRecord | null} rec */
      var hear = (rec) => {
        if (rec && !(best && best.blob.size >= rec.blob.size)) best = rec;
        if (!--left || (best && best.type === 'image')) end(); else if (best) setTimeout(end, 1500);
      };
      [OLD, KEPT].forEach((p) => { look(p).catch((e) => { bad = e; return null; }).then(hear); });
    });
  }

  /**
   * Every record of both places without its blob, each id once; unlinked if either says so. The old place first, so
   * that one moved meanwhile is met in the kept one.
   * @returns {Promise<MediaMetadata[]>}
   */
  function rows() {
    /** @type {Map<string, any>} */
    var found = new Map();
    /** @param {Place} p */
    var read = (p) => {
      return ask(p, (t) => {
        var req = t.objectStore(STORE).openCursor();
        req.onsuccess = () => {
          var cursor = req.result;
          if (!cursor) return;
          var row = Object.assign({}, found.get(cursor.value.id), cursor.value);
          delete row.blob;
          found.set(row.id, row);
          cursor.continue();
        };
      });
    };
    return read(OLD).then(() => inKept(read)).then(() => Array.from(found.values()));
  }

  /**
   * Generate a fresh media-record id (timestamp + random suffix).
   * @returns {string}
   */
  function mediaId() {
    return 'm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
  }

  /**
   * Land every staged record in one transaction, clearing the live store first for a Replace, and empty the staging.
   * Any failure rolls all of it back.
   * `expected`: how many were staged. A Replace that finds another number (another tab's sweep emptied it) becomes a
   * merge, so live media is never cleared for a set that is not whole.
   * @param {boolean} clearLive
   * @param {number} [expected]
   * @returns {Promise<{ mode: 'replace' | 'merge', landed: number }>}
   */
  function commitStaged(clearLive, expected) {
    /** @type {'replace' | 'merge'} */
    var mode;
    var landed = 0;
    return ask(_staging, (t) => {
      mode = clearLive ? 'replace' : 'merge';
      landed = 0;
      var live = t.objectStore(STORE);
      var staged = t.objectStore(IMPORT_STORE);
      var countReq = staged.count();
      countReq.onsuccess = () => {
        if (typeof expected === 'number' && countReq.result !== expected) mode = 'merge';
        if (mode === 'replace') replaced(t);
        var cursorReq = staged.openCursor();
        cursorReq.onsuccess = () => {
          var cursor = cursorReq.result;
          if (!cursor) {
            staged.clear();
            commitNow(t);                             // every request is queued: commit, don't wait
            return;
          }
          live.put(cursor.value);
          landed += 1;
          cursor.continue();
        };
      };
    }, true).then(() => {
      _dropUrls();
      // What the other place held is replaced too. What cannot be cleared there is named by no entry and goes with the
      // sweep.
      var there = (p) => ask(p, replaced, true);
      return mode === 'replace' ? (_staging === KEPT ? there(OLD) : inKept(there)).catch(() => { /* the sweep */ }) : undefined;
    }).then(() => ({ mode: mode, landed: landed }));
  }
  /** All of a place goes, and in the kept one the '*' stays, for a move under way. @param {IDBTransaction} t */
  function replaced(t) {
    if (t.objectStoreNames.contains(GONE)) t.objectStore(GONE).put({ id: '*' });
    return t.objectStore(STORE).clear();
  }
  /** Where the running import is staged and lands. */
  var _staging = OLD;

  /**
   * Empty one object store.
   * @param {Place} p
   * @param {string} name
   * @returns {Promise<void>}
   */
  function clearStore(p, name) {
    return ask(p, (t) => t.objectStore(name).clear(), true);
  }

  return {
    /**
     * Start a restore. What comes in waits in a store of its own, so a broken file or a full disk cannot touch the live
     * media.
     * @returns {Promise<void>}
     */
    beginImportReplace: function() {
      return home().then((p) => clearStore(_staging = p, IMPORT_STORE));
    },

    /**
     * One record into the staging; await each, and only one blob is in memory at a time.
     * @param {MediaRecord} record
     * @returns {Promise<string>}
     */
    stageImportRecord: function(record) {
      if (!record || !record.id || !record.blob || !record.type) {
        return Promise.reject(new Error('Invalid staged media record'));
      }
      return ask(_staging, (t) => t.objectStore(IMPORT_STORE).put(record), true);
    },

    /**
     * Replace the live media by what was staged; on any failure the old media stays. Pass how many were staged
     * (commitStaged).
     * @param {number} [expected]
     * @returns {Promise<{ mode: 'replace' | 'merge', landed: number }>}
     */
    commitImportReplace: function(expected) {
      return commitStaged(true, expected);
    },

    /**
     * Add what was staged, by id, clearing nothing: for a file that was damaged.
     * @returns {Promise<{ mode: 'replace' | 'merge', landed: number }>}
     */
    commitImportMerge: function() {
      return commitStaged(false);
    },

    /** Discard a failed/incomplete import without touching live media, wherever it was staged. */
    abortImportReplace: function() {
      return both((p) => clearStore(p, IMPORT_STORE));
    },

    /**
     * Store a record; id, created, size and mime are filled in. Rejects without a blob or a type.
     * @param {Omit<MediaRecord, 'id'> & { id?: string }} record  id is made here when absent (arch-3: the typed global showed callers omit it)
     * @returns {Promise<string>}  the (possibly auto-generated) id
     */
    put: function(record) {
      if (!record || !record.blob || !record.type) {
        return Promise.reject(new Error('Invalid media record: requires blob + type'));
      }
      var rec = /** @type {MediaRecord} */ (record);
      if (!rec.id) rec.id = mediaId();
      if (!rec.created) rec.created = Date.now();
      if (!rec.size && rec.blob.size) rec.size = rec.blob.size;
      if (!rec.mime && rec.blob.type) rec.mime = rec.blob.type;
      return home().then((p) => _put(p, rec).catch((e) => {
        // A full disk is full in both places. Chromium has two names for it.
        if (p === OLD || /^(Quota|Data)/.test(e && e.name)) throw e;
        // The kept place cannot be had now: where they went before, moved over later. A shorter take of this recording
        // that stands there stays: the longer one is read.
        doubt();
        return _put(OLD, rec);
      }));
    },

    /**
     * The whole record, or null.
     * @param {string | null | undefined} id
     * @returns {Promise<MediaRecord | null>}
     */
    get: function(id) {
      if (!id) return Promise.resolve(null);
      return find(id);
    },

    /**
     * Delete a record and its cached address.
     * @param {string | null | undefined} id
     * @returns {Promise<void>}
     */
    delete: function(id) {
      if (!id) return Promise.resolve();
      if (_urlCache.has(id)) {
        try { URL.revokeObjectURL(/** @type {string} */ (_urlCache.get(id))); } catch (_e) { /* IndexedDB op — best-effort; degrade silently if unsupported or quota hit */ }
        _urlCache.delete(id);
        _notifyDropped([id]);                       // W17: a block still on it shows "missing", not a dead URL
      }
      // With no room left for the mark there is none for a move either.
      return both((p) => (p === OLD ? drop(p, id) : drop(p, id, true).catch(() => drop(p, id))));
    },

    /**
     * Every record without its blob.
     * @returns {Promise<MediaMetadata[]>}
     */
    list: rows,
    remind,

    /**
     * The recordings nobody was ever shown: stored, marked, and in no entry. The Journal offers each back (Recover /
     * Discard).
     * @param {string[]} referencedIds every mediaId any entry currently
     * references. The marker alone is NOT authoritative (it can go stale if
     * markLinked failed); marker AND unreferenced is.
     * @returns {Promise<MediaMetadata[]>}
     */
    unclaimed: function(referencedIds) {
      /** @type {Record<string, boolean>} */
      var set = {};
      (referencedIds || []).forEach((id) => { set[id] = true; });
      // Not a marked photo (its entry has not reached the disk), nor a take that names its entry (draftFor): that one
      // offers it.
      return rows().then((all) => {
        return all.filter((v) => v.unlinked === true && !set[v.id] && v.type !== 'image');
      });
    },

    /**
     * Its entry has saved: drop the mark. If this fails, the worst is one needless offer later. Never before the entry
     * is saved, or the sweep could take it.
     * @param {string} id
     * @returns {Promise<void>}
     */
    markLinked: function(id) {
      return id ? remark(id, (rec) => {
        var was = rec.unlinked || rec.draftFor !== undefined;
        delete rec.unlinked;
        delete rec.draftFor;   // lw-data-13: in an entry now, no longer a take to offer back
        return was;
      }) : Promise.resolve();
    },

    /**
     * The entry these stood in was lost: a recording is in no entry again, and is offered.
     * @param {string[]} ids
     * @returns {Promise<any>}
     */
    markLost: function(ids) { return Promise.all(ids.map((id) => remark(id, (rec) => rec.type !== 'image' && (rec.unlinked = true)))); },

    /**
     * The served native memo names (`sourceName`) of every stored record.
     * @returns {Promise<string[]>}
     */
    sourceNames: function() {
      // So that a native file whose delete failed is not recovered twice (utils/native-memo-recovery.js).
      return rows().then((all) => {
        return all.map((v) => /** @type {string} */ (v.sourceName)).filter((n) => typeof n === 'string' && n);
      });
    },

    /**
     * Every id, of both places; rejects when one of them cannot be read.
     * @returns {Promise<string[]>}
     */
    allIds: function() {
      return idsAt(OLD).then((old) => {
        return inKept(idsAt).then((kept) => Array.from(new Set(old.concat(kept || []))));
      });
    },

    /**
     * Whether everything stands where Chrome's clearing does not reach, and new media will.
     * @returns {Promise<boolean | null>}
     */
    allKept: function() {
      return home().then((p) => { return p === KEPT ? idsAt(OLD).then((left) => !left.length) : null; });
    },

    /**
     * For the mover (utils/media-move.js): `run` with both places; null where new ones do not go to the kept one.
     * @template T
     * @param {(old: Place, kept: Place, asked: typeof ask) => T | Promise<T>} run
     * @returns {Promise<T | null>}
     */
    places: function(run) { return home().then((p) => p === KEPT ? run(OLD, KEPT, ask) : null); },

    /**
     * The address of a media id, cached; null when unknown.
     * @param {string | null | undefined} id
     * @returns {Promise<string | null>}
     */
    objectUrl: function(id) {
      if (!id) return Promise.resolve(null);
      if (_urlCache.has(id)) { _touchUrl(id); return Promise.resolve(/** @type {string} */ (_urlCache.get(id))); }
      return this.get(id).then(function(rec) {
        if (!rec || !rec.blob) return null;
        // W17: another read of this id may have minted one meanwhile; share it.
        if (_urlCache.has(id)) { _touchUrl(id); return /** @type {string} */ (_urlCache.get(id)); }
        try {
          var url = URL.createObjectURL(rec.blob);
          _cacheUrl(id, url);
          return url;
        } catch (_e) { return null; }
      });
    },

    /**
     * objectUrl() for a block that shows or plays it: held from now until releaseUrl(id), one for each call.
     * @param {string | null | undefined} id
     * @returns {Promise<string | null>}
     */
    acquireUrl: function(id) {
      if (id) _holds.set(id, (_holds.get(id) || 0) + 1);
      return this.objectUrl(id);
    },

    /**
     * End one hold.
     * @param {string | null | undefined} id
     * @returns {void}
     */
    releaseUrl: function(id) {
      if (!id || !_holds.has(id)) return;
      var left = /** @type {number} */ (_holds.get(id)) - 1;
      if (left > 0) _holds.set(id, left);
      else { _holds.delete(id); _evict(); }
    },

    /**
     * Hear which held addresses were revoked: fn(ids). Returns the unsubscribe function.
     * @param {(ids: string[]) => void} fn
     * @returns {() => void}
     */
    subscribeUrls: function(fn) {
      _urlSubs.add(fn);
      return () => { _urlSubs.delete(fn); };
    },

    /**
     * For the memory trim (window.__onTrimMemory): every address goes, and is made again when asked for. How many went.
     * @returns {number}
     */
    releaseObjectUrls: function() {
      return _dropUrls(true);                       // W17: a held URL is on screen or playing
    },

    /**
     * Remove every record not in `referencedIds`; how many went.
     * `cutoffMs` (when the sweep began): nothing created after it goes, for a photo taken meanwhile is not in the set
     * yet. `moreReferenced` is asked after the scan and before any delete (the journal as stored, which holds another
     * tab's saves); what it names survives, and if it rejects nothing is deleted.
     * @param {string[]} referencedIds
     * @param {number} [cutoffMs]  sweep-start timestamp; records `created` >= this survive
     * @param {() => Promise<string[]>} [moreReferenced]
     * @param {(ids: string[], kept: string[] | null) => string[]} [mayDelete]  data-1: of the unreferenced ids, the ones that may go now;
     * `kept` is every id in the kept place, null where there is none
     * @returns {Promise<number>}
     */
    pruneOrphans: function(referencedIds, cutoffMs, moreReferenced, mayDelete) {
      /** @type {Record<string, boolean>} */
      var set = {};
      (referencedIds || []).forEach((id) => { set[id] = true; });
      var cutoff = (typeof cutoffMs === 'number') ? cutoffMs : Infinity;
      var self = this;
      return rows().then((all) => {
        return all.filter((rec) => {
          var created = (typeof rec.created === 'number') ? rec.created : 0;
          // Marked and in no entry: never linked, so a recording is offered by the Journal and not deleted here. A
          // marked photo is not offered, and goes once it is a week old.
          var stalePhoto = rec.unlinked && rec.type === 'image' && created < cutoff - STALE_PHOTO_MS;
          return !set[rec.id] && (!rec.unlinked || stalePhoto) && created < cutoff;
        }).map((rec) => rec.id);
      }).then((toRemove) => {
        if (typeof moreReferenced !== 'function' || !toRemove.length) return toRemove;
        return moreReferenced().then((more) => {
          /** @type {Record<string, boolean>} */
          var keep = {};
          (more || []).forEach((id) => { keep[id] = true; });
          return toRemove.filter((id) => !keep[id]);
        });
      }).then((toRemove) => {
        // data-1: the caller may hold back ids not yet unreferenced long enough (mark-then-sweep).
        return typeof mayDelete === 'function' ? inKept(idsAt).then((kept) => mayDelete(toRemove, kept) || []) : toRemove;
      }).then((toRemove) => {
        return Promise.all(toRemove.map((id) => self.delete(id))).then(() => toRemove.length);
      });
    },

    /**
     * A picture made smaller, as JPEG, with its size. `imageOrientation: 'from-image'` where there is one: older
     * WebViews do not turn an <img> by its EXIF.
     * `resizeWidth` keeps a 50 MP photo from being decoded whole (~190 MB). It sets the width and does not cap it, so
     * it is given only when both sides in the header are at least `maxDim`: EXIF may swap them, and a smaller picture
     * would be blown up. Never both sides: that distorts.
     * No size ceiling here: after the decode the memory is already spent, and what decoded can be drawn smaller.
     * @param {File | Blob} fileOrBlob
     * @param {{ maxDim?: number, quality?: number }} [opts]
     * maxDim defaults to 1600; quality defaults to 0.8.
     * @returns {Promise<{ blob: Blob, width: number, height: number }>}
     */
    compressImage: function(fileOrBlob, opts) {
      opts = opts || {};
      var maxDim = opts.maxDim || 1600;
      var quality = opts.quality || 0.8;

      /**
       * @param {CanvasImageSource & {width: number, height: number}} source
       * @param {number} w
       * @param {number} h
       * @param {(() => void) | null} [cleanup]
       * @returns {Promise<{ blob: Blob, width: number, height: number }>}
       */
      function encodeFrom(source, w, h, cleanup) {
        return new Promise(function(resolve, reject) {
          // The canvas step failed, not the decode: `terminal` keeps the .catch()es below from decoding again in
          // another way.
          function fail(message) {
            cleanup && cleanup();
            var err = /** @type {any} */ (new Error(message));
            err.terminal = true;
            reject(err);
          }
          if (!w || !h) { fail('Image has zero dimensions'); return; }
          var scale = Math.min(1, maxDim / Math.max(w, h));
          var nw = Math.max(1, Math.round(w * scale));
          var nh = Math.max(1, Math.round(h * scale));
          var canvas = document.createElement('canvas');
          canvas.width = nw; canvas.height = nh;
          var ctx = canvas.getContext('2d');
          if (!ctx) { fail('Canvas 2D unavailable'); return; }
          try { ctx.drawImage(source, 0, 0, nw, nh); }
          catch (_e) { fail('Image draw failed'); return; }
          if (!canvas.toBlob) {
            // Pre-toBlob WebView fallback: dataURL → Blob.
            cleanup && cleanup();
            try {
              var durl = canvas.toDataURL('image/jpeg', quality);
              var bin = atob(durl.split(',')[1]);
              var arr = new Uint8Array(bin.length);
              for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
              resolve({ blob: new Blob([arr], { type: 'image/jpeg' }), width: nw, height: nh });
            } catch (_e2) { fail('Image encoding failed'); }
            return;
          }
          canvas.toBlob(function(blob) {
            cleanup && cleanup();
            if (!blob || !blob.size) { var err = /** @type {any} */ (new Error('Image encoding failed')); err.terminal = true; reject(err); return; }
            resolve({ blob: blob, width: nw, height: nh });
          }, 'image/jpeg', quality);
        });
      }

      // Reject obviously-empty input early (0-byte file).
      if (fileOrBlob && typeof fileOrBlob.size === 'number' && fileOrBlob.size === 0) {
        return Promise.reject(new Error('Image file is empty'));
      }

      var canBitmap = (typeof createImageBitmap === 'function');
      if (canBitmap) {
        return sourcePixelSize(fileOrBlob).then(function(src) {
          // The one comparison the hint hangs on — see the doc comment.
          var canHint = !!src && Math.min(src.width, src.height) >= maxDim;
          /** @type {ImageBitmapOptions} */
          var hint = canHint ? { resizeWidth: maxDim, resizeQuality: 'high' } : {};
          /** @type {ImageBitmapOptions} */
          var primary = { imageOrientation: 'from-image' };
          if (canHint) { primary.resizeWidth = maxDim; primary.resizeQuality = 'high'; }

          return createImageBitmap(fileOrBlob, primary)
            .then(function(bmp) {
              return encodeFrom(bmp, bmp.width, bmp.height, function() {
                try { bmp.close && bmp.close(); } catch (_e) { /* recorder cleanup — best-effort; ignore if already stopped / released */ }
              });
            })
            .catch(function(err) {
              if (err && err.terminal) throw err;   // journal-5: encodeFrom's own failure — not retryable
              // Without imageOrientation, then by the <img>. The size hint stays: a photo on its side costs less than a
              // 190 MB decode.
              return createImageBitmap(fileOrBlob, hint).then(function(bmp) {
                return encodeFrom(bmp, bmp.width, bmp.height, function() {
                  try { bmp.close && bmp.close(); } catch (_e) { /* recorder cleanup — best-effort; ignore if already stopped / released */ }
                });
              }).catch(function(err2) {
                if (err2 && err2.terminal) throw err2;   // journal-5: same — never fall through to a full <img> decode
                return imgPath();
              });
            });
        });
      }
      return imgPath();

      /** @returns {Promise<{ blob: Blob, width: number, height: number }>} */
      function imgPath() {
        return new Promise(function(resolve, reject) {
          var url = URL.createObjectURL(fileOrBlob);
          var img = new Image();
          img.onload = function() {
            encodeFrom(img, img.naturalWidth, img.naturalHeight, function() {
              URL.revokeObjectURL(url);
            }).then(resolve, reject);
          };
          img.onerror = function() { URL.revokeObjectURL(url); reject(new Error('Image load failed')); };
          img.src = url;
        });
      }
    },

    /** Exposed for callers that need to generate ids ahead of put(). */
    mediaId: mediaId
  };
})();
