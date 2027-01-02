// @ts-check
/* The one audio element and what drives it: an <audio>, or in the phone app native-audio.js's stand-in with the same
   surface. _start loads and plays queue[qi]; here are also the events, the failures, the watchdogs, prewarm, the seek
   that waits, and what native plays next without the page. */

import { SongKeep } from '../song-keep.js';
import { NativeAudio, nativeAudioAvailable } from '../native-audio.js';
import { isVotAudioUrl, normalizeAudioRate, rewindAfter, SLEEP_REWIND_SEC } from '../audio-track.js';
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
  _hushOtherWindows,
  _installMediaArbiter,
  _mediaSession,
  _nativeMeta,
  _pauseOtherDomAudio,
  _raiseKeepAlive,
  _setAudioActive,
  _syncMediaSessionPosition,
  _syncMediaSessionState,
} from './media-session.js';
import { newAudio } from './new-audio.js';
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
import { _sleepAtTrackEndFire, _sleepEnded, _sleepOnPlay, _sleepOverInPause, _sleepTimerFire, _sleepsAtThisEnd, _syncVolume } from './sleep.js';
import { sayingStart } from './voice-place.js';
import { _endWait, _waitForConnection } from './wait.js';

/* ── module state (singleton) ─────────────────────────────────────────── */

/** Songs passed over in a row because they would not play (n3-03); a song that plays resets it. */
let _songSkips = 0;
/** Write from another module of the player (the binding is read-only outside this one). @param {typeof _songSkips} v */
export function _setSongSkips(v) { _songSkips = v; }
const SONG_SKIP_CAP = 3;
const SONG_SKIP_MSG = "Couldn’t play this song. Playing the next one.";
const SKIP_MSG = 'Couldn’t play this recording. Playing the next one.';
/** Offline, a song not kept on the phone says "Not on this phone" on the bar this long, then the next kept one plays (README 3.5). */
const SONG_OFFLINE_SKIP_MS = 3000;
/** The pending offline skip past a song not on the phone (cleared by any new start or a stop). */
let _offlineSkipTimer = /** @type {ReturnType<typeof setTimeout> | null} */ (null);
/* Bumped by every start. A `loadedmetadata` seek captures it when armed and
   refuses to fire once it has moved — see _seekOnMetadata. */
let _seekGen = 0;
/** The start (its _seekGen) whose place still waits for metadata: until it goes there, the clock is the place it goes to. */
let _armed = -1;
/** A place still waiting for metadata is off: the listener went to the very start (transport.js seek). */
export function _dropArmedSeek() { _seekGen++; }
/**
 * The place _start handed the native element, -1 for none: _startAt's seek then only sets the clock. Not read off
 * native's running clock, or the same seek goes out twice.
 */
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
/** Where the element last stood still, waiting for data or on its way to another place (seconds). */
let _dryAt = 0;
/** An element's length in seconds, 0 while it is not known (Safari says Infinity). @param {HTMLAudioElement} el */
const lengthOf = (el) => (Number.isFinite(el.duration) ? el.duration : 0);
/** When the element last got data (its 'progress'), epoch ms. */
let _lastData = 0;
/** Letter key whose first track is pre-warmed in the idle element (prewarm). */
let _prewarmKey = /** @type {string | null} */ (null);
/** Write from another module of the player (the binding is read-only outside this one). @param {typeof _prewarmKey} v */
export function _setPrewarmKey(v) { _prewarmKey = v; }
/* The last recording that really sounded, and where. A step that dies at the network before it sounds puts it back,
   paused at its place. */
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
  // The keep-alive stands for the session, not for playing: on a pause it stays, or Play on the lock screen would find
  // no page. Only 'idle' lets it go. Nor does 'loading': the phone would end the very playback that waits.
  if (next === 'playing') { _raiseKeepAlive(); _hushOtherWindows(); _sleepOnPlay(); }   // audio-1: a Play soon after a sleep end re-arms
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
 * Made at the first play; opens no connection by itself.
 * @returns {HTMLAudioElement}
 */
function _ensureEl() {
  if (_el) return _el;
  // In the APK the recording plays natively (m3): a stand-in with <audio>'s surface, so every rule below holds.
  _setNative(nativeAudioAvailable());
  const el = _native
    ? /** @type {HTMLAudioElement} */ (/** @type {unknown} */ (new NativeAudio({ meta: _nativeMeta, upcoming: _nativeUpcoming })))
    : newAudio();
  _installMediaArbiter();
  el.preload = 'none';
  // No crossOrigin, on purpose: the host promises no Access-Control-Allow-Origin.

  _setEl(el);
  _listen(el);
  return el;
}

/** Elements that have the player's listeners: two take turns once a recording is loaded ahead (prefetch.js). */
const _listened = new WeakSet();

/**
 * The player follows this element while it is the one that plays; while it loads the next recording, nothing it says
 * counts.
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
  on('waiting', () => { _dryAt = el.currentTime; _setStatus('loading'); _watchDry(); });
  // Only downgrade a genuinely-playing element: our own stop()/track-switch
  // pauses fire this too, and they've already set the status they want.
  on('pause', () => {
    // The end of a recording fires 'pause' too, and that is a seam, not the listener's pause: told "not playing", the
    // keep-alive would leave the foreground and, with the screen off, never come back. 'ended' owns the seam.
    if (el.ended || _state.waiting) return;   // waiting: nothing plays, and a listener's pause says so itself (toggle)
    _markPaused();
  });
  on('durationchange', () => {
    if (_state.status === 'idle') return;   // prewarm fetch — nothing to show
    if (_state.waiting && !lengthOf(el)) return;   // a try's src swap: the bar keeps the length it had
    _state.duration = lengthOf(el);
    _syncMediaSessionPosition();
    _notify();
  });
  // A seek from the lock screen or a headset never went through seek(): a jump is not heard time.
  on('seeking', () => { _dryAt = el.currentTime; _setSecLastT(-1); });
  on('timeupdate', () => {
    if (_state.waiting) return;   // a try's src swap reads 0: the place is what the listener waits at
    // A new src and a pause fire one too: with nothing loaded its 0 is no place. Nor is the bit of the beginning that
    // Safari plays before it goes to the place asked for.
    if ((_armed === _seekGen && el.currentTime < _state.time) || (el.readyState < 1 && !el.currentTime)) return;
    _state.time = el.currentTime || 0;
    // A clock that goes on is a sound that plays: after a jump, WebKit can say that it waits and nothing more.
    if (_state.status === 'loading' && !el.paused && !el.seeking && _state.time > _dryAt + 0.4) el.dispatchEvent(new Event('playing'));
    if (lengthOf(el)) _state.duration = lengthOf(el);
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
  // Both the listen-count bridge and the position map read PRE-advance state,
  // so they run in this slot, before next() moves qi.
  on('ended', () => {
    // 'ended' always belongs to queue[qi]: a new src fires 'emptied'.
    const finished = _state.queue[_state.qi];
    // Heard to its end: an advance that fails is not undone onto it (U04.2).
    if (_lastGood && finished && finished.url === _lastGood.url) _lastGood.ended = true;
    _notifyListened();
    // A recording heard to its end has no place to return to. Drop the record,
    // and flag the URL so the advance can't write the ending clock back in.
    _setFinishedUrl((finished && finished.url) || null);
    _forgetPosition(_finishedUrl);
    try {
      // "Stop when this recording ends" has no time a clock could know, so the end itself is asked, before going on.
      if (_sleepsAtThisEnd()) _sleepAtTrackEndFire();
      else if (late._repeatMode() === 'one') late._replayCurrent();
      else late.next(true);
    } finally { _setFinishedUrl(null); }
  });
  on('error', _onError);
  on('stalled', _askIfGone);   // all that Safari says of a recording that is not there
}

/* ── the native player's seam (m3) ─────────────────────────────────────── */


/**
 * What native plays after this recording without the page: just what 'ended' would start. Nothing when the end must
 * stop, or needs the page. Repeat 'one' is this recording again. A song at 1x, a reading at the reading speed.
 * @returns {{ url: string, title: string, artist: string, album: string, art: string, kind: string, rate: number }[]}
 */
function _nativeUpcoming() {
  if (_sleepsAtThisEnd() || _pendingRestore) return [];
  const cur = _state.queue[_state.qi];
  if (!cur) return [];
  let t = null;
  if (late._repeatMode() === 'one') t = cur;
  else if (_state.qi + 1 < _state.queue.length) {
    // Offline, as _start: what is not on the phone is passed over. Where a downloaded reading goes in its place, native
    // stops, for only the page can do that.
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
 * A song that would not load, with another to go on to: not a drop in the middle, not while paused, not the last one,
 * not offline.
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
 * The element lets go of its recording without ending the session: paused, src removed (that fires no 'error'), the
 * watchdog cleared. Play loads the bar's recording again.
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
 * Where Play goes on after a pause at `at`: a little before it, from the start of the verse or clause (voice-place.js).
 * A song, and a place the listener chose, exactly there.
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
  if (_state.waiting && !(why && (why.code === 3 || why.missing))) { _askIfGone(); return; }
  // A song that will not play is passed over, SONG_SKIP_CAP in a row at most: more than that is the network, and the
  // player pauses.
  if (_songLoadFailed() && _songSkips < SONG_SKIP_CAP) {
    _songSkips++;
    _toast(SONG_SKIP_MSG);
    late.next();
    return;
  }
  // The network is gone even while navigator.onLine says otherwise: NetStatus hears it. The player keeps to
  // navigator.onLine.
  const err = _el && /** @type {any} */ (_el).error;
  const failed = _state.queue[_state.qi];
  if (err && err.code === 2 && _streamed(failed)) NetStatus.reportFailure();
  // MediaError 2, or 4: that is what a fetch that fails outright reports, and our files are known to play. Native says
  // when the file itself is missing (`missing`).
  const lostSignal = !!(err && (err.code === 2 || err.code === 4) && !err.missing && _streamed(failed));
  // Back to what was playing, paused at its place. The element still holds the failed one, so toggle() loads this
  // again.
  const back = _lastGood;
  if (lostSignal && back && !back.ended && failed && back.url !== failed.url) {
    _lastGood = null;
    _state.queue = back.queue;
    _state.qi = back.qi;
    _setSource(back.source);
    _state.time = back.time;
    _state.duration = back.duration;
    // The restored one's speed, not the failed one's.
    _state.rate = _isSong(back.queue[back.qi]) ? 1 : _readingRate;
    _errorTime = back.time;
    _lastTick = Math.floor(back.time);
    // Or Play on a headset would start the failed recording under the restored one's name.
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
  if (live && err && err.missing) { _passGone(); return; }
  if (live && !_state.waiting && (lostSignal || _unreachable(failed))) { _waitOn(); _askIfGone(); return; }
  // A downloaded recording that fails offline is a load failure; a streamed one that dies with the phone online is a
  // dead zone.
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

/** The recording waited for that the release was found to have: then it is the line, and nothing is asked again. */
let _there = '';
/** Online, and still it does not load: the line, or is the recording gone? An <audio> does not say; the relay does. */
function _askIfGone() {
  const track = _state.queue[_state.qi], loads = () => _state.status === 'loading' && _state.queue[_state.qi] === track;
  if (_native || _offline() || !loads() || !_streamed(track) || track.url === _there) return;
  void OfflineAudio.isGone(track.url).then((gone) => {
    if (gone === false) _there = track.url;
    if (gone && loads()) _passGone();
  });
}

/** A recording that is gone: in the middle of listening the next one plays, as with songs; one just asked for says so. */
function _passGone() {
  if (_lastGood && _lastGood.ended && _songSkips < SONG_SKIP_CAP && _state.qi + 1 < _state.queue.length) {
    _songSkips++;
    _toast(SKIP_MSG);
    late.next();
    return;
  }
  _state.failed = 'load';
  _setStatus('paused');
  _persist();
  _toast(LOAD_FAIL_MSG);
}

/** One try of the wait: load the recording again at its place, unless it cannot come yet or is on its way. */
function _retryWait() {
  const track = _state.queue[_state.qi];
  if (!_el || !track || _unreachable(track)) return;
  // On its way: ExoPlayer times its own load out; an <audio> that has enough to play, or is getting data, is left to it.
  if (!_el.error && _el.src === _srcFor(track) && !_el.paused && (_native || _el.readyState >= 3 || Date.now() - _lastData < STALL_MS)) return;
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
 * Point the element at the bar's recording afresh, heading for `at`. The caller plays it.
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
 * A connection can go without a word: no data and no 'error' for minutes. After STALL_MS the player waits for the
 * connection as after an error. Native times its own loads.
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
 * From the network: neither downloaded nor a kept song.
 * @param {import('../audio-player.js').Track | null | undefined} track @returns {boolean}
 */
function _streamed(track) {
  return !!track && typeof track.url === 'string' && !OfflineAudio.isSaved(track.url) && !_songKept(track);
}

/** Seconds of sound ahead with which a recording gets along beside other downloads. */
const ENOUGH_AHEAD = 20;

/**
 * What the listener asked for is not sounding yet, or has too little ahead: whatever else the app fetches waits
 * (utils/opening.js whenLineFree).
 * @returns {boolean}
 */
export function needsLine() {
  if (_native || !_el || _el.networkState !== 2 || !_streamed(_state.queue[_state.qi])) return false;
  const b = _el.buffered;
  return _state.status === 'loading'
    || (_state.status === 'playing' && !(b.length && b.end(b.length - 1) >= _el.currentTime + ENOUGH_AHEAD));
}

/**
 * Offline, and the bar's recording is not on the phone but queue[ahead] is: play that. A song says so on the bar first.
 * @param {number} ahead @param {((track: import('../audio-player.js').Track) => number) | undefined} placeOf
 */
function _passOver(ahead, placeOf) {
  const track = _state.queue[_state.qi];
  // Native already plays it: the page takes it as it is. A pause here would load that song again from its top.
  const el = /** @type {any} */ (_el);
  if (el && typeof el.crossedInto === 'function' && el.crossedInto(_state.queue[ahead].url)) {
    _state.qi = ahead;
    _start(placeOf);
    return;
  }
  if (_isSong(track)) {
    // "Not on this phone" first, then the next kept song. Any start or stop before then cancels it.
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
 * Load and play queue[qi]. `placeOf`: where in the recording it begins (seconds). Native loads it there; a seek
 * afterwards would come once the top had sounded. Resumes call _startAt, which also sets the clock and seeks <audio>.
 * @param {(track: import('../audio-player.js').Track) => number} [placeOf]
 */
export function _start(placeOf) {
  // Before anything else: whatever this start does, a seek armed for the
  // PREVIOUS track is no longer this element's business.
  _seekGen++;
  _nativePlaced = -1;
  _sleepOverInPause();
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
  // No signal: the next recording that is on the phone, or, with none ahead, wait for the connection (wait.js).
  let waits = false;
  if (_unreachable(track)) {
    const reading = _downloadedReading(track);
    if (reading) {
      // The downloaded reading in place of this letter's tracks, at the same part. Counted from this track's place in
      // its reading: the queue may have begun at part 2.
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
  // The queue is the site's order, one unit ahead. Into another collection the descriptor moves first, for the bar and
  // the boot snapshot describe this track. A unit's last track appends the next one here, so that it is loaded ahead
  // and not met cold.
  late._crossInto(track);
  if (_state.qi === _state.queue.length - 1) late._extendQueue();
  let el = _ensureEl();
  _clearStallWatchdog();
  // The library may have loaded since: take its speed at each start.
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
  _state.duration = el.src === src ? lengthOf(el) : 0;
  _lastTick = -1;
  // A start that never gets to sound is tried again from the place it was headed for.
  _errorTime = placeOf ? Number(placeOf(track)) || 0 : 0;
  // Chrome on Android: hold the media session until the first sound, or Next with the screen off ends it.
  _seamHold();
  if (ahead) _giveSpare(spent);
  // prewarm may have begun this very address: a new src would throw that away. Not when its load failed.
  if (el.src !== src || el.error) el.src = src;
  _syncVolume();   // before its first sound: this song's own level, and a sleep timer may be fading
  // After src: loading sets playbackRate back to defaultPlaybackRate.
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
  // Now, not at the first 'playing': MainActivity.onPause stops the page's sound without it, and a screen turned off
  // during the load ended the letter before it began. At the tap the app is in front, so the service may start.
  _raiseKeepAlive();
  _notify();
  _mediaSession(track);
  _pauseOtherDomAudio(null);
  // Before play(), so that native begins there and not a moment at the old place.
  const at = placeOf ? Number(placeOf(track)) || 0 : 0;
  if (_native && at > 0) {
    try { el.currentTime = at; _nativePlaced = at; } catch (_e) { /* the seek after the load still lands it */ }
  }
  // Started again while it sounds (a plan's day from here): Safari fires no 'playing' for a play() on what plays already.
  const sounding = !_native && !el.paused && !el.error && el.src === src && el.readyState >= 3;
  const p = el.play();
  _readySpare();
  // A browser that refuses to play fires no 'error': the bar must not load for ever. A load that failed is the 'error'
  // listener's.
  if (p && typeof p.then === 'function') p.then(() => { late._setResumeAfterUpdateArmed(false); }, (err) => {
    // Safari would not let the element that loaded ahead sound: the one that has played takes the recording over.
    const back = ahead && _el === ahead && err && err.name === 'NotAllowedError' ? _takeBack(ahead) : null;
    if (!back) { late._playRefused(err); return; }
    const to = _state.time;
    _setEl(back);
    _startAt(() => to);
  });
  // A session's first request can hang without a word, while a second one plays at once: after 20 s with nothing, load
  // once more; nothing again is no connection.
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
    }, STALL_MS);
  }, STALL_MS);
  if (sounding) el.dispatchEvent(new Event('playing'));   // last: it ends the watch above, as a real one does
}

/**
 * The letter just opened: its first track's head, so that Listen starts from an open connection. Never while something
 * plays, is paused or restored.
 * @param {string} volKey
 * @param {string} letterId
 * @returns {void}
 */
export function prewarm(volKey, letterId) {
  if (_state.status !== 'idle' || _pendingRestore) return;
  if (_offline()) return;
  const connection = typeof navigator !== 'undefined' ? /** @type {any} */ (navigator).connection : null;
  if (connection && connection.saveData) return;
  // The recording Listen will start: the listener's chosen reader, else the first (playbackTracks, as playLetter).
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
 * Seek once the element can. Before HAVE_METADATA a currentTime is ignored or throws; but metadata may already be there
 * (prewarm), and then its event never comes again. So: now when it is there, else at the event. Every seek that waits
 * goes through here.
 * @param {number} at
 * @param {boolean} [placed] native already holds this place (_start put it there): only the clock takes it
 * @returns {void}
 */
export function _seekOnMetadata(at, placed = false) {
  if (!(at > 0) || !_el) return;
  const el = _el;
  /* The clock shows the place asked for from now on, not once metadata is there: everything that reads it meanwhile,
     and saves it, would take _start's 0 for the reader's place. */
  _state.time = at;
  _lastTick = Math.floor(at);
  _notify();
  /* Native needs no metadata: before its load the place rides on it, later it seeks in any state. Already placed there,
     nothing to do. A released element waits for the load that Play makes. */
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
  /* The seek belongs to this track: when another one has started before metadata came, it must do nothing, or that one
     would open at this one's place. So by generation, compared in the handler. */
  const gen = _armed = _seekGen;
  el.addEventListener('loadedmetadata', () => {
    if (gen !== _seekGen) return;              // a later start owns the element now
    _armed = -1;
    try { /** @type {HTMLAudioElement} */ (el).currentTime = at; } catch (_e) { /* unseekable — start over */ }
  }, { once: true });
}

/**
 * Start queue[qi] at the place `placeOf` gives the recording it lands on (that may be another than the bar's). Every
 * resume comes through here.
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
 * The element's own position, for read-along: _state.time moves only with the whole second. Before metadata, before a
 * waiting seek is made, and while the bar is a restored one, the clock's place: the element's 0 is no place, and it may
 * hold another recording.
 * @returns {number}
 */
export function getPreciseTime() { return _el && !_pendingRestore && _el.readyState >= 1 && _armed !== _seekGen ? (_el.currentTime || 0) : _state.time; }


// This module's verbs that the modules below it call (core.js `late`).
Object.assign(late, { _giveUpWait, _markPaused, _retryWait });
