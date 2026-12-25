// @ts-check
/* audio-player/engine — the ONE element and what drives it: an <audio>, or in the APK native-audio.js's
   stand-in with the same surface (m3). Create-on-first-play and its event wiring, _start (load and play
   queue[qi]), the status edge, load errors, the cold-start watchdog, prewarm, the deferred seek, and the
   native player's seam (what it plays next without the page). */

import { SongKeep } from '../song-keep.js';
import { NativeAudio, nativeAudioAvailable } from '../native-audio.js';
import { AUDIO_RELEASE_PREFIX, isVotAudioUrl, normalizeAudioRate, rewindAfter, SLEEP_REWIND_SEC } from '../audio-track.js';
import { NetStatus } from '../net-status.js';
import { OfflineAudio } from '../offline-audio.js';
import { _locateTrack, playbackTracks } from './catalog.js';
import {
  _el,
  _isSong,
  late,
  _library,
  LOAD_FAIL_MSG,
  _native,
  NO_SIGNAL_MSG,
  _notify,
  _notifyTick,
  _offline,
  OFFLINE_MSG,
  _pendingRestore,
  _readingRate,
  _setEl,
  _setNative,
  _setReadingRate,
  _setSource,
  _source,
  _state,
  _toast,
  WAIT_MSG,
} from './core.js';
import { _notifyListened, _recordPlace, _recordSongStart } from './credit.js';
import {
  _cardAlbum,
  _cardArt,
  _cardArtist,
  _cardKind,
  _cardTitle,
  _installMediaArbiter,
  _mediaSession,
  _nativeMeta,
  _pauseOtherDomAudio,
  _raiseKeepAlive,
  _setAudioActive,
  _syncMediaSessionPosition,
  _syncMediaSessionState,
} from './media-session.js';
import { _downloadedReading, _offlineNotice, _songKept, _srcFor, _unreachable } from './offline.js';
import {
  _finishedUrl,
  _forgetPosition,
  _lastPersistSec,
  _persist,
  _persistDurableOnly,
  _setFinishedUrl,
  _setLastPersistSec,
} from './persist.js';
import { _giveSpare, _maybePrefetchNext, _readySpare, _takeAhead, _takeBack } from './prefetch.js';
import { _seamHold, _seamStop, _seamTick } from './seam.js';
import { _followSectionLetter, _resetSectionFollow, _setSecLastT } from './sections.js';
import { _sleepAtTrackEndFire, _sleepEnded, _sleepOnPlay, _sleepTimerFire, _sleepsAtThisEnd, _syncVolume } from './sleep.js';
import { sayingStart } from './voice-place.js';
import { _endWait, _waitForConnection } from './wait.js';

/* ── module state (singleton) ─────────────────────────────────────────── */

/** Songs passed over in a row because they would not play (n3-03); a song that plays resets it. */
let _songSkips = 0;
/** Write from another module of the player (the binding is read-only outside this one). @param {typeof _songSkips} v */
export function _setSongSkips(v) { _songSkips = v; }
const SONG_SKIP_CAP = 3;
const SONG_SKIP_MSG = "Couldn’t play this song. Playing the next one.";
/** Offline, a song not kept on the phone says "Not on this phone" on the bar this long, then the next kept one plays (README 3.5). */
const SONG_OFFLINE_SKIP_MS = 3000;
/** The pending offline skip past a song not on the phone (cleared by any new start or a stop). */
let _offlineSkipTimer = /** @type {ReturnType<typeof setTimeout> | null} */ (null);
/* Bumped by every start. A `loadedmetadata` seek captures it when armed and
   refuses to fire once it has moved — see _seekOnMetadata. */
let _seekGen = 0;
/** A place still waiting for metadata is off: the listener went to the very start (transport.js seek). */
export function _dropArmedSeek() { _seekGen++; }
/** The place _start handed the native element for the track it started (seconds), -1 for none: _startAt's seek is
 *  then the clock's intent only. Read off the record, not native's running clock, which a slow bridge call moves on
 *  (refuter round 3: the same seek went out twice). */
let _nativePlaced = -1;
/** Last whole second notified — the timeupdate re-render storm guard. */
export let _lastTick = -1;
/** Write from another module of the player (the binding is read-only outside this one). @param {typeof _lastTick} v */
export function _setLastTick(v) { _lastTick = v; }
/** Position to resume from after a load error (see toggle()). */
export let _errorTime = 0;
/** Write from another module of the player (the binding is read-only outside this one). @param {typeof _errorTime} v */
export function _setErrorTime(v) { _errorTime = v; }
/** The stall watchdogs: a start that gets no data (_start), a recording that ran dry (_watchDry). One at a time. */
let _stallTimer = /** @type {ReturnType<typeof setTimeout> | null} */ (null);
const STALL_MS = 20000;
/** Most letters' recordings carry 4 MB of picture ahead of their sound (tools/slim-audio-release.py takes it off), and
 *  from GitHub's address the browser says nothing until that is through: 30 s at 1.5 Mbit/s. Its second try is left alone
 *  this long: begun again, it goes on from what has come only while GitHub sends it to the same signed address, a new
 *  one every minute or so, and starts from nothing otherwise. The first try has STALL_MS like any other: slow and hung
 *  look alike, and navigator.connection cannot tell them apart (0.4 to 1.8 Mbit/s said on lines of 0.7 to 8). */
const PICTURE_MS = 60000;
/** @param {import('../audio-player.js').Track} track @returns {boolean} */
const _pictured = (track) => track.url.startsWith(AUDIO_RELEASE_PREFIX) && _streamed(track);
/** When the element last got data (its 'progress'), epoch ms. */
let _lastData = 0;
/** When its load last began ('loadstart'), epoch ms. */
let _loadAt = 0;
/** Letter key whose first track is pre-warmed in the idle element (prewarm). */
let _prewarmKey = /** @type {string | null} */ (null);
/** Write from another module of the player (the binding is read-only outside this one). @param {typeof _prewarmKey} v */
export function _setPrewarmKey(v) { _prewarmKey = v; }
/* U04.2 (UX sweep 2026-10-22): the last recording that really sounded, and where, kept until another one sounds. A
   step that dies at the network (MediaError 2) before it ever sounds puts it back, paused at its place: Play All in a
   dead zone stopped Deliverance at 1:49 for a Pangs that never loaded, and parked the reader on Pangs at 0:00. */
/** @type {{ queue: any[], qi: number, time: number, duration: number, source: any, url: string, ended: boolean } | null} */
let _lastGood = null;
/** The recording in the bar has sounded: it is the place to come back to. */
function _noteGood() {
  const t = _state.queue[_state.qi];
  _lastGood = t ? { queue: _state.queue, qi: _state.qi, time: _state.time, duration: _state.duration, source: _source, url: t.url, ended: false } : null;
}
/** A stopped session has nothing to come back to. */
export function _forgetLastGood() { _lastGood = null; }

/** The watchdog is valid only while playback is actively loading. */
export function _clearStallWatchdog() {
  if (_stallTimer) { clearTimeout(_stallTimer); _stallTimer = null; }
}

/**
 * @param {'idle'|'loading'|'playing'|'paused'} next
 * @returns {void}
 */
function _setStatus(next) {
  if (_state.status === next) return;
  _state.status = next;
  const waited = next !== 'loading' && _endWait();
  if (next === 'playing') { _clearStallWatchdog(); _songSkips = 0; _state.failed = null; }
  // Keep-alive tracks the listening SESSION, not the play state (media-card
  // rework 2026-08-09): 'paused' keeps the anchor so the system media card
  // survives a pause with its Play button LIVE — resuming from the card needs
  // the WebView (this player) alive in the background, which is exactly what
  // the anchor guarantees. Only 'idle' (stop / queue end) releases it; a
  // paused card is also swipeable (native detaches it from the foreground
  // service), and the swipe stops the service without touching this state —
  // the next 'playing' edge simply re-starts it. 'loading' is a mid-stream
  // stall ('waiting'); releasing there would let the OS kill the very
  // playback we're waiting on.
  // While the tour is showing, the true edge is held back: setAudioActive(true) is also the
  // moment Kotlin asks for POST_NOTIFICATIONS (API 33+), and on a fresh install the tour's own
  // Listen press is the first playback — the system prompt landed on top of the tour card
  // (emulator-5554, 2026-09-04). The app is in the foreground for the whole tour and the tour
  // stops what it started, so the keep-alive buys nothing there; the reader's next Listen after
  // the tour raises the ask as before. TourController is a bundle-b global; absent on a bare host.
  if (next === 'playing') { _raiseKeepAlive(); _sleepOnPlay(); }   // audio-1: a Play soon after a sleep end re-arms
  else if (next === 'idle') _setAudioActive(false);
  if (next === 'paused' || next === 'idle') _seamStop();   // nothing to bridge into (rv4)
  _syncMediaSessionState(next);
  if (waited) late._refreshCardMetadata(_state.queue[_state.qi]);   // the card said it was waiting
  _notify();
}

/** Drop the pending "Not on this phone" skip. */
export function _clearOfflineSkip() {
  if (_offlineSkipTimer) { clearTimeout(_offlineSkipTimer); _offlineSkipTimer = null; }
}

/* ── element ──────────────────────────────────────────────────────────── */

/**
 * Create-on-first-play. preload='none' so the element itself never opens a
 * connection — the per-track `src` assignment in _start() does.
 *
 * @returns {HTMLAudioElement}
 */
function _ensureEl() {
  if (_el) return _el;
  // In the APK the recording plays natively (m3): a stand-in with <audio>'s surface, so every rule below holds.
  _setNative(nativeAudioAvailable());
  const el = _native
    ? /** @type {HTMLAudioElement} */ (/** @type {unknown} */ (new NativeAudio({ meta: _nativeMeta, upcoming: _nativeUpcoming })))
    : new Audio();
  _installMediaArbiter();
  el.preload = 'none';
  // Plain no-cors embed, DELIBERATELY no crossOrigin: the GitHub release
  // hosts send no Cross-Origin-Resource-Policy (so no-cors media is allowed)
  // and don't guarantee Access-Control-Allow-Origin (so CORS mode could be
  // rejected). no-cors is the mode that always works here.

  _setEl(el);
  _listen(el);
  return el;
}

/** Elements that have the player's listeners: two take turns once a recording is loaded ahead (prefetch.js). */
const _listened = new WeakSet();

/**
 * The player follows this element for as long as it is the one that plays; while it loads the next recording ahead,
 * nothing it says is the player's.
 * @param {HTMLAudioElement} el
 */
function _listen(el) {
  if (_listened.has(el)) return;
  _listened.add(el);
  const on = (/** @type {string} */ type, /** @type {() => void} */ fn) => el.addEventListener(type, () => { if (el === _el) fn(); });
  on('playing', () => {
    _setStatus('playing');
    _noteGood();
    _recordSongStart();
    _recordPlace();
    // A streamed recording playing is the network answering (NetStatus: the app's own requests are the probe).
    if (_streamed(_state.queue[_state.qi])) NetStatus.reportOk();
  });
  on('waiting', () => { _setStatus('loading'); _watchDry(); });
  // Only downgrade a genuinely-playing element: our own stop()/track-switch
  // pauses fire this too, and they've already set the status they want.
  on('pause', () => {
    // A recording's END fires 'pause' too (the spec: paused, then 'pause' with ended already true, then 'ended'):
    // a seam, not the listener's pause. Filed as one, it told native "not playing" at every seam, the keep-alive
    // left the foreground and, with the screen off, could not come back, so Android 17 muted the next chapter
    // while its clock ran (sf1, 2026-09-24). 'ended' owns the seam, including the pause a sleep-at-end asks for.
    if (el.ended || _state.waiting) return;   // waiting: nothing plays, and a listener's pause says so itself (toggle)
    _markPaused();
  });
  on('durationchange', () => {
    if (_state.status === 'idle') return;   // prewarm fetch — nothing to show
    if (_state.waiting && !(el.duration > 0)) return;   // a try's src swap: the bar keeps the length it had
    _state.duration = el.duration || 0;
    _syncMediaSessionPosition();
    _notify();
  });
  // A seek from outside the page (native: the lock screen, Bluetooth, a car) never went through seek(): a jump is
  // never heard time, so the compilation follower re-bases on the next tick (sweep n1-07).
  on('seeking', () => _setSecLastT(-1));
  on('timeupdate', () => {
    if (_state.waiting) return;   // a try's src swap reads 0: the place is what the listener waits at
    // A src swap and a pause fire one too (the HTML spec): with nothing loaded its 0 is no place, and the clock keeps
    // the one asked for. Pause in a slow load lost the listener's place, in the bar and in what the next visit reads.
    if (el.readyState < 1 && !el.currentTime) return;
    _state.time = el.currentTime || 0;
    if (el.duration) _state.duration = el.duration;
    // The place to come back to follows the recording that sounded (its queue too: an edit or an extension
    // replaces the array under it).
    const cur = _state.queue[_state.qi];
    if (_lastGood && cur && cur.url === _lastGood.url) {
      _lastGood.queue = _state.queue; _lastGood.qi = _state.qi; _lastGood.time = _state.time;
      _lastGood.duration = _state.duration; _lastGood.source = _source;
    }
    if (_state.sleepEndsAt && Date.now() >= _state.sleepEndsAt) { _sleepTimerFire(); return; }   // an overdue timeout
    _syncVolume();            // the sleep fade, and a song's level (no write while it stands right)
    _followSectionLetter();   // a compilation: name the letter, credit the one heard (cheap: ~30 keys)
    _seamTick(el);            // Chrome on Android: hold the media session across the coming seam (rv4)
    // timeupdate fires ~4x/second. Only re-render subscribers when the
    // displayed (whole-second) clock actually changes.
    const sec = Math.floor(_state.time);
    if (sec !== _lastTick) {
      _lastTick = sec;
      _syncMediaSessionPosition();
      _notifyTick();
      // Durable resume: snapshot every ~5s of playback (and on the pause
      // below, and on pagehide / hidden — _flushOnHide). Cheap — ~300 bytes
      // to localStorage.
      if (sec - _lastPersistSec >= 5 || sec < _lastPersistSec) { _setLastPersistSec(sec); _persist(); }
      else _persistDurableOnly();   // every other second: the durable copy alone (a kill fires nothing)
      _maybePrefetchNext();   // 1 Hz — re-arms the gentle warm after a hiccup
    }
  });
  // Fires while the CURRENT track buffers, including when paused — the last
  // one lands right as it finishes, which is exactly when warming may begin.
  on('progress', () => { _lastData = Date.now(); _maybePrefetchNext(); });
  on('loadstart', () => { _loadAt = Date.now(); });
  // Both the listen-count bridge and the position map read PRE-advance state,
  // so they run in this slot, before next() moves qi.
  on('ended', () => {
    // An 'ended' always belongs to queue[qi]: a src swap fires 'emptied', never 'ended', so no url
    // guard is needed here — and none would work, el.src being the RESOLVED absolute URL.
    const finished = _state.queue[_state.qi];
    // Heard to its end: an advance that fails is not undone onto it (U04.2).
    if (_lastGood && finished && finished.url === _lastGood.url) _lastGood.ended = true;
    _notifyListened();
    // A recording heard to its end has no place to return to. Drop the record,
    // and flag the URL so the advance can't write the ending clock back in.
    _setFinishedUrl((finished && finished.url) || null);
    _forgetPosition(_finishedUrl);
    try {
      // The sleep mode a clock cannot express, checked BEFORE the advance:
      // "stop when this recording ends" has no computable moment (playback
      // rate and buffering both move it), so the END EVENT is the trigger.
      if (_sleepsAtThisEnd()) _sleepAtTrackEndFire();
      else if (late._repeatMode() === 'one') late._replayCurrent();
      else late.next(true);
    } finally { _setFinishedUrl(null); }
  });
  on('error', _onError);
}

/* ── the native player's seam (m3) ─────────────────────────────────────── */


/**
 * What native plays after this recording without the page: exactly what the 'ended' handler would start, when that
 * is a plain step it can take alone. Nothing when the end must stop (sleep at the end of this recording, the end of
 * the order) or needs the page (a recording not on the phone while offline: the page substitutes or pauses).
 * Repeat 'one' is this recording again. A song plays at 1x; a reading at the reading speed.
 * @returns {{ url: string, title: string, artist: string, album: string, art: string, kind: string, rate: number }[]}
 */
function _nativeUpcoming() {
  if (_sleepsAtThisEnd() || _pendingRestore) return [];
  const cur = _state.queue[_state.qi];
  if (!cur) return [];
  let t = null;
  if (late._repeatMode() === 'one') t = cur;
  else if (_state.qi + 1 < _state.queue.length) {
    // Offline, _start passes over what is not on the phone to the next recording that is; one with a downloaded
    // reading to put in its place is the page's to substitute, so native stops there and the page takes over.
    for (let j = _state.qi + 1; j < _state.queue.length && !t; j++) {
      const q = _state.queue[j];
      if (!_unreachable(q)) t = q;
      else if (_downloadedReading(q)) return [];
    }
  } else if (late._repeatMode() === 'all') t = _state.queue[0];
  if (!t || !isVotAudioUrl(t.url) || _unreachable(t)) return [];
  return [{
    url: t.url, title: _cardTitle(t), artist: _cardArtist(t), album: _cardAlbum(t), art: _cardArt(t), kind: _cardKind(t),
    rate: _isSong(t) ? 1 : _readingRate,
  }];
}


/**
 * A song that would not LOAD, with one to go on to (n3-03): not a drop partway through one (that pauses at its place,
 * as before), not while paused (nothing to go on from), not the last one (nothing to skip to: it pauses, and Play
 * tries again), not offline (nothing ahead would load either). The refutation of s2r, S1 S2 N1.
 * @returns {boolean}
 */
function _songLoadFailed() {
  const track = _state.queue[_state.qi];
  if (!_isSong(track) || _offline()) return false;
  if (_state.status !== 'loading' && _state.status !== 'playing') return false;
  if (!(_state.qi + 1 < _state.queue.length || late._repeatMode() === 'all')) return false;
  const code = _el && _el.error ? Number(_el.error.code) || 0 : 0;
  // 3 decode, 4 not a playable source: this file. Otherwise only a failure before any of it was heard.
  return code === 3 || code === 4 || (_state.status === 'loading' && !((_el && _el.currentTime) > 0.5));
}

/**
 * Let the element go of what it holds without ending the session: paused, its stream released (the src attribute
 * removed, which fires no 'error' the way src='' does), its stall watchdog cleared. Play (toggle) loads the bar's
 * recording into it again.
 * @returns {void}
 */
export function _releaseEl() {
  _clearStallWatchdog();
  if (!_el) return;
  try { _el.pause(); } catch (_e) { /* already detached */ }
  try { _el.removeAttribute('src'); _el.load(); } catch (_e) { /* jsdom / older WebViews */ }
}

/** When the bar was last paused, epoch ms; 0 once the listener moved the place themselves. */
let _pausedAt = 0;
/** @param {number} v */
export function _setPausedAt(v) { _pausedAt = v; }

/** A pause this short is a slip of the finger: Play goes on to the word. */
const MOMENT_MS = 3000;

/**
 * Where Play picks up a recording paused at `at`: what was being said when the room was left is gone by the time the
 * listener is back, and a sleep timer's last words were too quiet to hear, so a little before it, from the start of
 * the verse or clause (voice-place.js). A song and a place the listener chose go on exactly where they are.
 * @param {number} at seconds @returns {number}
 */
export function _pickUp(at) {
  const track = _state.queue[_state.qi];
  if (!_pausedAt || _isSong(track)) return at;
  const away = Date.now() - _pausedAt, slept = _sleepEnded();
  const from = Math.max(0, at - Math.max(slept ? SLEEP_REWIND_SEC : 0, rewindAfter(away)));
  return slept || away >= MOMENT_MS ? sayingStart(track, from) : from;
}

/** Move a live loading/playing element into one intentional paused state. */
export function _markPaused() {
  if (_state.status !== 'playing' && _state.status !== 'loading') return;
  _pausedAt = Date.now();
  _clearStallWatchdog();
  _setStatus('paused');
  _persist();
}

function _onError() {
  // stop() sets src='' + load(), which itself fires 'error' in real browsers.
  // Without this guard, every stop() would flash a failure toast.
  if (_state.status === 'idle' || !_state.queue.length) return;
  _clearStallWatchdog();
  const live = _state.status === 'loading' || _state.status === 'playing';
  const why = _el && /** @type {any} */ (_el).error;
  // A try of the wait that did not get through: wait on, at the same place (wait.js has the next try set). Only the
  // recording itself being at fault ends the wait here.
  if (_state.waiting && !(why && (why.code === 3 || why.missing))) return;
  // A song that will not play is passed over, so hands-off listening goes on (songs README 3.5: "Couldn't play
  // this song", then it skips; sweep n3-03). Not offline (nothing ahead would play either), and at most
  // SONG_SKIP_CAP in a row: a run of failures is the network, and the player pauses on it as before.
  if (_songLoadFailed() && _songSkips < SONG_SKIP_CAP) {
    _songSkips++;
    _toast(SONG_SKIP_MSG);
    late.next();
    return;
  }
  // A streamed recording that failed at the NETWORK (MediaError 2) says the signal is gone even while
  // navigator.onLine says otherwise (a dead Wi-Fi): the network-only pills go quiet (NetStatus). The player keeps
  // its own rule (navigator.onLine), so its toast and a retry from the bar are unchanged.
  const err = _el && /** @type {any} */ (_el).error;
  const failed = _state.queue[_state.qi];
  if (err && err.code === 2 && _streamed(failed)) NetStatus.reportFailure();
  // A streamed recording that could not be reached: MediaError 2 (the network failed mid-load), or 4, which is what a
  // fetch that fails outright reports before any metadata (the HTML spec's "cannot be fetched at all"; the S22 measured
  // it for a DNS miss, 2026-09-13). The assets are known-good MP3s, so a 4 there is the network as well (U04.2).
  // Native says when the server answered with an error or the file is not there (native-audio.js `missing`): that is
  // the recording, not the signal.
  const lostSignal = !!(err && (err.code === 2 || err.code === 4) && !err.missing && _streamed(failed));
  // U04.2: a step that died at the network before it ever sounded goes back to what was playing, paused where it
  // was; the element still holds the failed recording, so toggle() re-loads the restored one and seeks to its place.
  const back = _lastGood;
  if (lostSignal && back && !back.ended && failed && back.url !== failed.url) {
    _lastGood = null;
    _state.queue = back.queue;
    _state.qi = back.qi;
    _setSource(back.source);
    _state.time = back.time;
    _state.duration = back.duration;
    // The speed is the restored recording's, as _start sets it: a song at 1x, a reading at the reading speed (the
    // failed step's speed stayed on it: a song came back at 1.5x, a reading at 1x).
    _state.rate = _isSong(back.queue[back.qi]) ? 1 : _readingRate;
    _errorTime = back.time;
    _lastTick = Math.floor(back.time);
    // Let go of the recording that failed. The element (and native, under the APK) still held it, and a headset, car
    // or lock-screen Play made native prepare and play IT, which the page then followed as native's own Play (W61):
    // the failed recording under the restored one's name, its clock written over that one's place, and the restored
    // letter credited at its end. Released, toggle() loads the restored recording at its place.
    _releaseEl();
    if (live) { _waitOn(); return; }
    _state.failed = 'signal';
    _setStatus('paused');
    _mediaSession(back.queue[back.qi]);
    _persist();
    _toast(NO_SIGNAL_MSG);
    return;
  }
  // Keep queue + qi + position: toggle() retries from here.
  // Where it got to. A start that never sounded reads 0 once its src swap has, and keeps the place it was headed for.
  if (_state.time > 0 || (_lastGood && failed && _lastGood.url === failed.url)) _errorTime = _state.time;
  _state.time = _errorTime;
  if (live && !_state.waiting && (lostSignal || _unreachable(failed))) { _waitOn(); return; }
  // A downloaded recording failing offline is a load failure, not a missing connection; a streamed one that died at
  // the network with the phone online is a dead zone (U04.2's line). The bar says the same (player brief 3g).
  _state.failed = _unreachable(failed) ? 'offline' : lostSignal ? 'signal' : 'load';
  _setStatus('paused');
  _persist();
  _toast(_state.failed === 'offline' ? OFFLINE_MSG : _state.failed === 'signal' ? NO_SIGNAL_MSG : LOAD_FAIL_MSG);
}

/** The recording in the bar cannot be reached: say so once, and wait for the connection at its place (wait.js). */
function _waitOn() {
  _clearStallWatchdog();
  if (!_waitForConnection()) return;
  _state.status = 'loading';
  _syncMediaSessionState('loading');
  _mediaSession(_state.queue[_state.qi]);
  _notify();
  _persist();
  _toast(WAIT_MSG);
}

/**
 * One try of the wait: load the recording again at its place, unless it cannot come yet or is on its way.
 * @param {boolean} [back] the browser said the connection came back since the last try: a load from before it is lost
 */
function _retryWait(back) {
  const track = _state.queue[_state.qi];
  if (!_el || !track || _unreachable(track)) return;
  // On its way: ExoPlayer times its own load out; an <audio> that has enough to play, or is getting data, is left to it.
  if (!_el.error && _el.src === _srcFor(track) && !_el.paused && (_native || _el.readyState >= 3 || Date.now() - _lastData < STALL_MS
    || (!back && !_el.readyState && _pictured(track) && Date.now() - _loadAt < 2 * PICTURE_MS))) return;
  _reloadCurrent(_errorTime);
  const p = _el.play();
  if (p && typeof p.catch === 'function') p.catch(() => {});
}

/** The wait has lasted long enough: an ordinary pause that says why, and "Try again". */
function _giveUpWait() {
  const track = _state.queue[_state.qi];
  if (_el) { try { _el.pause(); } catch (_e) { /* already detached */ } }
  _state.failed = _unreachable(track) ? 'offline' : 'signal';
  _setStatus('paused');
  _persist();
}

/**
 * Point the element at the bar's recording afresh (it failed, or holds another one, or nothing) and head it for `at`.
 * The caller plays it.
 * @param {number} at seconds
 */
export function _reloadCurrent(at) {
  const track = _state.queue[_state.qi];
  if (!_el || !track) return;
  _seekGen++;   // an earlier try's seek belongs to that try
  _el.src = _srcFor(track);
  _syncVolume();
  // AFTER src: the load algorithm resets playbackRate (see _start).
  try { _el.defaultPlaybackRate = _state.rate; _el.playbackRate = _state.rate; } catch (_e) { /* older media engines can ignore rates */ }
  _seekOnMetadata(at);
}

/**
 * A recording that runs dry partway through and gets nothing more is a connection that went without a word: the
 * browser holds its request open for minutes, and no 'error' ever comes. After STALL_MS with no data the player waits
 * for the connection as it does after an error, which loads it afresh. Native times its own loads out.
 */
function _watchDry() {
  if (_native || !_el || _state.waiting || _stallTimer || !(_el.readyState > 0)) return;
  const at = _el.currentTime;
  const check = () => {
    _stallTimer = null;
    if (_state.status !== 'loading' || _state.waiting || !_el) return;
    if (_el.currentTime !== at) { _watchDry(); return; }   // a verse tapped or a skip meanwhile: the same silence, at another place
    const quiet = Date.now() - _lastData;
    if (quiet < STALL_MS) { _stallTimer = setTimeout(check, STALL_MS - quiet); return; }
    _errorTime = _state.time;
    _waitOn();
    _retryWait();
  };
  _stallTimer = setTimeout(check, STALL_MS);
}

/**
 * This track loads from the network: not a recording downloaded to the phone, not a kept song.
 * @param {import('../audio-player.js').Track | null | undefined} track @returns {boolean}
 */
function _streamed(track) {
  return !!track && typeof track.url === 'string' && !OfflineAudio.isSaved(track.url) && !_songKept(track);
}

/** Seconds of sound ahead with which a recording gets along beside other downloads. */
const ENOUGH_AHEAD = 20;

/**
 * The recording the listener asked for is on its way and needs the line to itself: nothing of it sounds yet, or too
 * little of it is ahead. What the app fetches behind him waits meanwhile (utils/opening.js whenLineFree).
 * @returns {boolean}
 */
export function needsLine() {
  if (_native || !_el || _el.networkState !== 2 || !_streamed(_state.queue[_state.qi])) return false;
  const b = _el.buffered;
  return _state.status === 'loading'
    || (_state.status === 'playing' && !(b.length && b.end(b.length - 1) >= _el.currentTime + ENOUGH_AHEAD));
}

/**
 * Offline, `track` (the bar's) is not on the phone and queue[ahead] is: play that one. A song passed over says so on
 * the bar first.
 * @param {number} ahead @param {((track: import('../audio-player.js').Track) => number) | undefined} placeOf
 */
function _passOver(ahead, placeOf) {
  const track = _state.queue[_state.qi];
  // Native already plays the recording it passed over this one for (its upcoming list skips the same way): the page
  // takes it as it is. For a song the pause below released native at the seam and, 3 s on, loaded that song again
  // from its top (sweep W60).
  const el = /** @type {any} */ (_el);
  if (el && typeof el.crossedInto === 'function' && el.crossedInto(_state.queue[ahead].url)) {
    _state.qi = ahead;
    _start(placeOf);
    return;
  }
  if (_isSong(track)) {
    // A song not kept on this phone: the bar says "Not on this phone" (paused on it), then the next kept song
    // plays (README 3.5, picture final-08). Any start or stop before then cancels the skip.
    _state.time = 0;
    _state.duration = 0;
    _errorTime = 0;
    _setStatus('paused');
    _releaseEl();
    _persist();
    _offlineSkipTimer = setTimeout(() => {
      _offlineSkipTimer = null;
      if (_state.status !== 'paused' || _state.queue[_state.qi] !== track) return;
      _state.qi = ahead;
      _start();
    }, SONG_OFFLINE_SKIP_MS);
    return;
  }
  _state.qi = ahead;
  _start(placeOf);
}

/**
 * Load + play queue[qi]. Assumes queue/qi are already set. `placeOf` says where in the recording this start lands on
 * it begins (seconds; 0 or absent = its top): native (m3) loads it THERE (audioLoad's startMs). The seek that waited
 * for metadata came after play() had begun the recording at 0:00, so every Android resume played its opening first
 * (sweep W4). Resumes call _startAt, which also gives the clock its intent and seeks <audio>.
 * @param {(track: import('../audio-player.js').Track) => number} [placeOf]
 */
export function _start(placeOf) {
  // Before anything else: whatever this start does, a seek armed for the
  // PREVIOUS track is no longer this element's business.
  _seekGen++;
  _nativePlaced = -1;
  _clearOfflineSkip();
  _endWait();
  _resetSectionFollow();   // a new file: no letter under its clock yet, nothing heard
  _state.failed = null;    // the bar's failure line belongs to the start that failed
  const track = _state.queue[_state.qi];
  if (!track) { late.stop(); return; }
  if (!isVotAudioUrl(track.url)) {
    late.stop();
    _toast(LOAD_FAIL_MSG);
    return;
  }
  // No signal (item 8): a recording that is not on the phone cannot load. The queue plays what IS on the phone,
  // passing over the rest; with nothing downloaded ahead, it waits on this one for the connection (wait.js).
  let waits = false;
  if (_unreachable(track)) {
    const reading = _downloadedReading(track);
    if (reading) {
      // Replace this letter's run of tracks with the downloaded reading, at the same part where it has one. The run
      // may start past part 1 (a queue started at part 2 leaves part 1 behind), so parts are counted from this
      // track's own place in its reading, not from the run (the refutation of 2026-09-24, S6).
      let a = _state.qi;
      while (a > 0 && _state.queue[a - 1] && _state.queue[a - 1].key === track.key) a--;
      let b = _state.qi;
      while (b + 1 < _state.queue.length && _state.queue[b + 1] && _state.queue[b + 1].key === track.key) b++;
      const at = _locateTrack(track);
      const own = at ? at.partIndex : _state.qi - a;
      const first = Math.min(Math.max(0, own - (_state.qi - a)), reading.tracks.length - 1);
      const tail = reading.tracks.slice(first);
      _state.queue = _state.queue.slice(0, a).concat(tail, _state.queue.slice(b + 1));
      _state.qi = a + Math.min(own - first, tail.length - 1);
      _start(placeOf);
      return;
    }
    const ahead = _state.queue.findIndex((t, i) => i > _state.qi && (!_unreachable(t) || !!_downloadedReading(t)));
    if (ahead >= 0) { _passOver(ahead, placeOf); return; }
    waits = true;
  }
  // THE QUEUE IS THE SITE ORDER, ONE UNIT AHEAD (w-audio-continue, 2026-09-11). Crossing into
  // another collection moves the descriptor FIRST — the desk and the boot snapshot describe THIS
  // track's collection, and a restart rebuilds around it (the rebuild reads r.volKey, not a saved
  // queue). Then a unit's LAST track appends the next unit, here and not later: _maybePrefetchNext
  // reads queue[qi+1 ..] from the first timeupdate after this returns, so the boundary track is
  // warmed during this track instead of played cold at the seam.
  late._crossInto(track);
  if (_state.qi === _state.queue.length - 1) late._extendQueue();
  let el = _ensureEl();
  _clearStallWatchdog();
  // The preference store hydrates independently in bundle-b. Pull its latest
  // value at a real playback boundary so a delayed IDB hydrate still affects
  // the next recording without coupling the player to store internals.
  try {
    const library = _library();
    if (library && typeof library.getPlaybackRate === 'function') {
      _setReadingRate(normalizeAudioRate(library.getPlaybackRate()));
    }
  } catch (_e) { /* library metadata is an enhancement, never a playback dependency */ }
  // A song plays at 1× whatever the reading speed; the next reading gets that
  // speed back because it is read afresh here, at every start.
  _state.rate = _isSong(track) ? 1 : _readingRate;
  _state.time = 0;
  // A kept song on the web plays from its stored bytes; leaving one lets its object URL go.
  const src = _srcFor(track);
  // Loaded ahead (prefetch.js): the element that holds it plays it, and this one is the next to load ahead.
  const spent = el;
  const ahead = el.src !== src || el.error ? _takeAhead(src) : null;
  if (ahead) {
    _setEl(ahead);
    _listen(ahead);
    el = ahead;
  }
  if (src === track.url) SongKeep.releaseObjectUrl();
  _state.duration = el.src === src ? (el.duration || 0) : 0;
  _lastTick = -1;
  // A start that never gets to sound is tried again from the place it was headed for.
  _errorTime = placeOf ? Number(placeOf(track)) || 0 : 0;
  // Chrome on Android: hold the media session from here to the first sound. Next on the lock screen or a headset (the
  // screen off) ends one recording with nothing after it yet, and so does a phone locked right after Play.
  _seamHold();
  if (ahead) _giveSpare(spent);
  // A prewarm(…) already pointed the element at THIS url and buffered its
  // head — reassigning src would throw that away and restart the fetch. A warm
  // whose load FAILED (el.error set, NO_SOURCE) is re-pointed instead: nothing
  // is buffered to lose, and the fresh load's error fires at status 'loading'
  // where _onError can say so, not 20 s later from the stall watchdog (row 5).
  if (el.src !== src || el.error) el.src = src;
  _syncVolume();   // before its first sound: this song's own level, and a sleep timer may be fading
  // AFTER src: the media load algorithm resets playbackRate to
  // defaultPlaybackRate, so a rate applied pre-assignment is silently lost.
  // Setting default too keeps any internal reload at the chosen speed.
  try { el.defaultPlaybackRate = _state.rate; el.playbackRate = _state.rate; } catch (_e) { /* older media engines can ignore rates */ }
  // A pre-warm deliberately uses metadata; live playback should return the
  // reusable singleton to its connection-conservative baseline afterwards.
  el.preload = 'none';
  _prewarmKey = null;
  // Assign directly rather than via _setStatus: queue/qi changed too, so this
  // must notify even when the previous track was already 'loading'.
  _state.status = 'loading';
  // Nothing from here on is on the phone: the load below fails, and the wait has the next try (wait.js).
  if (waits) {
    _waitForConnection();
    if (_isSong(track)) _offlineNotice(track); else _toast(WAIT_MSG);
  }
  // The keep-alive rises HERE, at the start, not at the first 'playing' event
  // (v02-audio-01, improvement sweep 2026-09-22): MainActivity.onPause halts the
  // WebView's media unless streamAudioActive, so a screen turned off during the
  // cold start (1-2 s over TLS, 20 s in a stall) stopped the letter before it
  // began. The app is in the foreground at the tap, so starting the service is
  // legal; the tour guard is the same one _setStatus applies. At a seam with the screen off it is not, and a
  // refusal pauses honestly instead of playing muted (sf1).
  _raiseKeepAlive();
  _notify();
  _mediaSession(track);
  _pauseOtherDomAudio(null);
  // Native takes the place BEFORE play(): a currentTime set now rides the load as startMs, or, when native already
  // holds this recording, seeks it first, so not even the place it was paused at sounds (refuter round 2).
  const at = placeOf ? Number(placeOf(track)) || 0 : 0;
  if (_native && at > 0) {
    try { el.currentTime = at; _nativePlaced = at; } catch (_e) { /* the seek after the load still lands it */ }
  }
  // Started again while it sounds (a plan's day from here): Safari fires no 'playing' for a play() on what plays already.
  const sounding = !_native && !el.paused && !el.error && el.src === src && el.readyState >= 3;
  const p = el.play();
  _readySpare();
  // play() rejects on autoplay policy / load failure; the 'error' listener owns
  // the load-failure message. A policy refusal fires no 'error' at all, so it
  // is handled here: the bar must not sit in 'loading' forever, and the update
  // resume (below) turns it into a tap on the update toast.
  if (p && typeof p.then === 'function') p.then(() => { late._setResumeAfterUpdateArmed(false); }, (err) => {
    // Safari would not let the element that loaded ahead sound: the one that has played takes the recording over.
    const back = ahead && _el === ahead && err && err.name === 'NotAllowedError' ? _takeBack(ahead) : null;
    if (!back) { late._playRefused(err); return; }
    const to = _state.time;
    _setEl(back);
    _startAt(() => to);
  });
  // Cold-start stall watchdog (observed on-device 2026-08-06): the very first
  // request of a session can hang inside the WebView network stack — no
  // 'error', no progress, 'loading' forever — while an immediate retry
  // streams instantly. If NOTHING has arrived after 20s, re-arm the src ONCE;
  // nothing again (a letter's has PICTURE_MS for it) is a connection that is not there, and is waited for.
  const hung = () => _state.status === 'loading' && !_state.waiting && !!_el && !((_el.currentTime || 0) > 0 || _el.readyState > 0);
  _stallTimer = setTimeout(() => {
    _stallTimer = null;
    // Its first bytes came and then nothing (Continue: they are here, the place to go on from is not): dry, not hung.
    if (!hung() || !_el) { if (_state.status === 'loading') _watchDry(); return; }
    _el.src = src;
    const p2 = _el.play();
    if (p2 && typeof p2.catch === 'function') p2.catch(() => {});
    _stallTimer = setTimeout(() => {
      _stallTimer = null;
      if (hung()) { if (!_native && _streamed(track)) _waitOn(); } else if (_state.status === 'loading') _watchDry();
    }, _pictured(track) ? PICTURE_MS : STALL_MS);
  }, STALL_MS);
  if (sounding) el.dispatchEvent(new Event('playing'));   // last: it ends the watch above, as a real one does
}

/**
 * Warm the pipe for a letter the reader just opened: point the idle element
 * at the letter's first track with preload='metadata', so the tap on Listen
 * starts from a live connection with the redirect resolved and headers in
 * hand instead of two cold TLS handshakes (~1-2s on mobile). Costs a few
 * hundred KB at most (while no recording carries a picture in front of its sound:
 * tools/slim-audio-release.py); NEVER runs while something is playing/paused/restored,
 * and re-warming the same letter is a no-op.
 *
 * @param {string} volKey
 * @param {string} letterId
 * @returns {void}
 */
export function prewarm(volKey, letterId) {
  if (_state.status !== 'idle' || _pendingRestore) return;
  if (_offline()) return;
  const connection = typeof navigator !== 'undefined' ? /** @type {any} */ (navigator).connection : null;
  if (connection && connection.saveData) return;
  // The recording Listen will start: the listener's chosen reader where they read this letter, else the primary
  // (playbackTracks, as playLetter queues it). The warm fetched the primary alone (player brief 2026-10-22, section 7).
  const first = playbackTracks(volKey, { id: letterId }, null)[0];
  const url = first ? _srcFor(first) : '';
  if (!url) return;
  const key = volKey + ':' + letterId;
  if (_prewarmKey === key && _el && _el.src === url) return;
  const el = _ensureEl();
  el.preload = 'metadata';
  el.src = url;
  _prewarmKey = key;
  // Native (m3): the src above only notes the url; binding the player's service is the warm-up there (n1-05).
  const warm = /** @type {any} */ (el).prewarm;
  if (typeof warm === 'function') warm.call(el);
}

/**
 * Seek once the element can honor it. HAVE_METADATA is the earliest safe
 * moment — a currentTime assignment before that is ignored or throws — but it
 * is a STATE, not only an event, and the two are not interchangeable. A
 * prewarm(…) points the idle element at the track with preload='metadata', so
 * `loadedmetadata` fires with nobody listening; _start() then deliberately
 * keeps that src, no second load runs, and the event never comes again. A
 * listener armed at that point would never fire and the seek would be lost
 * (the reader's hour-deep letter restarting at zero). So: seek NOW when the
 * element already has metadata, and defer to the event only when it doesn't.
 * This IS the boot-restore timing contract; every deferred seek in this
 * module goes through here.
 *
 * @param {number} at
 * @param {boolean} [placed] native already holds this place (_start put it there): only the clock takes it
 * @returns {void}
 */
export function _seekOnMetadata(at, placed = false) {
  if (!(at > 0) || !_el) return;
  const el = _el;
  /* THE INTENT OF THE SEEK IS THE CLOCK, from this line on — not from whenever
     metadata lands. _start() has just set _state.time = 0, and everything that
     reads the clock before the first timeupdate (the bar, the media-session
     position, and _persist()) would otherwise read that 0 as the reader's
     place. The case that made it a loss: the update resume's play() refused
     by the autoplay policy (_playRefused -> _markPaused -> _persist) wrote 0
     into the boot snapshot over a 41 s position, with the seek still waiting
     for metadata a refused play() never loads (measured by
     tools/e2e-update-reload.mjs --autoplay-refused, r5). seek() already keeps
     the same rule for an unseekable element: "state still reflects intent". */
  _state.time = at;
  _lastTick = Math.floor(at);
  _notify();
  /* NATIVE (m3) NEEDS NO METADATA TO SEEK, and waiting for it was the bug (sweep W4): play() had already begun the
     recording at 0:00, so the opening played and the clock read 0 until metadata. Before its load the place rides
     it (startMs; Retry assigns src, seeks, then plays); after it, ExoPlayer takes a seek in any state. Placed by
     _start (`placed`) or already there, it needs nothing: a second seek would only re-buffer. A released element (no src:
     an offline pause) keeps the deferred seek below, for the load that Play makes. */
  if (_native && el.src) {
    if (!placed && Math.abs((el.currentTime || 0) - at) >= 0.01) {
      try { /** @type {HTMLAudioElement} */ (el).currentTime = at; } catch (_e) { /* unseekable — start over */ }
    }
    return;
  }
  // HAVE_METADATA (1) or better — duration and the seekable ranges are known,
  // which is the whole precondition the event was standing in for.
  if (el.readyState >= 1) {
    try { /** @type {HTMLAudioElement} */ (el).currentTime = at; } catch (_e) { /* unseekable — start over */ }
    return;
  }
  /* A DEFERRED SEEK IS A PROMISE ABOUT ONE TRACK, and nothing used to check
     which track collected it. There is one element and one listener slot: if
     this metadata never arrives before the reader taps something else, this
     listener is still armed when the NEXT track's metadata fires, and the
     reader opens a recording they have never played ten minutes in. Neither
     the bar nor the position store looks wrong afterwards — the app believes
     it is where it seeked to.
     `noResume` (the desk's voice switch) is the worst case: it arms no seek of
     its own, so it has nothing to overwrite the stale one with, and the
     promise it exists to keep is precisely "start this again".
     The generation is captured here and compared inside the handler, so a
     start that happened in between makes this a no-op.
     REMOVING the listener instead was the other option and is not done: the
     element is replaced when a recording was loaded ahead (_start), and two mechanisms deciding which seek is current is one
     more than can be kept in step. `{ once: true }` means a stale listener
     costs one no-op call and then unregisters itself. */
  const gen = _seekGen;
  el.addEventListener('loadedmetadata', () => {
    if (gen !== _seekGen) return;              // a later start owns the element now
    try { /** @type {HTMLAudioElement} */ (el).currentTime = at; } catch (_e) { /* unseekable — start over */ }
  }, { once: true });
}

/**
 * Start queue[qi] at the place `placeOf` gives the recording the start lands on (it may pass over one not on the
 * phone, or swap in a downloaded reading): the one call every resume makes. Native loads it there (_start); the
 * clock takes it as its intent at once and <audio> seeks at metadata (_seekOnMetadata).
 * @param {(track: import('../audio-player.js').Track) => number} placeOf
 * @returns {void}
 */
export function _startAt(placeOf) {
  _start(placeOf);
  const track = _state.queue[_state.qi];
  const at = track ? Number(placeOf(track)) || 0 : 0;
  _seekOnMetadata(at, at > 0 && _nativePlaced === at);
}

/**
 * The element's LIVE position, not the store's. `_state.time` is only notified
 * when the whole SECOND changes (the timeupdate re-render guard above), which
 * is the right cadence for a displayed clock and far too coarse for anything
 * that has to land on a syllable — read-along's rAF driver reads this instead.
 * Deliberately notifies nothing and allocates nothing: it is a pull, called up
 * to once per animation frame. Falls back to the store's value before the
 * element exists (boot-restore placeholder) so the caller never sees NaN —
 * AND before the element has metadata: with nothing loaded its currentTime
 * reads 0, which is not a position but the absence of one, while the seek's
 * intent is already the store's clock (_seekOnMetadata). A null must not
 * impersonate a value; the frame loop would paint sentence one for the
 * length of the metadata gap. HAVE_METADATA (1) is the same line
 * _seekOnMetadata draws for the seek itself. And while the bar is a restored
 * one: an element there (a prewarm the durable snapshot was adopted over)
 * holds another recording, never the bar's (sweep v83).
 *
 * @returns {number}
 */
export function getPreciseTime() { return _el && !_pendingRestore && _el.readyState >= 1 ? (_el.currentTime || 0) : _state.time; }


// This module's verbs that the modules below it call (core.js `late`).
Object.assign(late, { _giveUpWait, _markPaused, _retryWait });
