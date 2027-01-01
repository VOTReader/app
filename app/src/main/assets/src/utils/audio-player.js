// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   audio-player — streaming playback for letters and Bible (singleton store)
   ═══════════════════════════════════════════════════════════════════════
   Two corpora stream from immutable GitHub Release assets: letters across the
   14 VOT collections (src/data/audio-manifest.js, auto-generated, rides
   bundle-a-vot) and the recorded Bible editions, which are PER-CHAPTER —
   1,189 tracks each (src/data/bible-audio-manifest.js, rides bundle-a). Both
   map ids to asset ids; this module turns either into a queue and drives ONE
   <audio> element. A third source, the flock's Songs of the Letters, comes
   from a catalog (utils/song-catalog.js) and rides the same element as
   `song:<id>` tracks — see playSongs. Deep reference: ARCHITECTURE.md § Audio
   subsystem; docs/AUDIO-MANAGER.md.

   Store contract (the repo's useSyncExternalStore idiom):
     subscribe(cb) -> unsubscribe · getVersion() -> number · getState()

   Two things this module deliberately does NOT do at import time:
     1. touch AUDIO_MANIFEST / AUDIO_SECTIONS — they're LAZY corpus globals
        that only exist after __loadVotCorpus() runs, so every read goes
        through _manifest()/_sections() at CALL time.
     2. construct the Audio element — created on first play() so boot order
        and jsdom tests never see a media element they didn't ask for.

   The manifest globals are read via globalThis rather than as bare names:
   they are `var`s of data files (real globals) at runtime, but they are
   NOT in tools/globals.generated.d.ts, so a bare `AUDIO_MANIFEST` fails
   `npm run typecheck` until someone re-runs `npm run lint:globals`. The
   globalThis read is identical at runtime and immune to that ordering.

   THE PARTS (split along its seams 2026-09-26, sweep-2 v15-code-health-12; no behaviour change).
   This file is the public face: the typedefs, the AudioPlayer store and the boot, in the order the
   single file ran it. The player itself lives in utils/audio-player/, one concern a module, and each
   module owns its own state (a `let` is written only in its module; the few writes from elsewhere go
   through a `_set<Name>` beside it). The modules are ORDERED and none imports one above it (tools/structure.mjs
   forbids import cycles): a call up the order goes through core.js's `late` table. Bottom to top:
     core          the state object, subscribers, shared handles, corpus globals, words, `late`
     catalog       manifest queries, renditions, the preferred reader, the corpus lookups
     carry         places and stars go on to the reading that took an older one's place
     offline       what plays with no signal
     prefetch      the gentle warm of what comes next (web engine)
     sections      WTLB compilations: the letter under the clock, and its follower
     credit        listen credit and play counts
     persist       the boot snapshot (LS + IDB) and the per-recording positions
     sleep         the sleep timer and its fade
     media-session keep-alive, web Media Session, native card and commands, the audio arbiter
     seam / wait   Chrome on Android's session across a chapter's end / a lost connection waited for
     engine        the element (or the native stand-in), _start, status, errors, prewarm, seek-on-metadata
     up-next-undo  a list of the listener's own, replaced by another start, offered back
     songs         songs queues, shuffle, repeat, version switch
     voice-place   where another voice says the same words
     queue         the play* entry points, the site order, queue edits
     restore       rebuild a restored bar (and look at its queue before), resume across the update reload and a close
     transport     toggle, next/prev, playAt, seek, skip, speed, stop, stopWithUndo/undoStop, finished/replayFinished, pauseIfPlaying
   ═══════════════════════════════════════════════════════════════════════ */

import {
  bibleChapterOfTrack,
  bibleChapterStart,
  collectionHasAudio,
  hasAudio,
  placeOf,
  playbackTracks,
  readerLabel,
  renditionsFor,
  sectionsFor,
  sectionTracks,
  preferredReader,
  setPreferredReader,
} from './audio-player/catalog.js';
import { carryShelves } from './audio-player/carry.js';
import { _g, getShapeVersion, getState, getVersion, subscribe } from './audio-player/core.js';
import { playableNow } from './audio-player/offline.js';
import { getPreciseTime, needsLine, prewarm } from './audio-player/engine.js';
import { _leaveWindows, _onVisible } from './audio-player/media-session.js';
import { _adoptDurableSnapshot, _restoreFromSaved } from './audio-player/persist.js';
import {
  addToQueue,
  clearUpcoming,
  clearUpcomingWithUndo,
  goesOnWith,
  insertUpcoming,
  listenHere,
  listenResume,
  moveUpcoming,
  playBibleBook,
  playCollection,
  playLetter,
  playNext,
  playPortion,
  playSection,
  playTrack,
  portionTracks,
  removeUpcoming,
  switchVoiceInPlace,
  undoClearUpcoming,
} from './audio-player/queue.js';
import { _flushOnHide, _onBeforeUpdateReload, peekRestored, playRestoredAt, _resumeAfterUpdate } from './audio-player/restore.js';
import { liveLetter, sectionLetterKeyAt, sectionMarks, sectionOpeningKey, _watchSectionTitles } from './audio-player/sections.js';
import { _sleepOnVisible, clearSleepTimer, getSleepRemainingSeconds, setSleepAtQueueEnd, setSleepAtTrackEnd, setSleepTimer } from './audio-player/sleep.js';
import { holdSong, playSongs, setRepeat, setShuffle, switchSongVersion } from './audio-player/songs.js';
import {
  comesNext,
  dismissFinished,
  finished,
  next,
  pauseIfPlaying,
  playAt,
  prev,
  replayFinished,
  seek,
  setPlaybackRate,
  readingRate,
  clampSkipSeconds,
  setSkipSeconds,
  skip,
  skipSeconds,
  stop,
  stopWithUndo,
  toggle,
  undoStop,
} from './audio-player/transport.js';

/**
 * @typedef {Object} Track
 * @property {string | null} key       - "volKey:letterId"; null for range-compilation sections
 * @property {string} title            - letter title, or the section's own label
 * @property {string | null} sub       - collection label (Media Session "album")
 * @property {string} url              - immutable VOT release-asset stream URL
 * @property {string} readerCode       - 'B' | 'T' | 'V' | 'M'
 * @property {string | null} partLabel - "Part 2" / "Addendum" on multi-part letters
 * @property {boolean} [added]         - in a queue: the listener put it there, ahead of the rest of the book or volume
 * @property {string | true} [plan]    - in a queue: the plan whose Listen put it there, so that it counts in that plan
 */

/**
 * @typedef {Object} Rendition
 * @property {string} reader   - reader code the WHOLE rendition is read by
 * @property {Track[]} tracks  - the letter as that reader recorded it
 * @property {string} [note]   - what a reading shorter than its letter says of itself: "Part of the letter", "2 of 5 sections"
 */

/**
 * @typedef {Object} AudioPlayerState
 * @property {'idle'|'loading'|'playing'|'paused'} status
 * @property {Track[]} queue
 * @property {number} qi        - index of the playing track within queue
 * @property {number} time      - current position, seconds
 * @property {number} duration  - current track length, seconds (0 until known)
 * @property {number} rate      - selected playback-rate preset
 * @property {number} sleepEndsAt - epoch ms, 0 when no sleep timer is armed
 * @property {number} sleepMinutes - the countdown preset that was armed, 0 when none
 * @property {boolean} sleepAtTrackEnd - stop when the CURRENT recording ends
 * @property {boolean} sleepAtQueueEnd - stop when the last recording in the queue ends; the run does not extend
 * @property {boolean} restoring - the bar is a boot placeholder; the real queue
 *   has not been rebuilt yet, so its SHAPE is unknown (see _pendingRestore)
 * @property {'letter'|'collection'|'section'|'custom'|'songs'|''} sourceMode - how this
 *   queue was built; 'custom' means a user-edited queue or a lone recording
 * @property {string} sourceLabel - the list of songs playing, by name ("Pop"); '' for any other queue
 * @property {boolean} shuffle - a songs queue plays in a seeded shuffle (songs only)
 * @property {'off'|'one'|'all'} repeat - a songs queue replays its song or wraps
 *   at its end; reset to 'off' by any queue that is not songs, so a letter never loops
 * @property {'load'|'offline'|'signal'|null} failed - why the last start failed to play (the bar's failure line,
 *   player brief 3g); null from the next start, the first 'playing' or a stop
 * @property {boolean} waiting - the connection went and the player is waiting for it (audio-player/wait.js): status is
 *   'loading', and it plays by itself once the recording loads
 */

export { AUDIO_TOAST_ID, trackUrl } from './audio-player/core.js';
export { SONG_OFFLINE_TOAST_ID } from './audio-player/offline.js';

// Boot-time durable-resume: if a prior session left a position snapshot, put
// the bar up PAUSED at that spot (display-only state; no network, no corpus).
// Runs at module eval — deliberately touches only localStorage + _state.
_restoreFromSaved();
// A restored compilation (or an edited queue holding one) takes its synced title when the timings land; this only
// listens, it asks for nothing (sections.js).
if (getState().queue.some((t) => t && t.key == null)) _watchSectionTitles();

/* One live player per window. A re-import (the test harness's vi.resetModules)
   retires the previous instance's window listeners first, so a stale instance
   cannot answer a later document's events — the same reason the play arbiter
   is reachable as __votAudioArbiter. */
if (typeof window !== 'undefined') {
  const g = _g();
  if (typeof g.__votAudioPlayerRetire === 'function') g.__votAudioPlayerRetire();
  const onVisibility = () => { if (document.visibilityState === 'hidden') _flushOnHide(); else { _onVisible(); _sleepOnVisible(); } };
  window.addEventListener('vot:before-update-reload', _onBeforeUpdateReload);
  window.addEventListener('pagehide', _flushOnHide);
  document.addEventListener('visibilitychange', onVisibility);
  const corpus = g.__votCorpus;
  const uncarry = corpus ? corpus.subscribe(carryShelves) : () => {};
  void carryShelves();   // the manifest may be in already
  g.__votAudioPlayerRetire = () => {
    uncarry();
    _leaveWindows();
    window.removeEventListener('vot:before-update-reload', _onBeforeUpdateReload);
    window.removeEventListener('pagehide', _flushOnHide);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}

_resumeAfterUpdate();
_adoptDurableSnapshot();

/**
 * The player as a screen that draws no clock sees it (s18.3, idea sweep 2026-10-22): the useSyncExternalStore
 * snapshot that moves on every change but the 1 Hz clock tick, and when a compilation's letter under the clock
 * changes. Five Listening screens re-rendered whole every second on getVersion.
 * @returns {string}
 */
function getShape() {
  const live = liveLetter();
  return getShapeVersion() + '|' + (live ? live.key : '');
}

/** The singleton audio player store. */
export const AudioPlayer = {
  subscribe,
  getVersion,
  getShape,
  getState,
  getPreciseTime,
  needsLine,
  hasAudio,
  prewarm,
  collectionHasAudio,
  sectionsFor,
  sectionTracks,
  readerLabel,
  renditionsFor,
  preferredReader,
  setPreferredReader,
  playbackTracks,
  playableNow,
  listenResume,
  listenHere,
  goesOnWith,
  playLetter,
  playCollection,
  playSection,
  playBibleBook,
  playPortion,
  portionTracks,
  playSongs,
  holdSong,
  setShuffle,
  switchSongVersion,
  setRepeat,
  bibleChapterStart,
  bibleChapterOfTrack,
  placeOf,
  sectionLetterKeyAt,
  sectionOpeningKey,
  liveLetter,
  sectionMarks,
  playTrack,
  toggle,
  comesNext,
  next,
  prev,
  seek,
  skip,
  skipSeconds,
  setSkipSeconds,
  clampSkipSeconds,
  setPlaybackRate,
  readingRate,
  getSleepRemainingSeconds,
  setSleepTimer,
  setSleepAtTrackEnd,
  setSleepAtQueueEnd,
  clearSleepTimer,
  playAt,
  peekRestored,
  playRestoredAt,
  removeUpcoming,
  insertUpcoming,
  moveUpcoming,
  clearUpcoming,
  clearUpcomingWithUndo,
  undoClearUpcoming,
  playNext,
  addToQueue,
  switchVoiceInPlace,
  stop,
  stopWithUndo,
  undoStop,
  finished,
  replayFinished,
  dismissFinished,
  pauseIfPlaying,
};
