// @ts-check
/* What every part of the player shares: the ONE state object with its subscribers and version, the handles (the
   element, the engine, the source, the pending restore, the reading speed), the corpus globals read at call time, the
   words the player says, and `late`. Nothing plays here. The public face is utils/audio-player.js. */

import { deviceCopy } from '../device-word.js';
import { showToast } from '../toast.js';
import {
  audioAssetUrl,
  bibleAudioAssetUrl,
  bibleReleaseTagFor,
  isSongKey,
  isSongUrl,
  normalizeAudioRate,
} from '../audio-track.js';

/** @typedef {import('../audio-player.js').Track} Track */
/** @typedef {import('../audio-player.js').AudioPlayerState} AudioPlayerState */

/** Shared DOM id so every audio message replaces the previous one. */
export const AUDIO_TOAST_ID = 'vot-toast-audio';

/** Offline, and nothing asked for is on the phone: says what to do (downloads brief 2026-10-23, section 7 item 4). */
export const OFFLINE_MSG = deviceCopy('You’re offline, and this isn’t on this phone. Go online to listen.');
export const LOAD_FAIL_MSG = 'Couldn’t play this recording. Try again.';
/** A streamed recording that died at the network (MediaError 2) with the phone still online: a dead zone (U04.2). */
export const NO_SIGNAL_MSG = deviceCopy('You’re offline, and this recording isn’t on this phone.');
/** The connection went under what was playing or starting: the player waits for it (wait.js). */
export const WAIT_MSG = 'You’re offline. This plays as soon as the connection is back.';
/** Offline, a Next or Previous with nothing that way on the phone: refused, so the one playing plays on (RC.1). */
export const NEXT_OFFLINE_MSG = deviceCopy('You’re offline, and the next recording isn’t on this phone.');
export const PREV_OFFLINE_MSG = deviceCopy('You’re offline, and the one before isn’t on this phone.');

/**
 * The manifest has Google Drive's ids, but Drive answers 403 to a page of another site. The recordings are mirrored to
 * a GitHub release (tools/mirror-audio-release.py) as `<driveFileId>.mp3`, with audio/mpeg as their type, for Chromium
 * plays nothing else there.
 * @param {string} id - Google Drive file id (doubles as the release asset name)
 * @returns {string}
 */
export function trackUrl(id) {
  return audioAssetUrl(id);
}

/** @type {HTMLAudioElement | null} */
export let _el = null;
/** Write from another module of the player (the binding is read-only outside this one). @param {typeof _el} v */
export function _setEl(v) { _el = v; }
/** The recording that comes next, loaded ahead in an element of its own (prefetch.js); that element plays it when its
 *  turn comes. */
export let _ahead = /** @type {{ el: HTMLAudioElement, url: string } | null} */ (null);
/** Write from another module of the player (the binding is read-only outside this one). @param {typeof _ahead} v */
export function _setAhead(v) { _ahead = v; }
/** Safari, and every browser on an iPhone: an element may sound only once a tap has reached it (prefetch.js
 *  _readySpare). @returns {boolean} */
export function _needsTap() { return typeof navigator !== 'undefined' && /^Apple/.test(navigator.vendor || ''); }
/** True once _ensureEl chose the native stand-in (native-audio.js, m3). */
export let _native = false;
/** Write from another module of the player (the binding is read-only outside this one). @param {typeof _native} v */
export function _setNative(v) { _native = v; }
/** @type {Set<() => void>} */
const _listeners = new Set();
let _version = 0;
/** @type {AudioPlayerState} */
export const _state = { status: 'idle', queue: [], qi: 0, time: 0, duration: 0, rate: 1, sleepEndsAt: 0, sleepMinutes: 0, sleepAtTrackEnd: false, sleepAtQueueEnd: false, restoring: false, sourceMode: /** @type {'letter'|'collection'|'section'|'custom'|'songs'|''} */ (''), sourceLabel: '', shuffle: false, repeat: /** @type {'off'|'one'|'all'} */ ('off'), failed: null, waiting: false };
/**
 * The speed chosen for letters and chapters. `_state.rate` is what plays now, which is 1 for a song; the next reading
 * has this one again.
 */
export let _readingRate = 1;
/** Write from another module of the player (the binding is read-only outside this one). @param {typeof _readingRate} v */
export function _setReadingRate(v) { _readingRate = v; }
/** The skip buttons' step in whole seconds, from Settings › Listening › Skip Buttons (setSkipSeconds). */
export const SKIP_DEFAULT_SEC = 10;
export const SKIP_MIN_SEC = 5;
export const SKIP_MAX_SEC = 60;
export let _skipSec = SKIP_DEFAULT_SEC;
/** @param {number} v */
export function _setSkipSec(v) { _skipSec = v; }
export const _g = () => /** @type {any} */ (globalThis);
/** AudioLibraryStore lives in bundle-b; resolve it at call time to avoid a second bundled singleton. */
export const _library = () => _g().AudioLibraryStore || null;
/** AudioPositionsStore is the same bundle and the same rule — the per-recording
 *  resume map is reached by runtime bridge, never imported from bundle-d. */
export const _positions = () => _g().AudioPositionsStore || null;
/** @returns {Record<string, Array<any[]>> | null} */
export const _manifest = () => _g().AUDIO_MANIFEST || null;
/**
 * The recording that plays now in place of `url`'s (AUDIO_REPLACED), or `url` itself. @param {string} url @returns
 * {string}
 */
export function nowUrl(url) {
  const id = (_g().AUDIO_REPLACED || {})[String(url).slice(String(url).lastIndexOf('/') + 1, -4)];
  return id ? trackUrl(id) : url;
}
/** @returns {Record<string, Array<any[]>> | null} */
export const _sections = () => _g().AUDIO_SECTIONS || null;
/**
 * The other readings of a letter, by the readers' rank; only letters that have one.
 * @returns {Record<string, Array<any[]>> | null}
 */
export const _alternates = () => _g().AUDIO_ALTERNATES || null;
/** Bible-edition manifest — rides bundle-a (critical path), so it exists from boot. */
export const _bibleManifest = () => _g().BIBLE_AUDIO_MANIFEST || null;
/** 'bible-*': a recorded Bible, a track for each chapter, from that edition's own releases. */
export const _isBibleVol = (volKey) => typeof volKey === 'string' && volKey.lastIndexOf('bible-', 0) === 0;
/** A Songs of the Letters track (`song:<id>`, or anything streaming a song
 *  URL). Songs are not readings: they earn no read credit, no lifetime counts,
 *  no resume point, and play at 1×. */
export const _isSong = (track) => !!track && (isSongKey(track.key) || isSongUrl(track.url));
/** The manifest a volKey's entries live in. */
export const _mapFor = (volKey) => (_isBibleVol(volKey) ? _bibleManifest() : _manifest());
/** Release-aware asset → stream URL for a volKey's tracks. */
// The ONE place that knows an edition's release, so that an address made here and one compared with a saved track are
// the same.
export const _assetUrlFor = (volKey, id) => (_isBibleVol(volKey)
  ? bibleAudioAssetUrl(id, bibleReleaseTagFor(volKey))
  : trackUrl(id));

export function _notify() {
  _shapeVersion++;
  _notifyTick();
}

/** Bumped by every notify but the 1 Hz clock tick (s18.3, idea sweep 2026-10-22). */
let _shapeVersion = 0;
/** The clock's whole second moved, nothing else: subscribers re-read the clock; the shape version stays. */
export function _notifyTick() {
  _version++;
  _syncNativeUpcoming();
  for (const cb of _listeners) {
    try { cb(); } catch (e) { console.warn('[audio] subscriber threw', e); }
  }
}
/** The snapshot for a screen that draws no clock (with liveLetter: the facade's getShape). @returns {number} */
export function getShapeVersion() { return _shapeVersion; }

/** @returns {boolean} */
export function _offline() {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

/** Said politely: an assertive one would cut into the screen reader over the audio. @param {string} text */
export function _toast(text) {
  showToast({ id: AUDIO_TOAST_ID, className: 'vot-toast', text, ariaLive: 'polite' });
}

/**
 * With one action ("Sleep timer ended · Keep listening +15 min"). The button goes with the words at the next notice.
 * @param {string} text @param {string} label @param {() => void} act
 */
export function _toastAction(text, label, act) {
  showToast({ id: AUDIO_TOAST_ID, className: 'vot-toast vot-toast-action', text, ariaLive: 'polite', durationMs: 8000 });
  const el = typeof document !== 'undefined' ? document.getElementById(AUDIO_TOAST_ID) : null;
  if (!el) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'vot-escape-btn';
  btn.textContent = label;
  btn.addEventListener('click', () => { el.classList.remove('show'); act(); }, { once: true });
  el.appendChild(btn);
}

/** Keep native's next recording in step with the queue and its modes (cheap: one short JSON compare). */
function _syncNativeUpcoming() {
  if (_native && _el) /** @type {any} */ (_el).syncUpcoming();
}
/**
 * How the queue was made, from which a start builds it again.
 * `custom`: a queue the listener changed, kept as it is.
 * `startKey`, `startIndex`, and `startPartIndex` within a letter of several parts: where the listener began; what was
 * left behind never comes back.
 * `startReader`: the voice of the first letter; `reader`: the one picked on the way, for the letters after
 * (switchVoiceInPlace).
 * `mode: 'songs'`: a `filter` and a `seed`, or `ids`, and never the songs themselves, for this is written every second.
 * song-catalog.js's songQueue() makes the same queue of it.
 * @type {{ mode: 'letter'|'collection'|'section'|'custom'|'songs', volKey: string, label: string|null, startKey?: string|null, startIndex?: number|null, startReader?: string|null, reader?: string|null, startPartIndex?: number|null, portion?: boolean | string, filter?: any, one?: boolean, seed?: number, shuffle?: boolean, ids?: string[] | null, wrap?: boolean, swaps?: Record<string, string> | null, down?: string[] | null, fromSection?: any, edited?: boolean } | null}
 */
export let _source = null;
/** Descriptor waiting for its queue rebuild (set only by _restoreFromSaved). */
export let _pendingRestore = /** @type {any} */ (null);
/* Both descriptors above are module-private, but the listening desk has to
   DESCRIBE the queue they define — "1 recording" and a Restart-labelled prev
   are lies while a restore placeholder stands in for an unknown queue, and a
   voice switch must warn before discarding a queue the listener edited. Each
   gets one writer that mirrors the fact the desk needs into public state, so
   the mirror cannot drift from the descriptor. */

/** The list of songs playing, by its name ("Pop", "Saved"); '' for anything else. @param {any} next @returns {string} */
function _songsLabel(next) { return (next && next.mode === 'songs' && next.label) || ''; }

/** @param {typeof _source} next @returns {void} */
export function _setSource(next) {
  _source = next;
  _state.sourceMode = next ? next.mode : '';
  _state.sourceLabel = _songsLabel(next);
  // Shuffle is a fact about the songs descriptor; repeat is a songs-session
  // setting that no other queue may inherit (a letter must never loop).
  _state.shuffle = !!(next && next.mode === 'songs' && next.shuffle);
  if (!next || next.mode !== 'songs') _state.repeat = 'off';
}

/** @param {any} next @returns {void} */
export function _setPendingRestore(next) {
  _pendingRestore = next || null;
  _state.restoring = !!_pendingRestore;
  if (next) { _state.sourceLabel = _songsLabel(next); _state.sourceMode = next.mode; }
}
/* While a restored bar waits, nothing is loaded that would bring the speed along, so the player follows the store,
   which is read later than this file. Once a track is live the player writes the store and never follows it. */
let _libraryWatched = false;
export function _followLibraryRate() {
  const pull = () => {
    if (!_pendingRestore) return;
    const library = _library();
    if (!library || typeof library.getPlaybackRate !== 'function') return;
    _readingRate = normalizeAudioRate(library.getPlaybackRate());
    const next = isSongKey(_pendingRestore.key) ? 1 : _readingRate;   // a restored song still plays at 1×
    if (next !== _state.rate) { _state.rate = next; _notify(); }
  };
  pull();
  if (_libraryWatched) return;
  const library = _library();
  if (library && typeof library.subscribe === 'function') { _libraryWatched = true; library.subscribe(pull); }
}

/* ── store contract ───────────────────────────────────────────────────── */

/**
 * @param {() => void} callback
 * @returns {() => void} unsubscribe
 */
export function subscribe(callback) {
  if (_pendingRestore && !_libraryWatched) _followLibraryRate();   // ra3: the store may not exist at module eval
  _listeners.add(callback);
  return () => { _listeners.delete(callback); };
}

/**
 * Monotonic version counter — the useSyncExternalStore snapshot.
 *
 * @returns {number}
 */
export function getVersion() { return _version; }

/**
 * The LIVE object and no copy, for it is asked at every timeupdate. READ-ONLY for callers, its tracks too.
 * @returns {AudioPlayerState}
 */
export function getState() { return _state; }


/* ── Verbs called upward ──
   The parts call each other in a circle, and tools/structure.mjs forbids import cycles. So they have an order (core,
   catalog, offline, prefetch, sections, credit, persist, sleep, media-session, engine, songs, queue, restore,
   transport), and a call to one ABOVE goes through this table, which that part fills as it loads. All are loaded before
   anything plays. */
/** @type {Record<string, any>} */
export const late = {};
