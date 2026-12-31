// @ts-check
/*
   AudioLibraryStore — durable Listening Library metadata

   This store owns only small metadata: saved recordings, a bounded recent
   list, the user's playback-rate preference, two monotonic lifetime
   counters (recordings started / recordings finished), and the Songs of the
   Letters shelves (saved and recent song IDS — songs count in neither
   counter). Audio bytes remain
   streamed from the app's immutable GitHub release assets; there is
   deliberately no local-media cache or arbitrary URL field here.
*/

import { CachedStore, extendStore } from './cached-store.js';
import { mergeAudioLibraryStore } from './store-merge.js';
import { isSongId, normalizeAudioRate, normalizeAudioTrack, songIdOfKey } from '../utils/audio-track.js';

export const MAX_SAVED_AUDIO_TRACKS = 100;
export const MAX_RECENT_AUDIO_TRACKS = 30;
/** Songs of the Letters keep their OWN two shelves, by song id (never URL: a
 *  song's shard can be re-hosted, its id cannot change). Separate from the
 *  recordings' shelves on purpose: one evening of shuffle must not flush the
 *  letters a reader was hearing off the 30-row recent shelf. */
export const MAX_RECENT_SONGS = 30;
/** Songs kept on this phone (K1): every song the catalog holds, with room to grow. */
export const MAX_KEPT_SONGS = 5000;
/** Saved songs: the same bound as kept (lw-data-19). It was 500 against a catalog of ~1,082, and the 501st save
 *  dropped the oldest without a word. Ids are short strings, so 5000 is ~80 KB at most. store-merge.js and
 *  backup-merge.js SONG_SAVED_CAP agree. */
export const MAX_SAVED_SONGS = MAX_KEPT_SONGS;
/** Kept playlists (songs-sort slice 2): more than anyone keeps; the bound is for a hostile import. */
export const MAX_SONG_SETS = 200;
/** Places kept, one for each volume, Bible edition and study kind: more than there are; the bound is for a hostile import. */
export const MAX_LISTENING_PLACES = 100;

/**
 * @typedef {{
 *   key: string | null,
 *   title: string,
 *   sub: string | null,
 *   url: string,
 *   readerCode: string,
 *   partLabel: string | null,
 *   savedAt: number
 * }} SavedAudioTrack
 */

/** @typedef {SavedAudioTrack & { playedAt: number }} RecentAudioTrack */

/**
 * @typedef {{ v: 1, saved: SavedAudioTrack[], recent: RecentAudioTrack[], rate: number, plays: number, completions: number, songSaved: string[], songRecent: string[], songKept: string[], songSets: SongSetKept[], places: Record<string, ListeningPlace> }} AudioLibraryData
 * @typedef {{ k: string, all: boolean, grow: boolean, at: number }} SongSetKept
 * @typedef {{ key: string | null, title: string, sub: string | null, url: string, readerCode: string, partLabel: string | null, at: number, heard: boolean }} ListeningPlace
 */

/** Lifetime counters are monotonic and bounded — one ceiling for both. */
const MAX_LIFETIME_COUNT = 10000000;

/** @returns {AudioLibraryData} */
function _empty() {
  // `plays` (2026-08-09): lifetime recordings-started counter (My
  // Progress's "Recordings played"). Additive to v1 — older records retain the conservative
  // lower bound already present in their recent-history shelf.
  // `completions` (2026-08-09): recordings heard all the way to their END,
  // which `plays` cannot express — starting a recording and finishing one are
  // different acts, and My Progress shows both. Additive to v1 as well, but
  // with NO lower-bound inference: a pre-counter library holds no evidence
  // about which of its recordings ever reached their last second, and an
  // invented number would be a lie about the reader's own listening.
  // `songSaved` / `songRecent` (2026-09-24): song ids, newest first. Additive
  // to v1 like the counters: an older record simply has none.
  // `songKept` (2026-09-25, K1): the ids of the songs kept on this phone, newest
  // first. Only the LIST travels in the backup; the bytes live in the
  // offline-songs store, which no backup carries, so a restore offers them again.
  // `songSets` (2026-11-27, songs-sort slice 2): the sorted sets kept as playlists, newest first, each by its key
  // ('words', 'maker:<name>', 'col:<vol>:words' ...) with the keeper's two choices: every version or one of each
  // (`all`), and keep its new songs as they join (`grow`). Additive to v1: an older record has none.
  // `places` (2026-12-22): the recording the listening has come to in each volume, Bible edition or study, by volKey,
  // and whether it was heard to its end. The 30-row shelf cannot say it: a week of Genesis pushes Volume Three off.
  // Additive to v1: an older record has none, and place() reads its shelf instead.
  return { v: 1, saved: [], recent: [], rate: 1, plays: 0, completions: 0, songSaved: [], songRecent: [], songKept: [], songSets: [], places: {} };
}

/** A kept playlist's key: 1-120 characters, no control characters. @param {unknown} k @returns {k is string} */
function _setKey(k) {
  // eslint-disable-next-line no-control-regex
  return typeof k === 'string' && k.length > 0 && k.length <= 120 && !/[\u0000-\u001f\u007f]/.test(k);
}

/**
 * Stored or imported kept playlists: valid rows only, the first of a key wins, flags only when literally true.
 * @param {unknown} value @returns {SongSetKept[]}
 */
function _songSets(value) {
  /** @type {SongSetKept[]} */
  const out = [];
  const seen = new Set();
  for (const row of Array.isArray(value) ? value : []) {
    if (!row || typeof row !== 'object' || !_setKey(row.k) || seen.has(row.k)) continue;
    seen.add(row.k);
    const at = Number(row.at);
    out.push({ k: row.k, all: row.all === true, grow: row.grow === true, at: Number.isFinite(at) && at > 0 ? at : 0 });
    if (out.length >= MAX_SONG_SETS) break;
  }
  return out;
}

/** The volKey of a recording's key ("one:letter-a" → "one"), or ''. @param {string | null} key @returns {string} */
function _volKeyOf(key) { return key ? key.slice(0, Math.max(0, key.indexOf(':'))) : ''; }

/**
 * Stored or imported places: a real recording of the volume it is filed under, never a song, the newest first kept.
 * @param {unknown} value @returns {Record<string, ListeningPlace>}
 */
function _places(value) {
  /** @type {Record<string, ListeningPlace>} */
  const out = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
  const raw = /** @type {Record<string, any>} */ (value);
  const rows = Object.keys(raw)
    .map((volKey) => ({ volKey, track: normalizeAudioTrack(raw[volKey]), at: timestamp(raw[volKey] && raw[volKey].at), heard: !!raw[volKey] && raw[volKey].heard === true }))
    .sort((a, b) => b.at - a.at);
  for (const { volKey, track, at, heard } of rows) {
    if (!track || !volKey || _volKeyOf(track.key) !== volKey || songIdOfKey(track.key)) continue;
    out[volKey] = { ...track, at, heard };
    if (Object.keys(out).length >= MAX_LISTENING_PLACES) break;
  }
  return out;
}

/** The listening in a recording's volume has come to it. @param {AudioLibraryData} data @param {any} track normalized */
function _setPlace(data, track) {
  const volKey = _volKeyOf(track.key);
  if (volKey) data.places[volKey] = { ...track, at: Date.now(), heard: false };
}

/**
 * An imported or stored id list, reduced to valid song ids, deduplicated
 * (first — newest — occurrence wins) and bounded.
 * @param {unknown} value @param {number} maximum @returns {string[]}
 */
function _songIds(value, maximum) {
  if (!Array.isArray(value)) return [];
  // A Set, not out.indexOf: the kept list runs to thousands of ids, and a
  // linear search per id made this dedupe quadratic (sweep v019).
  /** @type {Set<string>} */
  const seen = new Set();
  for (const id of value) {
    if (isSongId(id)) seen.add(id);
    if (seen.size >= maximum) break;
  }
  return Array.from(seen);
}

/** @param {unknown} value @returns {number} */
function _lifetimeCount(value) {
  return Math.max(0, Math.min(MAX_LIFETIME_COUNT, Math.floor(Number(value) || 0)));
}

/** @param {unknown} value @returns {number} */
export function timestamp(value) {
  const stamp = Math.floor(Number(value) || 0);
  // Keep malformed imported dates from sorting above a real present-day entry.
  return stamp > 0 && stamp < 8640000000000000 ? stamp : 0;
}

/** @param {unknown} value @param {'savedAt'|'playedAt'} stampKey @returns {SavedAudioTrack | RecentAudioTrack | null} */
function _libraryTrack(value, stampKey) {
  const track = normalizeAudioTrack(value);
  if (!track) return null;
  const raw = /** @type {Record<string, unknown>} */ (value);
  const stamp = timestamp(raw[stampKey]);
  return stampKey === 'playedAt'
    ? { ...track, savedAt: timestamp(raw.savedAt), playedAt: stamp }
    : { ...track, savedAt: stamp };
}

/**
 * One recording can have multiple corpus keys across old manifests, but its
 * immutable release URL remains stable. URL identity makes dedupe resistant to
 * future title or reader-credit corrections.
 *
 * @param {{ url?: string } | null | undefined} track
 * @returns {string}
 */
function _identity(track) { return (track && track.url) || ''; }

/**
 * Normalize an imported list, then sort before deduping so an import carrying
 * two copies of the same recording keeps its newest saved/played event rather
 * than whichever malformed ordering happened to arrive first.
 *
 * @param {unknown} value
 * @param {'savedAt'|'playedAt'} stampKey
 * @param {number} maximum
 * @returns {Array<SavedAudioTrack | RecentAudioTrack>}
 */
function _sortedUniqueTracks(value, stampKey, maximum) {
  /** @type {Array<SavedAudioTrack | RecentAudioTrack>} */
  const candidates = [];
  if (Array.isArray(value)) {
    for (const item of value) {
      const track = _libraryTrack(item, stampKey);
      if (track && _identity(track)) candidates.push(track);
    }
  }
  candidates.sort((a, b) => (Number(b[stampKey]) || 0) - (Number(a[stampKey]) || 0));
  const seen = new Set();
  /** @type {Array<SavedAudioTrack | RecentAudioTrack>} */
  const result = [];
  for (const track of candidates) {
    const key = _identity(track);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(track);
    if (result.length >= maximum) break;
  }
  return result;
}

/** @param {unknown} value @returns {AudioLibraryData} */
export function normalizeAudioLibrary(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return _empty();
  const raw = /** @type {Record<string, unknown>} */ (value);
  const saved = /** @type {SavedAudioTrack[]} */ (_sortedUniqueTracks(raw.saved, 'savedAt', MAX_SAVED_AUDIO_TRACKS));
  const recent = /** @type {RecentAudioTrack[]} */ (_sortedUniqueTracks(raw.recent, 'playedAt', MAX_RECENT_AUDIO_TRACKS));

  const hasLifetimePlayCount = Object.hasOwn(raw, 'plays');
  const normalizedPlays = _lifetimeCount(raw.plays);
  return {
    v: 1,
    saved,
    recent,
    rate: normalizeAudioRate(raw.rate),
    // Pre-counter libraries still prove one prior start for each distinct
    // recent release. It is a conservative lower bound, never a guess at
    // playback events that were not retained.
    plays: hasLifetimePlayCount ? normalizedPlays : Math.max(normalizedPlays, recent.length),
    // No lower-bound sibling: the recent shelf records that a recording was
    // STARTED, which says nothing about whether it was finished.
    completions: _lifetimeCount(raw.completions),
    songSaved: _songIds(raw.songSaved, MAX_SAVED_SONGS),
    songRecent: _songIds(raw.songRecent, MAX_RECENT_SONGS),
    songKept: _songIds(raw.songKept, MAX_KEPT_SONGS),
    songSets: _songSets(raw.songSets),
    places: _places(raw.places),
  };
}

/**
 * Mutators promote a sanitized snapshot into the live cache before changing
 * it. Read-only callers get a normalized view without perturbing an IDB store
 * that is still in its pending-hydration state.
 *
 * @param {any} store
 * @returns {AudioLibraryData}
 */
function _writeableData(store) {
  const data = normalizeAudioLibrary(store._load());
  store._cache = data;
  return data;
}

/**
 * The normalized library the read accessors share (sweep v019). Rows ask
 * isSaved / isSongSaved once each, and a full normalize per ask made one
 * render cost rows x library. The view is rebuilt when the record behind it
 * is a different object or the store has bumped: every mutator writes through
 * _writeableData (a fresh object) and ends in _bump, and a rebase both swaps
 * the record and bumps. A queue replay suppresses _bump, so reads inside a
 * replay (or an overlay apply) are built fresh. Mutators read before their
 * _writeableData, never between it and their _bump. The view is never handed
 * out: the accessors return copies or primitives, and get() builds its own.
 *
 * @param {any} store
 * @returns {AudioLibraryData}
 */
function _readView(store) {
  const source = store._load();
  if (store._replaying || store._applyingPending) return normalizeAudioLibrary(source);
  const memo = store._view;
  if (memo && memo.source === source && memo.version === store._version) return memo.data;
  const data = normalizeAudioLibrary(source);
  store._view = { source, version: store._version, data };
  return data;
}

export const AudioLibraryStore = extendStore(
  // h1104-16: merged across tabs (store-merge.js mergeAudioLibraryStore). Saved blind, a second
  // PWA tab's save wrote the copy it loaded over what the first had saved since.
  CachedStore('vot-audio-library', /** @type {AudioLibraryData} */ (_empty()), { idb: true, crossTabMerge: mergeAudioLibraryStore }),
  {
    /** _readView's memo: the record it normalized, at which _version, and the result.
     *  @type {{ source: unknown, version: number, data: AudioLibraryData } | null} */
    _view: null,

    /** A fresh normalized copy, the caller's to keep or change. @returns {AudioLibraryData} */
    get() {
      return normalizeAudioLibrary(this._load());
    },

    /** @returns {SavedAudioTrack[]} */
    saved() { return _readView(this).saved.map((track) => ({ ...track })); },

    /** @returns {RecentAudioTrack[]} */
    recent() { return _readView(this).recent.map((track) => ({ ...track })); },

    /** @returns {number} */
    getPlaybackRate() { return _readView(this).rate; },

    /** @param {unknown} track @returns {boolean} */
    isSaved(track) {
      const normalized = normalizeAudioTrack(track);
      const songId = normalized ? songIdOfKey(normalized.key) : '';
      if (songId) return this.isSongSaved(songId);   // a song's star is the songs shelf's
      return !!normalized && _readView(this).saved.some((item) => item.url === normalized.url);
    },

    /**
     * Save a recording, or remove it if already saved. Returns true when it is
     * saved after the operation, which lets compact star buttons stay stateless.
     *
     * @param {unknown} track
     * @returns {boolean}
     */
    toggleSaved(track) {
      const normalized = normalizeAudioTrack(track);
      if (!normalized) return false;
      // A song saves to the SONGS shelf, by id: every star (the desk's, a row's)
      // stays right for songs, and the 100 recordings slots stay the readings'.
      const songId = songIdOfKey(normalized.key);
      if (songId) return this.toggleSongSaved(songId);
      // The flip is decided HERE, from the star the reader sees, and handed on
      // as a value (sweep v018). Before the library loads, that star reads the
      // empty overlay; a queued flip would replay onto the real library and
      // take an already-saved recording off. A queued set lands as tapped.
      return this.setSaved(normalized, !this.isSaved(normalized));
    },

    /**
     * Put a recording on the saved shelf (on: true) or take it off (on: false).
     * Idempotent, so it is what a tap queues while the store is still loading:
     * replayed onto the real library it sets the state the reader chose, and a
     * recording already saved keeps its row and its savedAt.
     *
     * @param {unknown} track
     * @param {boolean} on
     * @param {number} [savedAt] an Undo's: when it had been saved, so it stands where it stood
     * @returns {boolean} whether it is saved after the call
     */
    setSaved(track, on, savedAt = 0) {
      const normalized = normalizeAudioTrack(track);
      if (!normalized) return false;
      const songId = songIdOfKey(normalized.key);
      if (songId) return this.setSongSaved(songId, on);
      const want = !!on;
      if (this._shouldDefer('setSaved', normalized, want, savedAt)) return want;
      const data = _writeableData(this);
      const at = data.saved.findIndex((item) => item.url === normalized.url);
      if ((at >= 0) === want && !this._lastWriteFailed) return want;   // already so (W70: unless a write failed)
      if (want && at < 0) {
        const older = savedAt ? data.saved.findIndex((item) => item.savedAt < savedAt) : 0;
        data.saved.splice(older < 0 ? data.saved.length : older, 0, { ...normalized, savedAt: savedAt || Date.now() });
        data.saved = data.saved.slice(0, MAX_SAVED_AUDIO_TRACKS);
      } else if (!want && at >= 0) {
        data.saved.splice(at, 1);
      }
      this._cache = data;
      this._save();
      this._bump();
      return want;
    },

    /** The saved shelf's cap, for the line that says a save pushed one off (utils/saved-shelf.js). */
    maxSaved: MAX_SAVED_AUDIO_TRACKS,

    /**
     * s09.3 (idea sweep 2026-10-22): the saved recording a save of `track` would push off the full shelf (the oldest),
     * or null: room left, already saved, or a song (songs keep their own shelf).
     *
     * @param {unknown} track
     * @returns {SavedAudioTrack | null}
     */
    wouldEvict(track) {
      const normalized = normalizeAudioTrack(track);
      if (!normalized || songIdOfKey(normalized.key)) return null;
      const saved = _readView(this).saved;
      if (saved.length < MAX_SAVED_AUDIO_TRACKS || saved.some((item) => item.url === normalized.url)) return null;
      return { ...saved[saved.length - 1] };
    },

    /**
     * Undo of a save that pushed `pushed` off the full shelf: `track` comes off again and `pushed` goes back last,
     * with its own savedAt.
     *
     * @param {unknown} track
     * @param {SavedAudioTrack} pushed
     * @returns {void}
     */
    undoEviction(track, pushed) {
      const normalized = normalizeAudioTrack(track);
      const back = normalizeAudioTrack(pushed);
      if (!normalized || !back) return;
      if (this._shouldDefer('undoEviction', track, pushed)) return;
      const data = _writeableData(this);
      data.saved = data.saved.filter((item) => item.url !== normalized.url);
      if (!data.saved.some((item) => item.url === back.url)) data.saved.push({ ...back, savedAt: Number(pushed.savedAt) || Date.now() });
      data.saved = data.saved.slice(0, MAX_SAVED_AUDIO_TRACKS);
      this._cache = data;
      this._save();
      this._bump();
    },

    /**
     * Put a playback start at the top of the bounded recent list. A repeat of
     * the same release asset moves its one row forward instead of creating
     * noise in the library. The shelf answers "what was I listening to", so
     * every track start belongs here — the lifetime counter does NOT (see
     * countPlay).
     *
     * @param {unknown} track
     * @returns {void}
     */
    recordPlayed(track) {
      const normalized = normalizeAudioTrack(track);
      if (!normalized) return;
      const songId = songIdOfKey(normalized.key);
      if (songId) { this.recordSongPlayed(songId); return; }   // songs have their own shelf
      if (this._shouldDefer('recordPlayed', normalized)) return;
      const data = _writeableData(this);
      data.recent = data.recent.filter((item) => item.url !== normalized.url);
      data.recent.unshift({ ...normalized, savedAt: 0, playedAt: Date.now() });
      data.recent = data.recent.slice(0, MAX_RECENT_AUDIO_TRACKS);
      _setPlace(data, normalized);
      this._cache = data;
      this._save();
      this._bump();
    },

    /**
     * Where a run of recordings has come to: one row that moves along with it, beside the row of what the listener
     * put on. `leaving` is the row it moves from, taken off the shelf (absent = nothing to take off), so an evening
     * of Genesis is two rows, not fifty.
     *
     * @param {unknown} track
     * @param {string | null} [leaving] the release URL of the row this one replaces
     * @returns {void}
     */
    recordPlace(track, leaving) {
      const normalized = normalizeAudioTrack(track);
      if (!normalized || songIdOfKey(normalized.key)) return;
      if (this._shouldDefer('recordPlace', normalized, leaving || null)) return;
      const data = _writeableData(this);
      data.recent = data.recent.filter((item) => item.url !== normalized.url && item.url !== leaving);
      data.recent.unshift({ ...normalized, savedAt: 0, playedAt: Date.now() });
      data.recent = data.recent.slice(0, MAX_RECENT_AUDIO_TRACKS);
      _setPlace(data, normalized);
      this._cache = data;
      this._save();
      this._bump();
    },

    /**
     * A recording was heard to its end: the listening in its volume goes on with the one after it (AudioPlayer.goesOnWith).
     * Only the recording the place names; anything else ended somewhere the listener has left since.
     *
     * @param {unknown} track
     * @returns {void}
     */
    recordHeard(track) {
      const normalized = normalizeAudioTrack(track);
      if (!normalized || !_volKeyOf(normalized.key) || songIdOfKey(normalized.key)) return;
      if (this._shouldDefer('recordHeard', normalized)) return;
      const data = _writeableData(this);
      const place = data.places[_volKeyOf(normalized.key)];
      if (!place || place.url !== normalized.url || place.heard) return;
      place.heard = true;
      this._cache = data;
      this._save();
      this._bump();
    },

    /**
     * Where the listening in a volume, a Bible edition or the studies has come to, or null when nothing was played there.
     * A library from before places were kept answers from its shelf: the newest row of that volume.
     *
     * @param {string} volKey
     * @returns {ListeningPlace | null}
     */
    place(volKey) {
      if (!volKey) return null;
      const data = _readView(this);
      if (Object.hasOwn(data.places, volKey)) return { ...data.places[volKey] };
      const row = data.recent.find((item) => _volKeyOf(item.key) === volKey);
      if (!row) return null;
      const { key, title, sub, url, readerCode, partLabel, playedAt } = row;
      return { key, title, sub, url, readerCode, partLabel, at: playedAt, heard: false };
    },

    /**
     * Count one user-initiated play. Deliberately separate from recordPlayed:
     * the player starts a track on every auto-advance, prev/next and resume
     * rebuild, so counting starts would credit a whole queue's worth of
     * listening to a single tap on Play All.
     *
     * @returns {number} the lifetime count after this play
     */
    countPlay() {
      if (this._shouldDefer('countPlay')) return _readView(this).plays;
      const data = _writeableData(this);
      data.plays = Math.min(MAX_LIFETIME_COUNT, data.plays + 1);
      this._cache = data;
      this._save();
      this._bump();
      return data.plays;
    },

    /** Lifetime recordings-played count (My Progress). @returns {number} */
    getPlays() { return _readView(this).plays; },

    /**
     * Count one recording heard to its END. Fired from the player's
     * end-of-track notification (the same moment the listened-to-the-end read
     * credit is granted), so it counts WHOLE recordings: a multi-part letter
     * counts once, when its last part finishes.
     *
     * Monotonic and separate from countPlay for the reason plays is separate
     * from the recent shelf — starting and finishing are different facts, and
     * a listener who abandons a recording halfway has not finished it.
     *
     * @returns {number} the lifetime count after this completion
     */
    countCompletion() {
      if (this._shouldDefer('countCompletion')) return _readView(this).completions;
      const data = _writeableData(this);
      data.completions = Math.min(MAX_LIFETIME_COUNT, data.completions + 1);
      this._cache = data;
      this._save();
      this._bump();
      return data.completions;
    },

    /** Lifetime recordings-heard-to-the-end count. @returns {number} */
    getCompletions() { return _readView(this).completions; },

    /**
     * Drop ONE recording from the recent shelf, by its immutable release URL —
     * the same identity save/dedupe use. An in-place mutator like clearRecent:
     * no persisted shape changes, so no schema version moves.
     *
     * @param {unknown} url
     * @returns {boolean} true when a row was actually removed
     */
    removeRecent(url) {
      if (typeof url !== 'string' || !url) return false;
      if (this._shouldDefer('removeRecent', url)) return true;
      const data = _writeableData(this);
      const remaining = data.recent.filter((item) => item.url !== url);
      if (remaining.length === data.recent.length) return false;
      data.recent = remaining;
      this._cache = data;
      this._save();
      this._bump();
      return true;
    },

    /** Empty the recent shelf. @returns {RecentAudioTrack[]} the rows it held, for an Undo (restoreRecent). */
    clearRecent() {
      if (this._shouldDefer('clearRecent')) return [];
      const data = _writeableData(this);
      if (!data.recent.length) return [];
      const gone = data.recent;
      data.recent = [];
      this._cache = data;
      this._save();
      this._bump();
      return gone;
    },

    /**
     * Undo a Clear history (s18.8): put the cleared rows back beside anything played since, newest first, deduped.
     * @param {unknown} rows what clearRecent returned
     * @returns {void}
     */
    restoreRecent(rows) {
      if (!Array.isArray(rows) || !rows.length) return;
      if (this._shouldDefer('restoreRecent', rows)) return;
      const data = _writeableData(this);
      data.recent = /** @type {RecentAudioTrack[]} */ (_sortedUniqueTracks(data.recent.concat(rows), 'playedAt', MAX_RECENT_AUDIO_TRACKS));
      this._cache = data;
      this._save();
      this._bump();
    },

    /** Saved song ids, newest first. @returns {string[]} */
    songSaved() { return _readView(this).songSaved.slice(); },

    /** Recently played song ids, newest first. @returns {string[]} */
    songRecent() { return _readView(this).songRecent.slice(); },

    /** @param {unknown} id @returns {boolean} */
    isSongSaved(id) { return isSongId(id) && _readView(this).songSaved.indexOf(/** @type {string} */ (id)) >= 0; },

    /**
     * Save a song, or remove it if already saved. True when it is saved after.
     * @param {unknown} id
     * @returns {boolean}
     */
    toggleSongSaved(id) {
      if (!isSongId(id)) return false;
      // Decided from what the reader sees, handed on as a value (see toggleSaved, sweep v018).
      return this.setSongSaved(id, !this.isSongSaved(id));
    },

    /**
     * Save a song (on: true) or remove it (on: false). Idempotent, like
     * setSaved, so a tap queued before the library loads lands as tapped.
     * @param {unknown} id
     * @param {boolean} on
     * @param {number} [place] an Undo's: where in the list it stood
     * @returns {boolean} whether it is saved after the call
     */
    setSongSaved(id, on, place = 0) {
      if (!isSongId(id)) return false;
      const songId = /** @type {string} */ (id);
      const want = !!on;
      if (this._shouldDefer('setSongSaved', songId, want, place)) return want;
      const data = _writeableData(this);
      const at = data.songSaved.indexOf(songId);
      if ((at >= 0) === want && !this._lastWriteFailed) return want;   // already so (W70: unless a write failed)
      if (want && at < 0) data.songSaved = [...data.songSaved.slice(0, place), songId, ...data.songSaved.slice(place)].slice(0, MAX_SAVED_SONGS);
      else if (!want && at >= 0) data.songSaved.splice(at, 1);
      this._cache = data;
      this._save();
      this._bump();
      return want;
    },

    /**
     * A song the listener put on goes to the top of the songs shelf. Like
     * recordPlayed it records a DECISION (the player calls it from its entry
     * points only), and it counts no lifetime play: songs are not readings.
     * @param {unknown} id
     * @returns {void}
     */
    recordSongPlayed(id) {
      if (!isSongId(id)) return;
      const songId = /** @type {string} */ (id);
      if (this._shouldDefer('recordSongPlayed', songId)) return;
      const data = _writeableData(this);
      data.songRecent = [songId].concat(data.songRecent.filter((x) => x !== songId)).slice(0, MAX_RECENT_SONGS);
      this._cache = data;
      this._save();
      this._bump();
    },

    /** @param {unknown} id @returns {boolean} true when a row was removed */
    removeSongRecent(id) {
      if (!isSongId(id)) return false;
      if (this._shouldDefer('removeSongRecent', id)) return true;
      const data = _writeableData(this);
      const remaining = data.songRecent.filter((x) => x !== id);
      if (remaining.length === data.songRecent.length) return false;
      data.songRecent = remaining;
      this._cache = data;
      this._save();
      this._bump();
      return true;
    },

    /** The songs kept on this phone, as the backup lists them (newest first). @returns {string[]} */
    songKept() { return _readView(this).songKept.slice(); },

    /**
     * Mark songs kept on this phone (on: true, newest first) or not (on: false). The list the
     * backup carries; song-keep.js writes it as the bytes land or leave.
     * @param {unknown[]} ids @param {boolean} on
     * @returns {void}
     */
    setSongsKept(ids, on) {
      const list = (Array.isArray(ids) ? ids : []).filter(isSongId).map(String);
      if (!list.length) return;
      if (this._shouldDefer('setSongsKept', list, on)) return;
      const data = _writeableData(this);
      const rest = data.songKept.filter((x) => list.indexOf(x) < 0);
      const next = on ? list.concat(rest).slice(0, MAX_KEPT_SONGS) : rest;
      if (next.length === data.songKept.length && next.every((x, i) => x === data.songKept[i])) return;
      data.songKept = next;
      this._cache = data;
      this._save();
      this._bump();
    },

    /** The sorted sets kept as playlists, newest first (copies). @returns {SongSetKept[]} */
    songSets() { return _readView(this).songSets.map((x) => ({ ...x })); },

    /**
     * Keep a sorted set as a playlist (or change its choices): to the top, stamped now. The songs themselves are
     * song-keep's to fetch; this is the record the Kept list names and the backup carries.
     * @param {unknown} k @param {{ all?: boolean, grow?: boolean }} [opts] @returns {boolean} false for a bad key
     */
    setSongSet(k, opts) {
      if (!_setKey(k)) return false;
      const row = { k, all: !!(opts && opts.all === true), grow: !!(opts && opts.grow === true), at: Date.now() };
      if (this._shouldDefer('setSongSet', k, opts)) return true;
      const data = _writeableData(this);
      data.songSets = [row].concat(data.songSets.filter((x) => x.k !== k)).slice(0, MAX_SONG_SETS);
      this._cache = data;
      this._save();
      this._bump();
      return true;
    },

    /** Forget a kept playlist (its songs stay on the phone). @param {unknown} k @returns {boolean} whether it was there */
    removeSongSet(k) {
      if (!_setKey(k) || !_readView(this).songSets.some((x) => x.k === k)) return false;
      if (this._shouldDefer('removeSongSet', k)) return true;
      const data = _writeableData(this);
      const rest = data.songSets.filter((x) => x.k !== k);
      if (rest.length === data.songSets.length) return false;
      data.songSets = rest;
      this._cache = data;
      this._save();
      this._bump();
      return true;
    },

    /** @param {unknown} rate @returns {number} */
    setPlaybackRate(rate) {
      const next = normalizeAudioRate(rate);
      if (this._shouldDefer('setPlaybackRate', next)) return next;
      const data = _writeableData(this);
      if (data.rate === next) return next;
      data.rate = next;
      this._cache = data;
      this._save();
      this._bump();
      return next;
    },

    /**
     * Backup/import boundary. Nested values are normalized and bounded here,
     * not trusted merely because the envelope had the expected top-level type.
     *
     * @param {unknown} data
     * @returns {void}
     */
    replaceAll(data) {
      if (this._shouldDefer('replaceAll', data)) return;
      this._cache = normalizeAudioLibrary(data);
      this._save();
      this._bump();
    },
  }
);
