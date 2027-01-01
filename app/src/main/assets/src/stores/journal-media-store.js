/* ═══════════════════════════════════════════════════════════════
   JOURNAL MEDIA STORE — IndexedDB wrapper for images + audio blobs
   ═══════════════════════════════════════════════════════════════
   Bundled into bundle-b via _entry-b.js.

   Why IndexedDB: a single audio recording is ~200-400 KB and an image
   ~150 KB after compression. localStorage caps at ~5 MB across the
   ENTIRE app. Even modest journal use would exhaust that quota fast.
   IndexedDB on Android WebView has effectively unlimited quota.

   Public API (all methods return Promises):
     JournalMediaStore.put(record)    → Promise<id>
     JournalMediaStore.get(id)        → Promise<record | null>
     JournalMediaStore.delete(id)     → Promise<void>
     JournalMediaStore.list()         → Promise<Array<record-without-blob>>
     JournalMediaStore.allIds()       → Promise<Array<id>>
     JournalMediaStore.unclaimed(ids) → Promise<Array<record-without-blob>>
     JournalMediaStore.markLinked(id) → Promise<void>
     JournalMediaStore.markLost(ids) → Promise (their entry was lost: offered again)
     JournalMediaStore.objectUrl(id)  → Promise<string | null>   (cached Blob URLs)
     JournalMediaStore.beginImportReplace() / stageImportRecord(record) /
       commitImportReplace() / commitImportMerge() / abortImportReplace()
       (atomic restore: replace = exact, merge = salvage-without-delete)

   Record shape:
     { id, type:'image'|'audio', blob:Blob, mime, size,
       width?, height?, duration?, created, unlinked? }

   THE `unlinked` MARKER (journal-3, clause (b)). A record is written with
   `unlinked: true` the moment its bytes are durable and BEFORE any journal
   entry references it; `markLinked(id)` drops the field once the entry that
   owns it has been saved. It exists to answer one question the sweep cannot
   otherwise answer: an unreferenced record is either an owner the user
   deleted (prune it) or a link that never landed (a crash between `put` and
   the entry autosave — surface it, never prune it). `pruneOrphans` skips
   marked records for exactly that reason.

   The authoritative test for "unclaimed" is `marker AND unreferenced`, never
   the marker alone. The marker is written in one transaction and cleared in
   another, so it can go stale; AND-ing it with the referenced set the sweep
   already computes makes a failed `markLinked` cost nothing worse than one
   spurious banner row.

   Absent on every record written before journal-3, so `!rec.unlinked` is true
   for all of them and the sweep behaves exactly as it always has. No
   DB_VERSION bump, no migration.

   `draftFor` (lw-data-13): a voice memo still recording is written down as one
   unlinked record, rewritten in place (utils/memo-draft.js), naming the entry it
   was recorded in. Finish puts the finished take under the same id, still naming
   its entry until Save links it; markLinked drops it with the marker. Only the editor's offer reads it.

   Object-URL cache: created Blob URLs are cached per-id so repeated
   reads inside the same session don't create duplicate URLs. Caller
   should NOT revokeObjectURL on these — the cache handles cleanup
   on store delete. A block that shows or plays one HOLDS it (W17):
   acquireUrl(id) / releaseUrl(id); the LRU cap and the memory-trim
   purge never revoke a held URL. A forced drop (delete, Clear All,
   import) still does, and tells holders through subscribeUrls(fn).

   TWO PLACES (2026-12-27). On a phone that is nearly full Chrome throws the
   site's whole storage away, persisted or not; a storage bucket opened as one
   to keep is left alone (utils/snapshot-sink.js). Where the browser grants
   that, new media go to a database of the same name inside that bucket, and
   the ones from before are moved over one at a time (utils/media-move.js,
   bundle-d). Until then, and for good where there is no such place (Safari,
   Firefox, the phone app, no grant), the database is the site's own, as ever.
     - stores/kept-step.js is the switch of both. While it is off, all of this
       works but for those two: nothing new goes there and nothing is moved.
     - A mark in localStorage says that something may stand in the kept place
       (kept-step.js). Without it that place is not asked, whatever ails it.
     - What is asked for is looked for in both. A place that cannot be read is
       an error, never "there is none": a viewer says "missing" only when both
       have said so, and no list is ever given in part (Undo deletes by it).
       But what one place has is shown, whatever the other does.
     - The same id in both (a move cut short by a kill, an older build) is one
       item: of a recording the longer one is played, and it is unlinked if
       either says so.
     - A delete takes both, the old place first; in the kept one it leaves its
       id in `gone`, so that a move already under way does not bring it back.
       A Replace leaves '*' there. The next run of the mover empties it.
     - An import is staged and committed in one place, in one transaction.
   Nothing here raises DB_VERSION, and an older build finds its own database as
   it knows it.

   Pattern note: this store does NOT extend CachedStore (it's IDB-backed,
   not localStorage-backed), so the extendStore helper doesn't apply.
   The IIFE that follows constructs the store directly with module-
   private state in closure.
═══════════════════════════════════════════════════════════════ */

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
 * Metadata-only shape returned by list() — same as MediaRecord minus the
 * heavy `blob` field. Used by the journal hub to render media counts and
 * thumbnails without loading every blob into memory.
 *
 * @typedef {Omit<MediaRecord, 'blob'>} MediaMetadata
 */

/* How many leading bytes are read to size an image. A JPEG can carry a large
   EXIF block (and an embedded thumbnail) before its SOF marker; 64 KB clears
   every real one. Past that the size is simply unknown, which is a supported
   answer here -- see sourcePixelSize. */
var HEADER_PROBE_BYTES = 64 * 1024;

/**
 * The intrinsic pixel size an image declares in its own header, or null.
 *
 * journal-5 follow-up: `createImageBitmap`'s `resizeWidth` SETS the decode
 * width, it does not cap it -- per spec the decoder produces exactly that
 * width, upscaling a narrower source. So the hint can only be applied once
 * the source's real size is known, and this is the cheap way to know it:
 * the header states it, no decode required.
 *
 * Four formats are read. Anything else (HEIC, AVIF, TIFF, BMP, a file whose
 * header is damaged) returns null, and the caller then decodes with no hint
 * at all -- correct output at the cost of a full-size decode. Guessing is
 * what produced the upscale; declining to guess is the fix.
 *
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
  // JPEG: walk the marker segments to the first frame header (SOF0..SOF15,
  // minus DHT/JPG/DAC, which share that range without carrying dimensions).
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
 * headerPixelSize over the first HEADER_PROBE_BYTES of a Blob. Never
 * rejects: an unreadable header is the same answer as an unknown format.
 *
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

/* 2026-10-11: every readwrite transaction here is committed explicitly once its last
   request is queued (commitNow). Two readwrite transactions left uncommitted when the
   app is killed - which a page frozen or stalled in the background does to auto-commit -
   make the WebView destroy this origin's whole IndexedDB at the next open, the
   reader's library included (stores/idb-chunks.js header; reproduced on vot_api34). */
/** A marked photo older than this before a sweep is pruned like any orphan (its entry never saved). */
var STALE_PHOTO_MS = 7 * 24 * 60 * 60 * 1000;

export var JournalMediaStore = (function() {
  var DB_NAME = 'vot-journal-media';
  var DB_VERSION = 2;
  var STORE = 'media';
  var IMPORT_STORE = 'import-staging';
  /** The kept place only: ids deleted since the mover last began ('*': all of them, a Replace). */
  var GONE = 'gone';
  // PERF2: an LRU of live object URLs (id -> blob: URL). Each entry pins its blob in
  // heap until revoked, so this was an UNBOUNDED leak — browsing years of photos /
  // voice-memos accreted hundreds of MB of decoded blobs (only an explicit delete()
  // ever freed one). The Map's insertion order IS the LRU order (oldest first):
  // _cacheUrl evicts + revokes the oldest past the cap; _touchUrl moves a hit to the
  // MRU end. objectUrl() transparently re-creates a URL on a later miss, so eviction
  // is invisible to callers.
  /** @type {Map<string, string>} */
  var _urlCache = new Map();
  var URL_CACHE_MAX = 24;
  // W17: how many mounted blocks hold each id's URL (acquireUrl/releaseUrl). The
  // cap and the trim skip a held id: revoking it broke a photo on screen (an entry
  // with more than 24 media) or a memo mid-play (Android onTrimMemory).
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
   * Revoke cached URLs and forget them; returns how many went. `keepHeld` (the
   * memory trim) spares the ones a mounted block holds; without it (the blobs are
   * gone or replaced: Clear All, an import commit) every URL goes and holders are told.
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
   * A record whose blob lost its type gets it back from its own mime: restores before 2026-12-23 stored the bytes of a
   * photo or voice note without one, and Safari will not play a recording of no kind.
   * @param {MediaRecord | null} rec
   * @returns {MediaRecord | null}
   */
  function typed(rec) {
    if (rec && rec.blob && !rec.blob.type) rec.blob = new Blob([rec.blob], { type: rec.mime });
    return rec || null;
  }
  /**
   * put() itself, at place `p`. A put of a cached id is NEW bytes (lw-data-13: the memo draft's snapshot,
   * then the finished take under the same id) and gets a fresh URL; _cacheUrl
   * revokes the old one and tells its holders (subscribeUrls) to fetch the new one.
   * STORE-3: the URL is made and the promise resolves only once the write has COMMITTED: a
   * commit-time abort (a full disk) left a live URL to a blob that was never stored.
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
   * One database the media stand in: its connection and its writes, one at a time (the colliding lock is per database).
   * `door` is the way in, asked again each time it opens: a storage-door.js frame's, or the bucket's.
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
    /** The site's data was cleared under this page and a new recording stands in a new database: what that one lacks is no answer here. */
    var lacks = false;
    /** The factory of the open connection. Held on purpose: once Chrome has collected a bucket's, no request of that connection is
     *  ever answered again. @type {IDBFactory} */
    var from;
    /** Open (or reuse) the connection. Rejects when IndexedDB is unavailable. `anew`: make it again, should it be gone.
     *  @param {any} [anew] @returns {Promise<IDBDatabase>} */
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
            // Clear All deletes this database under us. The cached URLs go with it:
            // each pins a blob that no longer exists and objectUrl() would keep
            // handing it out for an id that is gone. An upgrade loses nothing by
            // this either; objectUrl() re-creates on the next miss.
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
     * The browser ended the connection (storage-door.js), and every blob address with it: the next use opens it again, and
     * what shows a photo or plays a memo fetches a fresh address.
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
  /** `p`, or a refusal when it takes longer. @template T @param {number} ms @param {Promise<T>} p @returns {Promise<T>} */
  function within(ms, p) { return Promise.race([p, new Promise((_ok, no) => { setTimeout(no, ms, new Error('no answer')); })]); }
  /** The site's own database: all there was until 2026-12-27, and all there is where nothing is kept. */
  var OLD = place(() => window.indexedDB, [STORE, IMPORT_STORE]);
  /** The one in the bucket that Chrome leaves alone. One that does not answer is one that cannot be had. */
  var KEPT_WAIT = 8000;
  var KEPT = place(() => Promise.resolve(keptBucket()).then((b) => b.indexedDB), [STORE, IMPORT_STORE, GONE], KEPT_WAIT);

  /** Something was found there, though the mark was gone. */
  var _found = 0;
  /** Since when something may stand in the kept place (kept-step.js); 0: nothing was ever brought there. */
  function since() { try { return Number(localStorage.getItem(KEPT_SINCE_KEY)) || _found; } catch (_e) { return _found; } }
  /** Writes that mark down. `bare`: nothing stands there yet, and the weekly sweep's list (use-journal-media-sweep.js) says so with its '+', or
   *  what it first meets there, with no entry, would be taken for something an older build forgot, and be kept for good. @param {number} at @param {boolean} [bare] */
  function begin(at, bare) {
    try {
      localStorage.setItem(KEPT_SINCE_KEY, String(at));
      if (bare) localStorage.setItem('vot-media-orphans-seen', JSON.stringify({ ...JSON.parse(localStorage.getItem('vot-media-orphans-seen') || '{}'), '+': 1 }));
    } catch (_e) { /* nothing goes there, then */ }
  }
  /** The mark is a note only, and can be lost: on a really full disk Chromium throws all of localStorage away. What stands in the kept
   *  place says so itself. None is made there for the question. @returns {Promise<boolean>} false: it cannot say */
  async function remind() {
    if (since() || !buckets()) return true;
    try {
      var b = await within(KEPT_WAIT, Promise.resolve(keptBucket())), from = b.indexedDB;
      var all = await within(KEPT_WAIT, from.databases());
      if (all.some((d) => d.name === DB_NAME) && from && (await within(KEPT_WAIT, idsAt(KEPT))).length) begin(_found = 1);   // `from` is held, as in place()
      return true;
    } catch (_e) { return false; /* asked again at the next start */ }
  }

  /** Whether the browser granted the kept place. Yes stays yes; no is asked again, for the grant can come at any time. One that cannot say,
   *  or that refused a photo, is left alone for a minute, or each new photo would wait for it. @type {Promise<boolean> | null} */
  var _keeps = null;
  function keeps() {
    if (!_keeps) {
      _keeps = within(KEPT_WAIT, Promise.resolve().then(keptBucket).then((b) => !!b && b.persisted()));
      _keeps.then((yes) => { if (!yes) _keeps = null; }, doubt);
    }
    return _keeps;
  }
  function doubt() { _keeps = Promise.resolve(false); setTimeout(() => { _keeps = null; }, 60000); }
  /** `run` at the kept place; null, and it is not asked, where nothing was ever brought there. Rejects when it cannot be had.
   *  @template T @param {(p: Place) => T | Promise<T>} run @returns {Promise<T | null>} */
  function inKept(run) { return since() ? Promise.resolve(run(KEPT)) : Promise.resolve(null); }
  /**
   * `run` at both places in the same moment: the page may be gone in the next, and one place that refuses, or never answers (the old one after
   * a clearing), keeps nothing from the other. Rejects afterwards with what was refused.
   * @param {(p: Place) => Promise<any>} run
   * @returns {Promise<void>}
   */
  function both(run) {
    /** @type {any[]} */
    var bad = [];
    var miss = (e) => { bad.push(e); };
    return Promise.all([run(OLD).catch(miss), inKept(run).catch(miss)]).then(() => { if (bad.length) throw bad[0]; });
  }
  /** Where new media go: to the kept place once the second update is out, the browser has granted it, and the mark stands on the disk.
   *  @returns {Promise<Place>} */
  function home() {
    return NEW_ONES_KEPT ? keeps().then(async (yes) => {
      if (yes && !since()) { var bare = await remind(); if (!since()) begin(Date.now(), bare); }
      return yes && since() && Math.abs(Date.now() - since()) > KEPT_AFTER_MS ? KEPT : OLD;
    }).catch(() => OLD) : Promise.resolve(OLD);
  }

  /**
   * One transaction at a place; resolves with the result of the request `run` returns, once the transaction is done.
   * A write waits for the place's other writes and is committed explicitly as soon as it is queued (below); a `run`
   * that returns no request queues more as it goes, and commits by itself.
   * S2: it settles on the TRANSACTION, not on the request, whose success can come before a commit that then fails (a
   * full disk, a Clear All): waiting on the request alone, an import hung for good. At a full disk Safari's transaction
   * has no error of its own; the refused request has.
   * Every write takes all of the place's stores, so two tabs never have one open each: two at the moment of a kill, on whichever
   * stores, and Chromium throws the whole database away (above). In Chrome it is on the disk itself when it resolves: with the
   * power gone (a phone's empty battery) in the two seconds after Save, the entry stood there and its voice note could not be read.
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
      // An error is the end as well: closing the database, Chrome now and then tells a read by cursor or a write under way so, and never "abort".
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
   * Changes what a record says of itself. Read and written back in one transaction: a delete between the two would have been undone. The
   * same bytes, so a cached URL stays good, and in the place they stand in: the mover alone moves, and proves what it moved.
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
   * The record of an id. Both places are asked at once, for either may be gone, refuse or never answer: a photo is shown as soon as one
   * has it. Of a recording one may have the beginning only, so the other gets a moment, and the longer one is played. Null only when both
   * have said so, and the kept one once more: it may have been moved between the two questions.
   * Where nothing was ever brought to the kept place, the old one is asked alone, as ever. Before "missing" is said the other is asked
   * all the same, should that mark have been lost; one that is there and cannot say is no proof of it.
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
   * Every record of both places without its blob, each id once: what the kept one says, and the mark of a recording in no
   * entry if either has it (utils/media-move.js). The old place is read first, so that one moved meanwhile is met in the
   * kept one.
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
   * One transaction that lands every staged record into the live store —
   * clearing live first for an exact REPLACE, or leaving it intact for a
   * salvage MERGE — then empties staging. All-or-nothing either way: any
   * request failure aborts the transaction and live media rolls back.
   *
   * W7 (sweep 2026-10-13): `expected` is how many records the importer staged.
   * A REPLACE that finds any other number in staging (another tab's boot sweep
   * emptied it) turns into a MERGE inside the same transaction, so live media
   * is never cleared for a set that is no longer whole. Resolves with what
   * happened; the importer reports `landed` short of what it staged.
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
      // What the other place held is replaced too. The import has landed: what cannot be cleared there is named by no entry and goes with the sweep.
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
   * Clear one object store and settle only after its transaction commits.
   * @param {Place} p
   * @param {string} name
   * @returns {Promise<void>}
   */
  function clearStore(p, name) {
    return ask(p, (t) => t.objectStore(name).clear(), true);
  }

  return {
    /**
     * Start a fail-safe restore. Incoming records live in a separate IDB store,
     * so a truncated stream or quota failure cannot overwrite current media.
     * @returns {Promise<void>}
     */
    beginImportReplace: function() {
      return home().then((p) => clearStore(_staging = p, IMPORT_STORE));
    },

    /**
     * Durably stage one incoming media record without touching the live store.
     * Awaiting each transaction preserves the one-Blob-at-a-time stream bound.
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
     * Atomically replace the live media set with the fully staged import. IDB
     * transactions roll back the clear + every put together if any request or
     * the commit itself fails; the old user media therefore remains intact.
     * W7: pass how many records were staged; a staging that no longer holds
     * exactly that many is merged instead (live media kept).
     * @param {number} [expected]
     * @returns {Promise<{ mode: 'replace' | 'merge', landed: number }>}
     */
    commitImportReplace: function(expected) {
      return commitStaged(true, expected);
    },

    /**
     * Salvage commit: land the staged records into the live store BY ID without
     * clearing or pruning anything. Used when the import stream or manifest was
     * damaged — a partial restore merges what it could read and can never
     * delete existing media.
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
     * Insert a media record. Auto-generates id/created/size/mime when
     * absent. Pre-warms the URL cache on success so the next render is
     * instant. Rejects when blob/type is missing.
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
        // A full disk is full in both, and Chromium has two names for it (the second where the phone itself has no byte left).
        if (p === OLD || /^(Quota|Data)/.test(e && e.name)) throw e;
        // A kept place that cannot be had now: where they went before, and moved over later. A shorter one of this very take that
        // stands there stays: of the two the longer one is read, and a clearing leaves the other.
        doubt();
        return _put(OLD, rec);
      }));
    },

    /**
     * Read one record by id (full record including blob). Resolves null
     * when id is falsy or unknown.
     * @param {string | null | undefined} id
     * @returns {Promise<MediaRecord | null>}
     */
    get: function(id) {
      if (!id) return Promise.resolve(null);
      return find(id);
    },

    /**
     * Delete a record AND revoke its cached object URL. Idempotent.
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
     * Metadata for every record (no blobs). Cheap enough to call on
     * hub renders; expensive blobs load lazily via objectUrl().
     * @returns {Promise<MediaMetadata[]>}
     */
    list: rows,
    remind,

    /**
     * Media that is durable, marked, and referenced by no journal entry —
     * "unclaimed" in the journal-3 sense: bytes the user recorded and has
     * never been shown, because the entry that would have owned them never
     * saved. The Journal Hub offers each one back with Recover / Discard.
     *
     * Metadata only — no blobs. The banner needs `duration` and `created` to
     * render a row the user can tell apart, and nothing heavier.
     *
     * @param {string[]} referencedIds every mediaId any entry currently
     *   references. The marker alone is NOT authoritative (it can go stale if
     *   markLinked failed); marker AND unreferenced is.
     * @returns {Promise<MediaMetadata[]>}
     */
    unclaimed: function(referencedIds) {
      /** @type {Record<string, boolean>} */
      var set = {};
      (referencedIds || []).forEach((id) => { set[id] = true; });
      // A marked photo is one whose entry has not reached the disk yet; it is never offered back as a recording.
      // lw-data-13: a take kept while it recorded names the entry it was recorded in (draftFor), which offers it back.
      return rows().then((all) => {
        return all.filter((v) => v.unlinked === true && !set[v.id] && v.type !== 'image');
      });
    },

    /**
     * Drop the `unlinked` marker — the entry that owns this media has saved.
     *
     * BEST-EFFORT BY DESIGN, and it is worth knowing why that is safe: a
     * failed markLinked cannot lose data. The record keeps a stale marker, and
     * the only consequence is one spurious "unclaimed" banner row if that
     * entry is later deleted — because the authoritative test AND-s the marker
     * with the referenced set. Erring the other way (clearing the marker
     * before the entry is saved) would hand the record back to the sweep with
     * nothing standing between it and deletion.
     *
     * A record that no longer exists resolves quietly: the caller's job is
     * done either way.
     *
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
     * The entry each of these stood in was lost (the journal came back short): a recording is in no entry again, and is offered.
     * @param {string[]} ids
     * @returns {Promise<any>}
     */
    markLost: function(ids) { return Promise.all(ids.map((id) => remark(id, (rec) => rec.type !== 'image' && (rec.unlinked = true)))); },

    /**
     * The served native memo names (`sourceName`) of every stored record.
     * @returns {Promise<string[]>}
     */
    sourceNames: function() {
      // MED 4 (lw-engine-21): the served memo names already stored, so a native file whose handshake delete failed is
      // never recovered into a second record (utils/native-memo-recovery.js).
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
     * Whether every photo and voice note stands where Chrome's clearing does not reach, and new ones will. False or null when not.
     * @returns {Promise<boolean | null>}
     */
    allKept: function() {
      return home().then((p) => { return p === KEPT ? idsAt(OLD).then((left) => !left.length) : null; });
    },

    /**
     * For the mover (utils/media-move.js): `run` with both places, null where new ones do not go to the kept one.
     * @template T
     * @param {(old: Place, kept: Place, asked: typeof ask) => T | Promise<T>} run
     * @returns {Promise<T | null>}
     */
    places: function(run) { return home().then((p) => p === KEPT ? run(OLD, KEPT, ask) : null); },

    /**
     * Cached object URL for a media id. First call creates + caches the
     * URL; subsequent calls return the cached value. Resolves null when
     * id is unknown or createObjectURL throws.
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
     * objectUrl() for a block that shows or plays the media (W17): the URL is
     * HELD until releaseUrl(id), so the LRU cap and the memory trim never revoke
     * it under the block. The hold starts at once (before the URL resolves).
     * Pair every call with one releaseUrl(id).
     * @param {string | null | undefined} id
     * @returns {Promise<string | null>}
     */
    acquireUrl: function(id) {
      if (id) _holds.set(id, (_holds.get(id) || 0) + 1);
      return this.objectUrl(id);
    },

    /**
     * End one acquireUrl(id) hold. When the last goes the URL is an ordinary
     * cache entry again (evictable). Extra calls are harmless.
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
     * Hear about URLs revoked under their holders (delete, Clear All, an import
     * commit): fn(ids). A holder of one of them fetches a fresh URL (or learns the
     * media is gone). Returns the unsubscribe function.
     * @param {(ids: string[]) => void} fn
     * @returns {() => void}
     */
    subscribeUrls: function(fn) {
      _urlSubs.add(fn);
      return () => { _urlSubs.delete(fn); };
    },

    /**
     * TRIM: revoke every cached object URL and empty the LRU. Each entry pins
     * its decoded blob in heap, so this frees that memory on an OS memory-
     * pressure signal (Android MainActivity.onTrimMemory → window.__onTrimMemory).
     * Safe by construction — objectUrl() transparently re-creates a URL from IDB
     * on the next miss, so this is a CACHE DROP, not data loss. Returns the count
     * released (diagnostics). Never throws.
     * @returns {number}
     */
    releaseObjectUrls: function() {
      return _dropUrls(true);                       // W17: a held URL is on screen or playing
    },

    /**
     * Remove every blob NOT referenced by `referencedIds`. Returns the
     * count of removed records (for diagnostic logging). Used by the
     * orphan-cleanup pass on app start.
     *
     * STORE-2: the boot sweep snapshots `referencedIds` SYNCHRONOUSLY, but this
     * prune reads IDB asynchronously — a photo captured in that window is durable
     * in IDB yet absent from the snapshot, so deleting "ids not in the set" would
     * reclaim a just-taken photo (TOCTOU data loss). When `cutoffMs` is given (the
     * sweep start time), a record created AT/AFTER it is NEVER pruned: it is too
     * new to be a real orphan (it may be referenced by an entry that post-dates the
     * snapshot). We read id+`created` in ONE cursor pass, then delete via delete()
     * (which keeps the object-URL cache clean). Omitting cutoffMs keeps the legacy
     * "prune every unreferenced id" behavior.
     * `moreReferenced`, when given, is asked AFTER the scan and before any delete, and every id it names survives
     * too (review 11-26: the journal as stored, which holds a sibling PWA tab's saves this tab's memory lacks; a
     * record that tab linked during the scan is named there by then). If it rejects, nothing is deleted.
     * @param {string[]} referencedIds
     * @param {number} [cutoffMs]  sweep-start timestamp; records `created` >= this survive
     * @param {() => Promise<string[]>} [moreReferenced]
     * @param {(ids: string[], kept: string[] | null) => string[]} [mayDelete]  data-1: of the unreferenced ids, the ones that may go now;
     *   `kept` is every id in the kept place, null where there is none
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
          // `rec.unlinked` is the link-never-landed marker (see the header).
          // An unreferenced record carrying it is UNCLAIMED, not orphaned:
          // the bytes are real and the user has never been shown them, so it
          // is surfaced by the Hub banner rather than deleted here.
          // A marked PHOTO is not offered back (only recordings are): its entry never reached the disk, so once it
          // is a week older than the sweep it is an orphan like any other (review 11-26).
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
     * Compress an image File/Blob to a smaller JPEG suitable for storage.
     * Returns the compressed blob + computed dimensions. Caller `put`s
     * the result with type:'image'.
     *
     * EXIF: older Android WebViews do NOT auto-apply EXIF orientation
     * to `<img>`, so phone photos (orientation 6/8) would store sideways.
     * When createImageBitmap supports `imageOrientation:'from-image'`
     * we use it so the baked pixels are upright. Falls back to the
     * <img> path otherwise.
     *
     * journal-5: createImageBitmap used to be called with NO size hint, so
     * the decoder built the FULL-RESOLUTION bitmap before encodeFrom ever
     * got a chance to downscale it — a 50 MP phone shot (8160x6120,
     * ordinary for a current flagship) is 8160*6120*4 = ~191 MB of RGBA
     * momentarily alive in the renderer heap, on top of whatever the
     * journal editor + loaded corpora + object-URL cache already hold.
     * `resizeWidth` tells the decoder to build the SMALL bitmap directly
     * — giving only ONE of resizeWidth/resizeHeight is what keeps this
     * aspect-ratio-correct: per spec, the browser computes the other
     * dimension from the SOURCE's own aspect ratio (which it already knows
     * from the file header), not from anything this function guesses.
     * Passing BOTH would stretch/distort every non-square photo instead.
     *
     * journal-5 follow-up: that same spec sentence is why the hint SETS the
     * decode width rather than capping it. Handed a source narrower than
     * `maxDim`, the decoder UPSCALES to exactly `maxDim`, and encodeFrom
     * then reads the inflated bitmap as if it were the source: an 800x600
     * photo was stored 1600x1200 at ~3.1x its own bytes, all interpolated,
     * and a 1080x6000 stitched screenshot (6.5 Mpx, under the ceiling) was
     * inflated to 14.2 Mpx and then rejected by the ceiling below — a
     * backstop firing on an image the hint itself made oversized, with no
     * fallback because the failure is `terminal`.
     *
     * So the hint is applied only when the source's own header says it
     * cannot upscale: BOTH source dimensions at or above `maxDim`. That one
     * comparison is deliberately conservative about EXIF. With
     * `imageOrientation:'from-image'` an orientation 6/8 photo decodes with
     * its axes SWAPPED relative to the header, so a rule that picked an axis
     * ("hint the long edge") could hand `resizeWidth` a value larger than
     * the decoded width and upscale again. When both dimensions clear
     * `maxDim`, no swap can make `resizeWidth: maxDim` an upscale.
     *
     * The cost of being conservative is that an extreme aspect ratio whose
     * SHORT edge is under `maxDim` (a panorama, a long screenshot) decodes
     * un-hinted at its full size, then downscales on the canvas exactly as
     * it did before journal-5. Slower, never lossy, and never refused.
     *
     * THERE IS DELIBERATELY NO SIZE CEILING HERE (Architect, 2026-09-04).
     * journal-5 added one after the decode, and a post-decode ceiling cannot
     * prevent the allocation it exists to prevent — by the time
     * createImageBitmap resolves the RGBA is already spent, so rejecting
     * costs the reader their image and buys nothing. Pre-journal-5 this
     * function had no ceiling and accepted anything decodable, because the
     * draw below already scales by min(1, maxDim / max(w, h)): a bitmap that
     * decoded is a bitmap this can handle. A guard that actually prevents an
     * OOM has to run BEFORE the decode, off the header — which also makes
     * the EXIF orientation tag nearly free and removes the conservatism
     * above. That is journal-8, its own change, not folded in here.
     *
     * @param {File | Blob} fileOrBlob
     * @param {{ maxDim?: number, quality?: number }} [opts]
     *   maxDim defaults to 1600; quality defaults to 0.8.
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
          // journal-5: every failure below is about the DECODED bitmap or the
          // canvas/encode step, never about which createImageBitmap options
          // were used — retrying the decode with different options cannot
          // fix a zero-dimension bitmap or a missing 2D context any more than
          // the first attempt could. `terminal` tells
          // the two .catch() handlers downstream (the imageOrientation retry
          // and the <img>-fallback) to propagate these instead of treating
          // them like a decode failure worth retrying: a bitmap that decoded
          // and then failed the canvas step will fail imgPath()'s <img> decode
          // the same way, having paid for a second full-resolution decode
          // first.
          function fail(message) {
            cleanup && cleanup();
            var err = /** @type {any} */ (new Error(message));
            err.terminal = true;
            reject(err);
          }
          if (!w || !h) { fail('Image has zero dimensions'); return; }
          // journal-5 rejected here when w*h exceeded 4x a maxDim square. What
          // that line did was refuse an image AFTER its bitmap was already
          // allocated, so it never prevented the memory it named — and with
          // `terminal` set there was no fallback, so the attach was simply
          // dropped. The scale below handles any decodable bitmap. See the
          // doc comment: the real guard is pre-decode, filed as journal-8.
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

      // journal-5: resizeQuality 'high' is supported far below the chrome108
      // floor (native since Chromium 51) — no compat concern raising it from
      // the implicit default ('low').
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
              // imageOrientation option unsupported or decode failed — retry
              // without it, then fall back to the <img> path. The hint
              // DECISION carries over unchanged rather than being re-guessed:
              // it is what prevents the full-resolution decode, and losing
              // correct EXIF orientation on this rare fallback is a far
              // smaller cost than a 191 MB decode on the (likely still
              // orientation-capable) host that only balked at one option.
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
