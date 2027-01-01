// @ts-check
/* audio-player/transport — the listener's controls on a live queue: play/pause, next/prev, jump, seek,
   speed, stop, and the pause other parts of the app ask for. */

import { NetStatus } from '../net-status.js';
import { SongKeep } from '../song-keep.js';
import { normalizeAudioRate } from '../audio-track.js';
import {
  _el,
  _isSong,
  late,
  _library,
  _native,
  NEXT_OFFLINE_MSG,
  _notify,
  OFFLINE_MSG,
  _pendingRestore,
  PREV_OFFLINE_MSG,
  _setPendingRestore,
  _readingRate,
  _setReadingRate,
  _setSkipSec,
  _setSource,
  _skipSec,
  SKIP_DEFAULT_SEC,
  SKIP_MAX_SEC,
  SKIP_MIN_SEC,
  _source,
  _state,
  _toast,
} from './core.js';
import { _countPlay, _setSongRecordPending } from './credit.js';
import {
  _clearOfflineSkip,
  _clearStallWatchdog,
  _dropArmedSeek,
  _errorTime,
  _forgetLastGood,
  _lastTick,
  _markPaused,
  _pickUp,
  _seekOnMetadata,
  _setErrorTime,
  _setLastTick,
  _setPrewarmKey,
  _reloadCurrent,
  _setPausedAt,
  _start,
  _startAt,
} from './engine.js';
import { _clearMediaSession, _pauseOtherDomAudio, _setAudioActive, _syncMediaSessionPosition, _syncNative } from './media-session.js';
import { _downloadedReading, _holdsOtherForm, _isHere, _offlineRefuses, _srcFor, _unreachable } from './offline.js';
import {
  _applyUndoSnapshot,
  _clearPersist,
  _persist,
  _rememberCurrentPosition,
  _rememberOutgoingPosition,
  _setLastPersistSec,
  _undoSnapshot,
} from './persist.js';
import { _stopWarming } from './prefetch.js';
import { _rebuildInFlight, _rebuildRestored, _rebuildRestoredQueue, _toggleRebuildStart } from './restore.js';
import { _seamStop } from './seam.js';
import { _resetSectionFollow, _setSecLastT } from './sections.js';
import { _clearSleepTimer, _sleepOverInPause } from './sleep.js';
import { _repeatMode } from './songs.js';
import { _endWait } from './wait.js';

/** Restart-vs-step-back threshold for prev(), seconds (the usual media convention). */
const PREV_RESTART_SEC = 3;

/* ── transport ────────────────────────────────────────────────────────── */

/**
 * Pause when playing, resume when paused, no-op when idle.
 *
 * @returns {void}
 */
export function toggle() {
  if (_state.status === 'idle') return;
  // A restored bar has no live element yet — the first tap rebuilds the real
  // queue from the persisted descriptor and starts at the saved position.
  if (_pendingRestore) { void _rebuildRestoredQueue(); return; }
  // A tap while that rebuild waits for its corpus (the bar says Loading) takes the Play back, or asks again (s32.1).
  if (_rebuildInFlight()) { _toggleRebuildStart(); return; }
  if (!_el) return;
  // Anything that isn't 'paused' is a live element — pause it and let the
  // 'pause' listener own the status flip (one source of truth).
  if (_state.status !== 'paused') {
    _el.pause();
    // Some WebViews fire no `pause` while a play request is settling.
    _markPaused();
    return;
  }
  _sleepOverInPause();

  // Paused at the end of a recording: Play moves on, for play() there begins it again and counts it twice. As a seam
  // does (atSeam). At the end of the order Play starts it over.
  if (_el.ended && !_el.error && (_state.qi + 1 < _state.queue.length || _repeatMode() === 'all')) { next(true); return; }
  const track = _state.queue[_state.qi];
  if (!track) return;
  // A failed element stays failed until src is set again, and one that holds another recording must load the bar's.
  const src = _srcFor(track);
  // Paused before anything of it had come: a start of its own, with its watch. The request under way goes on, but it may be a dead one.
  if (!_native && !_el.error && _el.src === src && !_el.readyState) { const to = _state.time || _errorTime; _startAt(() => to); return; }
  const afresh = _el.error || _el.src !== src;
  const left = afresh && !_holdsOtherForm(track) ? _errorTime : _state.time;
  const at = _el.ended ? left : _pickUp(left);   // heard to its very end: Play starts it over
  if (afresh) {
    // Load it again and go back to the place. A pause across a change of signal swaps the stream for the saved copy.
    _reloadCurrent(at);
  } else if (at !== left) seek(at);
  _pauseOtherDomAudio(null);   // as _start does: a voice note played meanwhile sounded on under the letter
  const p = _el.play();
  if (p && typeof p.catch === 'function') p.catch(() => {});
}

/**
 * Where Next goes in a songs queue, which its page says beforehand: the song after this one, round to the top with
 * Repeat all. Without a signal the first that is on the phone.
 * @param {{ queue: any[], qi: number }} [of] after a restart the list the bar stands for (peekRestored)
 * @returns {number} its place in the queue; -1 when none can come
 */
export function comesNext({ queue, qi } = _state) {
  const n = queue.length, last = _repeatMode() === 'all' ? qi + n : n - 1, off = NetStatus.isOffline();
  for (let i = qi + 1; i <= last; i++) {
    const t = /** @type {any} */ (queue[i % n]);
    if (!off || _isHere(t) || _downloadedReading(t)) return i % n;
  }
  return -1;
}

/**
 * One on; at the end of the queue into the next unit, and stop() only at the end of the order. Also for 'ended', which
 * passes `atSeam`.
 * @param {boolean} [atSeam] the recording ended (nothing is left playing to keep): no offline refusal
 * @returns {void}
 */
export function next(atSeam) {
  if (!_state.queue.length) return;
  // On a restored bar: build the real queue, then step past the saved recording, or join a rebuild that waits. No step
  // where nothing lies ahead (the placeholder alone, or the last track): that would end the session and lose the place.
  if (_pendingRestore || _rebuildInFlight()) {
    void _rebuildRestored().then((built) => {
      if (built === 'queue' && (_state.qi + 1 < _state.queue.length || _repeatMode() === 'all')) next();
    });
    return;
  }
  // Offline with nothing ahead on the phone, Next is refused and what plays goes on. A seam has nothing to keep: it
  // moves on and pauses. With Repeat all, what lies ahead goes round to the one playing.
  const round = _repeatMode() === 'all', ahead = _state.queue.slice(_state.qi + 1).concat(round ? _state.queue.slice(0, _state.qi) : []);
  if (atSeam !== true && ahead.length && _offlineRefuses(ahead)) {
    _toast(NEXT_OFFLINE_MSG);
    return;
  }
  _rememberOutgoingPosition();   // R8 — attribute the clock before qi moves
  // The next unit was added when this one's last track began, so a queue that ends here has nowhere to go. Repeat all
  // goes to its top.
  if (_state.qi + 1 >= _state.queue.length && !round) {
    // The bar says "Finished · Volume One" with Replay for FINISHED_MS; a plan's portion "Today's listening is done".
    const last = _state.queue[_state.qi];
    const named = (last && !_isSong(last) && last.sub) || (_source && _source.label) || '';   // a list of songs by its own name
    const fin = { queue: _state.queue.slice(), source: _source, label: named, portion: !!(_source && _source.portion), title: (last && last.title) || '' };
    stop();
    _setFinished(fin);
    return;
  }
  // The song its page has named comes at once: three seconds of a silent one not on the phone stood before it (12-27).
  const to = _isSong(_state.queue[_state.qi]) ? comesNext() : -1;
  _state.qi = to >= 0 ? to : (_state.qi + 1) % _state.queue.length;
  _start();
  _setLastPersistSec(-1);
  _persist();   // track boundary — remember the new position immediately
}

/**
 * More than PREV_RESTART_SEC in: start this one again. Else one back, and at the head of the queue start again too:
 * _start() keeps an unchanged src, so a step to itself would do nothing.
 * @returns {void}
 */
export function prev() {
  if (!_state.queue.length) return;
  // In flight too: stepping "back" on the placeholder started it from 0:00 under the rebuild about to resume it.
  if (_pendingRestore || _rebuildInFlight()) { void _rebuildRestoredQueue(); return; }
  if (_el && (_el.currentTime || 0) > PREV_RESTART_SEC) { seek(0); return; }
  let target = Math.max(0, _state.qi - 1);
  // With no signal Previous passes over the songs that are not on the phone, as Next does.
  if (_isSong(_state.queue[target]) && NetStatus.isOffline()) {
    let here = target;
    while (here >= 0 && !_isHere(_state.queue[here])) here--;
    if (here >= 0) target = here;
  }
  // Landing on the track already playing: a seek, not a reload — the stream
  // stays open and the position is the only thing that moves.
  if (target === _state.qi && _el) { seek(0); return; }
  // RC.1: the same refusal stepping back onto a recording that is not on the phone.
  if (_offlineRefuses([_state.queue[target]])) { _toast(PREV_OFFLINE_MSG); return; }
  _rememberOutgoingPosition();   // R8 — same rule stepping backwards
  _state.qi = target;
  _start();
  _setLastPersistSec(-1);
  _persist();
}

/**
 * Seek within the current track. Clamped to [0, duration].
 *
 * @param {number} seconds
 * @returns {void}
 */
export function seek(seconds) {
  _setPausedAt(0);   // the place is the listener's own now: Play starts at it (_pickUp)
  _setSecLastT(-1);   // a jump is never "heard": the compilation follower re-bases on the next tick
  if (!_el || _pendingRestore) {
    /* On a restored bar the descriptor's time is the seek: the next play starts there. It builds no queue, for that is
       a play, and offline it would answer a tap on a verse with an error.
       Not clamped: an unknown length reads as 0 here, and every tap would go to the start. The element knows the end
       itself (_seekOnMetadata).
       An element there holds another recording (a prewarm), never the bar's: so while _pendingRestore stands, this is
       the way. */
    if (!_pendingRestore) return;          // idle: no element and nothing to restore
    // Exact: a whole second would light the clause before.
    const at = Math.max(0, Number(seconds) || 0);
    _pendingRestore.time = at;
    _pendingRestore.at = 0;   // chosen now: the rebuild steps back from a place left, not from this one
    _state.time = at;
    _setLastTick(Math.floor(at));
    _setLastPersistSec(Math.floor(at));
    _notify();
    _persist();
    return;
  }
  const max = _state.duration || _el.duration || 0;
  if (!(max > 0) && _state.queue[_state.qi] && seconds > 0) {
    /* No metadata, no length: 0 would send the seek to the top. It waits in _seekOnMetadata. */
    _seekOnMetadata(seconds);
    _setErrorTime(Math.max(0, seconds));   // a retry after a load error starts here too (below)
    _syncMediaSessionPosition();
    _syncNative();
    _setLastPersistSec(_lastTick);
    _persist();
    return;
  }
  const t = Math.max(0, Math.min(seconds || 0, max || 0));
  if (!t) _dropArmedSeek();
  try { _el.currentTime = t; } catch (_e) { /* not seekable yet — state still reflects intent */ }
  _state.time = t;
  // After a load error Play goes on from _errorTime: the place the listener chose since counts.
  _setErrorTime(t);
  _setLastTick(Math.floor(t));
  _syncMediaSessionPosition();
  _syncNative();   // a position JUMP breaks the card's interpolation — resync
  _notify();
  // A paused seek is a deliberate reposition — snapshot it now, or closing
  // the app right after would resume at the pre-seek position.
  _setLastPersistSec(_lastTick);
  _persist();
}

/**
 * By so many seconds from here.
 * @param {number} seconds
 * @returns {void}
 */
export function skip(seconds) {
  seek((_state.time || 0) + (Number(seconds) || 0));
}

/**
 * A skip step as whole seconds within SKIP_MIN_SEC..SKIP_MAX_SEC; anything that is not a number is the default.
 * @param {unknown} v @returns {number}
 */
export function clampSkipSeconds(v) {
  const n = typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? Math.round(Number(v)) : NaN;
  return Number.isFinite(n) ? Math.min(SKIP_MAX_SEC, Math.max(SKIP_MIN_SEC, n)) : SKIP_DEFAULT_SEC;
}

/** The skip buttons' step, seconds. @returns {number} */
export function skipSeconds() { return _skipSec; }

/** The step the phone app's media service was last told; 0 = not yet (it outlives a page reload, so tell it once). */
let _nativeSkipSec = 0;

/**
 * The skip buttons' step (Settings › Listening), for the lock screen and headset of the phone app too. Settings pushes
 * it at every render.
 * @param {unknown} v @returns {number} the step now in force
 */
export function setSkipSeconds(v) {
  const n = clampSkipSeconds(v);
  const bridge = typeof window !== 'undefined' ? /** @type {any} */ (window).AndroidBridge : null;
  if (n !== _nativeSkipSec && bridge && typeof bridge.audioSkip === 'function') {
    try { bridge.audioSkip(n); _nativeSkipSec = n; } catch (_e) { /* an older app: its own 15 stays */ }
  }
  if (n === _skipSec) return n;
  _setSkipSec(n);
  // Settings pushes it from a render: tell the player's subscribers after it, not during it.
  queueMicrotask(_notify);
  return n;
}

/**
 * Any 1% step; kept in the library. Playing never depends on that.
 * @param {unknown} rate
 * @returns {number}
 */
export function setPlaybackRate(rate) {
  const next = normalizeAudioRate(rate);
  const readingMoved = _readingRate !== next;
  _setReadingRate(next);
  // The READING speed moves; a song playing now stays at 1× and the new speed
  // takes effect at the next reading.
  const effective = _isSong(_state.queue[_state.qi]) ? 1 : next;
  const changed = _state.rate !== effective;
  _state.rate = effective;
  if (_el) {
    // Default too: the next load algorithm resets playbackRate to default.
    try { _el.defaultPlaybackRate = effective; _el.playbackRate = effective; } catch (_e) { /* unsupported engines retain normal speed */ }
  }
  _syncMediaSessionPosition();
  _syncNative();   // rate feeds the card's position interpolation
  try {
    const library = _library();
    if (library && typeof library.setPlaybackRate === 'function') library.setPlaybackRate(next);
  } catch (_e) { /* metadata persistence is best-effort */ }
  // A song's own rate stays 1, but the Speed sheet shows the reading speed then (fix list 14): redraw it.
  if (changed || readingMoved) _notify();
  return next;
}

/** The saved reading speed, which a song playing at 1× does not show in state.rate (fix list 14). @returns {number} */
export function readingRate() { return _readingRate; }

/**
 * To a track in the queue, whose order stays.
 * @param {number} index
 * @param {number} [at] seconds into that recording to start from. The place rides the load, as a resume's does: a
 * seek right after it fell where the APK's player cannot yet seek and was dropped, so Listen from here in another
 * part of a letter played that part from its top (W62, emulator look).
 * @returns {void}
 */
export function playAt(index, at) {
  if (_pendingRestore || !_state.queue.length) return;
  const nextIndex = Math.floor(Number(index));
  if (!Number.isFinite(nextIndex) || nextIndex < 0 || nextIndex >= _state.queue.length) return;
  // Offline, one that is not on the phone would be passed over, and the place carried into another recording: then no
  // move at all.
  const place = Number(at);
  const target = _state.queue[nextIndex];
  if (place > 0 && _unreachable(target)) return;
  _rememberOutgoingPosition();   // R8 — the jumped-away-from track keeps its clock
  _state.qi = nextIndex;
  if (place > 0) _startAt((/** @type {any} */ tr) => (tr === target ? place : 0));
  else _start();
  _setLastPersistSec(-1);
  _persist();
}

/**
 * Without src the connection closes; a paused element would keep it.
 * @returns {void}
 */
export function stop() {
  const wasActive = _state.status !== 'idle';
  _clearFinished();
  // Closing ends this session, not the remembered place.
  _rememberCurrentPosition(true);
  // The boot snapshot is the part that must not resurrect the bar.
  _setPendingRestore(null);
  _setSource(null);
  _forgetLastGood();
  _clearPersist();
  _clearStallWatchdog();
  _clearSleepTimer(false);
  _stopWarming();
  _clearOfflineSkip();
  _setSongRecordPending(false);
  _endWait();
  _seamStop();
  if (_el) {
    try { _el.pause(); } catch (_e) { /* already detached */ }
    _el.src = '';
    SongKeep.releaseObjectUrl();
    try { _el.load(); } catch (_e) { /* jsdom / older WebViews */ }
  }
  _state.queue = [];
  _state.qi = 0;
  _state.time = 0;
  _state.duration = 0;
  _state.status = 'idle';
  _state.failed = null;
  _setLastTick(-1);
  _setErrorTime(0);
  _setPrewarmKey(null);
  _resetSectionFollow();
  _clearMediaSession();
  if (wasActive) _setAudioActive(false);
  _notify();
}

/** How long the bar stays as Finished after the end of the order (player brief 3g "Ended": 10 s). */
export const FINISHED_MS = 10000;
/** @type {{ queue: any[], source: any, label: string, portion: boolean, title: string } | null} */
let _finished = null;
let _finishedTimer = /** @type {any} */ (0);

/** @param {NonNullable<typeof _finished>} fin */
function _setFinished(fin) {
  _clearFinished();
  _finished = fin;
  _finishedTimer = setTimeout(() => { _finishedTimer = 0; _finished = null; _notify(); }, FINISHED_MS);
  _notify();
}

function _clearFinished() {
  if (_finishedTimer) clearTimeout(_finishedTimer);
  _finishedTimer = 0;
  _finished = null;
}

/**
 * What the bar shows for FINISHED_MS once the queue ran out. Null when anything else is on the bar.
 * @returns {{ queue: any[], label: string, portion: boolean, title: string } | null}
 */
export function finished() {
  if (_finished && _state.status !== 'idle') _clearFinished();
  return _finished;
}

/**
 * The Finished bar's Replay: the same queue again from its top, at 0:00.
 * @returns {boolean} whether it started
 */
export function replayFinished() {
  finished();   // drops a record that something since started over
  const f = _finished;
  if (!f || !f.queue.length) return false;
  if (_offlineRefuses(f.queue)) { _toast(OFFLINE_MSG); return false; }
  _clearFinished();
  _setPendingRestore(null);
  _setSource(f.source);
  _state.queue = f.queue.slice();
  _state.qi = 0;
  _countPlay();
  _startAt(() => 0);
  return true;
}

/** The Finished bar's ✕: it goes now rather than at the end of its 10 s. */
export function dismissFinished() {
  if (!_finished) return;
  _clearFinished();
  _notify();
}

/**
 * Stop, and give back what Undo needs: the record a reload restores from.
 * @returns {{ snap: any, playing: boolean } | null} null when nothing was playing
 */
export function stopWithUndo() {
  if (_state.status === 'idle') return null;
  const snap = _undoSnapshot();
  const playing = _state.status === 'playing' || _state.status === 'loading';
  stop();
  return snap ? { snap, playing } : null;
}

/**
 * The session comes back at its place, and plays when it was playing. Not once anything else has started.
 * @param {{ snap: any, playing: boolean } | null} token what stopWithUndo returned
 * @returns {boolean} whether the session came back
 */
export function undoStop(token) {
  if (!token || _state.status !== 'idle') return false;
  if (!_applyUndoSnapshot(token.snap)) return false;
  _persist();
  if (token.playing) toggle();
  return true;
}

/**
 * Pause only if currently playing. Called by the journal voice recorder before
 * it takes the mic.
 *
 * @returns {void}
 */
export function pauseIfPlaying() {
  // Nothing to pause while it waits for its corpus: take the start back.
  if (_rebuildInFlight() && _state.status === 'loading') { _toggleRebuildStart(); return; }
  if ((_state.status === 'playing' || _state.status === 'loading') && _el) {
    _el.pause();
    _markPaused();
  } else if (_native && _el) {
    // A phone call holds native silent: the bar says paused, but native means to play on after it (s2r S3).
    _el.pause();
  }
}


// This module's verbs that the modules below it call (core.js `late`).
Object.assign(late, { next, pauseIfPlaying, prev, seek, skip, stop, toggle });
