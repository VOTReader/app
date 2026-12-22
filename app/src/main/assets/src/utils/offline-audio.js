// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   offline-audio — recordings downloaded to the phone (listening item 8)
   ═══════════════════════════════════════════════════════════════════════
   The Android app keeps downloads in its own OfflineAudioStore and answers
   the <audio> element's requests for them from disk, so a downloaded letter,
   study chapter or Bible chapter plays, seeks and reads along with no signal.
   This is the page's mirror of that store, for the rows, the shelf and the
   player's offline gate: what is on the phone, what is downloading and how
   far, what failed and why.

   The native store is the truth. A 'done' or 'removed' event re-reads its
   whole state (one JSON call); 'queued', 'progress', 'failed' and
   'cancelled' are applied as they arrive (window.__votOfflineAudio, from
   JsEvent.OfflineAudio). In a browser the same calls go to
   offline-audio-web.js (cf1, 2026-09-26): saves come through the relay
   Worker into Cache Storage and the service worker plays them back, so the
   PWA and an iPhone on its Home Screen keep recordings too. Where neither
   store exists (an iPhone in a Safari tab, a private window) nothing is
   available and every call is a no-op.

   Bridge: window.AndroidBridge.offlineAudioState / offlineAudioSave /
   offlineAudioRemove / offlineAudioCancel, called directly (the
   setAudioActive pattern; BridgeContractTest pins the four), and
   offlineAudioRetry where the store has it.

   dl-rework (2026-11-10): the stores run DOWNLOADS_AT_ONCE at a time, by
   priority (tap, bulk, auto); a failure is never dropped but kept on the
   store's "will try again" list (`later`, across a restart too), and the
   state says what is on its way (`actives`), in what order (`queue`), the
   room the queue still needs (`need`), and the batch by bytes.
   ═══════════════════════════════════════════════════════════════════════ */

import { isSongUrl, resolveBibleAudio } from './audio-track.js';
import { WebOfflineAudio } from './offline-audio-web.js';
import { loadAudioSync, loadBibleSync, loadAudioSyncSections, audioSyncSectionsStore } from './sync-loaders.js';
import { bytesOf, lengthsReady, lengthsSettled } from './audio-lengths.js';
import { isSectionUrl, sectionTitleOf } from './audio-player/catalog.js';
import { deviceCopy } from './device-word.js';

/** @typedef {{ url: string, key: string, title: string, bytes: number, savedAt: number, stale: boolean }} SavedItem */
/** @typedef {'saved' | 'downloading' | 'queued' | 'failed' | 'none'} OfflineStatus */

/** @type {Set<() => void>} */
const _listeners = new Set();
let _version = 0;
/** @type {Map<string, SavedItem>} */
let _saved = new Map();
let _totalBytes = 0;
let _freeBytes = -1;
/** The browser said it may clear downloads under storage pressure (web only; native files are the app's own). */
let _evictable = false;
/** Download only on Wi-Fi (ra6): what is queued waits for Wi-Fi now (the store's state says so). */
let _waiting = false;
/** @type {Set<string>} */
let _queued = new Set();
/** The downloads on their way (up to the store's DOWNLOADS_AT_ONCE), by URL. @type {Map<string, { bytes: number, total: number }>} */
let _actives = new Map();
/** @type {Map<string, string>} */
let _failed = new Map();
/**
 * The store's "will try again" list (dl-rework): failed ones are never dropped; the store tries them again by itself.
 * @typedef {{ url: string, key: string, title: string, reason: string, status: number, tries: number, at: number }} LaterItem
 * @type {Map<string, LaterItem>}
 */
let _later = new Map();
/** The order the store downloads in (the ones on their way first), with what each was asked as. @type {Array<{ url: string, key: string, title: string, pri?: number }>} */
let _order = [];
/** The room the queue needs before anything left fits (bytes, 0 = none or not known). */
let _need = 0;
/** The store downloads with the app closed (the phone app on Android 14+). */
let _closedRuns = false;
/** What the last hand-over could not give the store (a call threw midway): the listener is told, and can try again. */
/** @type {Array<{ url: string, key: string, title: string }>} */
let _unsent = [];
/** Samples of the bytes done, [time, bytes], for a rate and a time left. @type {Array<[number, number]>} */
let _samples = [];
/** @type {Map<string, number>} sizes (bytes) looked up before a download */
let _sizes = new Map();
/** @type {Set<string>} */
let _sizesAsked = new Set();
/** What each download was asked as ({key, title}), so a failure can be retried from anywhere (n2-05). */
/** @type {Map<string, { url: string, key: string, title: string }>} */
let _asked = new Map();
/** Asked by rows this turn, sent together once it ends: one bridge call per screen, not one per row (n2-02). */
/** @type {Set<string>} */
let _sizesToSend = new Set();
let _sizesFlushQueued = false;
/** Lookups that came back unanswered are asked again on their own, at these delays (brief section 7 item 9: the
 *  Download all total hid until the screen was opened again). */
const SIZE_RETRY_MS = [8000, 30000, 90000];
let _sizeRetry = 0;
/** @type {ReturnType<typeof setTimeout> | null} */
let _sizeRetryTimer = null;
/** What a screen reader hears next (n2-06): a batch started, the queue finished, a download failed. Not per percent. */
let _news = { seq: 0, text: '' };
/** @param {string} text */
function _say(text) { _news = { seq: _news.seq + 1, text }; }
/** "Not enough room" was said and nothing has moved since (lw-data-24.1): three slots refused at once say it once. */
let _roomSaid = false;
/** The most urls one size call carries (OfflineAudioStore.MAX_SIZE_BATCH). */
const SIZE_BATCH = 400;
/**
 * The most urls one save, remove or cancel call carries (dl-d2): an older phone app took 400 and dropped the rest
 * silently, while the rows said every one was queued (a whole edition is 1,189).
 */
const SAVE_BATCH = 400;
/** dl-d2: the native queue's own words (BRIDGE.md): paused, why it waits, what is left, the batch's counts. */
let _paused = false;
/** @type {string | null} paused | wifi | offline | space | retrying */
let _reason = null;
let _left = { count: 0, bytes: 0, unknown: 0 };
let _batch = { done: 0, total: 0, failed: 0, bytes: 0, doneBytes: 0 };
let _loaded = false;
/** Priorities the stores know: one tapped by itself, a set, automatic ones (plan week, the next 3, kept songs). */
const PRI = { tap: 0, bulk: 1, auto: 2 };
/** A hand-over of this many files or fewer is "tapped by itself" when the caller says nothing (a letter, in parts). */
const TAP_FILES = 3;
/** The window a download rate is measured over. */
const RATE_WINDOW_MS = 120000;

/** The bytes done in this batch, with what is on its way. */
function _doneBytes() {
  let n = _batch.doneBytes;
  for (const a of _actives.values()) n += a.bytes;
  return n;
}

/** Note how far the batch is, at most once a second, for the rate. */
function _sample() {
  // Measured only while something downloads: idle time (waiting to start, a hold) is not a slow rate.
  if (!_actives.size) { _samples = []; return; }
  const now = Date.now();
  const last = _samples[_samples.length - 1];
  if (last && now - last[0] < 1000) return;
  _samples.push([now, _doneBytes()]);
  while (_samples.length > 2 && now - _samples[0][0] > RATE_WINDOW_MS) _samples.shift();
}

/** @returns {any} the phone app's bridge, or null */
function _nativeBridge() {
  const b = typeof window !== 'undefined' ? /** @type {any} */ (window).AndroidBridge : null;
  return b && typeof b.offlineAudioState === 'function' ? b : null;
}

/**
 * In the browser, a download also fetches its read-along timings (audit-listen item 26). The timings files are
 * cache-on-use in the service worker (corpusFirst serves every src/data/*.js from the corpus cache once fetched),
 * so a recording downloaded with "Download all" and never played online used to play offline with no wash. The
 * phone app ships them as assets: nothing to warm there. Letters fetch audio-sync.js, a Bible chapter its PLAYING
 * edition's file (resolved from the recording, as the wash does), a compilation (no key) audio-sync-sections.js.
 * @param {Array<{ url: string, key: string }>} items
 */
function _warmTimings(items) {
  if (_nativeBridge()) return;
  let letters = false, sections = false;
  const editions = new Set();
  for (const t of items) {
    if (isSongUrl(t.url)) continue;
    if (!t.key) { sections = true; continue; }
    if (t.key.lastIndexOf('bible-', 0) === 0) {
      const ed = resolveBibleAudio({ track: t }).paint;
      if (ed && ed.volKey) editions.add(ed.volKey);
      continue;
    }
    letters = true;
  }
  if (letters) loadAudioSync();
  if (sections) loadAudioSyncSections();
  for (const v of editions) loadBibleSync(v);
}

/* A compilation's name (labels-r3 follow-up). A WTLB compilation file is named "Section 2" while the read-along
   timings are on their way, and "Section 2 · 31–58" once they land (catalog sectionTracks; sections.js renames the
   queue then). A Download asked in between handed the store the bare name; the store keeps a download's title as it
   was asked (OfflineAudioStore has no rename) and nothing read it again, so Downloads said "Section 2" for good.
   So the mirror names a compilation file by what the player calls it now, at the hand-over (the store then keeps
   the right name whenever it is known) and wherever a download is listed (items, queue, pending, later): one asked
   too early, or saved under an older hand range, reads right as soon as the timings are in. Nothing is downloaded
   again and nothing stored is rewritten. */
/** @type {null | (() => void)} */
let _unwatchNames = null;

/**
 * A download as it should be named: a compilation file by the name it goes by now (sectionTitleOf); anything
 * else, or a compilation whose name is not known yet, as it is.
 * @template {{ url: string, key: string, title: string }} T
 * @param {T} t
 * @returns {T}
 */
function _named(t) {
  if (!t || t.key || typeof t.url !== 'string' || !isSectionUrl(t.url)) return t;
  const now = sectionTitleOf(t.url);
  if (now === null) { _watchNames(); return t; }
  return now === t.title ? t : { ...t, title: now };
}

/** The timings (and the entries they name) name the compilations: ask for them once, and draw again when they land. */
function _watchNames() {
  if (_unwatchNames) return;
  void loadAudioSyncSections();
  const offTimings = audioSyncSectionsStore.subscribe(_notify);
  // Called as a method: the corpus keeps its listeners on `this`.
  const vc = typeof window !== 'undefined' ? /** @type {any} */ (window).__votCorpus : null;
  const offCorpus = vc && typeof vc.subscribe === 'function' ? vc.subscribe(_notify) : null;
  _unwatchNames = () => { offTimings(); if (typeof offCorpus === 'function') offCorpus(); };
}

/** @returns {any} the store downloads go to: the phone app's, else this browser's (cf1), else null */
function _bridge() {
  return _nativeBridge() || (WebOfflineAudio.supported() ? WebOfflineAudio : null);
}

function _notify() {
  _version++;
  for (const cb of _listeners) {
    try { cb(); } catch (e) { console.warn('[offline-audio] subscriber threw', e); }
  }
}

/** Urls cancelled through this store this visit, until takeCancels() (dl-d5). */
const _cancels = new Set();
/** @param {unknown} urls */
function _noteCancels(urls) {
  if (Array.isArray(urls)) for (const u of urls) if (typeof u === 'string' && u !== '*' && _cancels.size < 2000) _cancels.add(u);
}

/** Re-read the whole native state. */
function refresh() {
  const b = _bridge();
  if (!b) return;
  let s;
  try {
    const raw = b.offlineAudioState();
    s = raw ? JSON.parse(raw) : null;
  } catch (_e) { return; /* a native throw or bad JSON leaves the mirror as it was */ }
  if (!s || typeof s !== 'object') return;
  _loaded = true;
  const items = Array.isArray(s.items) ? s.items : [];
  _saved = new Map();
  for (const it of items) {
    if (it && typeof it.url === 'string') {
      _saved.set(it.url, { url: it.url, key: String(it.key || ''), title: String(it.title || ''), bytes: Number(it.bytes) || 0, savedAt: Number(it.savedAt) || 0, stale: it.stale === true });
    }
  }
  _totalBytes = Number(s.totalBytes) || 0;
  _freeBytes = typeof s.freeBytes === 'number' ? s.freeBytes : -1;
  _evictable = s.persisted === false;
  _waiting = s.waiting === true;
  _queued = new Set((Array.isArray(s.queued) ? s.queued : []).filter((u) => typeof u === 'string'));
  _actives = new Map();
  // `actives` (dl-rework: several at once); an older store says only `active`.
  const list = Array.isArray(s.actives) ? s.actives : s.active ? [s.active] : [];
  for (const a of list) if (a && typeof a.url === 'string') _actives.set(a.url, { bytes: Number(a.bytes) || 0, total: Number(a.total) || -1 });
  _paused = s.paused === true;
  _reason = typeof s.reason === 'string' ? s.reason : null;
  _need = Number(s.need) > 0 ? Number(s.need) : 0;
  _closedRuns = s.closedRuns === true;
  const l = s.left && typeof s.left === 'object' ? s.left : {};
  _left = { count: Number(l.count) || 0, bytes: Number(l.bytes) || 0, unknown: Number(l.unknown) || 0 };
  const bt = s.batch && typeof s.batch === 'object' ? s.batch : {};
  const total = Number(bt.total) || 0;
  if (total < _batch.total || (Number(bt.done) || 0) < _batch.done) _samples = [];   // a new batch: a new rate
  _batch = { done: Number(bt.done) || 0, total, failed: Number(bt.failed) || 0, bytes: Number(bt.bytes) || 0, doneBytes: Number(bt.doneBytes) || 0 };
  _later = new Map();
  for (const t of Array.isArray(s.later) ? s.later : []) {
    if (!t || typeof t.url !== 'string') continue;
    const it = { url: t.url, key: String(t.key || ''), title: String(t.title || ''), reason: String(t.reason || 'network'),
      status: Number(t.status) || 0, tries: Number(t.tries) || 0, at: Number(t.at) || 0, ...(t.stopped === true ? { stopped: true } : {}) };
    _later.set(t.url, it);
    if (!_asked.has(t.url)) _asked.set(t.url, { url: t.url, key: it.key, title: it.title });
  }
  for (const url of _saved.keys()) _failed.delete(url);
  // What each one on its way was asked as, from the store: titles after a reload or a restart.
  _order = [];
  if (Array.isArray(s.queue)) {
    for (const q of s.queue) {
      if (!q || typeof q.url !== 'string') continue;
      const it = { url: q.url, key: String(q.key || ''), title: String(q.title || ''), pri: Number(q.pri) || 0 };
      _order.push(it);
      if (!_asked.has(q.url)) _asked.set(q.url, { url: it.url, key: it.key, title: it.title });
    }
  }
  _sample();
  _notify();
}

/** @param {unknown} json */
function _onEvent(json) {
  let e;
  try { e = typeof json === 'string' ? JSON.parse(json) : json; } catch (_e) { return; }
  if (!e || typeof e !== 'object') return;
  // The first read of the native state comes BEFORE an event is applied: a lazy
  // read afterwards would replace what the event just set.
  if (!_loaded) refresh();
  const url = typeof e.url === 'string' ? e.url : null;
  switch (e.type) {
    case 'checked':   // the listings of what is on the phone were read again: items now say which are stale (n2-01)
      refresh();
      return;
    case 'waiting':   // dl-d2: the head of the queue holds (space, retrying, offline); the state says why
      if (e.reason === 'space' && _reason !== 'space' && !_roomSaid) { _roomSaid = true; _say(deviceCopy('Not enough room on this phone. Free some space, and the downloads continue.')); }
      refresh();
      return;
    case 'done':
    case 'removed':
      _roomSaid = false;   // a download landed, or room was made: a later "no room" is news again
      if (url) _actives.delete(url);
      if (e.type === 'done' && !_actives.size && !_queued.size) _say('Download finished');
      refresh();
      return;
    case 'queued': {
      // One event for the whole batch a Download all queued (n2-03), or one per url from an older shell.
      const urls = Array.isArray(e.urls) ? e.urls.filter((u) => typeof u === 'string') : url ? [url] : [];
      if (!urls.length) return;
      for (const u of urls) { _queued.add(u); _failed.delete(u); _later.delete(u); }
      _roomSaid = false;
      _say(urls.length === 1 ? 'Download started' : 'Downloading ' + urls.length + ' recordings');
      break;
    }
    case 'progress':
      if (!url) return;
      _queued.delete(url);
      _later.delete(url);
      _actives.set(url, { bytes: Number(e.bytes) || 0, total: Number(e.total) || -1 });
      _sample();
      break;
    case 'failed': {
      // On the "will try again" list (the store keeps it and tries again by itself), not dropped.
      if (!url) return;
      _queued.delete(url);
      _actives.delete(url);
      const reason = typeof e.reason === 'string' ? e.reason : 'network';
      _failed.set(url, reason);
      const t = _asked.get(url) || { url, key: '', title: '' };
      _later.set(url, { ...t, reason, status: Number(e.status) || 0, tries: 0, at: 0, ...(e.stopped === true ? { stopped: true } : {}) });
      if (reason === 'space' && _roomSaid) break;
      if (reason === 'space') _roomSaid = true;
      _say(reason === 'space' ? deviceCopy('It didn’t download: not enough room on this phone') : e.stopped === true ? 'It didn’t download. You can try again in Downloads.' : 'It didn’t download yet. It will try again by itself.');
      break;
    }
    case 'cancelled':
      if (!url) return;
      _queued.delete(url);
      _actives.delete(url);
      _later.delete(url);
      break;
    case 'sizes': {
      const sizes = e.sizes && typeof e.sizes === 'object' ? e.sizes : {};
      for (const k of Object.keys(sizes)) {
        const n = Number(sizes[k]);
        if (n > 0) _sizes.set(k, n);
      }
      // What went unanswered (no signal, a failed lookup) may be asked again by the next screen that shows it: only
      // what this answer was for (it names them), not what another call still has on its way (n2-02).
      const asked = Array.isArray(e.asked) ? e.asked : [..._sizesAsked];
      for (const u of asked) if (typeof u === 'string' && !_sizes.has(u)) _sizesAsked.delete(u);
      const missed = asked.filter((u) => typeof u === 'string' && !_sizes.has(u) && !_saved.has(u));
      if (!missed.length) _sizeRetry = 0;
      else if (_sizeRetry < SIZE_RETRY_MS.length && !_sizeRetryTimer) {
        _sizeRetryTimer = setTimeout(() => { _sizeRetryTimer = null; OfflineAudio.requestSizes(missed); }, SIZE_RETRY_MS[_sizeRetry++]);
      }
      break;
    }
    default:
      return;
  }
  // The queue's own words (left, batch, reason) change with these too; progress is too frequent to re-read for.
  if (e.type !== 'progress' && e.type !== 'sizes') _refreshSoon();
  _notify();
}

let _refreshQueued = false;
/** One re-read for a burst of events (a cancel of a whole edition sends one per recording). */
function _refreshSoon() {
  if (_refreshQueued) return;
  _refreshQueued = true;
  queueMicrotask(() => { _refreshQueued = false; refresh(); });
}

function _install() {
  if (typeof window !== 'undefined') /** @type {any} */ (window).__votOfflineAudio = _onEvent;
}
_install();

/** @param {() => void} cb @returns {() => void} */
function subscribe(cb) {
  _listeners.add(cb);
  if (!_loaded) refresh();
  return () => { _listeners.delete(cb); };
}

/** @param {string} url @returns {OfflineStatus} */
function statusOf(url) {
  if (!_loaded) refresh();
  if (_saved.has(url)) return 'saved';
  if (_actives.has(url)) return 'downloading';
  if (_queued.has(url)) return 'queued';
  if (_later.has(url) || _failed.has(url)) return 'failed';
  return 'none';
}

/**
 * Songs of the Letters kept on this phone (K1) live in the same native store, under their song-site URLs, so
 * ExoPlayer reads them from disk too. The recordings' own shelf (items, totalBytes, Remove all) never counts them;
 * song-keep.js reads them through songItems().
 * @returns {boolean} a song is saved, queued or downloading
 */
function _holdsSongs() {
  if ([..._saved.keys()].some(isSongUrl) || [..._queued].some(isSongUrl) || [..._later.keys()].some(isSongUrl)) return true;
  return [..._actives.keys()].some(isSongUrl);
}

/** Everything on its way or on the "will try again" list, songs left out (what a Cancel all stops). */
function _busyRecordings() {
  return [...new Set([..._queued, ..._actives.keys(), ..._later.keys()])].filter((u) => !isSongUrl(u) && !_saved.has(u));
}

/** Send what the rows asked for this turn: every row of a screen mounts in one commit, so one call (n2-02). */
function _flushSizes() {
  _sizesFlushQueued = false;
  const all = [..._sizesToSend];
  _sizesToSend = new Set();
  const b = _bridge();
  for (let i = 0; i < all.length; i += SIZE_BATCH) {
    const want = all.slice(i, i + SIZE_BATCH);
    try {
      if (!b || typeof b.offlineAudioSizes !== 'function') throw new Error('no bridge');
      b.offlineAudioSizes(JSON.stringify(want));
    } catch (_e) { for (const u of want) _sizesAsked.delete(u); }
  }
}

/** @param {string[]} urls @param {string} method */
function _send(urls, method) {
  const b = _bridge();
  if (!b || typeof b[method] !== 'function') return false;
  // ['*'] (everything) goes as it is; a list goes SAVE_BATCH at a time.
  for (let i = 0; i < urls.length; i += SAVE_BATCH) {
    try { b[method](JSON.stringify(urls.slice(i, i + SAVE_BATCH))); } catch (_e) { return false; }
  }
  return true;
}

/**
 * Hand `items` to the store SAVE_BATCH at a time. @returns {number} how many were handed over before a call threw
 * @param {any} b @param {any[]} items
 */
function _save(b, items) {
  let sent = 0;
  for (let i = 0; i < items.length; i += SAVE_BATCH) {
    const chunk = items.slice(i, i + SAVE_BATCH);
    try { b.offlineAudioSave(JSON.stringify(chunk)); } catch (_e) { break; }
    sent += chunk.length;
  }
  return sent;
}

/** A no-argument store call (pause, resume); the state is read again after it. @param {string} method */
function _call(method) {
  const b = _bridge();
  if (!b || typeof b[method] !== 'function') return false;
  try { b[method](); } catch (_e) { return false; }
  refresh();
  return true;
}

export const OfflineAudio = {
  subscribe,
  getVersion: () => _version,
  /** The latest news for a screen reader: { seq, text } (seq 0 = none yet). */
  news: () => _news,
  /** @returns {boolean} true where recordings can be kept: the phone app, or a browser with the web store (cf1) */
  available: () => !!_bridge(),
  /** @returns {boolean} true in the phone app (native keeps the files; song-keep.js keeps songs there too) */
  native: () => !!_nativeBridge(),
  /**
   * What the web player loads for a recording: its saved copy in this browser with no signal, else `url` (cf1).
   * `held` (the element's current, unfailed src) is kept when it is this recording's saved copy already.
   * @param {string} url @param {string} [held] @returns {string}
   */
  webSrc: (url, held) => (_nativeBridge() ? url : WebOfflineAudio.srcFor(url, held)),
  /**
   * Is `src` this recording in its other web form (its GitHub URL or its saved copy)? A resume that swaps one for
   * the other carries on from where it was (cf1).
   * @param {string} url @param {string} src @returns {boolean}
   */
  webSameRecording: (url, src) => !_nativeBridge() && !!src && (src === url || WebOfflineAudio.isCopyOf(url, src)),
  refresh,
  /** @param {string} url */
  isSaved: (url) => statusOf(url) === 'saved',
  statusOf,
  /** @param {string} url @returns {{ bytes: number, total: number } | null} */
  progressOf: (url) => { const a = _actives.get(url); return a ? { bytes: a.bytes, total: a.total } : null; },
  /** @param {string} url @returns {string | null} network | server | stalled | space | short | size | disk */
  failureOf: (url) => (_later.get(url) || { reason: '' }).reason || _failed.get(url) || null,
  /** @param {string} url @returns {number} the HTTP status the server answered its last try with (0: none) */
  failureStatusOf: (url) => (_later.get(url) || { status: 0 }).status || 0,
  /**
   * Bytes of `url`: a download's own size, else one looked up (requestSizes), else the build's (AUDIO_LENGTHS,
   * downloads brief 3d), else null.
   * @param {string} url @returns {number | null}
   */
  sizeOf: (url) => {
    const saved = _saved.get(url);
    if (saved && saved.bytes > 0) return saved.bytes;
    return _sizes.get(url) || bytesOf(url) || null;
  },
  /**
   * Ask the phone for the sizes of `urls` not yet known (answered by a 'sizes' event).
   * @param {string[]} urls
   */
  requestSizes(urls) {
    const b = _bridge();
    if (!b || typeof b.offlineAudioSizes !== 'function') return;
    // The build's sizes first (a lazy file): asked before it lands, this waits for it, repaints the screens with what
    // it knows, and asks the phone only for what the build did not see (a recording uploaded after it).
    if (!lengthsSettled()) {
      lengthsReady().then(() => { _notify(); OfflineAudio.requestSizes(urls); });
      return;
    }
    const want = (Array.isArray(urls) ? urls : []).filter((u) => typeof u === 'string' && !_saved.has(u) && !_sizes.has(u) && !_sizesAsked.has(u) && !bytesOf(u));
    if (!want.length) return;
    for (const u of want) { _sizesAsked.add(u); _sizesToSend.add(u); }
    if (_sizesFlushQueued) return;
    _sizesFlushQueued = true;
    queueMicrotask(_flushSizes);
  },
  /** The recordings on the phone (songs kept on it are songItems'). @returns {SavedItem[]} newest first */
  items: () => { if (!_loaded) refresh(); return [..._saved.values()].filter((it) => !isSongUrl(it.url)).sort((a, b) => b.savedAt - a.savedAt).map(_named); },
  /** The songs of the letters kept on the phone (K1). @returns {SavedItem[]} newest first */
  songItems: () => { if (!_loaded) refresh(); return [..._saved.values()].filter((it) => isSongUrl(it.url)).sort((a, b) => b.savedAt - a.savedAt); },
  /**
   * The songs on their way to the phone (queued or downloading, not on it yet; statusOf's order), so song-keep.js can
   * stop them (sweep v037). @returns {string[]} their URLs
   */
  songsOnTheirWay: () => {
    if (!_loaded) refresh();
    const urls = [..._queued].concat([..._actives.keys()]).filter((u) => isSongUrl(u) && !_saved.has(u));
    return [...new Set(urls)];
  },
  /** Bytes of the recordings on the phone (songs left out). */
  totalBytes: () => {
    if (!_loaded) refresh();
    let songs = 0;
    for (const it of _saved.values()) if (isSongUrl(it.url)) songs += it.bytes;
    return Math.max(0, _totalBytes - songs);
  },
  freeBytes: () => { if (!_loaded) refresh(); return _freeBytes; },
  /** @returns {boolean} this browser may clear the downloads when space runs low (it refused persistent storage) */
  evictable: () => { if (!_loaded) refresh(); return _evictable; },
  /** @returns {boolean} downloads wait for Wi-Fi now (Download only on Wi-Fi is on and the phone is on mobile data) */
  waiting: () => { if (!_loaded) refresh(); return _waiting; },
  /**
   * Download each of `list` to the phone (the store runs a few at once, natively or in the web store). `bytes`, when
   * known (the manifest's size), lets the phone total the queue before a byte arrives. One already waiting is asked
   * again: its wait ends (one on the "will try again" list is tried now) and it moves up to `priority`.
   * @param {Array<{ url: string, key: string, title: string, bytes?: number, wifi?: boolean }>} list
   * @param {{ priority?: 'tap' | 'bulk' | 'auto' }} [opts] priority: 'tap' (one the listener tapped by itself) goes ahead
   *   of a set ('bulk'), and automatic ones ('auto': wifi items, kept songs) go last. Unsaid: up to TAP_FILES files
   *   is a tap, more a set.
   * @returns {boolean} false where downloads are not possible
   */
  download(list, opts) {
    if (!_loaded) refresh();
    const b = _bridge();
    const asked = (Array.isArray(list) ? list : []).filter((t) => t && typeof t.url === 'string' && !_saved.has(t.url));
    const said = opts && typeof opts.priority === 'string' && opts.priority in PRI ? opts.priority : null;
    const items = asked.map((t) => {
      /** @type {{ url: string, key: string, title: string, bytes?: number, wifi?: boolean, pri: string }} */
      const it = { url: t.url, key: String(t.key || ''), title: String(t.title || ''), pri: 'bulk' };
      it.title = _named(it).title;   // a compilation under the name it goes by now, when that is known
      // The build's size when the caller gave none (brief section 7 item 17): the phone totals the queue with no lookups.
      const bytes = typeof t.bytes === 'number' && t.bytes > 0 ? t.bytes : bytesOf(t.url);
      if (bytes && bytes > 0) it.bytes = bytes;
      // dl-d5: an automatic download, which the phone app starts only on Wi-Fi (with the app closed too).
      if (t.wifi === true) it.wifi = true;
      it.pri = t.wifi === true || isSongUrl(t.url) ? 'auto' : said || (asked.length <= TAP_FILES ? 'tap' : 'bulk');
      return it;
    });
    if (!b || typeof b.offlineAudioSave !== 'function') return false;
    if (!items.length) return true;
    const sent = _save(b, items);
    // A hand-over that stopped midway says so: what was not queued is kept for a Try again (dl-rework E).
    _unsent = items.slice(sent).map((t) => ({ url: t.url, key: t.key, title: t.title }));
    if (_unsent.length) _say(_unsent.length + ' of ' + items.length + ' couldn’t be added to your downloads. Try again.');
    if (!sent) { _notify(); return false; }
    for (const t of items.slice(0, sent)) {
      _queued.add(t.url); _failed.delete(t.url); _later.delete(t.url); _asked.set(t.url, { url: t.url, key: t.key, title: t.title });
    }
    _warmTimings(items.slice(0, sent));
    _notify();
    return true;
  },
  /** What the last hand-over could not give the store (a call threw midway); [] when it all went. */
  unsent: () => _unsent,
  /** Forget what the last hand-over could not give (the listener dismissed it, or asked again). */
  clearUnsent: () => { if (_unsent.length) { _unsent = []; _notify(); } },
  /**
   * The recordings on their way (queued or downloading; songs being kept left out) and the ones that did not download
   * yet: the store's "will try again" list (kept across a restart), and any this session's store dropped.
   * @returns {{ busy: number, failed: Array<{ url: string, key: string, title: string }> }}
   */
  pending: () => {
    if (!_loaded) refresh();
    const busy = [...new Set([..._queued, ..._actives.keys()])].filter((u) => !isSongUrl(u)).length;
    const failed = [];
    for (const t of _later.values()) if (!isSongUrl(t.url) && !_saved.has(t.url)) failed.push(_named(_asked.get(t.url) || t));
    for (const u of _failed.keys()) {
      const t = _asked.get(u);
      if (t && !isSongUrl(u) && !_saved.has(u) && !_later.has(u) && !_queued.has(u) && !_actives.has(u)) failed.push(_named(t));
    }
    return { busy, failed };
  },
  /**
   * The "will try again" list as the store keeps it: why each did not download, and when it is tried next.
   * @returns {LaterItem[]}
   */
  later: () => { if (!_loaded) refresh(); return [..._later.values()].filter((t) => !isSongUrl(t.url) && !_saved.has(t.url)).map(_named); },
  /** Try every one on the "will try again" list now. */
  retryAll: () => {
    const b = _bridge();
    if (b && typeof b.offlineAudioRetry === 'function') { try { b.offlineAudioRetry(); refresh(); return; } catch (_e) { /* an older store */ } }
    const again = OfflineAudio.pending().failed;
    if (again.length) OfflineAudio.download(again, { priority: 'bulk' });
  },
  /** @returns {boolean} the store downloads with the app closed (the phone app on Android 14+): "Keep VOTReader open" is not true there */
  runsClosed: () => { if (!_loaded) refresh(); return _closedRuns; },
  /** @returns {number} how much more room the queue needs before anything left fits (0: none, or not known) */
  need: () => { if (!_loaded) refresh(); return _need; },
  /**
   * The whole batch by bytes and by count, and a rough time left once a rate is known: "312 of 1,189 recordings ·
   * 1.2 of 4.4 GB · about 40 min left".
   * @returns {{ done: number, total: number, doneBytes: number, totalBytes: number, rate: number, secondsLeft: number | null }}
   */
  overall: () => {
    if (!_loaded) refresh();
    const doneBytes = _doneBytes();
    const totalBytes = Math.max(_batch.bytes, doneBytes);
    let rate = 0;
    if (_samples.length > 1) {
      const a = _samples[0];
      const z = _samples[_samples.length - 1];
      const dt = (z[0] - a[0]) / 1000;
      if (dt >= 10 && z[1] > a[1]) rate = (z[1] - a[1]) / dt;
    }
    const leftBytes = Math.max(0, totalBytes - doneBytes);
    return {
      done: _batch.done, total: _batch.total, doneBytes, totalBytes, rate,
      secondsLeft: rate > 0 && leftBytes > 0 && !_left.unknown ? leftBytes / rate : null,
    };
  },
  /** @param {string[]} urls */
  remove: (urls) => { _send(urls, 'offlineAudioRemove'); },
  /**
   * Ask the phone whether any recording on it was uploaded again since it was downloaded (the shelf opening; n2-01).
   * The answer re-reads the state, whose items carry `stale`.
   */
  checkForUpdates: () => {
    const b = _bridge();
    if (b && typeof b.offlineAudioCheck === 'function') { try { b.offlineAudioCheck(); } catch (_e) { /* quiet */ } }
  },
  /**
   * Download the current bytes of recordings already on the phone (stale ones); each keeps playing from the old
   * file until the new one is whole.
   * @param {Array<{ url: string, key: string, title: string }>} list
   * @returns {boolean}
   */
  update(list) {
    const b = _bridge();
    const items = (Array.isArray(list) ? list : []).filter((t) => t && typeof t.url === 'string' && _saved.has(t.url))
      .map((t) => ({ url: t.url, key: String(t.key || ''), title: _named({ url: t.url, key: String(t.key || ''), title: String(t.title || '') }).title, update: true }));
    if (!b || typeof b.offlineAudioSave !== 'function' || !items.length) return false;
    return _save(b, items) > 0;
  },
  /** An update of a recording on the phone is on its way. @param {string} url */
  isUpdating: (url) => _saved.has(url) && (_queued.has(url) || _actives.has(url)),
  /** Every RECORDING off the phone (kept songs stay: they are the Songs screens' to remove). */
  removeAll: () => {
    if (!_holdsSongs()) { _send(['*'], 'offlineAudioRemove'); return; }
    const busy = _busyRecordings();
    if (busy.length) _send(busy, 'offlineAudioCancel');
    const urls = [..._saved.keys()].filter((u) => !isSongUrl(u));
    if (urls.length) _send(urls, 'offlineAudioRemove');
  },
  /** @param {string[]} urls */
  cancel: (urls) => {
    _noteCancels(urls);
    // The mirror forgets them at once (a waiting row's × must not linger until the store's events arrive).
    if (Array.isArray(urls)) for (const u of urls) { if (_later.delete(u) || _failed.delete(u)) _notify(); }
    _send(urls, 'offlineAudioCancel');
  },
  /** Stop every recording on its way, and the "will try again" list (songs being kept go on). */
  cancelAll: () => {
    const busy = _busyRecordings();
    _noteCancels(busy);
    _unsent = [];
    if (!_holdsSongs()) { _send(['*'], 'offlineAudioCancel'); return; }
    if (busy.length) _send(busy, 'offlineAudioCancel');
  },
  /**
   * The urls cancelled through this store since the last ask, and forget them (dl-d5: auto-download keeps away from
   * what the listener cancelled; a failure or the app closing is not a cancel).
   * @returns {string[]}
   */
  takeCancels: () => { const out = [..._cancels]; _cancels.clear(); return out; },
  /** @returns {boolean} the phone's downloads are paused (Pause all; it holds across a restart) */
  paused: () => { if (!_loaded) refresh(); return _paused; },
  /** @returns {string | null} why the queue is not moving: paused | wifi | offline | space | retrying; null when it is */
  reason: () => { if (!_loaded) refresh(); return _reason; },
  /**
   * What is left to download as recordings: the phone counts songs being kept too (song-keep queues them there, with
   * no size), and those are not recordings to go (h1104-19).
   * @returns {{ count: number, bytes: number, unknown: number }} recordings still to download, their known bytes, how many have no size yet
   */
  left: () => {
    if (!_loaded) refresh();
    const songs = OfflineAudio.songsOnTheirWay().length;
    if (!songs) return _left;
    return { count: Math.max(0, _left.count - songs), bytes: _left.bytes, unknown: Math.max(0, _left.unknown - songs) };
  },
  /**
   * @returns {{ done: number, total: number, failed: number, bytes: number, doneBytes: number }} this batch (since the
   *   queue was last empty): "3 of 31", and its bytes
   */
  batch: () => { if (!_loaded) refresh(); return _batch; },
  /**
   * The recordings on their way in the order the store takes them, the ones downloading first ("Waiting · 2nd in
   * line"); songs being kept left out. key and title are what they were asked as ('' for one an older store forgot).
   * @returns {Array<{ url: string, key: string, title: string }>}
   */
  queue: () => {
    if (!_loaded) refresh();
    const seen = new Set();
    /** @type {string[]} */
    const urls = [];
    const add = (/** @type {string} */ u) => { if (!seen.has(u) && !_saved.has(u) && !_later.has(u)) { seen.add(u); urls.push(u); } };
    for (const u of _actives.keys()) add(u);
    for (const t of _order) if (_queued.has(t.url) || _actives.has(t.url)) add(t.url);
    for (const u of _queued) add(u);
    return urls.filter((u) => !isSongUrl(u)).map((u) => _named(_asked.get(u) || { url: u, key: '', title: '' }));
  },
  /** @returns {string[]} the urls downloading now (up to the store's DOWNLOADS_AT_ONCE) */
  actives: () => { if (!_loaded) refresh(); return [..._actives.keys()].filter((u) => !isSongUrl(u)); },
  /** Pause all downloads (the one on its way keeps its bytes). @returns {boolean} false where the store cannot */
  pause: () => _call('offlineAudioPause'),
  /** Resume all downloads, from their bytes. @returns {boolean} false where the store cannot */
  resume: () => _call('offlineAudioResume'),
  /** Tests only: forget everything and re-install the receiver. */
  _reset() {
    _cancels.clear();
    _listeners.clear();
    if (_unwatchNames) _unwatchNames();
    _unwatchNames = null;
    _saved = new Map(); _queued = new Set(); _failed = new Map(); _sizes = new Map(); _sizesAsked = new Set(); _asked = new Map();
    _sizesToSend = new Set(); _sizesFlushQueued = false;
    if (_sizeRetryTimer) clearTimeout(_sizeRetryTimer);
    _sizeRetryTimer = null; _sizeRetry = 0; _news = { seq: 0, text: '' }; _roomSaid = false;
    _actives = new Map(); _later = new Map(); _order = []; _need = 0; _closedRuns = false; _unsent = []; _samples = [];
    _totalBytes = 0; _freeBytes = -1; _evictable = false; _waiting = false; _loaded = false; _version = 0;
    _paused = false; _reason = null; _left = { count: 0, bytes: 0, unknown: 0 }; _batch = { done: 0, total: 0, failed: 0, bytes: 0, doneBytes: 0 };
    _install();
  },
};
