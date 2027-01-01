// @ts-check
/* audio-player's queues: what each play* builds, what comes next when a collection is spent, and the listener's own
   changes to it. */

import { AUDIO_RESUME_END_FRACTION, STUDY_BIBLE_VOL, normalizeAudioRate, normalizeAudioTrack, songIdOfKey } from '../audio-track.js';
import { songById, takesOf } from '../song-catalog.js';
import {
  bibleChapterStart,
  _chapterOfTrack,
  _collectionItems,
  _locateTrack,
  playbackTracks,
  _preferredReaderFor,
  _renditionByReader,
  renditionsFor,
  sectionTracks,
  _slicePartHorizon,
  _studyOfChapter,
  _tracksFor,
  _volKeyOf,
} from './catalog.js';
import {
  _g,
  _isBibleVol,
  _isSong,
  _library,
  late,
  LOAD_FAIL_MSG,
  _mapFor,
  _notify,
  OFFLINE_MSG,
  _pendingRestore,
  _positions,
  _setPendingRestore,
  _setSource,
  _source,
  _state,
  _toast,
} from './core.js';
import { _countPlay, _placeMovesFrom } from './credit.js';
import { _seekOnMetadata, _start, _startAt } from './engine.js';
import { _syncMediaSessionActions } from './media-session.js';
import { _offlineNotice, _offlineRefuses, _unreachable } from './offline.js';
import { _forgetPosition, _persist, _rememberOutgoingPosition, _resumeAt, _setLastPersistSec } from './persist.js';
import { _watchSectionTitles } from './sections.js';
import { inReadingOrder } from '../reading-order.js';
import { playSongs } from './songs.js';
import { _leaveQueue } from './up-next-undo.js';
import { chapterPlace, letterPlace, placesReady, placesSoon } from './voice-place.js';

/** @typedef {import('../audio-player.js').Track} Track */

/** How long a voice switch waits for the timings that say where to go on (switchVoiceInPlace). */
const PLACES_WAIT_MS = 4000;

/**
 * A Bible book's chapters from the one tapped on. BIBLE_AUDIO_BOOKS comes with the Bible's own bundle.
 * @param {{ volKey: string, bookId: string, label?: string | null, chapterNum?: number | null, noResume?: boolean }} opts
 * @returns {boolean} true when the book started; false when there is nothing to play, or the phone refuses it offline
 */
export function playBibleBook(opts) {
  const o = opts || /** @type {any} */ ({});
  const books = Array.isArray(_g().BIBLE_AUDIO_BOOKS) ? _g().BIBLE_AUDIO_BOOKS : [];
  // The book and not the whole Bible (Corbin); the next book of the edition joins as the last chapter ends
  // (_extendQueue, _booksAfter).
  const items = books.filter((b) => b[0] === o.bookId).map((b) => ({ id: b[0], title: b[1] }));
  if (!items.length) return false;
  // By the shape of the manifest, not by the edition: one part per chapter, where a chapter is a place in the queue, or
  // one part per book, where it is a seek into the track (BIBLE_AUDIO_CHAPTERS).
  const m = _mapFor(o.volKey);
  const parts = (m && m[o.volKey + ':' + o.bookId]) || [];
  const perChapter = parts.length > 1;
  const n = Number(o.chapterNum);
  const started = playCollection({
    volKey: o.volKey, items, collectionLabel: o.label || null, startId: o.bookId,
    startPartIndex: perChapter && Number.isInteger(n) && n >= 2 ? Math.min(n - 1, parts.length - 1) : 0,
    noResume: !!o.noResume,
  });
  if (!started) return false;
  if (perChapter) return true;
  // The chapter that was tapped outranks a remembered place: this listener comes after playCollection's, so it wins.
  _seekOnMetadata(bibleChapterStart(o.volKey, o.bookId, o.chapterNum));
  return true;
}

/**
 * What Listen would pick up here: the place, and the seconds left from there at the reading speed (0 when the length is
 * unknown); null when it starts from the top or the recording plays already. By the same first track and the same
 * _resumeAt as the tap, so the pill promises what the tap does.
 * @param {{ volKey: string, letter?: { id?: string, title?: string } | null, bookId?: string, chapterNum?: number | null, collectionLabel?: string | null }} opts
 * @returns {{ at: number, left: number } | null}
 */
export function listenResume(opts) {
  const o = opts || /** @type {any} */ ({});
  /** @type {Track | null} */
  let track = null;
  if (o.bookId) {
    const books = Array.isArray(_g().BIBLE_AUDIO_BOOKS) ? _g().BIBLE_AUDIO_BOOKS : [];
    if (!books.some((b) => b[0] === o.bookId)) return null;
    const parts = playbackTracks(o.volKey, { id: o.bookId }, o.collectionLabel);
    // The retired whole-book shape seeks to the tapped chapter, which outranks a remembered place.
    if (parts.length < 2) return null;
    const n = Math.floor(Number(o.chapterNum) || 1);
    track = parts[Math.max(0, Math.min(n - 1, parts.length - 1))];
  } else {
    track = playbackTracks(o.volKey, o.letter, o.collectionLabel)[0] || null;
  }
  if (!track) return null;
  const cur = _state.queue[_state.qi];
  if (cur && cur.url === track.url && (_state.status === 'playing' || _state.status === 'loading')) return null;
  const at = _resumeAt(track);
  if (!(at > 0)) return null;
  placesSoon(o.volKey);
  const store = _positions();
  const saved = store && typeof store.getPosition === 'function' ? store.getPosition(track.url) : null;
  const d = saved ? Number(saved.d) || 0 : 0;
  const library = _library();
  const rate = library && typeof library.getPlaybackRate === 'function' ? normalizeAudioRate(library.getPlaybackRate()) : 1;
  return { at, left: d > at ? (d - at) / rate : 0 };
}

/**
 * Is this letter, chapter or book in the player now? Any part, any reader, any edition: then the pill shows the
 * player's state and toggles it.
 * @param {{ volKey?: string, letter?: { id?: string } | null, bookId?: string, chapterNum?: number | null }} opts
 * @returns {boolean}
 */
export function listenHere(opts) {
  const o = opts || /** @type {any} */ ({});
  const cur = _state.queue[_state.qi];
  const key = cur && typeof cur.key === 'string' ? cur.key : '';
  const at = key.indexOf(':');
  if (at <= 0) return false;
  if (o.bookId) {
    const vol = key.slice(0, at);
    if (!_isBibleVol(vol) || key.slice(at + 1) !== o.bookId || (vol === STUDY_BIBLE_VOL) !== (o.volKey === STUDY_BIBLE_VOL)) return false;   // his Matthew and the Bible's are two texts
    const n = Math.floor(Number(o.chapterNum) || 0);
    return !n || _chapterOfTrack(cur) === n;
  }
  return !!(o.letter && o.letter.id) && key === o.volKey + ':' + o.letter.id;
}

/* ── playback entry points ────────────────────────────────────────────── */

/**
 * One letter with all its parts. `reader`: another reader's recording of it; else the listener's own voice where the
 * letter has it. Nothing when it has no audio; offline it says so and changes nothing. `noResume` starts from the top.
 * @param {{ volKey: string, letter: { id?: string, title?: string }, collectionLabel?: string, reader?: string, noResume?: boolean }} opts
 * @returns {void}
 */
export function playLetter(opts) {
  const o = opts || /** @type {any} */ ({});
  let queue = _tracksFor(o.volKey, o.letter, o.collectionLabel);
  if (!queue.length) return;
  const reader = o.reader || _preferredReaderFor(o.volKey, o.letter, o.collectionLabel);
  // The whole collection from this letter on, so that the bar walks its neighbors and the sound goes on past its end.
  // Without the registries the letter plays alone.
  const items = o.letter && o.letter.id ? _collectionItems(o.volKey, o.letter.id) : null;
  if (items && items.some((item) => item && item.id === o.letter.id)) {
    playCollection({ volKey: o.volKey, items, collectionLabel: o.collectionLabel, startId: o.letter.id, startReader: reader, noResume: !!o.noResume });
    return;
  }
  const rendition = _renditionByReader(o.volKey, o.letter, o.collectionLabel, reader);
  if (rendition) queue = rendition.tracks;
  if (_offlineRefuses(queue)) { _toast(OFFLINE_MSG); return; }
  // First save the place of the recording that is left.
  _leaveQueue();
  _setPendingRestore(null);
  _setSource({ mode: 'letter', volKey: o.volKey, label: o.collectionLabel || null });
  _state.queue = queue;
  _state.qi = 0;
  _countPlay();
  if (o.noResume) _start(); else _startAt(_resumeAt);
}

/**
 * A collection in the order the caller gives. What has no recording is skipped, a letter in parts is opened out.
 * `startId`: the queue begins there and never holds what lies behind it. Each letter in the listener's voice where
 * there is one (playbackTracks); `startReader` only for the first. `startPartIndex`: the same within the first one's
 * parts (a chapter).
 * @param {{ volKey: string, items: Array<{ id?: string, title?: string }>, collectionLabel?: string, startId?: string, startReader?: string, startPartIndex?: number, noResume?: boolean }} opts
 * @returns {boolean} false when nothing started (no recordings, or offline with none of them downloaded)
 */
export function playCollection(opts) {
  const o = opts || /** @type {any} */ ({});
  const items = Array.isArray(o.items) ? o.items : [];
  /** @type {Track[]} */
  let queue = [];
  for (const item of items) {
    const tracks = playbackTracks(o.volKey, item, o.collectionLabel);
    for (const t of tracks) queue.push(t);
  }
  if (!queue.length) return false;
  let startKey = null;
  if (o.startId) {
    const wanted = o.volKey + ':' + o.startId;
    const at = queue.findIndex((t) => t.key === wanted);
    if (at >= 0) { startKey = wanted; queue = queue.slice(at); }
  }
  let startReader = null;
  if (startKey) {
    const startItem = items.find((item) => item && item.id === o.startId);
    // No explicit voice = the listener's default one, where this letter has a
    // reading by it (settings.letterReader; 'auto' resolves to null here).
    const wanted = o.startReader || _preferredReaderFor(o.volKey, startItem, o.collectionLabel);
    const rendition = wanted ? _renditionByReader(o.volKey, startItem, o.collectionLabel, wanted) : null;
    if (rendition) {
      let end = 0;
      while (end < queue.length && queue[end].key === startKey) end++;
      queue = rendition.tracks.concat(queue.slice(end));
      startReader = wanted;
    }
    // After the change of voice, so that a chosen reader and a chosen part go together.
    queue = _slicePartHorizon(queue, startKey, o.startPartIndex);
  }
  // Offline, a chosen letter must itself be on the phone: never another in its place. Play all plays what is there.
  if (_offlineRefuses(startKey ? queue.filter((t) => t.key === startKey) : queue)) { _toast(OFFLINE_MSG); return false; }
  // First save the place of the recording that is left.
  _leaveQueue();
  _setPendingRestore(null);
  _setSource({ mode: 'collection', volKey: o.volKey, label: o.collectionLabel || null, startKey, startReader,
    startPartIndex: startKey ? Math.floor(Number(o.startPartIndex) || 0) : 0 });
  _state.queue = queue;
  _state.qi = 0;
  _countPlay();
  // Only the first track resumes; what follows begins at its top. Not after a change of voice: another recording has
  // another pace.
  if (o.noResume) _start(); else _startAt(_resumeAt);
  return true;
}

/**
 * A part of a range compilation and those after it.
 * @param {string} volKey
 * @param {number} index
 * @param {string} [collectionLabel]
 * @returns {void}
 */
export function playSection(volKey, index, collectionLabel) {
  const all = sectionTracks(volKey, collectionLabel);
  if (!all.length) return;
  const startIndex = Math.max(0, Math.min(index || 0, all.length - 1));
  const queue = all.slice(startIndex);
  if (_offlineRefuses(queue)) { _toast(OFFLINE_MSG); return; }
  // First save the place of the recording that is left.
  _leaveQueue();
  _setPendingRestore(null);
  _setSource({ mode: 'section', volKey, label: collectionLabel || null, startIndex });
  _state.queue = queue;
  _state.qi = 0;
  _watchSectionTitles();
  _countPlay();
  // Section compilations (the 2-hour WTLB parts) are the best resume case of
  // all — same consult as every other entry point.
  _startAt(_resumeAt);
}

/**
 * Where listening goes on from a recording in the library: that one while it was left part-way, the next of its volume
 * once it was heard to its end, null when nothing follows.
 * @param {Track} track
 * @returns {Track | null}
 */
export function goesOnWith(track) {
  if (!_heardOut(track)) return track;
  const at = _locateTrack(track);
  if (!at) return null;
  const bible = at.bible;
  const items = bible
    ? (_g().BIBLE_AUDIO_BOOKS || []).map((/** @type {any} */ b) => ({ id: b[0], title: b[1] }))
    : _collectionItems(at.volKey, at.id) || [];
  const i = items.findIndex((/** @type {any} */ item) => item && item.id === at.id);
  if (i < 0) return null;
  const own = renditionsFor(at.volKey, items[i], track.sub).find((r) => bible || r.reader === at.reader);
  if (own && own.tracks[at.partIndex + 1]) return own.tracks[at.partIndex + 1];
  for (const item of items.slice(i + 1)) {
    const next = item && item.id ? playbackTracks(at.volKey, item, track.sub) : [];
    if (next.length) return next[0];
  }
  return null;
}

/** Heard to its end: the library says so of the recording its volume has come to, or the clock was left in its tail. @param {Track} track */
function _heardOut(track) {
  const library = _library();
  const place = library && typeof library.place === 'function' ? library.place(_volKeyOf(track.key)) : null;
  if (place && place.heard && place.url === track.url) return true;
  const store = _positions();
  const left = store && typeof store.getPosition === 'function' ? store.getPosition(track.url) : null;
  return !!left && left.d > 0 && left.t >= left.d * AUDIO_RESUME_END_FRACTION;
}

/**
 * Play a saved or recent recording, only ever one of ours. It builds the queue around it, so that listening goes on as
 * from its own page: a chapter its book, a letter its collection from there on, in the recording the row names. What
 * the manifests no longer have plays alone. Each goes on at its remembered place.
 * @param {unknown} track
 * @returns {void}
 */
export function playTrack(track) {
  // No refusal here for being offline: the functions below look for themselves.
  const normalized = normalizeAudioTrack(track);
  if (!normalized) return;
  if (_isSong(normalized)) {
    // A song goes among the versions its page shows. One taken down never plays, a hidden double plays the one that is
    // kept. Without the catalog it plays alone, below.
    const own = songById(songIdOfKey(normalized.key));
    const song = own && own.hid && own.dup ? songById(own.dup) : own;
    if (song && song.hid) { _toast(LOAD_FAIL_MSG); return; }
    if (song && playSongs({ ids: takesOf(song).map((s) => s.id), startId: song.id, label: normalized.sub || undefined })) return;
  }
  const at = _locateTrack(normalized);
  if (at && at.bible) {
    // partIndex + 1 IS the chapter for a per-chapter edition, and 1 for a
    // whole-book one (whose chapter-start offset is 0, leaving resume to win).
    playBibleBook({ volKey: at.volKey, bookId: at.id, label: normalized.sub, chapterNum: at.partIndex + 1 });
    return;
  }
  if (at) {
    const items = _collectionItems(at.volKey, at.id);
    if (items && items.some((item) => item && item.id === at.id)) {
      playCollection({
        volKey: at.volKey, items, collectionLabel: normalized.sub, startId: at.id,
        // The row named a voice and a part; the rebuilt queue must open on
        // exactly those, not on the manifest's primary or the reader default.
        startReader: at.reader || undefined, startPartIndex: at.partIndex,
      });
      return;
    }
  }
  // First save the place of the recording that is left.
  if (_offlineRefuses([normalized])) { _offlineNotice(normalized); return; }
  _leaveQueue();
  _setPendingRestore(null);
  _setSource({ mode: 'custom', volKey: '', label: normalized.sub });
  _state.queue = [normalized];
  _state.qi = 0;
  _watchTitlesFor(_state.queue);
  _countPlay();
  // What makes every unresolvable Listening Library row still pick up where the
  // reader left off instead of restarting from zero.
  _startAt(_resumeAt);
}

/* ── The site's order ──
   Who pressed Listen once need not touch the phone again: a spent collection goes on into the next in reading order
   (COLLECTIONS, those with a card), a Bible book into the next of its edition. What has no recordings is passed over;
   the end is the end. No setting: Pause turns it off. All at once, without a wait, for the seam must stay within the
   'ended' of the one element, which carries the tap's permission to sound. The page follows by
   hooks/use-audio-follow.js. */

/**
 * A track of another collection starts: the descriptor follows it. Bible books share one volKey, so nothing changes
 * there. A compilation's tracks have no key; the first one with a key turns the run into its collection's, which
 * remembers the section it came from (`fromSection`) and gives the run back when a part of it starts again. Without
 * that the snapshot would name the wrong collection, and a restart begin there at its top.
 * @param {Track} track
 * @returns {void}
 */
function _crossInto(track) {
  if (!_continues()) return;
  const volKey = _volKeyOf(track.key);
  const back = _source.fromSection;
  if (!volKey) {
    if (back && sectionTracks(back.volKey, back.label).some((t) => t.url === track.url)) _setSource(back);
    return;
  }
  // What he lined up himself, or a song among letters, is no collection to go into: the run stays the reader's own list,
  // a song's versions can be changed, and a restart brings back what comes after it.
  if (volKey === _source.volKey || track.added || _isSong(track)) return;
  // What he changed in the collection ahead stays changed: as a plain collection a restart would bring back what he took out.
  if (_source.mode === 'custom' && !_isWhole(volKey, track)) { _setSource({ ..._source, volKey, label: track.sub || null }); return; }
  _setSource({ mode: 'collection', volKey, label: track.sub || null, startKey: null, startReader: null, reader: _source.reader || null, startPartIndex: 0,
    fromSection: _source.mode === 'section' ? _source : back || null });
}

/**
 * From the playing track on, is the queue just `track`'s collection as it stands, nothing added, moved or taken out?
 * @param {string} volKey @param {Track} track @returns {boolean}
 */
function _isWhole(volKey, track) {
  const urls = (_collectionItems(volKey, String(track.key).slice(volKey.length + 1)) || [])
    .flatMap((item) => playbackTracks(volKey, item, track.sub, _source.reader)).map((t) => t.url);
  const rest = _state.queue.slice(_state.qi);
  return rest.length === urls.length && rest.every((t, i) => t.url === urls[i]);
}

/**
 * The collections after `volKey`, each with the items its hero Listen would queue.
 * @param {string} volKey
 * @returns {{ volKey: string, label: string | null, items: any[] }[]}
 */
function _collectionsAfter(volKey) {
  const cols = Array.isArray(_g().COLLECTIONS) ? _g().COLLECTIONS : [];
  const at = cols.findIndex((c) => c && c.volKey === volKey);
  if (at < 0) return [];
  return cols.slice(at + 1)
    .filter((c) => c && c.cardId)
    .map((c) => ({ volKey: c.volKey, label: c.label || null, items: _collectionItems(c.volKey) || [] }));
}

/**
 * The studies after the one with `chapterId`, as the pages list them (reading-order.js), each with its own chapters.
 * @param {string} chapterId
 * @returns {{ volKey: string, label: string | null, items: any[] }[]}
 */
function _studiesAfter(chapterId) {
  const studies = inReadingOrder(Array.isArray(_g().BIBLE_STUDIES) ? _g().BIBLE_STUDIES : []);
  const at = studies.indexOf(_studyOfChapter(chapterId));
  if (at < 0) return [];
  return studies.slice(at + 1)
    .filter((st) => st && Array.isArray(st.chapters))
    .map((st) => ({ volKey: 'study', label: st.title || null, items: st.chapters }));
}

/**
 * The books after `bookId` that this edition recorded.
 * @param {string} volKey
 * @param {string} bookId
 * @param {string | null} label  the edition's
 * @returns {{ volKey: string, label: string | null, items: any[] }[]}
 */
function _booksAfter(volKey, bookId, label) {
  const books = Array.isArray(_g().BIBLE_AUDIO_BOOKS) ? _g().BIBLE_AUDIO_BOOKS : [];
  const at = books.findIndex((b) => Array.isArray(b) && b[0] === bookId);
  if (at < 0) return [];
  const m = _mapFor(volKey);
  return books.slice(at + 1)
    .filter((b) => ((m && m[volKey + ':' + b[0]]) || []).length > 0)
    .map((b) => ({ volKey, label, items: [{ id: b[0], title: b[1] }] }));
}

/**
 * The tracks of a plan's portion; also what the plan saves to the phone.
 * @param {Array<{ volKey: string, item: { id?: string, title?: string }, collectionLabel?: string | null, chapterNum?: number | null }> | null | undefined} items
 * @returns {Track[]}
 */
export function portionTracks(items) {
  /** @type {Track[]} */
  const queue = [];
  for (const p of Array.isArray(items) ? items : []) {
    if (!p || !p.volKey || !p.item) continue;
    const tracks = playbackTracks(p.volKey, p.item, p.collectionLabel || undefined);
    const n = Math.floor(Number(p.chapterNum) || 0);
    if (n >= 1 && tracks.length > 1) { if (n <= tracks.length) queue.push(tracks[n - 1]); }
    else for (const t of tracks) queue.push(t);
  }
  return queue;
}

/**
 * A plan's portion for today as one queue that ends with it. Without a volKey, so it is kept whole and does not go on
 * (_continues). What has no recording is passed over. False when nothing in it can play, and then nothing changed.
 * @param {{ items: Array<{ volKey: string, item: { id?: string, title?: string }, collectionLabel?: string | null, chapterNum?: number | null }>, label?: string | null, run?: string }} opts  run: the plan it is, so its listens count there
 * @returns {boolean}
 */
export function playPortion(opts) {
  const o = opts || /** @type {any} */ ({});
  const queue = portionTracks(o.items).map((t) => ({ ..._added(t), plan: o.run || true }));
  if (!queue.length) return false;
  if (_offlineRefuses(queue)) { _toast(OFFLINE_MSG); return false; }
  _leaveQueue();
  _setPendingRestore(null);
  _setSource({ mode: 'custom', volKey: '', label: o.label || null, portion: o.run || true });
  _state.queue = queue;
  _state.qi = 0;
  _countPlay();
  _startAt(_resumeAt);
  return true;
}

/**
 * What this queue goes on into when it is spent; [] at the end of the order, or for what belongs to no collection. Only
 * reads: a start queues it, and Up next shows it.
 * @param {any} source  what the queue was made from (_source, or a restored bar's descriptor) @param {Track[]} queue
 * @returns {Track[]}
 */
function _unitAfter(source, queue) {
  // A songs queue is refused here like a custom one: songs never continue into
  // letters (README §1.1) — a songs queue ends, or wraps under repeat 'all'.
  if (!_continues(source)) return [];
  // Sleep at the end of the queue: the run ends where Up next ends (sleep.js clearSleepTimer joins it up again).
  if (_state.sleepAtQueueEnd) return [];
  // The run's own last, not what he lined up himself: a letter dragged to the end of Ruth goes on into 1 Samuel.
  const last = queue.filter((t) => !t.added).pop() || queue[queue.length - 1];
  // A section's tracks have no key, and an edited run's may have none: the run's own collection counts.
  const volKey = source.mode === 'section' ? (source.volKey || '') : ((last ? _volKeyOf(last.key) : '') || source.volKey || '');
  if (!volKey) return [];
  const units = _isBibleVol(volKey)
    ? _booksAfter(volKey, /** @type {string} */ (last.key).slice(volKey.length + 1), last.sub || source.label || null)
    : volKey === 'study'
      ? _studiesAfter(/** @type {string} */ (last.key).slice(volKey.length + 1))
      : _collectionsAfter(volKey);
  for (const unit of units) {
    /** @type {Track[]} */
    const tracks = [];
    // In the listener's Letter Voice where that reader recorded it, as playCollection queues (ra5).
    for (const item of unit.items) for (const t of playbackTracks(unit.volKey, item, unit.label, source.reader)) tracks.push(t);
    if (tracks.length) return tracks;   // carded, but nothing recorded yet: passed over
  }
  return [];
}

/** Append the next unit of the site order to the queue. False when there is none (_unitAfter); refusing twice is the
 *  designed path at the end. @returns {boolean} */
function _extendQueue() {
  const more = _unitAfter(_source, _state.queue);
  if (more.length) _state.queue = _state.queue.concat(more);
  return more.length > 0;
}

/**
 * Does it go on when it is spent? A collection or section does, and a run the listener took something out of.
 * @param {any} [source] @returns {boolean}
 */
function _continues(source = _source) {
  return !!source && (source.mode === 'collection' || source.mode === 'section' || (source.mode === 'custom' && !!source.volKey));
}

/* A compilation's track can come by other ways than playSection, and each follows the timings for its title. @param
   {readonly any[]} queue @returns {void} */
/** @param {readonly any[]} queue @returns {void} */
function _watchTitlesFor(queue) {
  if (queue.some((t) => t && t.key == null)) _watchSectionTitles();
}

/** @param {Track[]} queue @param {boolean} [ends] the listener cleared what was next: the run ends after this track */
function _commitQueueEdit(queue, ends = false) {
  _state.queue = queue;
  const current = queue[_state.qi];
  // Edited, it stays a list of song ids: a custom queue saves every track at every tick, too much for 900 songs.
  if (_source && _source.mode === 'songs' && queue.every(_isSong)) {
    _setSource({ ..._source, ids: queue.map((t) => songIdOfKey(t.key)), filter: null, startKey: null, edited: true });
  } else {
    // It still names its collection, so that the order goes on after it. Not after Clear upcoming.
    const volKey = !ends && _continues() ? _source.volKey || '' : '';
    _setSource({ mode: 'custom', volKey, label: current ? current.sub : null, reader: (_source && _source.reader) || null });
    // The order joins a run when its last track STARTS; an edit that leaves the playing track last is that moment.
    if (volKey && _state.qi + 1 >= queue.length) _extendQueue();
  }
  // After the source is decided: a retitle notifies at once, and nobody may see the new queue under the old source.
  _watchTitlesFor(_state.queue);
  // A queue edit is the one queue-SHAPE change with no track start behind it,
  // so the host media card's skip handlers have to be re-decided here.
  _syncMediaSessionActions();
  _persist();
  _notify();
}

/**
 * Take out one that is still to come. Never the one that plays.
 * @param {number} index
 * @returns {boolean}
 */
export function removeUpcoming(index) {
  if (_pendingRestore) return false;
  const at = Math.floor(Number(index));
  if (!Number.isFinite(at) || at <= _state.qi || at >= _state.queue.length) return false;
  const queue = _state.queue.slice();
  queue.splice(at, 1);
  _commitQueueEdit(queue);
  return true;
}

/**
 * Put it back where it was (Undo), behind the one that plays.
 * @param {number} index
 * @param {Track} track
 * @returns {boolean}
 */
export function insertUpcoming(index, track) {
  if (_pendingRestore || !track || typeof track !== 'object' || !track.url) return false;
  const at = Math.floor(Number(index));
  if (!Number.isFinite(at) || at <= _state.qi || at > _state.queue.length) return false;
  const queue = _state.queue.slice();
  queue.splice(at, 0, track);
  _commitQueueEdit(queue);
  return true;
}

/**
 * Move one that is still to come.
 * @param {number} from
 * @param {number} to
 * @returns {boolean}
 */
export function moveUpcoming(from, to) {
  if (_pendingRestore) return false;
  const fromIndex = Math.floor(Number(from));
  const toIndex = Math.floor(Number(to));
  if (!Number.isFinite(fromIndex) || !Number.isFinite(toIndex) ||
      fromIndex <= _state.qi || fromIndex >= _state.queue.length ||
      toIndex <= _state.qi || toIndex >= _state.queue.length || fromIndex === toIndex) return false;
  const queue = _state.queue.slice();
  const [track] = queue.splice(fromIndex, 1);
  queue.splice(toIndex, 0, track);
  _commitQueueEdit(queue);
  return true;
}

/** @returns {boolean} */
export function clearUpcoming() {
  if (_pendingRestore || _state.qi + 1 >= _state.queue.length) return false;
  _commitQueueEdit(_state.queue.slice(0, _state.qi + 1), true);
  return true;
}

/**
 * What Clear took, and the run's source, for Undo. Null when there was nothing.
 * @returns {{ url: string, qi: number, after: Track[], source: any } | null}
 */
export function clearUpcomingWithUndo() {
  if (_pendingRestore || _state.qi + 1 >= _state.queue.length) return null;
  const token = { url: _state.queue[_state.qi].url, qi: _state.qi, after: _state.queue.slice(_state.qi + 1), source: _source };
  return clearUpcoming() ? token : null;
}

/**
 * The rows come back and the run goes on as before. Not once another recording plays or something was added.
 * @param {{ url: string, qi: number, after: Track[], source: any } | null} token what clearUpcomingWithUndo returned
 * @returns {boolean}
 */
export function undoClearUpcoming(token) {
  if (!token || _pendingRestore) return false;
  const cur = _state.queue[_state.qi];
  if (!cur || cur.url !== token.url || _state.qi !== token.qi || _state.qi + 1 < _state.queue.length) return false;
  _commitQueueEdit(_state.queue.slice(0, _state.qi + 1).concat(token.after));
  // The queue is again the one the source describes: its own descriptor, not the custom one an edit leaves.
  if (token.source) { _setSource(token.source); _persist(); _notify(); }
  return true;
}

/** The listener's own choice, as against the rest of a book or volume, which is there by itself. @param {Track} t @returns {Track} */
const _added = (t) => ({ ...t, added: true });

/**
 * After all parts of the one that plays: Play next right there, Add to Up next behind what he added before. The rest of
 * the book or volume comes after both (Romans 8 added to Psalm 91 stood behind 59 psalms). With nothing playing they
 * start. Refused while the bar is a restored one whose queue is not built yet.
 * @param {unknown} tracks a track or tracks (a letter's parts, a chapter, a song)
 * @param {'next'|'last'} where
 * @returns {boolean}
 */
function _enqueue(tracks, where) {
  const list = /** @type {Track[]} */ ((Array.isArray(tracks) ? tracks : [tracks]).map(normalizeAudioTrack).filter(Boolean)).map(_added);
  if (!list.length || _pendingRestore) return false;
  const q = _state.queue;
  const cur = q[_state.qi];
  if (!cur || _state.status === 'idle') {
    if (_offlineRefuses([list[0]])) { _offlineNotice(list[0]); return false; }
    _rememberOutgoingPosition();
    _setSource({ mode: 'custom', volKey: '', label: list[0].sub });
    _state.queue = list;
    _state.qi = 0;
    _watchTitlesFor(list);
    _countPlay();
    _startAt(_resumeAt);
    return true;
  }
  let at = _state.qi + 1;
  // A letter's parts share its key; so do a book's chapters, which are recordings of their own.
  while (at < q.length && cur.key && !_isBibleVol(_volKeyOf(cur.key)) && q[at].key === cur.key) at++;
  if (where === 'last') while (at < q.length && q[at].added) at++;
  const queue = q.slice();
  queue.splice(at, 0, ...list);
  _commitQueueEdit(queue);
  return true;
}

/** @param {unknown} tracks @returns {boolean} */
export function playNext(tracks) { return _enqueue(tracks, 'next'); }

/** @param {unknown} tracks @returns {boolean} */
export function addToQueue(tracks) { return _enqueue(tracks, 'last'); }

/** In another voice it is his choice, or his plan's, or not, as before. @param {Track[]} tracks @param {Track} was @returns {Track[]} */
const _asBefore = (tracks, was) => (was.added ? tracks.map((t) => ({ ..._added(t), ...(was.plan ? { plan: was.plan } : null) })) : tracks);

/**
 * The letters still to come in the voice just picked, where there are such recordings. One the listener took a part out
 * of stays as it is.
 * @param {Track[]} rest @param {string} reader @returns {Track[]}
 */
function _inVoice(rest, reader) {
  /** @type {Track[]} */
  const out = [];
  for (let i = 0; i < rest.length;) {
    const { key, title, sub } = rest[i];
    let j = i + 1;
    while (j < rest.length && key && rest[j].key === key) j++;
    const run = rest.slice(i, j);
    const volKey = _volKeyOf(key);
    const all = volKey && !_isBibleVol(volKey) && !_isSong(rest[i])
      ? renditionsFor(volKey, { id: String(key).slice(volKey.length + 1), title }, sub) : [];
    const theirs = all.find((r) => r.reader === reader);
    const whole = all.some((r) => r.tracks.length === run.length && r.tracks.every((t, n) => t.url === run[n].url));
    out.push(...(theirs && whole ? _asBefore(theirs.tracks, rest[i]) : run));
    i = j;
  }
  return out;
}

/**
 * Another voice or edition goes on from the same words (voice-place.js): what was heard stays in the list, what comes
 * takes the voice too. A plain run stays one, and a queue the listener made keeps its shape. On a restored bar the run
 * is built first.
 * @param {{ volKey: string, reader?: string | null, label?: string | null, settled?: boolean }} opts a Bible switch
 * names the edition's volKey and label; a letter switch names its own volKey and the reader
 * @returns {boolean | 'refused'} false when nothing could be switched in place (the caller rebuilds instead); 'refused'
 * when the phone cannot play the new voice offline: the notice has shown, nothing changed, and the caller must not
 * save the choice
 */
export function switchVoiceInPlace(opts) {
  const o = opts || /** @type {any} */ ({});
  if (_pendingRestore && o.volKey) {
    void late._rebuildRestoredQueue().then((/** @type {boolean} */ ok) => { if (ok) switchVoiceInPlace(o); });
    return true;
  }
  const q = _state.queue;
  const cur = q[_state.qi];
  if (!cur || !o.volKey) return false;
  const oldVol = _volKeyOf(cur.key);
  if (!oldVol) return false;   // a section run's track names no item
  const itemId = cur.key.slice(oldVol.length + 1);
  const chapter = _chapterOfTrack(cur);
  let a = _state.qi;
  let b = _state.qi;
  /** @type {Track[]} */
  let run;
  let queue;
  if (chapter > 0) {
    if (!_isBibleVol(o.volKey)) return false;
    const books = Array.isArray(_g().BIBLE_AUDIO_BOOKS) ? _g().BIBLE_AUDIO_BOOKS : [];
    /** @type {Map<string, Track[]>} */
    const byBook = new Map();
    const chapterIn = (/** @type {Track} */ t) => {
      const id = t.key.slice(oldVol.length + 1);
      if (!byBook.has(id)) {
        const book = books.find((x) => x[0] === id);
        byBook.set(id, _tracksFor(o.volKey, { id, title: book ? book[1] : '' }, o.label || null));
      }
      const n = _chapterOfTrack(t);
      return /** @type {Track[]} */ (byBook.get(id)).find((x) => _chapterOfTrack(x) === n) || null;
    };
    const first = chapterIn(cur);
    if (!first) return false;
    run = _asBefore([first], cur);
    queue = q.map((t, i) => (i > _state.qi && _volKeyOf(t.key) === oldVol && _chapterOfTrack(t) > 0 ? _asBefore([chapterIn(t) || t], t)[0] : t));
    queue[_state.qi] = run[0];
  } else {
    const item = { id: itemId, title: cur.title };
    const chosen = o.reader ? _renditionByReader(o.volKey, item, cur.sub, o.reader) : null;
    run = _asBefore(chosen ? chosen.tracks : _tracksFor(o.volKey, item, cur.sub), cur);
    if (!run.length) return false;
    while (a > 0 && q[a - 1].key === cur.key) a--;
    while (b + 1 < q.length && q[b + 1].key === cur.key) b++;
    const after = q.slice(b + 1);
    queue = q.slice(0, a).concat(run, o.reader ? _inVoice(after, o.reader) : after);
  }
  if (run.every((t) => _unreachable(t))) { _offlineNotice(run[0]); return 'refused'; }
  // The timings say where to go on. While they load the old voice reads on; after a few seconds without them the share
  // heard decides.
  const loading = o.settled ? null : placesReady([oldVol, o.volKey]);
  if (loading) {
    void Promise.race([loading, new Promise((r) => { setTimeout(r, PLACES_WAIT_MS); })]).then(() => {
      const now = _state.queue[_state.qi];
      if (now && now.url === cur.url) switchVoiceInPlace({ ...o, settled: true });
    });
    return true;
  }
  const from = chapter > 0 ? [cur] : (renditionsFor(oldVol, { id: itemId, title: cur.title }, cur.sub)
    .find((r) => r.tracks.some((t) => t.url === cur.url)) || { tracks: [cur] }).tracks;
  const place = chapter > 0 ? { part: 0, at: chapterPlace(cur, chapter, _state.time, run[0]) }
    : letterPlace(from, from.findIndex((t) => t.url === cur.url), _state.time, run);
  // The place goes with the voice: nothing is left behind in the recording it came from.
  _forgetPosition(cur.url);
  _placeMovesFrom(cur.url);
  _state.qi = a + place.part;
  if (_source && (_source.mode === 'collection' || _source.mode === 'letter')) {
    const start = _source.startKey;
    const source = { ..._source };
    if (chapter > 0) {
      Object.assign(source, { volKey: o.volKey, label: o.label || null,
        startKey: start && _volKeyOf(start) === oldVol ? o.volKey + start.slice(oldVol.length) : start });
    } else {
      source.reader = o.reader || null;
      if (start === cur.key) Object.assign(source, { startReader: o.reader || null, startPartIndex: 0 });
    }
    _setSource(source);
    _state.queue = queue;
    _syncMediaSessionActions();
  } else {
    if (_source && oldVol !== o.volKey && _source.volKey === oldVol) _setSource({ ..._source, volKey: o.volKey });
    if (_source && chapter <= 0) _setSource({ ..._source, reader: o.reader || null });
    _commitQueueEdit(queue);
  }
  const url = run[place.part].url;
  _startAt((t) => (t.url === url ? place.at : 0));
  _setLastPersistSec(-1);
  _persist();
  return true;
}

// This module's verbs that the modules below it call (core.js `late`).
Object.assign(late, { _crossInto, _extendQueue, _unitAfter });
