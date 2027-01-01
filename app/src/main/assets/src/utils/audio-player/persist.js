// @ts-check
/* Where the listener was: how the queue was made, the snapshot for the next start (localStorage and IndexedDB), the
   place in each recording, and the paused bar that a start restores. */

import {
  AUDIO_RESUME_END_FRACTION,
  AUDIO_RESUME_MIN_SEC,
  AUDIO_RESUME_REWIND_SEC,
  isSongId,
  normalizeAudioTrack,
  normalizeQueuedTrack,
  songIdOfKey,
} from '../audio-track.js';
import { neutralSections } from '../section-labels.js';
import { cleanDownIds, cleanSongSwaps, loadSongCatalog, normalizeSongFilter } from '../song-catalog.js';
import {
  _followLibraryRate,
  _g,
  _isSong,
  _notify,
  _pendingRestore,
  _positions,
  _setPendingRestore,
  _source,
  _state,
  nowUrl,
} from './core.js';

import { _sectionHeard, _setSectionHeard } from './sections.js';
import { placesSoon, sayingStart } from './voice-place.js';

/** @typedef {import('../audio-player.js').Track} Track */

/* ── The snapshot ──
   How the queue was built, what the bar shows, and the clock. At the next start the bar stands there paused, with
   nothing loaded; the queue is built at the first tap (restore.js). Closing the bar and the end of the queue clear it. */

const PERSIST_KEY = 'vot-audio-pos';
/** Last persisted whole-second, so the 1 Hz tick writes every ~5s, not 1 Hz. */
export let _lastPersistSec = -1;
/** Write from another module of the player (the binding is read-only outside this one). @param {typeof _lastPersistSec} v */
export function _setLastPersistSec(v) { _lastPersistSec = v; }


/* ── The place in each recording ──
   AudioPositionsStore (bundle-b): address → {t, d, at}, for the snapshot only knows the last one. Playing never depends
   on it: without it nothing happens, and writes are spaced out. Floor between position writes, ms. */

/** Floor between position writes, ms. */
const POSITION_WRITE_MS = 1000;

/** Epoch ms of the last position write — the >= 1/s throttle. */
let _lastPositionWriteAt = 0;
/** URL of a track that just played to its end. Its record was deliberately
 *  deleted, so the advance it triggers must not write the position back. */
export let _finishedUrl = /** @type {string | null} */ (null);
/** Write from another module of the player (the binding is read-only outside this one). @param {typeof _finishedUrl} v */
export function _setFinishedUrl(v) { _finishedUrl = v; }

/**
 * Only a place that can be returned to, also when the recording is stopped: below AUDIO_RESUME_MIN_SEC a row would say
 * nothing and push a real place out of the 200. It also keeps the 0 that _start() sets before the length is known from
 * erasing the place.
 * @param {Track | null | undefined} track
 * @param {number} time
 * @param {number} duration
 * @param {boolean} [force] - bypass the throttle at a deliberate boundary
 * (track change, stop, the ✕) where losing the write loses the position.
 * @returns {void}
 */
function _rememberPosition(track, time, duration, force) {
  try {
    const t = Number(time) || 0;
    // Songs start from the top, always: a three-minute song is not a place to
    // return to, and 1,000 of them would evict every real place from the
    // 200-slot map a reading needs.
    if (!track || !track.url || _isSong(track) || !(t >= AUDIO_RESUME_MIN_SEC)) return;
    if (_finishedUrl && track.url === _finishedUrl) return;
    const now = Date.now();
    if (!force && now - _lastPositionWriteAt < POSITION_WRITE_MS) return;
    const store = _positions();
    if (!store || typeof store.setPosition !== 'function') return;
    _lastPositionWriteAt = now;
    // A download of a reading a newer one replaced keeps its place where the letter's own Listen looks (nowUrl).
    store.setPosition({ ...track, url: nowUrl(track.url) }, t, Number(duration) || 0);
  } catch (_e) { /* position memory must never stand between a tap and audio */ }
}

/** Write the CURRENT track's position — the piggyback for `_persist()`. */
export function _rememberCurrentPosition(force) {
  _rememberPosition(_state.queue[_state.qi], _state.time, _state.duration, force);
}

/**
 * Call it FIRST in everything that changes `_state.qi`, or the old clock goes to the new recording.
 * @returns {void}
 */
export function _rememberOutgoingPosition() {
  _rememberCurrentPosition(true);
}

/** @param {string | null} url @returns {void} */
export function _forgetPosition(url) {
  try {
    const store = _positions();
    if (url && store && typeof store.clearPosition === 'function') store.clearPosition(nowUrl(url));
  } catch (_e) { /* same rule: the map is an enhancement, never a dependency */ }
}

/**
 * Where a track starts: 0 when nothing is kept, it was barely begun, or it was heard to near its end. Without a length
 * the clock alone decides. So a recording under some 31 s never resumes, which is right.
 * @param {Track | null | undefined} track
 * @returns {number} seconds to seek to, 0 for no resume
 */
export function _resumeAt(track) {
  try {
    const store = _positions();
    if (!track || !track.url || _isSong(track) || !store || typeof store.getPosition !== 'function') return 0;
    const saved = store.getPosition(nowUrl(track.url));
    if (!saved) return 0;
    const t = Number(saved.t) || 0;
    const d = Number(saved.d) || 0;
    if (!(t >= AUDIO_RESUME_MIN_SEC)) return 0;
    if (d > 0 && t >= d * AUDIO_RESUME_END_FRACTION) return 0;
    return sayingStart(track, Math.max(0, t - AUDIO_RESUME_REWIND_SEC));
  } catch (_e) { return 0; }
}

export function _persist() {
  // Durable per-recording memory rides the same call sites as the boot
  // snapshot, and ahead of its storage guards: the two are independent.
  _rememberCurrentPosition(false);
  let s;
  try { s = _snapshot(); } catch (_e) { return; }
  if (!s) return;
  if (s === 'clear') { _clearPersist(); return; }
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(PERSIST_KEY, JSON.stringify(s)); } catch (_e) { /* storage full/blocked — resume is best-effort */ }
  _persistDurable(s);
}

/** The one record both channels write. Null when there is nothing to remember;
 *  'clear' when the recording the listener heard to its end was the last one
 *  (see below). */
function _snapshot() {
  const src = _pendingRestore || _source;
  let qi = _pendingRestore ? _pendingRestore.qi : _state.qi;
  let track = _pendingRestore ? _state.queue[0] : _state.queue[_state.qi];
  // Exact to the millisecond (2026-09-11): it was floored, and a floor lost up
  // to a second at the one moment the reader cannot tap through — the close.
  let time = Math.round((_state.time || 0) * 1000) / 1000;
  /* The snapshot must not name a recording that was heard to its end (a sleep timer stops there without a step onward):
     the next start would finish it again and count it twice. So it names the next one, and after the last it is
     cleared. The bar itself stays where the listener fell asleep. */
  /* Cannot be both today, but a restored bar has a queue of ONE: this would clear the place. */
  if (!_pendingRestore && _finishedUrl && track && track.url === _finishedUrl) {
    if (qi + 1 >= _state.queue.length) return 'clear';
    qi += 1;
    track = _state.queue[qi];
    time = 0;
  }
  const savedTrack = normalizeAudioTrack(track);
  if (!src || !savedTrack) return null;
  const queueForCustomSource = _pendingRestore && Array.isArray(_pendingRestore.queue)
    ? _pendingRestore.queue
    : _state.queue;
  const customQueue = src.mode === 'custom' ? _savedCustomQueue(queueForCustomSource) : undefined;
  const songs = src.mode === 'songs' ? _songsSnapshotFields(src, savedTrack, qi) : null;
  return {
    v: 2,
    mode: src.mode, volKey: src.volKey, label: src.label,
    qi: songs ? songs.qi : qi,
    key: savedTrack.key,
    time,
    d: track === _state.queue[_state.qi] && _state.duration > 0 ? Math.round(_state.duration) : undefined,   // how long it runs: the bar says what is left before anything loads
    track: savedTrack,
    heard: (savedTrack.key == null && _sectionHeard()) || undefined,
    customQueue,
    startKey: (songs ? songs.startKey : src.startKey) || undefined,
    startIndex: typeof src.startIndex === 'number' ? src.startIndex : undefined,
    startPartIndex: src.startPartIndex ? src.startPartIndex : undefined,
    startReader: src.startReader || undefined,
    reader: src.reader || undefined,
    portion: src.portion || undefined,
    filter: songs ? songs.filter : undefined,
    one: songs && songs.one ? true : undefined,
    seed: songs && songs.seed ? songs.seed : undefined,
    shuffle: songs && songs.shuffle ? true : undefined,
    ids: songs ? songs.ids : undefined,
    wrap: songs && songs.wrap ? true : undefined,
    swaps: songs && songs.swaps ? songs.swaps : undefined,
    down: songs && songs.down ? songs.down : undefined,
    repeat: songs && _state.repeat !== 'off' ? _state.repeat : undefined,
    at: Date.now(),   // which copy is newer, when the two channels disagree at boot
  };
}

/* Made once for each queue: an edit makes a new array. */
let _customSaved = /** @type {{ queue: Track[] | null, saved: any[] }} */ ({ queue: null, saved: [] });
/** @param {Track[]} queue @returns {any[]} */
function _savedCustomQueue(queue) {
  if (_customSaved.queue !== queue) _customSaved = { queue, saved: queue.map(normalizeQueuedTrack).filter(Boolean) };
  return _customSaved.saved;
}

/** As many as playSongs takes (SONG_IDS_MAX). A longer list is kept from the playing song on. */
const SONG_IDS_PERSIST = 1000;

/**
 * The description, never the queue. Where the list is cut, startKey and qi move along.
 * @param {any} src @param {Track} track @param {number} qi
 * @returns {{ filter: any, one: boolean, seed: number, shuffle: boolean, ids: string[] | undefined, startKey: string | null, qi: number, wrap: boolean, swaps: Record<string, string> | null, down: string[] | null }}
 */
function _songsSnapshotFields(src, track, qi) {
  let ids = Array.isArray(src.ids) ? src.ids.filter(isSongId) : undefined;
  let startKey = src.startKey || null;
  if (ids && ids.length > SONG_IDS_PERSIST) {
    const at = Math.max(0, ids.indexOf(songIdOfKey(track.key)));
    ids = ids.slice(at, at + SONG_IDS_PERSIST);
    startKey = null;
    qi = 0;
  }
  return { filter: ids ? undefined : normalizeSongFilter(src.filter), one: !ids && !!src.one, seed: Number(src.seed) >>> 0, shuffle: !!src.shuffle, ids, startKey, qi,
    wrap: !ids && !!src.wrap, swaps: ids ? null : cleanSongSwaps(src.swaps), down: !ids && src.shuffle ? _downList(src.down) : null };
}

/** The thumbs-down ids a shuffled songs source was made with (sy4-3), as a list, or null. @param {unknown} down */
function _downList(down) {
  const set = cleanDownIds(down);
  return set ? Array.from(set) : null;
}

export function _clearPersist() {
  try { if (typeof localStorage !== 'undefined') localStorage.removeItem(PERSIST_KEY); } catch (_e) { /* ditto */ }
  const idb = _idb();
  if (idb) { try { Promise.resolve(idb.delete(SNAPSHOT_STORE, SNAPSHOT_KEY)).catch(() => {}); } catch (_e) { /* ditto */ } }
}

/* ── It must outlast a kill ──
   Chromium writes localStorage to the disk about once a minute, and a killed app loses the rest; an IndexedDB write is
   there at once. So the whole snapshot also goes there, each second while playing. localStorage draws the bar at once;
   then the IndexedDB copy wins, unless the other is newer. Without IDBAdapter nothing of this. */
const SNAPSHOT_STORE = 'meta';
const SNAPSHOT_KEY = 'audio-snapshot';
const _idb = () => _g().IDBAdapter || null;
/** Epoch ms stamped on the copy the bar was restored from (0: none, or unstamped). */
let _restoredAt = 0;
function _persistDurable(s) {
  const idb = _idb();
  if (!idb) return;
  try { Promise.resolve(idb.put(SNAPSHOT_STORE, SNAPSHOT_KEY, s)).catch(() => {}); }
  catch (_e) { /* best-effort: the LS copy still has the last 5 s */ }
}
export function _persistDurableOnly() {
  let s;
  try { s = _snapshot(); } catch (_e) { return; }
  if (s && s !== 'clear') _persistDurable(s);
}
/** A bar already rebuilt by a quick tap keeps what it started from. */
export async function _adoptDurableSnapshot() {
  const idb = _idb();
  if (!idb) return;
  let rec = null;
  try { rec = await idb.get(SNAPSHOT_STORE, SNAPSHOT_KEY); } catch (_e) { return; }
  if (!rec || typeof rec !== 'object' || typeof rec.at !== 'number') return;
  if (_state.status !== 'idle' && !_pendingRestore) return;   // live already: the reader pressed Play
  if (_pendingRestore && rec.at < _restoredAt) return;         // the LS copy is newer
  if (_applySnapshot(rec)) _notify();
}

/**
 * For Close's Undo: what a reload would restore, so that every kind of queue comes back.
 * @returns {any} null when there is nothing to bring back
 */
export function _undoSnapshot() {
  try { const s = _snapshot(); return s && s !== 'clear' ? s : null; } catch (_e) { return null; }
}

/**
 * Put an _undoSnapshot record back on the bar, paused at its place, the way a reload does.
 * @param {any} rec @returns {boolean} whether the record was usable
 */
export function _applyUndoSnapshot(rec) { return _applySnapshot(rec); }

/**
 * The paused bar from the snapshot, with one placeholder track; the first tap builds the queue (_rebuildRestoredQueue).
 * @returns {void}
 */
export function _restoreFromSaved() {
  try {
    if (typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(PERSIST_KEY);
    if (!raw) return;
    _applySnapshot(JSON.parse(raw));
  } catch (_e) { _setPendingRestore(null); }
}

/**
 * Hand a snapshot record (either channel) to the bar as a pending restore.
 * @param {any} s
 * @returns {boolean} whether the record was usable
 */
function _applySnapshot(s) {
  try {
    if (!s || (s.v !== 1 && s.v !== 2)) return false;
    const track = normalizeAudioTrack(s.track);
    const mode = s.mode === 'letter' || s.mode === 'collection' || s.mode === 'section' || s.mode === 'custom' || s.mode === 'songs'
      ? s.mode
      : null;
    if (!track || !mode) return false;
    // A songs snapshot must name a song, and its descriptor is re-validated key
    // by key: it is stored data, and it decides what the rebuild will queue.
    if (mode === 'songs' && !_isSong(track)) return false;
    const songIds = mode === 'songs' && Array.isArray(s.ids) ? s.ids.filter(isSongId).slice(0, SONG_IDS_PERSIST) : null;
    const customQueue = mode === 'custom' && Array.isArray(s.customQueue)
      ? s.customQueue.map(normalizeQueuedTrack).filter(Boolean)
      : [];
    if (mode === 'custom' && !customQueue.length) return false;
    _setPendingRestore({
      mode,
      volKey: typeof s.volKey === 'string' ? s.volKey : '',
      label: typeof s.label === 'string' ? s.label : null,
      qi: Math.max(0, Math.floor(Number(s.qi) || 0)),
      key: typeof s.key === 'string' ? s.key : track.key,
      url: track.url,
      time: Math.max(0, Number(s.time) || 0),
      at: typeof s.at === 'number' ? s.at : 0,
      queue: customQueue,
      startKey: typeof s.startKey === 'string' ? s.startKey : null,
      startIndex: Number.isInteger(s.startIndex) && s.startIndex >= 0 ? s.startIndex : null,
      // Null, and not 0: an old snapshot has none.
      startPartIndex: Number.isInteger(s.startPartIndex) && s.startPartIndex > 0 ? s.startPartIndex : null,
      startReader: typeof s.startReader === 'string' ? s.startReader : null,
      reader: typeof s.reader === 'string' ? s.reader : null,
      portion: mode === 'custom' && (s.portion === true || typeof s.portion === 'string') && s.portion,   // the plan's id; true in a place saved before 12-23
      filter: mode === 'songs' && !songIds ? normalizeSongFilter(s.filter) : null,
      one: mode === 'songs' && !songIds && s.one === true,
      seed: mode === 'songs' ? (Number(s.seed) >>> 0) : 0,
      shuffle: mode === 'songs' && s.shuffle === true,
      ids: songIds,
      wrap: mode === 'songs' && !songIds && s.wrap === true,
      swaps: mode === 'songs' && !songIds ? cleanSongSwaps(s.swaps) : null,
      down: mode === 'songs' && !songIds && s.shuffle === true ? _downList(s.down) : null,
    });
    _setSectionHeard(s.heard);
    _restoredAt = typeof s.at === 'number' ? s.at : 0;
    // A compilation's saved title may carry a hand range the timings correct (r3 review): its name only until
    // the rebuild, or the timings landing, gives the right one (sections.js).
    _state.queue = [mode === 'section' ? { ...track, title: neutralSections([[track.title]])[0][0] } : track];
    _state.qi = 0;
    _state.time = _pendingRestore.time;
    _state.duration = Number(s.d) >= _state.time ? Number(s.d) : 0;   // none in a snapshot from before 12-22
    _state.status = 'paused';
    // The desk shows the songs session's shuffle and repeat before the rebuild.
    _state.shuffle = !!_pendingRestore.shuffle;
    _state.repeat = mode === 'songs' && (s.repeat === 'one' || s.repeat === 'all') ? s.repeat : 'off';
    // The restored bar is a song: start the catalog on its way now (cover,
    // version, the queue the first tap rebuilds). Idempotent and fail-quiet.
    if (mode === 'songs') void loadSongCatalog();
    else placesSoon(_pendingRestore.volKey);
    _followLibraryRate();
    _notify();
    return true;
  } catch (_e) { _setPendingRestore(null); return false; }
}
