// @ts-check
/* audio-player/songs — Songs of the Letters queues: playSongs, shuffle, repeat, a version switch. */

import { isSongId, songIdOfKey } from '../audio-track.js';
import {
  areTakes,
  cleanSongSwaps,
  normalizeSongFilter,
  placeIn,
  seededShuffle,
  songById,
  songQueue,
  weightedShuffle,
} from '../song-catalog.js';
import { downVotedIds } from '../song-votes.js';
import { _songTracks } from './catalog.js';
import {
  _el,
  _isSong,
  late,
  _notify,
  _pendingRestore,
  _setPendingRestore,
  _setSource,
  _source,
  _state,
} from './core.js';
import { _countPlay } from './credit.js';
import { _releaseEl, _setSongSkips, _start, _startAt } from './engine.js';
import { _syncMediaSessionActions } from './media-session.js';
import { _offlineNotice, _offlineRefuses } from './offline.js';
import { _applyUndoSnapshot, _forgetPosition, _persist, _setLastPersistSec } from './persist.js';
import { _leaveQueue } from './up-next-undo.js';

/** @typedef {import('../audio-player.js').Track} Track */

/* ── Songs of the Letters (2026-09-24) ──────────────────────────────────────
   The flock's songs ride this one player (README §1.2) under `song:<id>` keys.
   A songs queue is DESCRIBED by `_source` (filter + seed, or explicit ids, and
   a start), so the boot snapshot of a 900-song shuffle stays tiny, and
   song-catalog.js's songQueue() is the one order both a fresh start and the
   boot rebuild use. What songs are kept OUT of lives beside each gate:
   _notifyListened (read credit, streaks, completions), _countPlay (recent
   shelf, lifetime plays), _rememberPosition/_resumeAt (the resume map), _start
   (the reading speed) and _extendQueue (no auto-continue into letters). */

/** Most ids a caller may hand playSongs — "every saved song" is the longest (500). */
const SONG_IDS_MAX = 1000;


/** sy4-3: this device's thumbs-down songs when a shuffle is made (they play less), or null. @returns {string[] | null} */
function _downNow() {
  const ids = downVotedIds();
  return ids.length ? ids.slice(0, 500) : null;
}

/** A shuffle of song ids that plays this device's thumbs-down songs less. @param {string[]} ids @param {number} seed */
function _shuffleIds(ids, seed) {
  const down = new Set(_downNow() || []);
  return down.size ? weightedShuffle(ids, seed, (id) => down.has(id)) : seededShuffle(ids, seed);
}

/** A fresh shuffle seed (uint32, never 0 so a seeded source reads as one). @returns {number} */
function _newSeed() {
  return ((Math.floor(Math.random() * 0xffffffff) ^ Date.now()) >>> 0) || 1;
}

/** @param {unknown} label @returns {string} */
function _listLabel(label) { return (typeof label === 'string' && label.trim().slice(0, 120)) || 'Songs of The Volumes of Truth'; }

/**
 * What describes a plain list that keeps the song asked for in its own place, so Previous has the songs before it
 * (12-24: Next and Previous are always another song of the list). In a one-version-per-song list the version asked for
 * stands where the catalog's was, as a switch does. A song the list does not hold comes before it, as ever.
 * @param {any} desc @param {string} id
 */
function _placed(desc, id) {
  const songs = songQueue(desc), song = songById(id);
  if (!song || songs.some((s) => s.id === id)) return desc;
  const own = desc.one && songs[placeIn(songs, song)];
  return own ? { ...desc, swaps: { [own.id]: id } } : { ...desc, startKey: 'song:' + id };
}

/**
 * Play songs from the catalog. Either `ids` (an explicit list: a family's
 * versions, the saved songs) or a `filter` ({ col, style, letter, family, q,
 * lang, dl }; `{}` is every song). `shuffle` plays them in a seeded order
 * (`seed` makes it reproducible; one is drawn when absent). `onePerFamily`
 * queues ONE version of each song — the "Shuffle all songs" rule, so 912
 * different songs play before any repeats — and defaults to `shuffle`: a
 * shuffle started from a filter is one version per family unless the caller
 * says otherwise. `startId` is the song to begin with; the songs before it in a
 * plain list are one Previous away. False when nothing started (no catalog,
 * nothing matched, or offline).
 *
 * @param {{ ids?: string[], filter?: any, startId?: string, shuffle?: boolean, onePerFamily?: boolean, seed?: number, label?: string }} opts
 * @returns {boolean}
 */
export function playSongs(opts) {
  const o = opts || /** @type {any} */ ({});
  _setSongSkips(0);
  const shuffle = !!o.shuffle;
  const seed = shuffle ? ((Number.isInteger(o.seed) ? /** @type {number} */ (o.seed) >>> 0 : 0) || _newSeed()) : 0;
  const startKey = isSongId(o.startId) ? 'song:' + o.startId : null;
  const label = _listLabel(o.label);
  /** @type {any} */
  let desc;
  if (Array.isArray(o.ids)) {
    // An explicit list is ordered ONCE, here, and stored as played: shuffling
    // ids at every rebuild would reorder a queue the listener already hears.
    // A shuffled list opens on the chosen song, the rest in the seeded order.
    const ids = o.ids.filter(isSongId).slice(0, SONG_IDS_MAX);
    const startId = startKey ? /** @type {string} */ (o.startId) : '';
    const order = shuffle ? (startId ? [startId] : []).concat(_shuffleIds(ids.filter((id) => id !== startId), seed)) : ids;
    const list = songQueue(_placed({ ids: order }, startId));
    desc = { mode: 'songs', volKey: 'song', label, ids: list.map((s) => s.id), filter: null, one: false, seed, shuffle, startKey: null };
  } else {
    const one = typeof o.onePerFamily === 'boolean' ? o.onePerFamily : shuffle;
    desc = { mode: 'songs', volKey: 'song', label, ids: null, filter: normalizeSongFilter(o.filter), one, seed, shuffle, startKey: shuffle ? startKey : null, down: shuffle ? _downNow() : null };
    if (startKey && !shuffle) desc = _placed(desc, /** @type {string} */ (o.startId));
  }
  const queue = _songTracks(songQueue(desc));
  if (!queue.length) return false;
  const qi = Math.max(0, queue.findIndex((t) => t.key === startKey));
  if (_offlineRefuses(queue.slice(qi))) { _offlineNotice(queue[qi]); return false; }
  _leaveQueue();   // R8b — the reading being left keeps its place
  _setPendingRestore(null);
  _setSource(desc);
  _state.queue = queue;
  _state.qi = qi;
  _countPlay();
  _start();
  return true;
}

/**
 * A song somebody sent, ready on the bar and silent: that very version at its beginning, with the list it belongs to
 * (`ids` or `filter`, as playSongs takes them, one version of each song) behind it. Play is the first sound and the
 * first request. It is a restored bar (persist.js), so Play builds the queue; what the last session left is not
 * overwritten until then. The song on the bar already stays as it is. False with no catalog, or no such song.
 * @param {unknown} id
 * @param {{ ids?: string[], filter?: any, label?: string }} [opts]
 * @returns {boolean}
 */
export function holdSong(id, opts) {
  const song = isSongId(id) ? songById(id) : null;
  const track = song ? _songTracks([song])[0] : null;
  if (!track) return false;
  const cur = _state.queue[_state.qi];
  if (_state.status !== 'idle' && cur && cur.key === track.key) return true;
  const o = opts || {};
  const live = _state.status !== 'idle' && !_pendingRestore;
  // What was playing keeps its place. Its element says 'error' once it is emptied (src=''), later than the song is held:
  // let go of that too, or the held song would say there is no signal.
  if (live) { late.stop(); _releaseEl(); }
  const list = _placed({ ids: Array.isArray(o.ids) ? o.ids : undefined, filter: o.filter, one: true, startKey: null }, song?.id || '');
  const held = _applyUndoSnapshot({
    v: 2, mode: 'songs', volKey: 'song', label: _listLabel(o.label), qi: 0, key: track.key, time: 0, track, ...list,
    d: song?.d || undefined, at: Date.now(),
  });
  if (held && live) _persist();
  return held;
}

/** The repeat mode in force — songs queues only; every other queue plays through. @returns {'off'|'one'|'all'} */
export function _repeatMode() {
  const of = _pendingRestore || _source;
  return of && of.mode === 'songs' ? _state.repeat : 'off';
}

/** Repeat 'one': the song that just ended starts again from its top. @returns {void} */
function _replayCurrent() {
  if (_el) { try { _el.currentTime = 0; } catch (_e) { /* the load below restarts it anyway */ } }
  _start();
}

/**
 * Set the repeat mode: 'off', 'one' (replay the song at its end) or 'all'
 * (wrap to the top of the queue at its end). It governs songs queues only, and
 * any queue that is not songs resets it, so a letter never loops.
 * @param {unknown} mode
 * @returns {'off'|'one'|'all'}
 */
export function setRepeat(mode) {
  const next = mode === 'one' || mode === 'all' ? mode : 'off';
  if (_state.repeat !== next) {
    _state.repeat = next;
    _persist();
    _notify();
  }
  return next;
}

/**
 * Play another version of the song playing, from its start or from second `at` (the line being sung), IN ITS PLACE: the queue, its place in it (and so the
 * songs already heard), its label, shuffle and repeat all stay (README 3.6; sweep n3-02 - the desk rebuilt the queue
 * as a fresh list, which dropped shuffle, label and history and cut a restored queue to 50). A described queue keeps
 * the choice as a swap its rebuild replays; an explicit list swaps the id. In a queue that holds the version already it
 * moves to its place while only versions of this song lie between (a letter's songs, "Play all"); farther off the two
 * change places, so nothing is passed over or heard twice. False when nothing songs is playing, `id` is not another
 * version of the same song (takesOf), or it is not on the phone and there is no signal (said, and what plays goes on).
 * @param {unknown} id
 * @param {{ at?: number }} [opts]
 * @returns {boolean}
 */
export function switchSongVersion(id, opts) {
  if (!isSongId(id)) return false;
  if (_pendingRestore) {
    // The restored bar stands in for a queue not built yet: build it, then switch in it. Only once it is built: a
    // rebuild refused offline leaves the bar restored, and asking again looped forever (W5).
    void late._rebuildRestoredQueue().then((built) => { if (built) switchSongVersion(id, opts); });
    return true;
  }
  const src = _source;
  const cur = _state.queue[_state.qi];
  // Fix list 29: a queue the listener made (custom) persists as it stands, so the take swaps in its place there too.
  const custom = !!src && src.mode === 'custom';
  if (!src || (src.mode !== 'songs' && !custom) || !_isSong(cur)) return false;
  const curId = songIdOfKey(cur.key);
  const from = songById(curId);
  const to = songById(id);
  if (!from || !to || curId === id || !areTakes(from, to)) return false;
  const track = _songTracks([to])[0];
  if (!track) return false;
  if (_offlineRefuses([track])) { _offlineNotice(track); return false; }
  const queue = _state.queue.slice(), qi = _state.qi, held = queue.findIndex((t) => t.key === track.key);
  if (held >= 0 && queue.slice(Math.min(qi, held), Math.max(qi, held)).every((t) => areTakes(from, songById(songIdOfKey(t.key))))) {
    _state.qi = held;
  } else {
    /** @type {any} */
    let desc = src;
    queue[qi] = track;
    if (held >= 0) queue[held] = cur;
    if (!custom && src.one && !Array.isArray(src.ids)) {
      // One take per song ("Shuffle all songs", 900 of them): the descriptor stays small and keeps the choice as a
      // swap, keyed by the catalog's take at this place, which its rebuild replays over the same order.
      /** @type {Record<string, string>} */
      const swaps = { ...cleanSongSwaps(src.swaps) };
      const place = (/** @type {string} */ x) => Object.keys(swaps).find((k) => swaps[k] === x) || x;
      const here = place(curId), there = place(/** @type {string} */ (id));
      swaps[here] = /** @type {string} */ (id);
      if (held >= 0) swaps[there] = curId;
      for (const k of [here, there]) if (swaps[k] === k) delete swaps[k];
      desc = { ...src, swaps: Object.keys(swaps).length ? swaps : null };
    } else if (!custom) {
      // Otherwise the queue as it now stands becomes the explicit list, so a restart rebuilds exactly it (M2).
      desc = { ...src, ids: queue.map((t) => songIdOfKey(t.key)).filter(isSongId), filter: null, one: false, swaps: null, wrap: false, startKey: null };
    }
    _setSource(desc);
    _state.queue = queue;
  }
  _forgetPosition(track.url);
  const at = Math.max(0, Number(opts && opts.at) || 0);
  _startAt((t) => (t.key === track.key ? at : 0));
  _countPlay();
  _setLastPersistSec(-1);
  _persist();
  return true;
}

/**
 * Turn shuffle on or off for the songs queue that is playing. It REORDERS; it
 * never changes which songs are in the queue (one version per family stays
 * exactly as it was). The song playing keeps playing and becomes the head of a
 * queue rebuilt from the descriptor: on, the rest in a fresh seeded order; off,
 * the catalog order onward from it. An explicit list reshuffles its rest on,
 * and keeps its order off (the order before the shuffle is not kept). False
 * when the queue is not songs.
 * @param {unknown} on
 * @returns {boolean}
 */
export function setShuffle(on) {
  const bar = _pendingRestore, src = bar || _source;
  const cur = _state.queue[_state.qi];
  if (!src || src.mode !== 'songs' || !_isSong(cur)) return false;
  const want = !!on;
  const seed = want ? _newSeed() : 0;
  /** @type {any} */
  let desc;
  if (Array.isArray(src.ids)) {
    const curId = songIdOfKey(cur.key);
    const rest = src.ids.filter((id) => id !== curId);
    desc = { ...src, ids: [curId].concat(want ? _shuffleIds(rest, seed) : rest), seed, shuffle: want, startKey: null };
  } else {
    // Off, the whole list turns to begin at the song playing: nothing is dropped (sweep n3-01). Two songs that had
    // changed places stand in their own again; a version chosen from outside the list stays chosen.
    const own = new Set(songQueue({ ...src, swaps: null }).map((s) => s.id).concat(songIdOfKey(cur.key)));
    const swaps = Object.fromEntries(Object.entries(cleanSongSwaps(src.swaps) || {}).filter((x) => !own.has(x[1])));
    desc = { ...src, seed, shuffle: want, startKey: cur.key, wrap: true, down: want ? _downNow() : null, swaps };
  }
  const queue = _songTracks(songQueue(desc));
  if (!queue.length || queue[0].url !== cur.url) return false;
  if (bar) {   // a restored bar: Play builds the queue from this
    _setPendingRestore({ ...desc, qi: 0 });
    _state.shuffle = want;
  } else {
    _setSource(desc);
    _state.queue = queue;
    _state.qi = 0;
    _syncMediaSessionActions();
  }
  _persist();
  _notify();
  return true;
}


// This module's verbs that the modules below it call (core.js `late`).
Object.assign(late, { _repeatMode, _replayCurrent });
