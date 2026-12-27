// @ts-check
/* audio-player/queue — building queues: the play* entry points, the forward-only horizon, the site
   order a spent unit continues into (w-audio-continue), and the listener's queue edits. */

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
import { chapterPlace, letterPlace, placesReady, placesSoon } from './voice-place.js';

/** @typedef {import('../audio-player.js').Track} Track */

/** How long a voice switch waits for the timings that say where to go on (switchVoiceInPlace). */
const PLACES_WAIT_MS = 4000;

/**
 * Play a recorded Bible book, queueing THAT BOOK's chapters from the one
 * tapped (the letters' album behavior, book-scoped). Book titles come from
 * BIBLE_AUDIO_BOOKS, which ships in the same lazy bundle as the Bible corpus —
 * any screen showing a Listen pill has it by construction.
 *
 * @param {{ volKey: string, bookId: string, label?: string | null, chapterNum?: number | null, noResume?: boolean }} opts
 * @returns {boolean} true when the book started; false when there is nothing to play, or the phone refuses it offline
 */
export function playBibleBook(opts) {
  const o = opts || /** @type {any} */ ({});
  const books = Array.isArray(_g().BIBLE_AUDIO_BOOKS) ? _g().BIBLE_AUDIO_BOOKS : [];
  // Queue scope is THE BOOK (Corbin 2026-08-09 23:14: "playing one bible chapter
  // should not queue the entire bible, only the book"): a chapter tap queues
  // that book's remaining chapters, never the rest of the Bible up front. Since w-audio-continue (2026-09-11) the queue EXTENDS into the next
  // book of the same edition as the last chapter ends (_extendQueue, _booksAfter)
  // — the horizon is a book at a time, the walk is the whole edition.
  const items = books.filter((b) => b[0] === o.bookId).map((b) => ({ id: b[0], title: b[1] }));
  if (!items.length) return false;
  // Two edition SHAPES, and the branch is on the shape, not on the edition id
  // — every shipped edition (BRM, WOP, WEB) is PER-CHAPTER, carrying one
  // manifest part per chapter, so "play chapter N" is a queue POSITION. The
  // retired whole-book shape carries one part per book, so there it is a SEEK
  // into the book track via BIBLE_AUDIO_CHAPTERS (loadedmetadata timing — the
  // restore contract). A fourth edition of either shape needs no change here.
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
  // A whole-book edition seeks INTO the book track. The chapter the reader
  // actually tapped outranks a remembered position: playCollection queued its
  // resume listener first, so this one — added second — wins the assignment.
  _seekOnMetadata(bibleChapterStart(o.volKey, o.bookId, o.chapterNum));
  return true;
}

/**
 * What a Listen tap on this letter or Bible chapter would pick up (ra4, Corbin 2026-10-14: the pill becomes
 * "Resume · N min left"): the place it resumes at and the seconds it takes from there at the reading speed (0 when
 * the recording's length was never learned), or null when Listen starts from the top. It reads the same first track
 * playLetter / playBibleBook queue (playbackTracks: the default reader's reading where it exists) and the
 * same _resumeAt they start with, so the pill can never promise a resume the tap does not make. A recording
 * already playing is no pick-up: null.
 *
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
 * Whether this letter, Bible chapter or Bible book is the recording in the player now (U04.5, UX sweep 2026-10-22:
 * the Bible hero said Listen while its own chapter played, and a tap started the chapter again). Any part of a
 * letter counts and any reader's voice of it, as the letter's own Listen has always counted (LetterListenRow); a
 * chapter counts in any edition, because the page is the chapter. A book page counts any of its chapters. The
 * pill then shows the player's own state (Pause, Loading…) and its tap toggles what is sounding.
 *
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
 * Play one letter (all of its parts, in order). `reader` picks a cross-reader
 * alternate rendition when the letter has one; with none named, the listener's
 * default voice (settings.letterReader) applies where this letter has a
 * reading by it. No-op when the letter has no audio; leaves state untouched
 * and toasts when offline. `noResume` starts it from the top (the desk's voice
 * switch), as in playCollection.
 *
 * @param {{ volKey: string, letter: { id?: string, title?: string }, collectionLabel?: string, reader?: string, noResume?: boolean }} opts
 * @returns {void}
 */
export function playLetter(opts) {
  const o = opts || /** @type {any} */ ({});
  let queue = _tracksFor(o.volKey, o.letter, o.collectionLabel);
  if (!queue.length) return;
  const reader = o.reader || _preferredReaderFor(o.volKey, o.letter, o.collectionLabel);
  // Album behavior (owner directive 2026-08-08): a hero Listen queues the
  // WHOLE collection positioned at this letter, so the bar's prev/next walk
  // neighboring letters and playback continues past the letter's end. The
  // registry globals live in index.html; when absent (tests, stripped
  // harnesses) the letter still plays alone.
  const items = o.letter && o.letter.id ? _collectionItems(o.volKey, o.letter.id) : null;
  if (items && items.some((item) => item && item.id === o.letter.id)) {
    playCollection({ volKey: o.volKey, items, collectionLabel: o.collectionLabel, startId: o.letter.id, startReader: reader, noResume: !!o.noResume });
    return;
  }
  const rendition = _renditionByReader(o.volKey, o.letter, o.collectionLabel, reader);
  if (rendition) queue = rendition.tracks;
  if (_offlineRefuses(queue)) { _toast(OFFLINE_MSG); return; }
  // R8b — a NEW queue replacing this one is a boundary like any other:
  // without this the outgoing recording loses up to five seconds (the
  // throttle window) every time the listener starts something else.
  _rememberOutgoingPosition();
  _setPendingRestore(null);
  _setSource({ mode: 'letter', volKey: o.volKey, label: o.collectionLabel || null });
  _state.queue = queue;
  _state.qi = 0;
  _countPlay();
  if (o.noResume) _start(); else _startAt(_resumeAt);
}

/**
 * Play a whole collection. `items` is caller-ordered (preface first where one
 * exists); items without a manifest entry are skipped, multi-part letters are
 * expanded in order. `startId` picks the starting track when present — and
 * (owner directive 2026-08-09) sets a FORWARD-ONLY horizon: the queue holds
 * the chosen letter and what follows it, never the letters behind it. A
 * reader stepping backward past where they began is disorienting; prev()
 * simply clamps at the chosen start. Every letter is queued in the listener's
 * Letter Voice where that reader recorded it, else its primary reading
 * (playbackTracks; ra5, Corbin 2026-10-14: the start letter alone used to get
 * it). `startReader` swaps the START letter (and only that letter) for another
 * reader's complete rendition of it.
 *
 * `startPartIndex` advances the horizon INTO the start item's parts (a
 * per-chapter Bible edition choosing chapter N) — same forward-only rule,
 * chapter-grained.
 *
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
    // Part/chapter-grained horizon, applied AFTER the voice swap (2026-08-10)
    // so a chosen READING and a chosen PART compose — a library row that names
    // "Part 2, read by Timothy" rebuilds to exactly that, where the older
    // order let the rendition swap re-grow the parts the index had trimmed.
    queue = _slicePartHorizon(queue, startKey, o.startPartIndex);
  }
  // A letter the listener CHOSE (startId) must itself be on the phone (or a reading of it): offline, it is never
  // silently swapped for a later downloaded one. Play all (no start) plays what is on the phone from the top.
  if (_offlineRefuses(startKey ? queue.filter((t) => t.key === startKey) : queue)) { _toast(OFFLINE_MSG); return false; }
  // R8b — a NEW queue replacing this one is a boundary like any other:
  // without this the outgoing recording loses up to five seconds (the
  // throttle window) every time the listener starts something else.
  _rememberOutgoingPosition();
  _setPendingRestore(null);
  _setSource({ mode: 'collection', volKey: o.volKey, label: o.collectionLabel || null, startKey, startReader,
    startPartIndex: startKey ? Math.floor(Number(o.startPartIndex) || 0) : 0 });
  _state.queue = queue;
  _state.qi = 0;
  _countPlay();
  // Durable resume consults the STARTING track only: everything queued behind
  // it is being reached in order, from its beginning. `noResume` exists for
  // the desk's voice switch — its promise is "starts this again", and a
  // remembered position in the OTHER voice would drop the listener
  // mid-sentence in a recording with different pacing.
  if (o.noResume) _start(); else _startAt(_resumeAt);
  return true;
}

/**
 * Play a range-compilation section. The chosen section and the ones that
 * FOLLOW it are queued (the same forward-only horizon as playCollection);
 * next()/prev() walk between the remaining parts.
 *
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
  // R8b — a NEW queue replacing this one is a boundary like any other:
  // without this the outgoing recording loses up to five seconds (the
  // throttle window) every time the listener starts something else.
  _rememberOutgoingPosition();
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
 * Where the listening goes on from a recording the Listening Library names: that recording while it was left part-way,
 * the one after it in its volume (the next part, chapter or letter) once it was heard to its end, null when nothing
 * comes after it there. playTrack plays what this returns.
 *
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
 * Play one previously-saved or recently-played recording. Only normalized VOT
 * release assets can become a queue, including after a backup import, so this
 * is not an arbitrary remote-audio loader.
 *
 * CONTINUATION (owner directive 2026-08-10). A library row is a PLACE in the
 * corpus, not an island: it rebuilds the queue AROUND the recording, so
 * listening carries on past its last second exactly as it would had the same
 * recording been started from its own screen —
 *   - a Bible chapter rebuilds its BOOK, positioned at that chapter;
 *   - a letter rebuilds its collection from that letter forward (the s4
 *     forward-only album queue), on the RENDITION the row actually names;
 *   - anything the manifests no longer carry — a legacy whole-book Bible
 *     asset, a range compilation, a letter whose registry has not landed —
 *     still plays alone, which is the only case where a queue of one is the
 *     truth rather than a dead end four minutes long.
 * Every branch consults the per-recording resume map (playBibleBook and
 * playCollection each do their own `_resumeAt`), so the position the row
 * promises is honored in all three. There is no explicit chapter TAP on this
 * path, so nothing outranks that resume.
 *
 * @param {unknown} track
 * @returns {void}
 */
export function playTrack(track) {
  // No blanket offline refusal (item 8): playBibleBook and playCollection check for themselves, and the lone
  // track below is checked before any state changes - "On this phone", the shelves and Resume last play through here.
  const normalized = normalizeAudioTrack(track);
  if (!normalized) return;
  if (_isSong(normalized)) {
    // A song row is a PLACE among its versions, those its page shows. A
    // taken-down song (hid) never plays; a hidden duplicate plays its kept
    // twin. Without a catalog the row still plays alone, below.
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
  // R8b — a NEW queue replacing this one is a boundary like any other:
  // without this the outgoing recording loses up to five seconds (the
  // throttle window) every time the listener starts something else.
  if (_offlineRefuses([normalized])) { _offlineNotice(normalized); return; }
  _rememberOutgoingPosition();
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

/* ── the site order (w-audio-continue, 2026-09-11) ──────────────────────────
   A reader who pressed Listen once never touches the phone again: a spent collection continues
   into the next one in reading order (COLLECTIONS lists them in it, so Next and Listen agree — only entries WITH a
   card), a spent Bible book into the next
   book of the same edition (BIBLE_AUDIO_BOOKS order); a carded collection with no recordings is
   passed over; the order ENDS at its last unit — no wrap. There is no switch on this: Pause is
   the off switch, and a setting nobody asked for is a setting to explain, test and maintain (the
   Orchestrator, 2026-09-11). Everything here is synchronous — the registries are in memory
   whenever anything from them is playing — so the seam stays inside the 'ended' task on the one
   element, which is what carries the Listen tap's activation across every boundary. Screen
   following is NOT this module's business: hooks/use-audio-follow.js watches the unit boundary.
   ─────────────────────────────────────────────────────────────────────────── */

/**
 * A track from another collection is starting: the descriptor follows it, with the horizon
 * cleared (the start key belonged to the collection being left). Bible books share one volKey
 * per edition, so a book boundary changes nothing here — the snapshot's `key` names the book.
 * A range-compilation run crosses the same way: its own tracks carry key null (no volKey, so no
 * crossing), and the first keyed track of the next collection turns it into that collection's
 * run. Without that, _extendQueue kept reading the section's static volKey and appended the
 * same next collection again at each of its last tracks, for ever (sweep v7).
 * The collection run keeps the section descriptor it came from (`fromSection`), and a compilation
 * part starting again (Prev or a queue tap back over the seam) hands the run back to it. Without
 * that the snapshot named Volume Two with Part 2's url, a restart rebuilt Volume Two, found no
 * match, and Play started Volume Two's first letter at 0 under a bar showing Part 2 (sweep v7).
 *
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
  // A song lined up among letters is no collection to go into: the run stays the reader's own list, its versions can be
  // changed, and a restart brings back what comes after it.
  if (volKey === _source.volKey || _isSong(track)) return;
  _setSource({ mode: 'collection', volKey, label: track.sub || null, startKey: null, startReader: null, startPartIndex: 0,
    fromSection: _source.mode === 'section' ? _source : back || null });
}

/**
 * The carded collections after `volKey` in site order, each with its items — the same items a
 * hero Listen would queue (_collectionItems: preface first, then the letters).
 *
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
 * The studies after the one owning `chapterId`, in the order every page lists them (Corbin 12-22, reading-order.js), each a
 * unit of its own chapters (Purity 6 -> Lamb of God, the way a book runs into the next book; ra1, 2026-09-21).
 * A study with no recording is passed over by _unitAfter's empty-tracks rule.
 *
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
 * The books after `bookId` that this edition recorded, in canonical order, as one-item units.
 *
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
 * The tracks a plan's portion plays (playPortion's queue), also what the plan saves to the phone (mw18 S6).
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
 * Play a reading plan's portion for today (mw18 C5): the recordings of the
 * listed chapters and letters, in order, as ONE queue that ends with the
 * portion - never on into the rest of the book or collection. A custom queue
 * with no volKey (_continues refuses it), so it is persisted whole and stops.
 * A Bible chapter is its edition's chapter part; a letter is all its parts in
 * the listener's Letter Voice. Items with no recording are passed over.
 * Returns false (nothing changed) when none of them has one, or offline when
 * none is on the phone (with the offline toast).
 *
 * @param {{ items: Array<{ volKey: string, item: { id?: string, title?: string }, collectionLabel?: string | null, chapterNum?: number | null }>, label?: string | null, run?: string }} opts  run: the plan it is, so its listens count there
 * @returns {boolean}
 */
export function playPortion(opts) {
  const o = opts || /** @type {any} */ ({});
  const queue = portionTracks(o.items);
  if (!queue.length) return false;
  if (_offlineRefuses(queue)) { _toast(OFFLINE_MSG); return false; }
  _rememberOutgoingPosition();
  _setPendingRestore(null);
  _setSource({ mode: 'custom', volKey: '', label: o.label || null, portion: o.run || true });
  _state.queue = queue;
  _state.qi = 0;
  _countPlay();
  _startAt(_resumeAt);
  return true;
}

/**
 * What a run that ends in `last` goes on into: the tracks of the next unit of the site order. [] when there is none — a
 * source that is neither a collection nor a section run (a saved track, a lone letter with no registry), a key-less last
 * track outside a section run, or the end of the order. Reads only: a start queues them (_extendQueue), and Up next
 * shows them on a bar that is only restored yet (restore.js peekRestored).
 * @param {any} source  what the queue was made from (_source, or a restored bar's descriptor) @param {Track | undefined} last
 * @returns {Track[]}
 */
function _unitAfter(source, last) {
  // A songs queue is refused here like a custom one: songs never continue into
  // letters (README §1.1) — a songs queue ends, or wraps under repeat 'all'.
  if (!_continues(source)) return [];
  // Sleep at the end of the queue: the run ends where Up next ends (sleep.js clearSleepTimer joins it up again).
  if (_state.sleepAtQueueEnd) return [];
  // A section run's tracks carry key null (one file, many letters); the run
  // belongs to its collection, so the site order continues from THAT (2026-09-20).
  // An edited run's tracks may carry null keys the same way: its descriptor names the collection (s31.1).
  const volKey = source.mode === 'section' ? (source.volKey || '') : ((last ? _volKeyOf(last.key) : '') || source.volKey || '');
  if (!volKey) return [];
  const units = _isBibleVol(volKey)
    ? _booksAfter(volKey, /** @type {string} */ (last.key).slice(volKey.length + 1), source.label || null)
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
  const more = _unitAfter(_source, _state.queue[_state.queue.length - 1]);
  if (more.length) _state.queue = _state.queue.concat(more);
  return more.length > 0;
}

/** Does this run go on into the next unit of the site order when it is spent? A collection or section run does,
 *  and so does a run the listener edited out of one (s31.1): a custom source that still names its collection.
 *  @param {any} [source] @returns {boolean} */
function _continues(source = _source) {
  return !!source && (source.mode === 'collection' || source.mode === 'section' || (source.mode === 'custom' && !!source.volKey));
}

/* A compilation track (no key) can reach the queue by playTrack (Downloads, the shelves) or a queue edit as well as
   by playSection; each one follows the timings for its title, or the name it was queued with stays all session. */
/** @param {readonly any[]} queue @returns {void} */
function _watchTitlesFor(queue) {
  if (queue.some((t) => t && t.key == null)) _watchSectionTitles();
}

/** @param {Track[]} queue @param {boolean} [ends] the listener cleared what was next: the run ends after this track */
function _commitQueueEdit(queue, ends = false) {
  _state.queue = queue;
  const current = queue[_state.qi];
  // An edited SONGS queue stays a songs descriptor — its explicit ids, in the
  // edited order — never a `custom` queue: a custom queue persists every track
  // on every tick, which is the hazard a 900-song shuffle cannot afford.
  if (_source && _source.mode === 'songs' && queue.every(_isSong)) {
    _setSource({ ..._source, ids: queue.map((t) => songIdOfKey(t.key)), filter: null, startKey: null });
  } else {
    // The edited queue persists as it is (custom), and still names the collection it came out of, so the site order
    // goes on after it (s31.1): taking one letter out of the run is not asking for the run to end. Clear upcoming is.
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
 * Remove one future item. The playing item is intentionally protected so a
 * mistaken tap cannot tear down an active stream.
 *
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
 * Put a removed future item back at `index` (Up next's swipe-remove Undo, brief 3c; ported from v2's rv5): the track
 * as removeUpcoming took it out. Like removal it never touches the playing item's place or anything before it; the
 * end of the queue is a place.
 *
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
 * Reorder only future items. Keeping the current track fixed makes the
 * operation stable while a recording is streaming.
 *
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
 * Clear upcoming with a way back (brief 3c, s13.2): what Clear took, and the run's source, which Clear ends (the
 * queue stops going on into the site order). Null when there was nothing to clear.
 * @returns {{ url: string, qi: number, after: Track[], source: any } | null}
 */
export function clearUpcomingWithUndo() {
  if (_pendingRestore || _state.qi + 1 >= _state.queue.length) return null;
  const token = { url: _state.queue[_state.qi].url, qi: _state.qi, after: _state.queue.slice(_state.qi + 1), source: _source };
  return clearUpcoming() ? token : null;
}

/**
 * Undo a Clear upcoming: the rows come back after the playing one, and the run goes on into the site order again as
 * it did. Spent once anything moved: another recording playing, or something added since.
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

/**
 * Play next / Add to queue (brief 3c): `tracks` go right after the playing recording (after all of its parts), or at
 * the end of the queue. With nothing playing they become the queue and start, like a lone row's tap. Refused over a
 * restored bar whose queue is not rebuilt yet (its shape is unknown).
 * @param {unknown} tracks a track or tracks (a letter's parts, a chapter, a song)
 * @param {'next'|'end'} where
 * @returns {boolean}
 */
function _enqueue(tracks, where) {
  const list = /** @type {Track[]} */ ((Array.isArray(tracks) ? tracks : [tracks]).map(normalizeAudioTrack).filter(Boolean));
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
  let at = q.length;
  if (where === 'next') {
    at = _state.qi + 1;
    // A letter's parts share its key; so do a book's chapters, which are recordings of their own.
    while (at < q.length && cur.key && !_isBibleVol(_volKeyOf(cur.key)) && q[at].key === cur.key) at++;
  }
  const queue = q.slice();
  queue.splice(at, 0, ...list);
  _commitQueueEdit(queue);
  return true;
}

/** @param {unknown} tracks @returns {boolean} */
export function playNext(tracks) { return _enqueue(tracks, 'next'); }

/** @param {unknown} tracks @returns {boolean} */
export function addToQueue(tracks) { return _enqueue(tracks, 'end'); }

/**
 * The letters after the playing one, in the voice just picked, where that reader recorded them: a voice changed in the
 * middle of a volume is the voice for the rest of it. A letter the listener took a part out of stays as it is.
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
    out.push(...(theirs && whole ? theirs.tracks : run));
    i = j;
  }
  return out;
}

/**
 * The player's voice or edition switch. The playing item goes on in the chosen voice from the same words (a letter's
 * clause, a chapter's verse: voice-place.js), what was heard stays in the list, and what comes next takes the voice too:
 * a letter's parts and the letters after it the chosen reader's, where there are any; a chapter and every chapter of
 * the old edition after it the same chapters of the new one. A plain run stays one, and rebuilds in that voice at the
 * next boot; a queue the listener made keeps its shape (player brief 2026-10-22, section 7). On a bar the boot restored,
 * the run is rebuilt first.
 *
 * @param {{ volKey: string, reader?: string | null, label?: string | null, settled?: boolean }} opts a Bible switch
 *   names the edition's volKey and label; a letter switch names its own volKey and the reader
 * @returns {boolean | 'refused'} false when nothing could be switched in place (the caller rebuilds instead); 'refused'
 *   when the phone cannot play the new voice offline: the notice has shown, nothing changed, and the caller must not
 *   save the choice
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
    run = [first];
    queue = q.map((t, i) => (i > _state.qi && _volKeyOf(t.key) === oldVol && _chapterOfTrack(t) > 0 ? chapterIn(t) || t : t));
    queue[_state.qi] = first;
  } else {
    const item = { id: itemId, title: cur.title };
    const chosen = o.reader ? _renditionByReader(o.volKey, item, cur.sub, o.reader) : null;
    run = chosen ? chosen.tracks : _tracksFor(o.volKey, item, cur.sub);
    if (!run.length) return false;
    while (a > 0 && q[a - 1].key === cur.key) a--;
    while (b + 1 < q.length && q[b + 1].key === cur.key) b++;
    const after = q.slice(b + 1);
    queue = q.slice(0, a).concat(run, o.reader ? _inVoice(after, o.reader) : after);
  }
  if (run.every((t) => _unreachable(t))) { _offlineNotice(run[0]); return 'refused'; }
  // The timings say where to go on. While they load the old voice reads on, and the switch is made from where it is by
  // then; a page that cannot get them within a few seconds goes by the share heard.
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
