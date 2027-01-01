// @ts-check
/* audio-player/restore — the restored bar's real queue, rebuilt on its first tap; and resuming across
   the update's self-reload and a close (the snapshot flushed on hide). */

import { AUDIO_BIBLE_RELEASE_PREFIX, normalizeQueuedTrack, rewindAfter } from '../audio-track.js';
import { loadSongCatalog, songQueue } from '../song-catalog.js';
import {
  _collectionItems,
  playbackTracks,
  _renditionByReader,
  renditionsFor,
  sectionTracks,
  _slicePartHorizon,
  _songTracks,
  _volKeyOf,
} from './catalog.js';
import {
  _bibleManifest,
  _el,
  _g,
  _isBibleVol,
  _isSong,
  late,
  _manifest,
  _notify,
  _pendingRestore,
  _setPendingRestore,
  _setSource,
  _state,
} from './core.js';
import { getPreciseTime, _markPaused, _startAt } from './engine.js';
import { _offlineNotice, _unreachable } from './offline.js';
import { _watchSectionTitles } from './sections.js';
import { _persist, _resumeAt, _setLastPersistSec } from './persist.js';
import { setSleepAtQueueEnd, setSleepAtTrackEnd, setSleepTimer } from './sleep.js';
import { sayingStart } from './voice-place.js';

/** @typedef {import('../audio-player.js').Track} Track */

/**
 * The saved letter in the recording that was playing: the one whose tracks hold the saved address. When nothing fits,
 * the queue stays as it is.
 * @param {any} restore - the pending-restore descriptor
 * @param {Track[]} queue
 * @returns {Track[]}
 */
function _withRestoredAlternate(restore, queue) {
  try {
    if (!restore.key || !restore.url) return queue;
    const at = queue.findIndex((t) => t.key === restore.key);
    if (at < 0) return queue;
    const divider = restore.key.indexOf(':');
    if (divider <= 0) return queue;
    const item = { id: restore.key.slice(divider + 1), title: queue[at].title };
    // By the address and not by startReader, which can name another voice (offline, a downloaded reading stands in),
    // and its clock would be another's.
    const rendition = renditionsFor(restore.volKey, item, restore.label)
      .find((rd) => rd.tracks.some((t) => t.url === restore.url));
    if (!rendition) return queue;
    let end = at;
    while (end < queue.length && queue[end].key === restore.key) end++;
    return queue.slice(0, at).concat(rendition.tracks, queue.slice(end));
  } catch (_e) { return queue; }
}

/**
 * An item's tracks as the first play queued them: the start letter in its startReader, the others in the voice picked
 * for the run, else the listener's own where there is one.
 * @param {any} r - the pending-restore descriptor
 * @param {{ id: string, title?: string }} item
 * @returns {Track[]}
 */
function _rebuiltTracks(r, item) {
  const start = r.startReader && r.startKey === r.volKey + ':' + item.id
    ? _renditionByReader(r.volKey, item, r.label, r.startReader) : null;
  return start ? start.tracks : playbackTracks(r.volKey, item, r.label, r.reader);
}

/**
 * An old snapshot with a whole Bible book in one file, and a clock that runs over the book: the chapter is the last
 * that starts at or before that time (BIBLE_AUDIO_CHAPTERS), the rest is the place in it. Without a usable index
 * chapter 1 at 0: a deep seek into a short file would end at once.
 * @param {any} r - the pending-restore descriptor
 * @param {Track[]} queue - the rebuilt queue
 * @returns {{ qi: number, time: number } | null} null when nothing to migrate
 */
function _migrateWholeBookResume(r, queue) {
  if (!r || typeof r.url !== 'string' || typeof r.key !== 'string' || !r.key) return null;
  // Whole-book tracks exist on exactly one release, and only there.
  if (r.url.lastIndexOf(AUDIO_BIBLE_RELEASE_PREFIX, 0) !== 0) return null;
  if (queue.some((t) => t.url === r.url)) return null;   // still a whole-book queue
  const first = queue.findIndex((t) => t.key === r.key);
  if (first < 0) return null;
  let last = first;
  while (last + 1 < queue.length && queue[last + 1].key === r.key) last++;
  if (last === first) return null;   // one part = not per-chapter; nothing to map
  const map = _g().BIBLE_AUDIO_CHAPTERS;
  const secs = map && map[r.key];
  const saved = Math.max(0, Number(r.time) || 0);
  if (!Array.isArray(secs) || !secs.length) return { qi: first, time: 0 };
  let chapter = 0;
  for (let i = 0; i < secs.length; i++) {
    const at = Number(secs[i]);
    if (!Number.isFinite(at) || at > saved) break;
    chapter = i;
  }
  // An index longer than the queue's chapters means the two disagree — take
  // the last real chapter from its start rather than an unbacked offset.
  if (chapter > last - first) return { qi: last, time: 0 };
  return { qi: first + chapter, time: Math.max(0, saved - (Number(secs[chapter]) || 0)) };
}

/* While a rebuild waits for the corpus or the catalog the bar holds one placeholder track, and a Next would take it for
   the end of the queue: the transport waits on `_rebuilding` instead. Only open while it really waits. */
/**
 * 'queue': the real queue is in. 'placeholder': there was nothing to rebuild from, and the bar's own track went on.
 * false: nothing started.
 * @typedef {'queue' | 'placeholder' | false} RebuildOutcome
 */
let _rebuilding = /** @type {Promise<RebuildOutcome> | null} */ (null);
let _waiting = false;
/* A Pause while the bar says Loading takes the Play back: the rebuild starts nothing, and the next Play begins at once. */
let _startWanted = true;

/** The rebuild a restored bar's tap started, while it still waits for a corpus; null otherwise. @returns {Promise<RebuildOutcome> | null} */
export function _rebuildInFlight() { return _rebuilding; }

/** A Play/Pause tap while a rebuild waits for its corpus: whether it starts once the corpus lands flips (s32.1). */
export function _toggleRebuildStart() {
  _startWanted = !_startWanted;
  _state.status = _startWanted ? 'loading' : 'paused';
  _notify();
}

/**
 * Build the queue a restored bar stands for, and start at its track and place, loading the corpus first where needed.
 * True when it started. False also when, offline, the recording is not on the phone: then do not ask again, or it asks
 * for ever. Called again while it waits, it answers with the same rebuild.
 * @returns {Promise<boolean>}
 */
export function _rebuildRestoredQueue() {
  return _rebuildRestored().then((outcome) => outcome !== false);
}

/**
 * The same, saying which queue it started: a Next past the placeholder's one track would end the session and lose the
 * place.
 * @returns {Promise<RebuildOutcome>}
 */
export function _rebuildRestored() {
  if (_rebuilding) return _rebuilding;
  const p = _rebuild();
  if (_waiting) {
    _rebuilding = p;
    // Registered before any caller's own .then, so a caller acting on the result finds the window closed.
    const done = () => { if (_rebuilding === p) _rebuilding = null; };
    p.then(done, done);
  }
  return p;
}

/** @returns {Promise<RebuildOutcome>} */
async function _rebuild() {
  const r = _pendingRestore;
  if (!r) return false;
  // Offline the recording must be on the phone: downloaded, or a kept song.
  const saved = { key: typeof r.key === 'string' ? r.key : '', url: r.url };
  if (_unreachable(/** @type {any} */ (saved))) { _offlineNotice(saved); return false; }
  _setPendingRestore(null);
  // Every change makes a new array: another one after the waits below means that the reader moved on, and the rebuild
  // is void.
  const placeholder = _state.queue;
  // The wrapper reads this when the call returns. Meanwhile the bar still counts as the restored one, so Next stays.
  _waiting = true;
  _state.restoring = true;
  _startWanted = true;
  _state.status = 'loading';
  _notify();
  try {
    if (r.mode !== 'custom') {
      const load = _sourceLoad(r);
      if (load) { try { await load; } catch (_e) { /* no catalog, no corpus: fall through to the placeholder track */ } }
    } else if (r.volKey) {
      // An edited run needs the corpus only when its last track starts: asked for, not waited for.
      try { void Promise.resolve(_sourceLoad(r)).catch(() => {}); } catch (_e) { /* no corpus: the run ends where it is */ }
    }
  } finally {
    _waiting = false;
    _state.restoring = !!_pendingRestore;
  }
  if (_state.queue !== placeholder) return false;
  if (!_startWanted) { _setPendingRestore(r); _notify(); return false; }
  const { queue, qi, resumeAt, fellBack } = _queueOf(r);
  // startPartIndex goes along, or the next save would forget it. A songs source keeps the session's repeat.
  _setSource(r.mode === 'songs'
    ? { mode: 'songs', volKey: 'song', label: r.label, startKey: r.startKey || null, filter: r.filter, one: !!r.one, seed: r.seed, shuffle: !!r.shuffle, ids: r.ids, wrap: !!r.wrap, swaps: r.swaps || null, down: r.down || null }
    : { mode: r.mode, volKey: r.volKey, label: r.label, startKey: r.startKey || null, startIndex: r.startIndex, startReader: r.startReader || null, reader: r.reader || null, startPartIndex: r.startPartIndex || null, portion: r.portion || false });
  _state.queue = queue;
  _watchSectionTitles();
  _state.qi = qi;
  // The snapshot's own clock, not the remembered place: nothing knows it better.
  _startAt(() => resumeAt);
  return fellBack ? 'placeholder' : 'queue';
}

/**
 * What must load first (the song catalog, the edition's corpus); null when it is there, so that the rebuild stays
 * within the tap. @param {any} r - the pending-restore descriptor @returns {Promise<any> | null}
 */
function _sourceLoad(r) {
  if (r.mode === 'songs') return loadSongCatalog();
  const g = _g();
  const bible = _isBibleVol(r.volKey);
  /** @param {any} load */
  const ask = (load) => (typeof load === 'function' ? load() : null);
  const corpus = (bible ? _bibleManifest() : _manifest()) ? null : ask(bible ? g.__loadBibleCorpus : g.__loadVotCorpus);
  // A study's chapters are its collection, and the studies are a file of their own.
  if (r.volKey !== 'study' || g.BIBLE_STUDIES) return corpus;
  const studies = ask(g.loadBibleStudies);
  return studies || corpus ? Promise.all([corpus, studies]) : null;
}

/**
 * The queue a descriptor stands for, where its recording stands in it, and at which second. Only reads.
 * @param {any} r - the pending-restore descriptor
 * @returns {{ queue: Track[], qi: number, resumeAt: number, fellBack: boolean }}
 */
function _queueOf(r) {
  const g = _g();
  /** @type {Track[]} */
  let queue = [];
  if (r.mode === 'custom') {
    queue = Array.isArray(r.queue) ? r.queue.map(normalizeQueuedTrack).filter(Boolean) : [];
  } else if (r.mode === 'songs') {
    // The same pure order a fresh playSongs used, replayed from the descriptor.
    queue = _songTracks(songQueue(r));
  } else if (r.mode === 'section') {
    // Forward-only horizon: rebuild only from the section the listener chose.
    queue = sectionTracks(r.volKey, r.label).slice(r.startIndex || 0);
  } else if (_isBibleVol(r.volKey)) {
    // Bible editions have their book order in BIBLE_AUDIO_BOOKS. Only the saved track's book, whatever the snapshot
    // says.
    const books = Array.isArray(g.BIBLE_AUDIO_BOOKS) ? g.BIBLE_AUDIO_BOOKS : [];
    const items = books
      .filter((b) => r.key === r.volKey + ':' + b[0])
      .map((b) => ({ id: b[0], title: b[1] }));
    for (const item of items) {
      for (const t of _rebuiltTracks(r, item)) queue.push(t);
    }
  } else {
    const all = _collectionItems(r.volKey, String(r.key || '').slice(r.volKey.length + 1)) || [];
    const items = r.mode === 'letter' ? all.filter((i) => i && (r.key === r.volKey + ':' + i.id)) : all;
    for (const item of items) {
      for (const t of _rebuiltTracks(r, item)) queue.push(t);
    }
  }
  // A queue that began at a chosen letter begins there again. An old snapshot has no startKey.
  if (r.startKey && r.mode !== 'custom' && r.mode !== 'section' && r.mode !== 'songs') {
    const horizon = queue.findIndex((item) => item.key === r.startKey);
    if (horizon > 0) queue = queue.slice(horizon);
    // And at its part: the parts of a letter share one key.
    queue = _slicePartHorizon(queue, r.startKey, r.startPartIndex);
  }
  // A place left, not one chosen: a few words back after a while, and from the start of the verse or clause, as Play
  // after a pause goes (engine.js _pickUp).
  let resumeAt = r.time || 0;
  if (r.at && !_isSong(_state.queue[0])) resumeAt = sayingStart(_state.queue[0], Math.max(0, resumeAt - rewindAfter(Date.now() - r.at)));
  const fellBack = !queue.length;
  if (fellBack) {
    // Corpus/manifest unavailable (or the letter vanished) — play the
    // placeholder track the bar is already showing; it has a real URL.
    queue = _state.queue.slice();
  }
  // Before the search below: such an address is not in this queue, and its clock runs over the book.
  const migrated = _migrateWholeBookResume(r, queue);
  if (migrated) resumeAt = migrated.time;
  // Its own place first: a queue the listener made can hold the same recording twice.
  let qi = migrated ? migrated.qi : !r.url ? -1
    : queue[r.qi] && queue[r.qi].url === r.url ? r.qi : queue.findIndex((item) => item.url === r.url);
  if (qi < 0 && r.key) {
    // The saved track may be in another reading than a fresh play would queue: swap that one letter.
    queue = _withRestoredAlternate(r, queue);
    qi = r.url ? queue.findIndex((item) => item.url === r.url) : -1;
  }
  if (qi < 0 && r.key) {
    const hits = queue.map((t, i) => ({ t, i })).filter((x) => x.t.key === r.key);
    if (hits.length) {
      // Multi-part letters share a key; land on the saved part when possible.
      const withinKey = Math.max(0, Math.min(hits.length - 1, (r.qi || 0) - hits[0].i));
      qi = hits[withinKey].i;
    }
  }
  if (qi < 0) {
    // The saved track is not in this queue: the corpus dropped or renamed the letter.
    qi = Math.max(0, Math.min(r.qi || 0, queue.length - 1));
    // The saved clock belongs to a recording that is not here.
    resumeAt = 0;
  }
  return { queue, qi, resumeAt, fellBack };
}

/**
 * The queue behind a restored bar, only to look at (Up next). Null when there is none, or it cannot be built.
 * @returns {Promise<{ queue: Track[], qi: number } | null>}
 */
export async function peekRestored() {
  const r = _pendingRestore;
  if (!r) return null;
  if (r.mode !== 'custom' || r.volKey) { try { await _sourceLoad(r); } catch (_e) { /* the placeholder is all there is */ } }
  if (_pendingRestore !== r) return null;
  const { queue, qi, fellBack } = _queueOf(r);
  if (fellBack) return null;
  // On the last one a start would queue the next unit, so it is shown.
  return { queue: qi === queue.length - 1 ? queue.concat(late._unitAfter(r, queue[qi])) : queue, qi };
}

/**
 * Play a row of what peekRestored showed: the bar moves there, at its remembered place, and rebuilds as Play does.
 * Offline, one that is not on the phone says so.
 * @param {number} index @param {Track} track
 */
export function playRestoredAt(index, track) {
  if (!_pendingRestore || !track) return;
  if (_unreachable(track)) { _offlineNotice(track); return; }
  const r = _pendingRestore;
  const { queue } = _queueOf(r);
  // A row of the unit after it: the bar goes over into that one, as the run would have (queue.js _crossInto).
  if (index >= queue.length) {
    Object.assign(r, r.mode === 'custom' ? { queue: queue.concat(late._unitAfter(r, queue[queue.length - 1])) }
      : { mode: 'collection', volKey: _volKeyOf(track.key), label: track.sub || null, startKey: null, startReader: null, startPartIndex: null, startIndex: null });
  }
  Object.assign(r, { qi: index, url: track.url, key: track.key, time: _resumeAt(track), at: 0 });
  void _rebuildRestoredQueue();
}

/* ── Going on after an update's reload ──
   The listener comes back to the same recording at the exact clock, playing. sw-register fires
   `vot:before-update-reload` right before it reloads: the snapshot is written anew, and the element's own time goes
   into sessionStorage, which dies with the tab. The next start seeks there and plays without a tap. A browser that
   refuses is asked once more (below), and then the update's toast has the button (utils/update-toast.js,
   window.__votUpdateToastResume). Paused or idle: nothing is written. */
const RESUME_AFTER_UPDATE_KEY = 'vot-audio-resume-after-update';
const RESUME_AFTER_UPDATE_MAX_AGE_MS = 2 * 60 * 1000;
let _resumeAfterUpdateArmed = false;
/** Write from another module of the player (the binding is read-only outside this one). @param {typeof _resumeAfterUpdateArmed} v */
export function _setResumeAfterUpdateArmed(v) { _resumeAfterUpdateArmed = v; }

export function _onBeforeUpdateReload() {
  try {
    if (typeof sessionStorage === 'undefined') return;
    const track = _state.queue[_state.qi];
    // One that is only on its way counts too, also while the restored bar's queue is being built.
    if ((_state.status !== 'playing' && _state.status !== 'loading') || (!_el && !_state.restoring) || !track) { sessionStorage.removeItem(RESUME_AFTER_UPDATE_KEY); return; }
    const time = _state.restoring ? _state.time : getPreciseTime();
    _state.time = time;
    _setLastPersistSec(Math.floor(time));
    _persist();
    sessionStorage.setItem(RESUME_AFTER_UPDATE_KEY, JSON.stringify({ url: track.url, time, at: Date.now(),
      sleep: [_state.sleepEndsAt, _state.sleepMinutes, _state.sleepAtTrackEnd, _state.sleepAtQueueEnd] }));
  } catch (_e) { /* storage blocked — the periodic snapshot is what remains */ }
}

/* ── Closing the tab ──
   pagehide is the last event a page gets, and the element is still alive in it: the snapshot is written with
   getPreciseTime(), for the periodic one can be 5 s old. Also when the page goes into the background, where the phone
   may kill it. Only while playing: a paused clock is written already. */
export function _flushOnHide() {
  if (_state.status !== 'playing' || !_el) return;
  _state.time = getPreciseTime();   // the one definition of the clock right now
  _setLastPersistSec(Math.floor(_state.time));
  _persist();
}
/* ── A play() refused too early ──
   After the reload the browser remembers the reader's tap (userActivation.hasBeenActive), but lets a page play only
   some 100 ms later. So a refused one is tried once more; refused again, the toast has the button. Not where the
   browser cannot say, and not when something else asked the element to play meanwhile. */
const RESUME_RETRY_MS = 300;
let _resumeRetried = false;

function _stickyActivation() {
  try { const u = navigator.userActivation; return !!u && u.hasBeenActive === true; } catch (_e) { return false; }
}

function _retryResumePlay() {
  if (!_resumeAfterUpdateArmed || !_el) return;                 // the toast path already ran, or the bar is gone
  if (!_el.paused) { _resumeAfterUpdateArmed = false; return; } // the reader's own tap asked for sound: nothing to add
  const p = _el.play();
  if (p && typeof p.then === 'function') p.then(() => { _resumeAfterUpdateArmed = false; }, (err) => { _playRefused(err); });
}

/**
 * NotAllowedError: the bar shows Play and no spinner, and after an update the toast offers the tap. Anything else is
 * the element's 'error'.
 */
function _playRefused(err) {
  if (!err || err.name !== 'NotAllowedError') return;
  _markPaused();
  if (!_resumeAfterUpdateArmed) return;
  if (!_resumeRetried && _stickyActivation()) {
    _resumeRetried = true;
    setTimeout(_retryResumePlay, RESUME_RETRY_MS);
    return;
  }
  _resumeAfterUpdateArmed = false;
  const offer = _g().__votUpdateToastResume;
  if (typeof offer === 'function') offer(() => { late.toggle(); });
}

export function _resumeAfterUpdate() {
  let rec = null;
  try {
    if (typeof sessionStorage === 'undefined') return;
    const raw = sessionStorage.getItem(RESUME_AFTER_UPDATE_KEY);
    if (!raw) return;
    sessionStorage.removeItem(RESUME_AFTER_UPDATE_KEY);         // consumed: never replayed
    rec = JSON.parse(raw);
  } catch (_e) { return; }
  if (!rec || !_pendingRestore || rec.url !== _pendingRestore.url) return;
  if (!(typeof rec.at === 'number' && Date.now() - rec.at < RESUME_AFTER_UPDATE_MAX_AGE_MS)) return;
  const time = Number(rec.time);
  if (Number.isFinite(time) && time >= 0) { _pendingRestore.time = time; _state.time = time; }
  // It plays on by itself, so what was to stop it comes along: without, the letters read all night (12-23).
  const [ends, minutes, atTrackEnd, atQueueEnd] = rec.sleep || [];
  if (ends) setSleepTimer(minutes, ends);
  else if (atTrackEnd) setSleepAtTrackEnd();
  else if (atQueueEnd) setSleepAtQueueEnd();
  _resumeAfterUpdateArmed = true;
  void _rebuildRestoredQueue();
}

// This module's verbs that the modules below it call (core.js `late`).
Object.assign(late, { _playRefused, _rebuildRestoredQueue, _setResumeAfterUpdateArmed });
