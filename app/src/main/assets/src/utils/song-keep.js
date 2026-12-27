// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   song-keep — Songs of the Letters kept on this phone (K1; README 3.9, 6.3;
   work/04-hosting-offline-licensing.md section 5)
   ═══════════════════════════════════════════════════════════════════════
   "Keep on this phone" puts a song's mp3 on the phone so it plays with no
   signal. Two homes for the bytes, one API for every screen:

   - THE WEB (the PWA, any browser): the song sites are the page's own origin
     (Access-Control-Allow-Origin: * elsewhere), so the page fetches the mp3
     itself, checks it against the catalog's byte count, hashes it (SHA-256,
     crypto.subtle), writes it to the `offline-songs` IDB store (bundle-b's
     OfflineSongsStore), reads it back and hashes the stored copy again; a
     mismatch deletes the copy and tries once more. A kept song plays from
     URL.createObjectURL(blob) (media-src allows blob:), one URL alive at a
     time, revoked when the track changes. No service worker is involved.
   - THE ANDROID APP: the recording plays in ExoPlayer, outside the WebView,
     which cannot read a blob: URL. So the app keeps songs where it keeps the
     readings it downloads (listening item 8): the native OfflineAudioStore,
     which ExoPlayer and the WebView's <audio> both read from disk under the
     song's own URL. Its size is checked against the catalog here, once the
     file lands (a mismatch is removed and fetched once more).

   Sizes always come from the catalog's `b`, never from storage.estimate(),
   which is padded. Before a batch the free room is checked and a batch that
   cannot fit is refused early, in words ("Not enough room: needs 380 MB,
   212 MB free."). The first keep asks the browser to persist the origin's
   storage. An iPhone that has not added the app to its Home Screen cannot
   keep songs honestly (Safari clears a site's storage after about a week of
   not visiting it), so there the button says so instead.

   The LIST of kept ids is also written to vot-audio-library (`songKept`), so
   it rides the Settings backup; the bytes never do. After a restore the ids
   are there and the bytes are not: missing() names them, and the Kept list
   and Settings offer "Download your N songs again".

   A kept song keeps its words too (web): the service worker holds what it has
   fetched under /songs/lyrics/, so each file is asked for once (_keepWords).

   Downloads run one at a time, while the app is open.
   ═══════════════════════════════════════════════════════════════════════ */

import { songById, songAssetUrl, SONGS_HOST, SongCatalog, songsForKey, joinedSince, leadsOf } from './song-catalog.js';
import { isSongId, isSongUrl } from './audio-track.js';
import { OfflineAudio } from './offline-audio.js';
import { downloadsWait, onGateChange } from './download-gate.js';
import { askToKeepStorage } from './keep-storage.js';
import { phoneSize } from './format-bytes.js';

/** Permanent Rule 5's guard: a song is 2-7 MB; nothing larger is ever read into memory to be kept. */
const MAX_SONG_BYTES = 40e6;
/** The phone app keeps this much free beyond a download (OfflineAudioStore's SPACE_MARGIN). */
const NATIVE_MARGIN = 200 * 1024 * 1024;
export const IOS_TAB_TEXT = 'Add VOTReader to your Home Screen to download songs';
const OFFLINE_TEXT = 'You’re offline. Go online to download songs.';

/** @type {Set<() => void>} */
const _listeners = new Set();
let _version = 0;
let _loaded = false;
/** @type {Promise<void> | null} */
let _loading = null;
/** @type {Map<string, { blob: Blob, bytes: number, keptAt: number }>} the web's kept songs, by id */
const _kept = new Map();
/** @type {string[]} waiting to be kept (web) */
let _queue = [];
/** @type {string | null} being kept now (web) */
let _active = null;
/** @type {AbortController | null} */
let _abort = null;
/** The song being kept (web) was cancelled or removed: its fetch abort covers only the download (sweep W64). */
let _halted = false;
/** The song on its way was stopped for mobile data (Download only on Wi-Fi, ra6): it goes back to the head of the queue. */
let _held = false;
/** @type {(() => void) | null} */
let _unhookGate = null;
/** Stop stamps (W64 refuter round 2): a keep waits (the store read, the room check) before its songs are queued, out
 *  of every list Cancel or Remove all reads; it drops a song stopped since it began. */
let _stopSeq = 0;
let _allStoppedAt = 0;
const _stoppedAt = new Map();
/** @type {Map<string, string>} id → why the last try failed (network | size | check | space) */
const _failed = new Map();
/** @type {Map<string, string>} a refusal, per asking surface */
const _notes = new Map();
/** @type {Map<string, string>} id → the surface that asked to keep it (web): a keep that fails says why there */
const _askedBy = new Map();
/** @type {{ id: string, url: string } | null} the one object URL alive */
let _live = null;
let _nativeHooked = false;
/** @type {{ v: number, map: Map<string, { url: string, bytes: number, savedAt: number }> } | null} */
let _nativeIndex = null;
/** @type {Set<string>} native songs already fetched a second time after a size mismatch */
const _retried = new Set();
/** @type {Set<string>} native songs this build has already listed in songKept */
const _listed = new Set();
/** @type {Set<string>} native songs being removed for a size mismatch */
const _dropping = new Set();
/** @type {Set<string>} ...to be fetched again once they are gone */
const _redo = new Set();
let _inNative = false;

const _g = () => /** @type {any} */ (globalThis);
const _store = () => _g().OfflineSongsStore || null;
const _library = () => _g().AudioLibraryStore || null;

function _notify() {
  _version++;
  for (const cb of _listeners) {
    try { cb(); } catch (e) { console.warn('[song-keep] subscriber threw', e); }
  }
}

/** @returns {boolean} the Android app keeps songs natively */
function _native() {
  return OfflineAudio.native();
}

/** @param {unknown} url @returns {string} the song id of a shard URL, or '' */
function _idOfUrl(url) {
  if (!isSongUrl(url)) return '';
  const m = /\/([0-9a-f]{12})\.mp3$/.exec(String(url));
  return m ? m[1] : '';
}

/** The phone app's kept songs, by id (rebuilt when its downloads change). */
function _nativeSongs() {
  const v = OfflineAudio.getVersion();
  if (_nativeIndex && _nativeIndex.v === v) return _nativeIndex.map;
  /** @type {Map<string, { url: string, bytes: number, savedAt: number }>} */
  const map = new Map();
  for (const it of OfflineAudio.songItems()) {
    const id = _idOfUrl(it.url);
    if (id) map.set(id, { url: it.url, bytes: it.bytes, savedAt: it.savedAt });
  }
  _nativeIndex = { v, map };
  return map;
}

/**
 * The phone app's songs on their way (queued or downloading in its store), found by URL, so one the catalog no longer
 * names still stops. @returns {Map<string, string>} id → URL
 */
function _nativeOnTheirWay() {
  /** @type {Map<string, string>} */
  const map = new Map();
  for (const url of OfflineAudio.songsOnTheirWay()) {
    const id = _idOfUrl(url);
    if (id) map.set(id, url);
  }
  return map;
}

/**
 * The phone app's downloads changed: list the songs that landed in songKept (the backup's list). A song whose size
 * is not the catalog's is removed and, once it is gone, fetched once more (a second mismatch is a failure).
 */
function _onNative() {
  if (_inNative) return;   // a remove or download below notifies synchronously
  _inNative = true;
  try {
    const songs = _nativeSongs();
    /** @type {string[]} */
    const landed = [];
    for (const [id, it] of songs) {
      if (_dropping.has(id)) continue;
      const s = songById(id);
      if (s && s.b > 0 && it.bytes > 0 && it.bytes !== s.b) {
        _dropping.add(id);
        if (_retried.has(id)) _failed.set(id, 'size'); else { _retried.add(id); _redo.add(id); }
        OfflineAudio.remove([it.url]);
        continue;
      }
      if (!_listed.has(id)) { _listed.add(id); landed.push(id); }
    }
    for (const id of [..._listed]) if (!songs.has(id)) _listed.delete(id);
    for (const id of [..._dropping]) {
      if (songs.has(id)) continue;
      _dropping.delete(id);
      const s = _redo.delete(id) ? songById(id) : null;
      if (s) OfflineAudio.download([_nativeItem(s)]);
    }
    const lib = _library();
    if (landed.length && lib && typeof lib.setSongsKept === 'function') {
      const known = typeof lib.songKept === 'function' ? lib.songKept() : [];
      const fresh = landed.filter((id) => known.indexOf(id) < 0);
      if (fresh.length) lib.setSongsKept(fresh, true);
    }
  } finally { _inNative = false; }
  _notify();
}

function _hookNative() {
  if (_nativeHooked || !_native()) return;
  _nativeHooked = true;
  OfflineAudio.subscribe(_onNative);
  _onNative();
}

/** @param {any} s a catalog song @returns {{ url: string, key: string, title: string }} */
function _nativeItem(s) {
  return { url: songAssetUrl(s), key: 'song:' + s.id, title: (s.t || 'Song') + (s.v ? ' · ' + s.v : '') };
}

/** Read the web's kept songs once (IDB hands back Blob handles, not bytes). @returns {Promise<void>} */
function _ensureLoaded() {
  if (_loaded || _native()) return Promise.resolve();
  if (_loading) return _loading;
  const st = _store();
  if (!st || typeof st.all !== 'function') return Promise.resolve();
  // A new copy a closed tab left half-way goes first (lw-data-24b); the kept copies stand.
  const drop = () => (typeof st.dropStaged === 'function' ? Promise.resolve(st.dropStaged()).catch(() => {}) : undefined);
  _loading = Promise.resolve().then(drop).then(() => st.all()).then((list) => {
    for (const rec of Array.isArray(list) ? list : []) {
      if (rec && isSongId(rec.id) && !_kept.has(rec.id)) _kept.set(rec.id, { blob: rec.blob, bytes: rec.bytes, keptAt: rec.keptAt });
    }
    _loaded = true;
    window.addEventListener('vot-new-door', _readAgain);
    _notify();
    _refreshChanged();
  }, () => { _loading = null; });
  return _loading;
}

/** Safari ended its storage process and every song held here with it (stores/storage-door.js): their bytes anew. */
function _readAgain() {
  _live = null;
  Promise.resolve().then(() => _store().all()).then((/** @type {any[]} */ list) => {
    for (const { id, blob } of list) { const k = _kept.get(id); if (k) k.blob = blob; }
  }).catch(() => { /* not opened again: they play from the internet */ });
}

/** @returns {boolean} this display is an installed app (Home Screen / standalone) */
function _standalone() {
  try {
    if (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches) return true;
  } catch (_e) { /* no media queries */ }
  return /** @type {any} */ (navigator).standalone === true;
}

/**
 * Can this phone keep songs? 'ok'; 'ios-tab' (an iPhone or iPad in a Safari tab: add to Home Screen first);
 * 'none' (a browser without IndexedDB, fetch or crypto.subtle).
 * @returns {'ok' | 'ios-tab' | 'none'}
 */
function availability() {
  if (_native()) return 'ok';
  if (typeof navigator === 'undefined' || typeof indexedDB === 'undefined' || typeof fetch !== 'function'
    || typeof Blob === 'undefined' || !_store()) return 'none';
  const subtle = typeof crypto !== 'undefined' && crypto ? crypto.subtle : null;
  if (!subtle || typeof subtle.digest !== 'function') return 'none';
  // navigator.standalone exists only on iOS Safari; there a site's storage is cleared after about a week unused.
  if (typeof (/** @type {any} */ (navigator)).standalone === 'boolean' && !_standalone()) return 'ios-tab';
  return 'ok';
}

/** @param {unknown} id @returns {boolean} this song plays with no signal */
function isKept(id) {
  if (!isSongId(id)) return false;
  if (_native()) { _hookNative(); return _nativeSongs().has(/** @type {string} */ (id)); }
  if (!_loaded) void _ensureLoaded();
  return _kept.has(/** @type {string} */ (id));
}

/** @returns {string[]} the kept songs' ids, newest first */
function keptIds() {
  if (_native()) {
    _hookNative();
    return [..._nativeSongs().entries()].sort((a, b) => b[1].savedAt - a[1].savedAt).map((e) => e[0]);
  }
  if (!_loaded) void _ensureLoaded();
  return [..._kept.entries()].sort((a, b) => b[1].keptAt - a[1].keptAt).map((e) => e[0]);
}

/** @param {unknown} id @returns {'kept' | 'keeping' | 'queued' | 'failed' | 'none'} */
function statusOf(id) {
  if (!isSongId(id)) return 'none';
  const sid = /** @type {string} */ (id);
  if (isKept(sid)) return 'kept';
  if (_native()) {
    const s = songById(sid);
    const url = s ? songAssetUrl(s) : '';
    const st = url ? OfflineAudio.statusOf(url) : 'none';
    if (st === 'downloading') return 'keeping';
    if (st === 'queued') return 'queued';
    if (st === 'failed' || _failed.has(sid)) return 'failed';
    return 'none';
  }
  if (_active === sid) return 'keeping';
  if (_queue.indexOf(sid) >= 0) return 'queued';
  if (_failed.has(sid)) return 'failed';
  return 'none';
}

/**
 * The size of songs as the catalog states it (a kept song the catalog no longer lists counts its own bytes).
 * @param {string[]} ids @returns {number}
 */
function bytesOf(ids) {
  let n = 0;
  for (const id of ids) {
    const s = songById(id);
    if (s && s.b > 0) { n += s.b; continue; }
    const web = _kept.get(id);
    const nat = _native() ? _nativeSongs().get(id) : null;
    n += (web && web.bytes) || (nat && nat.bytes) || 0;
  }
  return n;
}

/**
 * Where a set of songs stands: how many, how many kept, how many on their way, how many failed, and the bytes of
 * all of them and of what is not kept yet.
 * @param {string[]} ids
 */
function progressOf(ids) {
  const list = [...new Set((Array.isArray(ids) ? ids : []).filter(isSongId))];
  let kept = 0;
  let busy = 0;
  let failed = 0;
  /** @type {string[]} */
  const todo = [];
  for (const id of list) {
    const st = statusOf(id);
    if (st === 'kept') kept++;
    else if (st === 'keeping' || st === 'queued') busy++;
    else { if (st === 'failed') failed++; todo.push(id); }
  }
  return { total: list.length, kept, busy, failed, bytes: bytesOf(list), needBytes: bytesOf(todo) };
}

/** Room left for songs, in bytes, or -1 when this browser cannot say. @returns {Promise<number>} */
async function _room() {
  if (_native()) {
    // lw-data-10: from the phone now, not the mirror read at boot: a disk that filled since let a keep through,
    // and the phone held it for room with "Keeping…" and no end.
    if (typeof OfflineAudio.refresh === 'function') OfflineAudio.refresh();
    const free = OfflineAudio.freeBytes();
    return free >= 0 ? Math.max(0, free - NATIVE_MARGIN) : -1;
  }
  try {
    const st = typeof navigator !== 'undefined' ? navigator.storage : null;
    if (!st || typeof st.estimate !== 'function') return -1;
    const est = await st.estimate();
    const quota = Number(est && est.quota);
    const usage = Number(est && est.usage) || 0;
    return quota > 0 ? Math.max(0, quota - usage) : -1;
  } catch (_e) { return -1; }
}

/** "3.4 MB", "64 MB", "3.8 GB" (decimal units, as a phone's storage screen shows them). @param {number} n */
export const formatSongBytes = (n) => phoneSize(n) || '0 MB';

/** @param {string} key @param {string} text @returns {{ ok: boolean, text: string }} */
function _say(key, text) {
  if (key) { if (text) _notes.set(key, text); else _notes.delete(key); }
  _notify();
  return { ok: !text, text };
}

/**
 * Keep songs on this phone. `key` names the surface asking, so a refusal shows beside the button that asked.
 * Resolves { ok, text }: text is the refusal in words when nothing was started.
 * @param {string[]} ids @param {string} [key]
 * @returns {Promise<{ ok: boolean, text: string }>}
 */
async function keep(ids, key = '') {
  const began = _stopSeq;
  const avail = availability();
  if (avail === 'ios-tab') return _say(key, IOS_TAB_TEXT + '.');
  if (avail === 'none') return _say(key, 'This browser can’t download songs into the app.');
  await _ensureLoaded();
  _hookNative();
  const seen = new Set();
  const todo = [];
  for (const id of Array.isArray(ids) ? ids : []) {
    if (!isSongId(id) || seen.has(id)) continue;
    seen.add(id);
    const s = songById(id);
    if (!s || s.hid || !s.sh || !(s.b > 0) || s.b > MAX_SONG_BYTES || !songAssetUrl(s)) continue;
    const st = statusOf(id);
    if (st === 'none' || st === 'failed') todo.push(s);
  }
  if (!todo.length) return _say(key, '');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return _say(key, OFFLINE_TEXT);
  const need = todo.reduce((n, s) => n + s.b, 0);
  const room = await _room();
  if (room >= 0 && need > room) {
    return _say(key, 'Not enough room: needs ' + formatSongBytes(need) + ', ' + formatSongBytes(room) + ' free.');
  }
  // Cancelled, removed or swept by Remove all while this keep waited: those songs do not start.
  if (_allStoppedAt > began) return _say(key, '');
  for (let i = todo.length - 1; i >= 0; i--) if ((_stoppedAt.get(todo[i].id) || 0) > began) todo.splice(i, 1);
  if (!todo.length) return _say(key, '');
  for (const s of todo) _failed.delete(s.id);
  if (_native()) {
    for (const s of todo) _retried.delete(s.id);
    OfflineAudio.download(todo.map(_nativeItem));
    return _say(key, '');
  }
  // The first keep asks the browser not to clear this app's storage when space runs low.
  if (!_kept.size) void askToKeepStorage();
  for (const s of todo) {
    if (key) _askedBy.set(s.id, key);
    if (_queue.indexOf(s.id) < 0 && _active !== s.id) _queue.push(s.id);
  }
  _say(key, '');
  void _pump();
  return { ok: true, text: '' };
}

/** Kept songs fetched again this run because their file changed (lw-data-24.9): each at most once per start. */
const _refreshTried = new Set();

/** lw-data-24b (review LOW 4): a new copy that failed, by song id -> the catalog size it was tried at. Not tried again,
 *  across starts, until the catalog says another size (a size that is simply wrong cost a download every start). */
const REFRESH_FAILED_KEY = 'vot-song-refresh-tried';
/** @returns {Record<string, number>} */
function _refreshFailed() {
  try {
    const v = JSON.parse(localStorage.getItem(REFRESH_FAILED_KEY) || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch (_e) { return {}; }
}
/** @param {string} id */
function _noteRefreshFailed(id) {
  const s = songById(id);
  if (!s || !(s.b > 0)) return;
  /** @type {Record<string, number>} */ const out = {};
  for (const [k, b] of Object.entries(_refreshFailed())) if (_kept.has(k)) out[k] = b;   // only kept songs stay listed
  out[id] = Number(s.b);
  try { localStorage.setItem(REFRESH_FAILED_KEY, JSON.stringify(out)); } catch (_e) { /* tried again next start */ }
}

/**
 * A kept song whose stored size is not the catalog's was uploaded again (re-tagged, re-cut): the phone app removes it
 * and fetches it again (_onNative). The web fetches it again quietly: the old copy stays kept and plays until the new
 * one is stored and checked, and one that fails leaves it as it was. Once per start, so a catalog that disagrees with
 * its own file costs one try, not one each time it is read. Wi-Fi only and the queue order are keep()'s.
 */
function _refreshChanged() {
  if (_native() || !_loaded || !SongCatalog.loaded || availability() !== 'ok') return;
  void _keepWords();
  let n = 0;
  const failed = _refreshFailed();
  for (const [id, rec] of _kept) {
    const s = songById(id);
    if (!s || s.hid || !s.sh || !(s.b > 0) || s.b > MAX_SONG_BYTES || !songAssetUrl(s)) continue;
    if (!(rec.bytes > 0) || rec.bytes === s.b || _refreshTried.has(id) || _active === id || _queue.indexOf(id) >= 0) continue;
    if (failed[id] === s.b) continue;
    _refreshTried.add(id);
    _queue.push(id);
    n++;
  }
  if (n) void _pump();
}

/** Kept songs whose words are on the phone, or were asked for this run. */
const _worded = new Set();

/**
 * The words of the kept songs, a few KB each, those kept before this was built among them: one at a time, what the
 * worker holds already is not asked for again. No answer (no signal) ends it until the catalog comes again.
 */
async function _keepWords() {
  if (!navigator.serviceWorker || !navigator.serviceWorker.controller || downloadsWait()) return;
  for (const id of _kept.keys()) {
    const s = songById(id);
    if (!s || s.hid || !(s.lyr > 0) || _worded.has(id)) continue;
    _worded.add(id);
    const url = SONGS_HOST.origin + '/songs/lyrics/' + id + '.json';
    try { if (!await caches.match(url)) await fetch(url, { credentials: 'omit' }); } catch (_e) { _worded.delete(id); return; }
  }
}

/** One version of each song of a list: what is on this phone before any other, so a list that is all here stays all here
 *  when the catalog leads a song with another version. @param {import('./song-catalog.js').Song[]} list every version */
export const oneOfEach = (list) => leadsOf(list.filter((s) => _kept.has(s.id)).concat(list));

/**
 * Kept playlists that grow (songs-sort slice 2, the keep sheet's "Keep new songs as they join"): each kept set with
 * the switch on keeps its songs first seen after the day it was kept (one of each, or every version, as it was kept).
 * Runs when a catalog arrives; the Wi-Fi rule and the room check are keep()'s as for any keep. A song that leaves a
 * set stays on the phone (Corbin 10-23: never delete unasked).
 * @returns {number} how many songs it asked to keep
 */
function keepGrowingSets() {
  const lib = _library();
  if (!lib || typeof lib.songSets !== 'function' || availability() !== 'ok') return 0;
  let n = 0;
  for (const r of lib.songSets()) {
    if (!r || !r.grow) continue;
    const list = songsForKey(r.k, false);
    const ids = joinedSince(r.all ? list : oneOfEach(list), r.at).map((s) => s.id).filter((id) => statusOf(id) === 'none');
    if (!ids.length) continue;
    n += ids.length;
    void keep(ids, 'keep-set-' + r.k);
  }
  return n;
}

let _growHooked = false;
/** Once: a catalog that arrives (or changes) gives the growing playlists their new songs, after it settles. */
function _hookGrow() {
  if (_growHooked || typeof SongCatalog.subscribe !== 'function') return;
  _growHooked = true;
  SongCatalog.subscribe(() => { setTimeout(() => { if (SongCatalog.loaded) { keepGrowingSets(); _refreshChanged(); } }, 0); });
}
_hookGrow();

/** The free room keeping can use, in bytes (-1 when the browser will not say). @returns {Promise<number>} */
function roomLeft() { return _room(); }

/** A song download with no bytes this long is given up (the recordings queue's STALL_MS, offline-audio-web.js). */
const STALL_MS = 30000;
let _stallMs = STALL_MS;

/** An abort that is the listener's (Cancel, mobile data), not a stall. */
function _abortError() {
  const e = new Error('cancelled');
  e.name = 'AbortError';
  return e;
}

/**
 * Fetch a song's bytes, given up after _stallMs with none coming (lw-data-24.6): a body that stopped without an error
 * held the keep for good, and the queue behind it. Only time the page was running counts (a late tick: the page was
 * frozen in the background, where no chunk could come either). A stall throws 'stalled'; the listener's abort stays
 * an AbortError; a refused answer resolves null.
 * @param {string} url @param {AbortController | null} ctl
 * @returns {Promise<ArrayBuffer | null>}
 */
async function _download(url, ctl) {
  let last = Date.now();
  let tick = last;
  let stalled = false;
  const every = Math.max(10, Math.min(5000, Math.floor(_stallMs / 3)));
  const watch = setInterval(() => {
    const now = Date.now();
    if (now - tick > Math.max(1000, every * 2)) last = now;
    tick = now;
    if (now - last >= _stallMs && ctl && !ctl.signal.aborted) { stalled = true; ctl.abort(); }
  }, every);
  try {
    const res = await fetch(url, { credentials: 'omit', cache: 'no-store', signal: ctl ? ctl.signal : undefined });
    last = Date.now();
    if (!res.ok) return null;
    if (!res.body || typeof res.body.getReader !== 'function') return await res.arrayBuffer();
    const reader = res.body.getReader();
    // A body the abort does not reach (it is not always ended by it) is cancelled, so its read gives up too.
    const cut = () => { try { void reader.cancel(); } catch (_e) { /* done already */ } };
    if (ctl) ctl.signal.addEventListener('abort', cut, { once: true });
    /** @type {Uint8Array[]} */
    const parts = [];
    let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      n += value.byteLength;
      last = Date.now();
    }
    if (ctl) ctl.signal.removeEventListener('abort', cut);
    if (ctl && ctl.signal.aborted) throw stalled ? new Error('stalled') : _abortError();
    const out = new Uint8Array(n);
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.byteLength; }
    return out.buffer;
  } catch (e) {
    throw stalled ? new Error('stalled') : e;
  } finally {
    clearInterval(watch);
  }
}

/** @param {ArrayBuffer} buf @returns {Promise<string>} lowercase hex SHA-256 */
async function _sha256(buf) {
  const digest = await crypto.subtle.digest('SHA-256', buf);
  let hex = '';
  for (const b of new Uint8Array(digest)) hex += (b < 16 ? '0' : '') + b.toString(16);
  return hex;
}

/**
 * Keep one song (web): fetch, check the bytes against the catalog, hash, store, read back, hash the stored copy.
 * A mismatch anywhere deletes the copy and tries once more; a second mismatch throws.
 * @param {string} id
 */
async function _keepOne(id) {
  const s = songById(id);
  const url = s ? songAssetUrl(s) : '';
  const expected = s ? Number(s.b) : 0;
  const st = _store();
  if (!url || !(expected > 0) || expected > MAX_SONG_BYTES || !st) throw new Error('network');
  // lw-data-24b (review MED 1): a kept song's new copy (lw-data-24.9) is stored and checked under its own key, and
  // only then written over the kept one: a failed check, a stall or a closed tab leaves the kept copy as it was.
  const again = _kept.has(id) && typeof st.stagedId === 'function';
  const key = again ? st.stagedId(id) : id;
  // Cancelled or removed on its way (sweep W64): the abort reaches only the download, so after every wait the keep
  // asks again, and a copy it already stored goes. Else it came back as kept and on the backup's list, and a remove
  // during the store (its delete before the read-back) fetched it all again.
  const stop = async (/** @type {boolean} */ stored) => {
    if (stored) { try { await st.delete(key); } catch (_e) { /* gone already */ } }
    const e = new Error('cancelled');
    e.name = 'AbortError';
    throw e;
  };
  try {
    await _storeChecked(id, key, url, expected, st, stop);
  } finally {
    if (again) { try { await st.delete(key); } catch (_e) { /* the next start clears it */ } }
  }
}

/**
 * The download, check and store of _keepOne, under `key` (the song's id, or a kept song's staged key).
 * @param {string} id @param {string} key @param {string} url @param {number} expected @param {any} st
 * @param {(stored: boolean) => Promise<never>} stop
 */
async function _storeChecked(id, key, url, expected, st, stop) {
  for (let attempt = 0; attempt < 2; attempt++) {
    if (_halted) await stop(false);
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    _abort = ctl;
    /** @type {ArrayBuffer | null} */
    let buf;
    try {
      buf = await _download(url, ctl);
    } catch (e) {
      if (_halted) await stop(false);
      // A stall is tried once more, as a wrong size is; the second one fails the keep.
      if (e && /** @type {any} */ (e).message === 'stalled' && !attempt) continue;
      throw e;
    }
    if (_halted) await stop(false);
    if (!buf) throw new Error('network');
    if (buf.byteLength !== expected) { if (attempt) throw new Error('size'); continue; }
    const sha = await _sha256(buf);
    if (_halted) await stop(false);
    const keptAt = Date.now();
    const blob = new Blob([buf], { type: 'audio/mpeg' });
    buf = null;   // free the ~10 MB ArrayBuffer before IDB put + read-back verification
    /** @param {string} k */
    const putAt = async (k) => {
      try {
        await st.put({ id: k, blob, bytes: expected, sha256: sha, keptAt });
      } catch (e) {
        if (_halted) await stop(false);
        const quota = !!(e && /** @type {any} */ (e).name === 'QuotaExceededError');
        throw new Error(quota ? 'space' : 'check');
      }
    };
    await putAt(key);
    if (_halted) await stop(true);
    let back = await st.get(key);
    const good = !!back && back.blob.size === expected && (await _sha256(await back.blob.arrayBuffer())) === sha;
    if (_halted) await stop(true);
    if (!good) {
      try { await st.delete(key); } catch (_e) { /* the next try overwrites it */ }
      if (attempt) throw new Error('check');
      continue;
    }
    if (key !== id) {
      // Checked: now over the kept copy (one write; a refused one leaves the kept copy whole).
      await putAt(id);
      if (_halted) { try { await st.delete(id); } catch (_e) { /* gone already */ } await stop(false); }
      const at = await st.get(id);
      const atGood = !!at && at.blob.size === expected && (await _sha256(await at.blob.arrayBuffer())) === sha;
      if (!atGood) {
        if (attempt) throw new Error('check');
        continue;
      }
      back = at;
    }
    const again = _kept.has(id);   // a new copy of a kept song (lw-data-24.9): already on the backup's list
    _kept.set(id, { blob: /** @type {any} */ (back).blob, bytes: expected, keptAt });
    const lib = _library();
    if (!again && lib && typeof lib.setSongsKept === 'function') lib.setSongsKept([id], true);
    void _keepWords();
    return;
  }
}

/**
 * Download only on Wi-Fi (ra6, download-gate.js): on mobile data the web's queue waits, and the song on its way stops
 * and waits at the head of it; back on Wi-Fi the queue goes on. The phone app's store gates its own downloads.
 */
function _onGate() {
  if (downloadsWait()) {
    if (_active && !_halted && !_held) {
      _held = true;
      if (_abort) { try { _abort.abort(); } catch (_e) { /* done already */ } }
    }
  } else void _pump();
  _notify();
}

/** @returns {boolean} songs to keep wait for Wi-Fi now */
function waiting() {
  if (_native()) return OfflineAudio.waiting();
  // A kept song's quiet new copy (lw-data-24.9) is nothing the listener waits on.
  return _queue.some((id) => !_kept.has(id)) && downloadsWait();
}

/**
 * A keep that failed says why beside the button that asked (lw-data-10): the row went back to its Keep button with
 * not a word. A full disk (the estimate let the keep start; the disk refused the put) also stops the songs still
 * waiting: each would be fetched whole, megabytes at a time, only to be refused the same way.
 * @param {string} id @param {string} why
 */
function _failNote(id, why) {
  const key = _askedBy.get(id);
  if (why === 'space') {
    const left = _queue.splice(0);
    const keys = new Set(key ? [key] : []);
    for (const q of left) { const k = _askedBy.get(q); if (k) keys.add(k); _askedBy.delete(q); }
    const n = 1 + left.length;
    const text = 'Not enough room: ' + (n > 1 ? n + ' songs' : 'the song') + ' didn’t download. Free some space, then try again.';
    for (const k of keys) _notes.set(k, text);
  } else if (key && !_notes.has(key)) {
    _notes.set(key, 'A song didn’t download. Tap Download to try again.');
  }
}

/** Keep the next waiting song (web), one at a time. */
async function _pump() {
  if (_active || !_queue.length) return;
  if (!_unhookGate) _unhookGate = onGateChange(_onGate);
  if (downloadsWait()) { _notify(); return; }
  const id = /** @type {string} */ (_queue.shift());
  _active = id;
  _halted = false;
  _held = false;
  _notify();
  try {
    await _keepOne(id);
    _failed.delete(id);
  } catch (e) {
    // A store call or hash that rejects after a Cancel or remove skips the keep's own halt checks: it is the cancel
    // all the same, and a copy already stored goes (W64 refuter round 1).
    const aborted = _halted || !!(e && /** @type {any} */ (e).name === 'AbortError');
    if (_halted) { const st = _store(); if (st) { try { await st.delete(id); } catch (_e) { /* gone already */ } } }
    // Stopped for mobile data, not cancelled: it waits at the head of the queue for Wi-Fi.
    else if (_held && aborted) _queue.unshift(id);
    const why = e && /** @type {any} */ (e).message ? String(/** @type {any} */ (e).message) : 'network';
    // A new copy of a kept song that failed: the old one stays kept and plays (lw-data-24.9). One whose file is wrong
    // (its size, its stored check) is not tried again until the catalog's size changes (lw-data-24b); a network drop
    // or a stall says nothing about the file, so the next start tries it again (lw-data-24c).
    if (!aborted && _kept.has(id) && (why === 'size' || why === 'check')) _noteRefreshFailed(id);
    if (!aborted && !_kept.has(id)) {
      _failed.set(id, why);
      _failNote(id, why);
    }
  } finally {
    // One waiting again at the head of the queue (Wi-Fi) still answers to the button that asked.
    if (_queue.indexOf(id) < 0) _askedBy.delete(id);
    _active = null;
    _abort = null;
    _halted = false;
    _held = false;
    _notify();
  }
  if (_queue.length) void _pump();
}

/** Stop keeping `ids` (what waits comes off at once; the one on its way stops). @param {string[]} ids */
function cancel(ids) { _cancel(ids, false); }

/**
 * @param {string[]} ids
 * @param {boolean} kept  a kept song's new copy on its way stops too (Remove); a Cancel leaves it, as its stop deletes
 *   what is stored under the song, the kept copy (lw-data-24.9)
 */
function _cancel(ids, kept) {
  const set = new Set(Array.isArray(ids) ? ids : []);
  for (const id of set) _stoppedAt.set(id, ++_stopSeq);
  if (_native()) {
    const busy = _nativeOnTheirWay();
    const urls = [];
    for (const id of set) { const url = busy.get(id); if (url) urls.push(url); }
    if (urls.length) OfflineAudio.cancel(urls);
    return;
  }
  _queue = _queue.filter((id) => !set.has(id) || (!kept && _kept.has(id)));
  if (_active && set.has(_active) && (kept || !_kept.has(_active))) {
    _halted = true;   // past the download, the keep stops at its next wait (W64)
    if (_abort) { try { _abort.abort(); } catch (_e) { /* done already */ } }
  }
  _notify();
}

/** Take songs off this phone (their bytes and their place on the backup's list). @param {string[]} ids */
async function remove(ids) {
  const list = [...new Set((Array.isArray(ids) ? ids : []).filter(isSongId))];
  if (!list.length) return;
  _cancel(list, true);
  const lib = _library();
  if (lib && typeof lib.setSongsKept === 'function') lib.setSongsKept(list, false);
  if (_native()) {
    const songs = _nativeSongs();
    const urls = list.map((id) => { const it = songs.get(id); return it ? it.url : ''; }).filter(Boolean);
    if (urls.length) OfflineAudio.remove(urls);
    _notify();
    return;
  }
  // A cold start's stored list may still be on its way: it lands first, or it brought the song back after (W64
  // refuter round 3).
  await _ensureLoaded();
  const st = _store();
  for (const id of list) {
    _kept.delete(id);
    _failed.delete(id);
    // The object URL of a song still playing stays alive until the track changes.
    if (st) { try { await st.delete(id); } catch (_e) { /* gone already */ } }
  }
  _notify();
}

/** Every kept song off this phone, and nothing more on its way. */
async function removeAll() {
  _allStoppedAt = ++_stopSeq;
  await _ensureLoaded();   // what a cold start's stored list holds is kept too (W64 refuter round 3)
  // The songs on their way are not kept yet (keptIds), but "remove all" takes them too: remove() stops them and takes
  // them off the backup's list (W64). In the phone app they wait in its store, not in this page's queue: left out,
  // they went on downloading and came back as kept when they landed (sweep v037).
  const busy = _native() ? [..._nativeOnTheirWay().keys()] : _queue.concat(_active ? [_active] : []);
  return remove(keptIds().concat(busy));
}

/**
 * Songs the backup lists as kept that are not on this phone (after a restore, or storage the browser cleared) and
 * that the catalog still shares. [] until the catalog is in.
 * @returns {string[]}
 */
function missing() {
  const lib = _library();
  if (!SongCatalog.loaded || !lib || typeof lib.songKept !== 'function') return [];
  if (!_native() && !_loaded) { void _ensureLoaded(); return []; }
  return lib.songKept().filter((id) => {
    const s = songById(id);
    return !!s && !s.hid && !!s.sh && s.b > 0 && statusOf(id) !== 'kept';
  });
}

/**
 * The playable URL of a kept song on the web: an object URL of its stored bytes, ONE alive at a time (asking for
 * another song's revokes the last). '' when it is not kept here, and always in the phone app (native reads the file).
 * @param {unknown} id @returns {string}
 */
function objectUrlFor(id) {
  if (_native() || !isSongId(id) || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return '';
  const rec = _kept.get(/** @type {string} */ (id));
  if (!rec) return '';
  if (_live && _live.id === id) return _live.url;
  const url = URL.createObjectURL(rec.blob);
  const old = _live;
  _live = { id: /** @type {string} */ (id), url };
  if (old) _revokeLater(old.url);
  return url;
}

/** The track moved off a kept song: let its object URL go. */
function releaseObjectUrl() {
  if (!_live) return;
  _revokeLater(_live.url);
  _live = null;
}

/** @param {string} url */
function _revokeLater(url) {
  // After the element has moved to its next source.
  setTimeout(() => { try { URL.revokeObjectURL(url); } catch (_e) { /* gone */ } }, 1000);
}

/** The refusal last shown for a surface, or ''. @param {string} key */
function noteFor(key) {
  return _notes.get(key) || '';
}

export const SongKeep = {
  keepGrowingSets,
  roomLeft,
  /** @param {() => void} cb @returns {() => void} */
  subscribe(cb) {
    _listeners.add(cb);
    _hookNative();
    if (!_loaded) void _ensureLoaded();
    return () => { _listeners.delete(cb); };
  },
  getVersion: () => _version,
  availability,
  isKept,
  keptIds,
  statusOf,
  bytesOf,
  progressOf,
  keep,
  cancel,
  remove,
  removeAll,
  missing,
  objectUrlFor,
  releaseObjectUrl,
  noteFor,
  waiting,
  /** Resolves once the web's kept songs are read (tests, the boot restore). */
  ready: () => _ensureLoaded(),
  /** Tests only: the stall time, shortened. @param {number} ms */
  _setStall(ms) { _stallMs = ms; },
  /** Tests only. */
  _reset() {
    _listeners.clear();
    _kept.clear(); _failed.clear(); _refreshTried.clear(); _worded.clear(); _notes.clear(); _askedBy.clear(); _retried.clear(); _listed.clear(); _dropping.clear(); _redo.clear();
    _queue = []; _active = null; _abort = null; _live = null; _held = false;
    if (_unhookGate) _unhookGate();
    _unhookGate = null;
    _loaded = false; _loading = null; _nativeHooked = false; _nativeIndex = null; _version = 0;
  },
};
