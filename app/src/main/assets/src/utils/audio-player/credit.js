// @ts-check
/* audio-player/credit — what listening earns: a recording heard to its end (read credit, the Listening
   Library's counters) and a listening decision (a play, the recent and songs shelves). */

import { AUDIO_RESUME_END_FRACTION, AUDIO_RESUME_MIN_SEC, songIdOfKey } from '../audio-track.js';
import { _chapterOfTrack, renditionsFor } from './catalog.js';
import {
  _g,
  _isBibleVol,
  _isSong,
  _library,
  _positions,
  _source,
  _state,
  nowUrl,
} from './core.js';
import { _unreachable } from './offline.js';
import { _creditSectionLetter, _secHeard, _secKey, _sectionTableFor } from './sections.js';

/** A song the listener put on waits here until it really plays, then goes on Recently played (device check 09-25:
 *  an offline skip over a song that never played put it on the shelf). */
let _songRecordPending = false;
/** A Play all with no signal whose top letter is not on the phone: the player passes over it, so what goes on the
 *  recent shelf (and counts as a play) is decided by what really starts, on 'playing'. */
let _letterRecordPending = false;
/** Write from another module of the player (the binding is read-only outside this one). @param {typeof _songRecordPending} v */
export function _setSongRecordPending(v) { _songRecordPending = v; _letterRecordPending = v; if (!v) _placeUrl = _placeMoves = null; }
/** The recent-shelf row of the recording this run has come to (its release URL), and the same URL again once that row
 *  is one the run made for itself, so it may move on. What the listener put on keeps its own row (_recordPlace). */
let _placeUrl = /** @type {string | null} */ (null);
let _placeMoves = /** @type {string | null} */ (null);
/**
 * A recording finished playing to its end (owner directive 2026-08-09: a full
 * listen counts like a full read — the item's read count increments). Fired
 * from 'ended' BEFORE next() advances; range-compilation sections carry key
 * null and never notify. The App-side bridge (useReadProgress) owns the
 * actual counting.
 *
 * TWO completion grains, because the corpus has two (2026-08-10):
 *   - a LETTER is one recording that may be split across parts, so it scores
 *     when its LAST part ends and the same-key guard is what waits for it;
 *   - a BIBLE CHAPTER is a whole recording of its own. Every shipped edition
 *     is per-chapter and a book's chapters all share one key, so applying the
 *     letter guard there credited a 50-chapter book exactly once — and only
 *     when the queue happened to hold the whole book. Bible tracks therefore
 *     notify PER TRACK, independent of queue shape.
 */
export function _notifyListened() {
  try {
    const track = _state.queue[_state.qi];
    // A SONG IS NOT A READING (README §1.1): a finished song marks no letter
    // read, feeds no streak, and is no "recording heard" in My
    // Progress. Its `song:` key would credit nothing at the bridge anyway;
    // returning here keeps the lifetime counter out of it too.
    if (_isSong(track)) return;
    if (track && track.key == null && _sectionTableFor(track)) {
      // A COMPILATION'S END (2026-09-22): its last letter is credited like any
      // other heard through (the follower's rule, spanning to the file's end),
      // and the file itself is one recording heard to the end.
      if (_secKey) _creditSectionLetter(track, _secKey, _secHeard);
      _countCompletion();
      return;
    }
    if (!track || !track.key) return;
    const divider = track.key.indexOf(':');
    if (divider <= 0) return;
    _recordHeard(track);
    const volKey = track.key.slice(0, divider);
    const itemId = track.key.slice(divider + 1);
    const perTrack = _isBibleVol(volKey);
    if (!perTrack) {
      const following = _state.queue[_state.qi + 1];
      if (following && following.key === track.key) return;   // more parts remain
    }
    // One WHOLE recording finished. Counted before the bridge lookup below so
    // the tally does not depend on the App-side hook being mounted.
    _countCompletion();
    // A reading that leaves out some of its letter ("Part of the letter") was heard; the letter was not (r11).
    const reading = renditionsFor(volKey, { id: itemId }, null).find((r) => r.tracks.some((t) => t.url === track.url));
    if (reading && reading.note) return;
    const g = _g();
    if (typeof g.__votAudioListened !== 'function') return;
    // The chapter rides along so the bridge can credit the BIBLE read-items key
    // space (bookId + chapter), which is where a chapter read is recorded; the
    // plan too, when its Listen put this here (playPortion; a place saved before 2027 has it on the run alone).
    const plan = track.plan || (_source && _source.portion);
    g.__votAudioListened(volKey, itemId, perTrack ? _chapterOfTrack(track) : 0, ...(plan ? [plan] : []));
  } catch (_e) { /* listen counting must never interfere with queue advance */ }
}

/**
 * This recording was heard to its end, so its volume goes on with the one after it (AudioLibraryStore.recordHeard).
 * Heard again, it is the place once more: _recordPlace files it afresh.
 * @param {any} track @returns {void}
 */
function _recordHeard(track) {
  try {
    const library = _library();
    if (!library || typeof library.recordHeard !== 'function') return;
    library.recordHeard(track);
    if (_placeUrl === track.url) _placeUrl = null;
  } catch (_e) { /* the shelf must never interfere with the queue advance */ }
}

/**
 * Persist one "heard to the end" in the Listening Library. Same fail-quiet
 * contract as _countPlay: My Progress's listening block is an enhancement,
 * never something that may stand between a finished track and the advance.
 *
 * @returns {void}
 */
function _countCompletion() {
  try {
    const library = _library();
    if (library && typeof library.countCompletion === 'function') library.countCompletion();
  } catch (_e) { /* a counter must never interfere with the queue advance */ }
}

/**
 * One listening DECISION: one lifetime play (My Progress's "Recordings played" reads this)
 * and one row at the top of the recent shelf. Called only from the entry
 * points a listener actually taps (another version of the song too) — never from _start(), which also runs for
 * auto-advance, next/prev, playAt and the boot-resume rebuild.
 *
 * recordPlayed moved here on 2026-08-10 for exactly the reason countPlay was
 * never in _start(): the shelf is capped at 30 rows, so one Genesis evening of
 * auto-advance flushed every letter out of it AND repointed "Resume last" at a
 * chapter nobody chose. The shelf answers "what did I put on" — a decision,
 * not a track boundary.
 *
 * The two counters are isolated from each other: a failing shelf write must
 * not cost the play count, and neither may stand between a tap and audio.
 *
 * @returns {void}
 */
export function _countPlay() {
  try {
    const library = _library();
    if (!library) return;
    const track = _state.queue[_state.qi];
    // A song goes on the SONGS shelf, by id, and counts no lifetime play: the
    // 30-row recent shelf is where a reader finds the letter they were hearing,
    // and one evening of shuffle must not flush it or inflate My Progress.
    // The shelf takes it only once it plays (_recordSongStart, on 'playing').
    _songRecordPending = _isSong(track);
    _letterRecordPending = !_songRecordPending && !!track && _unreachable(track);
    if (_songRecordPending || _letterRecordPending) return;
    _recordLetter(library, track);
  } catch (_e) { /* no library bridge at all — nothing to record */ }
}

/** The recent shelf and the lifetime plays, each on its own: neither failure costs the other. */
function _recordLetter(/** @type {any} */ library, /** @type {any} */ track) {
  _placeUrl = (track && track.url) || null;
  _placeMoves = null;
  try {
    if (track && typeof library.recordPlayed === 'function') library.recordPlayed(track);
  } catch (_e) { /* recent-history failures must not interfere with listening */ }
  try {
    if (typeof library.countPlay === 'function') library.countPlay();
  } catch (_e) { /* the plays counter must never stand between a tap and audio */ }
}

/** Is there a place in this recording worth coming back to (the resume rule, persist.js _resumeAt)? @param {string} url */
function _hasPlace(url) {
  const store = _positions();
  const at = store && typeof store.getPosition === 'function' ? store.getPosition(nowUrl(url)) : null;
  return !!at && at.t >= AUDIO_RESUME_MIN_SEC && !(at.d > 0 && at.t >= at.d * AUDIO_RESUME_END_FRACTION);
}

/** The voice changed: the row of the recording left moves to the one that goes on in its place. @param {string} url */
export function _placeMovesFrom(url) { _placeMoves = url; }

/**
 * A reading sounds that is not the one the shelf names for this run: it went on by itself, or by Next, or a restored
 * bar plays again. The shelf used to keep only what the listener PUT ON, so a run stopped with the bar's ✕ in its
 * tenth letter was offered again as its first one, heard to the end hours before, and nothing said where it had come
 * to (12-22). Now the run has a second row, the recording it is in. That row moves with it, and stays behind only for
 * a recording left part-way, which is a place to come back to.
 * @returns {void}
 */
export function _recordPlace() {
  try {
    const track = _state.queue[_state.qi];
    if (!track || _isSong(track) || !track.url || track.url === _placeUrl) return;
    const library = _library();
    if (!library || typeof library.recordPlace !== 'function') return;
    const leaving = _placeMoves && !_hasPlace(_placeMoves) ? _placeMoves : null;
    _placeUrl = _placeMoves = track.url;
    library.recordPlace(track, leaving);
  } catch (_e) { /* the shelf must never stand between a letter and its sound */ }
}

/**
 * The song the listener put on, filed on the songs shelf when it first really plays: an offline skip over a song
 * that never played does not put it there, and the song that does play is the one filed. Once per tap.
 * @returns {void}
 */
export function _recordSongStart() {
  if (_letterRecordPending) {
    _letterRecordPending = false;
    try {
      const library = _library();
      const track = _state.queue[_state.qi];
      if (library && !_isSong(track)) _recordLetter(library, track);
    } catch (_e) { /* the shelf must never stand between a letter and its sound */ }
    return;
  }
  if (!_songRecordPending) return;
  const track = _state.queue[_state.qi];
  if (!_isSong(track)) return;
  _songRecordPending = false;
  try {
    const library = _library();
    if (library && typeof library.recordSongPlayed === 'function') library.recordSongPlayed(songIdOfKey(track.key));
  } catch (_e) { /* the shelf must never stand between a song and its sound */ }
}
