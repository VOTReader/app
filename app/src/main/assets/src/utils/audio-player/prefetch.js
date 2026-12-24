// @ts-check
/* audio-player/prefetch — the next queued recording, loaded ahead (web engine only). */

import { AUDIO_BIBLE_RELEASE_PREFIX } from '../audio-track.js';
import {
  _ahead,
  _el,
  _native,
  _needsTap,
  _offline,
  _pendingRestore,
  _setAhead,
  _state,
} from './core.js';
import { _songKept } from './offline.js';
import { OfflineAudio } from '../offline-audio.js';

/* ── the next recording, loaded ahead (owner directive 2026-08-09; held since 2026-12-23) ───────────────────
   When the CURRENT track is fully buffered and the connection is healthy, a second, detached <audio> loads the next
   one and HOLDS it. When its turn comes that element plays it (_takeAhead, from _start) and the one that has played
   loads the recording after it: the two take turns.
   It used to load two, let go of them and count on the HTTP cache. GitHub sends every request for a recording to a
   signed address that is a new one after one to three minutes, and the cache files the sound under that address, so
   by the end of a letter the copy was never found again: 5 to 8 s of silence at each seam (a recording has 4 MB of
   picture ahead of its sound) and every letter paid for twice. Measured 2026-12-23, six minutes after the load: 9.9 s
   to the first sound from another element, 0.27 s from the one that holds it.
   The element loading ahead is not a second player: the engine hears only the one that plays (_listen), and the
   one-audio arbitration never sees a detached element. fetch() is not an option here — connect-src deliberately
   excludes the asset hosts; media-src is the allowed lane. */

/* Safari lets an element sound only after a play() or a load() on it inside a tap, and from then on for good. So a tap
   while the player is up readies the spare element with an empty load() (no request), and only a readied one loads
   ahead: until 2026-12-23 an iPhone loaded every next recording into an element that was never allowed to play it.
   One that is refused all the same is taken back (_takeBack), and the element that has played goes on. */

/** How far ahead to look for a recording that needs the network. One is held at a time. */
const LOOK_AHEAD = 2;
/** The element that loads ahead. */
let _warmEl = /** @type {HTMLAudioElement | null} */ (null);
/** Elements that have this module's listeners (they swap places with the player's own). */
const _known = new WeakSet();
/** Elements a tap has reached (Safari). */
const _tapped = new WeakSet();
let _warmTimer = /** @type {ReturnType<typeof setTimeout> | null} */ (null);
/** A load that gets nothing for this long is let go and tried again. A slow one is left to finish: of a letter's, the
 *  browser says nothing before its 4 MB of picture is through (engine.js PICTURE_MS), 70 s at 0.5 Mbit/s. */
const WARM_QUIET_MS = 120000;
/** How long a recording that answered with an error is left alone. The ticks that ask for a warm come about once a
 *  second, so without this a bad URL is re-requested every second for as long as the current track plays. */
const WARM_RETRY_MS = 60000;
/** @type {Map<string, number>} URL -> when it may be tried again. */
const _warmFailedUntil = new Map();

/** Save-Data or a 2g-class link means: never spend speculative bytes. */
function _connectionPoor() {
  const c = typeof navigator !== 'undefined' ? /** @type {any} */ (navigator).connection : null;
  if (!c) return false;
  if (c.saveData) return true;
  const t = c.effectiveType || '';
  return t === 'slow-2g' || t === '2g';
}

/** The current track has everything it needs — spare bandwidth exists. */
function _mainFullyBuffered() {
  if (!_el) return false;
  const dur = _el.duration || 0;
  const b = _el.buffered;
  if (!(dur > 0) || !b || !b.length) return false;
  return b.end(b.length - 1) >= dur - 0.5;
}

/** The coming tracks that need the network, nearest first. @returns {string[]} */
function _warmTargets() {
  const out = [];
  const limit = Math.min(_state.queue.length, _state.qi + 1 + LOOK_AHEAD);
  for (let i = _state.qi + 1; i < limit; i++) {
    const url = _state.queue[i] && _state.queue[i].url;
    if (_songKept(_state.queue[i])) continue;   // on the phone already: nothing to load
    // A recording saved in this browser plays its own copy, signal or none (offline-audio-web webSrc): loading it from
    // GitHub spent the listener's data on bytes nothing reads (lw-data-24.2). Native never warms (see below).
    if (url && OfflineAudio.isSaved(url)) continue;
    // Whole-book Bible tracks are 30–260 MB each — loading one ahead is a full
    // audiobook download. That shape now lives ONLY on audio-bible-v1 (legacy
    // saved tracks + pre-switch resumes), so the skip is a single prefix test;
    // every shipped edition is per-chapter and loads like a letter.
    if (url && url.lastIndexOf(AUDIO_BIBLE_RELEASE_PREFIX, 0) !== 0) out.push(url);
  }
  return out;
}

function _clearWarmTimer() {
  if (_warmTimer) { clearTimeout(_warmTimer); _warmTimer = null; }
}

/** @param {HTMLAudioElement} el */
function _empty(el) {
  try { el.removeAttribute('src'); el.load(); } catch (_e) { /* already idle */ }
}

/** Let go of what is loaded ahead, and of its connection. */
export function _stopWarming() {
  _clearWarmTimer();
  _setAhead(null);
  if (_warmEl) _empty(_warmEl);
}

/** (Re)start the wait for data. */
function _armWarmTimer() {
  _clearWarmTimer();
  _warmTimer = setTimeout(_stopWarming, WARM_QUIET_MS);
}

/** @param {HTMLAudioElement} w the element that loads ahead from here on */
function _hire(w) {
  _warmEl = w;
  w.preload = 'auto';
  if (_known.has(w)) return;
  _known.add(w);
  const on = (/** @type {string} */ type, /** @type {() => void} */ fn) => w.addEventListener(type, () => {
    if (_ahead && _ahead.el === w) fn();   // not while it is the one playing, nor as it is emptied
  });
  on('progress', () => { if (_warmTimer) _armWarmTimer(); });
  // Enough to play from. 'suspend' = the browser chose to stop fetching, with usable data in hand.
  on('canplaythrough', _clearWarmTimer);
  on('suspend', () => { if (w.readyState >= 3) _clearWarmTimer(); });
  on('error', () => {
    if (_ahead) _warmFailedUntil.set(_ahead.url, Date.now() + WARM_RETRY_MS);
    _stopWarming();
  });
}

/**
 * The element that holds `src`, to play it from here on; null when nothing does. What has loaded so far comes with it,
 * so a recording still on its way is not begun again. The caller gives its own element back (_giveSpare).
 * @param {string} src @returns {HTMLAudioElement | null}
 */
export function _takeAhead(src) {
  if (!_ahead || _ahead.url !== src || _ahead.el.error) return null;
  const { el } = _ahead;
  _clearWarmTimer();
  _setAhead(null);
  _warmEl = null;
  return el;
}

/** The element that has played is the next to load ahead. @param {HTMLAudioElement} el */
export function _giveSpare(el) {
  try { el.pause(); } catch (_e) { /* already detached */ }
  _hire(el);
  _tapped.add(el);
  _empty(el);
}

/** The browser would not let `refused` sound: it waits for a tap again, and the element that has played is given back
 *  to play on. @param {HTMLAudioElement} refused @returns {HTMLAudioElement | null} */
export function _takeBack(refused) {
  const el = _warmEl;
  if (!el || el === refused) return null;
  _stopWarming();
  _giveSpare(refused);
  _tapped.delete(refused);
  return el;
}

/** Safari: ready the spare element. Only inside a tap does it do anything there. */
export function _readySpare() {
  if (!_needsTap() || _native || _ahead) return;
  const act = /** @type {any} */ (navigator).userActivation;
  if (!act || !act.isActive) return;
  if (!_warmEl) _hire(new Audio());
  const el = /** @type {HTMLAudioElement} */ (_warmEl);
  if (_tapped.has(el)) return;
  _tapped.add(el);
  try { el.load(); } catch (_e) { /* the next tap tries again */ _tapped.delete(el); }
}

// A start can come after its tap (a list still loading), and a refused element waits for the next one.
if (_needsTap() && typeof document !== 'undefined') {
  document.addEventListener('click', () => { if (_state.status !== 'idle') _readySpare(); }, true);
}

export function _maybePrefetchNext() {
  if (_native) return;   // m3: native already holds the next recording (upcoming) and buffers it itself
  if (_state.status === 'idle' || _pendingRestore) return;
  if (_needsTap() && !(_warmEl && _tapped.has(_warmEl))) return;
  if (_offline() || _connectionPoor() || !_mainFullyBuffered()) return;
  const targets = _warmTargets();
  if (_ahead && targets.includes(_ahead.url)) return;   // still coming up: held until its turn
  const url = targets.find((u) => Date.now() >= (_warmFailedUntil.get(u) || 0));
  if (!url) { if (_ahead) _stopWarming(); return; }
  if (!_warmEl) _hire(new Audio());
  const el = /** @type {HTMLAudioElement} */ (_warmEl);
  _setAhead({ el, url });
  el.src = url;
  _armWarmTimer();
}
