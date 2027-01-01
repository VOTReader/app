// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   song-catalog — Songs of the Letters: host, lookups, queue order (bundle-d)
   ═══════════════════════════════════════════════════════════════════════
   The flock's songs are NOT scripture and NOT readings (design:
   D:/Swarm/calls/ai-music/README.md §1): they ride the one AudioPlayer under
   their own `song:<id>` keys and never take a letter's. This module is the
   third audio registry beside audio-manifest.js (letters) and the Bible
   editions (audio-track.js): the host the mp3s live on, the catalog lookups
   the bar, the desk and the library screens need, and THE queue order a songs
   queue is built in — one pure function, so a fresh queue and its boot rebuild
   cannot disagree.

   The catalog is published beside the shards (contract:
   D:/Swarm/calls/ai-music/catalog-schema.md, schema 1) and is DATA, never a
   corpus file: it is not in src/data, so it never joins the CORPUS_VERSION
   fingerprint, and a daily catalog change costs nobody an 11 MB re-download.

   Some screens read it as the `SongCatalog` global (ui/_entry-d.js).
   ═══════════════════════════════════════════════════════════════════════ */

import { BIBLE_BOOKS } from '../data/canon-books.js';
import { OWN_LETTER_COLS } from '../data/scripture-resolution.js';
import { SONG_KEY_PREFIX, isSongId, isSongKey, isSongUrl, songIdOfKey } from './audio-track.js';
import { NetStatus, isNetworkError } from './net-status.js';
import { GENRES, basesOf, isGenre, songSort, versionName } from './song-sort.js';
import { collectionOf, lettersOfKey, openingOf } from './collection-pages.js';
import { hasSungLines } from './song-times.js';

export { isSongKey };

/** The catalog schema this build reads. A catalog whose MAJOR differs is
 *  refused and the last good copy stays (catalog-schema.md "App side"). */
export const SONG_CATALOG_SCHEMA = 1;

/** THE host: GitHub Pages shard sites (Corbin, 2026-09-24). One origin holds
 *  the catalog, thumbs and lyrics (`/songs/`) and the mp3 shards
 *  (`/songs-<sh>/`). audio-track.js's exact song pattern is the trust
 *  boundary this has to satisfy; songAssetUrl re-checks it. */
export const SONGS_HOST = Object.freeze({
  id: 'pages',
  origin: 'https://votreader.github.io',
  catalogUrl: 'https://votreader.github.io/songs/catalog.json',
  wordsUrl: 'https://votreader.github.io/songs/words.json',
});

/** Shelf labels for the family collections that are not a letter collection. */
const COL_LABELS = Object.freeze({
  bible: 'Bible songs',
  inspired: 'Inspired by the Letters',
  originals: 'Flock originals',
  prayers: 'Flock prayers',
});
const DEFAULT_ALBUM = 'Songs of The Volumes of Truth';
const SRC_KINDS = ['letter', 'bible', 'study', 'none'];
const DELIVERIES = ['sung', 'spoken', 'instrumental'];
/** A song's basis (catalog-schema.md, songs-sort): what its words are. */
const BASES = ['letter-words', 'letter-inspired', 'bible-words', 'bible-inspired', 'inspired', 'prayer', 'original', 'unsorted'];
/** The filter vocabulary a songs queue descriptor may carry — all strings, so
 *  a restored snapshot can be validated key by key. */
const FILTER_KEYS = ['col', 'style', 'letter', 'family', 'q', 'lang', 'dl'];

/**
 * @typedef {{ k: string, id: string, c: string }} SongSource
 * @typedef {{ id: string, t: string, f: string, v: string, st: string[], dl: string, lang: string | null,
 *   src: SongSource, d: number, b: number, sh: number, cr: string | null, lyr: number, rd: string | null,
 *   fs: string, hid: boolean, dup: string | null, vb: number | null, vs: boolean, bs: string, bs2: string, dv: string,
 *   lu: number | null, w: string, k: string, g: string, g2: string, pt: [number, number] | null }} Song  w, k, g, g2, pt: song-sort.js
 * @typedef {{ id: string, t: string, feat: string, n: number, col: string, src: SongSource, lb: string,
 *   vs: boolean, vfeat: string, nvs: number }} SongFamily
 * @typedef {{ key: string, song: string | null, d: number }} SongReading
 * @typedef {{ schema: number, version: string, generated: string, words: string, songs: Song[], families: SongFamily[],
 *   readings: SongReading[], styles: Record<string, string>,
 *   byId: Map<string, Song>, famById: Map<string, SongFamily>, versions: Map<string, Song[]>, takes: Map<string, Song[]>, n: number,
 *   zips: Record<string, SongZip> }} SongCatalogData
 * @typedef {{ u: string, b: number, n: number, at: string, p: { u: string, b: number, n: number }[] }} SongZip  a playlist's
 *   ready-made zip ("Download the files"): one file (u), or a set over 1 GB in parts (p, in order; u ''), b and n the totals
 * @typedef {{ col?: string, style?: string, letter?: string, family?: string, q?: string, lang?: string, dl?: string }} SongFilter
 */

/* ── host ─────────────────────────────────────────────────────────────── */

/**
 * The mp3 URL of a song, from its id and shard — or '' when either is missing
 * or the result would fall outside the trust boundary.
 * @param {{ id?: unknown, sh?: unknown } | null | undefined} song
 * @returns {string}
 */
export function songAssetUrl(song) {
  const id = song && song.id;
  const sh = song && Number(song.sh);
  if (!isSongId(id) || !Number.isInteger(sh) || sh < 1) return '';
  const url = SONGS_HOST.origin + '/songs-' + sh + '/' + id + '.mp3';
  return isSongUrl(url) ? url : '';
}

/**
 * The square cover thumb the publisher cuts for every song (256 or 512 px).
 * @param {{ id?: unknown } | null | undefined} song
 * @param {number} [px]
 * @returns {string}
 */
export function songThumbUrl(song, px) {
  const id = song && song.id;
  if (!isSongId(id)) return '';
  return SONGS_HOST.origin + '/songs/thumbs/' + (px === 256 ? 256 : 512) + '/' + id + '.webp';
}

/* ── the loaded catalog (store contract: subscribe / getVersion) ─────── */

/** @type {SongCatalogData | null} */
let _catalog = null;
let _error = false;
let _version = 0;
/** @type {Set<() => void>} */
const _listeners = new Set();

function _bump() {
  _version++;
  for (const cb of _listeners) {
    try { cb(); } catch (e) { console.warn('[songs] subscriber threw', e); }
  }
}

/** @param {unknown} v @param {number} max @returns {string} */
const _str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
/** @param {unknown} v @returns {number} */
const _num = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };

/** @param {unknown} v @returns {SongSource} */
function _source(v) {
  const raw = v && typeof v === 'object' ? /** @type {any} */ (v) : {};
  const k = SRC_KINDS.indexOf(raw.k) >= 0 ? raw.k : 'none';
  return { k, id: k === 'none' ? '' : _str(raw.id, 240), c: raw.c === 'h' || raw.c === 'm' ? raw.c : 'l' };
}

/** A source link is SHOWN only at high or medium confidence (README §1.4). */
function _shown(src) { return src.k !== 'none' && !!src.id && (src.c === 'h' || src.c === 'm'); }

/** The letters' collection a song's own words come from ('five'), '' for a song of no letter. Its family's `col` was the first guess of a title
 *  (12-25: 13 songs stood under a volume their own line did not name). @param {Song} song @returns {string} */
export function songVolume(song) { return _shown(song.src) && song.src.k === 'letter' ? song.src.id.split(':')[0] : ''; }

/** @param {any} raw @returns {Song | null} */
function _song(raw) {
  if (!raw || typeof raw !== 'object' || !isSongId(raw.id)) return null;
  const sh = Number(raw.sh);
  const st = Array.isArray(raw.st) ? raw.st.filter((s) => typeof s === 'string' && s).slice(0, 16) : [];
  const vb = typeof raw.vb === 'number' && raw.vb >= 0 && raw.vb <= 1 ? raw.vb : null;
  const lang = _str(raw.lang, 12) || null;
  const src = _source(raw.src);
  // What its words were proved to be, and how it sounds (song-sort.js). The proof decides the bases every list reads.
  const { w, k, g, g2, from, heard, pt } = songSort(raw, st);
  const bases = basesOf(w, k, BASES.indexOf(raw.bs) >= 0 ? raw.bs : '', BASES.indexOf(raw.bs2) >= 0 ? raw.bs2 : '', vb);
  return {
    id: raw.id,
    t: _title(raw.t),
    f: _str(raw.f, 160),
    v: heard ? versionName(_str(raw.v, 120), g, g2) : _str(raw.v, 120),
    st,
    dl: DELIVERIES.indexOf(raw.dl) >= 0 ? raw.dl : 'sung',
    lang,
    src: from && src.k === 'none' ? { k: 'letter', id: from, c: 'h' } : src,
    d: _num(raw.d),
    b: _num(raw.b),
    sh: Number.isInteger(sh) && sh > 0 ? sh : 0,
    cr: _str(raw.cr, 80) || null,
    lyr: raw.lyr === 1 || raw.lyr === 2 ? raw.lyr : 0,
    rd: _str(raw.rd, 240) || null,
    fs: _str(raw.fs, 32),
    hid: raw.hid === true,
    dup: isSongId(raw.dup) ? raw.dup : null,
    // The verbatim gate (catalog-schema.md): the song sings the letter's or the scripture's own words. Only a
    // literal `true` passes, so an older cached catalog without `vs` offers no "Hear it sung" and makes no claim.
    // A song proved to say the Word only passes, but for one in Spanish: "Hear it sung" on an English page plays English.
    vb,
    vs: w ? w === 'only' && lang !== 'es' && !from : raw.vs === true,
    // songs-sort (catalog 2026-11-27.2157.2): the song's basis and delivery. '' when the catalog has none or a value
    // this build does not know, so an older catalog makes no claim (basisOf and isSpokenSong read them).
    bs: bases.bs,
    // A hybrid (songs-sort 11-28, catalog 2166): `bs` the words it quotes, `bs2` the inspired basis beside them. A
    // known sorted basis different from `bs`, else '' (an older catalog, or a value this build does not read).
    bs2: bases.bs2 !== 'unsorted' && bases.bs2 !== bases.bs && bases.bs ? bases.bs2 : '',
    dv: typeof raw.dv === 'string' && /^[a-z-]{1,24}$/.test(raw.dv) ? raw.dv : '',
    // How loud it is (integrated, LUFS): the player brings the songs to one level (audio-player/level.js).
    lu: typeof raw.lu === 'number' && raw.lu > -70 && raw.lu < 0 ? raw.lu : null,
    w, k, g, g2, pt,
  };
}

/** A name of nothing but marks is none: the catalog of 12-21 named four songs ”. @param {any} raw */
function _title(raw) { const t = _str(raw, 240); return /[^\p{P}\p{Z}]/u.test(t) ? t : 'Untitled song'; }

/** @param {any} raw @returns {SongFamily | null} */
function _family(raw) {
  const id = raw && typeof raw === 'object' ? _str(raw.id, 160) : '';
  if (!id) return null;
  return {
    id, t: _title(raw.t), feat: isSongId(raw.feat) ? raw.feat : '',
    n: Math.floor(_num(raw.n)), col: _str(raw.col, 40), src: _source(raw.src), lb: _str(raw.lb, 60),
    vs: raw.vs === true, vfeat: isSongId(raw.vfeat) ? raw.vfeat : '', nvs: Math.floor(_num(raw.nvs)),
  };
}

/**
 * The schema MAJOR a catalog declares, or NaN. `1`, `1.3` and `"1.3"` are all major 1.
 * @param {unknown} schema @returns {number}
 */
function _major(schema) {
  const n = typeof schema === 'string' ? Number(schema.split('.')[0]) : Math.floor(Number(schema));
  return Number.isFinite(n) ? n : NaN;
}

/**
 * Validate and index a raw catalog. Null when it is not one this build reads.
 * @param {unknown} value @returns {SongCatalogData | null}
 */
export function normalizeSongCatalog(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = /** @type {any} */ (value);
  if (_major(raw.schema) !== SONG_CATALOG_SCHEMA || !Array.isArray(raw.songs)) return null;
  /** @type {Map<string, Song>} */
  const byId = new Map();
  for (const row of raw.songs) {
    const song = _song(row);
    if (song && !byId.has(song.id)) byId.set(song.id, song);
  }
  if (!byId.size) return null;
  const songs = Array.from(byId.values());
  /** @type {Map<string, SongFamily>} */
  const famById = new Map();
  for (const row of Array.isArray(raw.families) ? raw.families : []) {
    const fam = _family(row);
    if (fam && !famById.has(fam.id)) famById.set(fam.id, fam);
  }
  /** @type {Map<string, Song[]>} */
  const versions = new Map();
  for (const song of songs) {
    if (!song.f) continue;
    if (!famById.has(song.f)) famById.set(song.f, { id: song.f, t: song.t, feat: '', n: 0, col: '', src: song.src, lb: '', vs: false, vfeat: '', nvs: 0 });
    const list = versions.get(song.f);
    if (list) list.push(song); else versions.set(song.f, [song]);
    // A song that turned out to say a Letter nobody had linked it to takes its family to that Letter.
    const fam = /** @type {SongFamily} */ (famById.get(song.f));
    if ((fam.src.k === 'none' || !fam.col) && song.src.k === 'letter' && song.w === 'only') { fam.src = song.src; fam.col = song.src.id.split(':')[0]; }
  }
  /** @type {Map<string, Song[]>} */
  const takes = new Map();
  for (const song of songs) if (_visible(song)) { const key = _takeKey(song), list = takes.get(key); if (list) list.push(song); else takes.set(key, [song]); }
  for (const by of [versions, takes]) for (const [key, list] of by) if (list.length > 1) by.set(key, _inOrder(list, famById));
  // The sounds the songs have, by the app's own names, then what a catalog names beside them (Spanish, Instrumental).
  const sounds = new Set(songs.filter(_visible).map((s) => s.g));
  /** @type {Record<string, string>} */
  const styles = {};
  if (raw.styles && typeof raw.styles === 'object') {
    for (const k of Object.keys(raw.styles)) { const label = _str(raw.styles[k], 60); if (label && !isGenre(k)) styles[k] = label; }
  }
  for (const k of Object.keys(GENRES)) if (sounds.has(k)) styles[k] = GENRES[k];
  // "Download the files" (songs-sort 11-28): the publisher's ready-made zip per playlist key, https only.
  /** @type {Record<string, SongZip>} */
  const zips = {};
  if (raw.zips && typeof raw.zips === 'object' && !Array.isArray(raw.zips)) {
    const httpsUrl = (/** @type {any} */ u) => (typeof u === 'string' && u.length <= 500 && /^https:\/\/[^\s]+$/.test(u) ? u : '');
    for (const k of Object.keys(raw.zips)) {
      const z = raw.zips[k];
      if (!z || typeof z !== 'object' || !isPlaylistKey(k) || !(_num(z.b) > 0) || !(_num(z.n) > 0)) continue;
      const parts = Array.isArray(z.p)
        ? z.p.slice(0, 20).map((/** @type {any} */ x) => ({ u: httpsUrl(x && x.u), b: _num(x && x.b), n: Math.round(_num(x && x.n)) })) : [];
      // A set in parts takes every part or none: a missing one would leave songs out without a word.
      if (parts.length && parts.some((x) => !x.u || !(x.b > 0))) continue;
      const u = parts.length ? '' : httpsUrl(z.u);
      if (!u && !parts.length) continue;
      zips[k] = { u, b: _num(z.b), n: Math.round(_num(z.n)), at: _str(z.at, 32), p: parts };
    }
  }
  const readings = (Array.isArray(raw.readings) ? raw.readings : [])
    .filter((r) => r && typeof r.key === 'string' && r.key)
    .map((r) => ({ key: _str(r.key, 240), song: isSongId(r.song) ? r.song : null, d: _num(r.d) }));
  return {
    schema: SONG_CATALOG_SCHEMA, version: _str(raw.version, 64), generated: _str(raw.generated, 64), words: _str(raw.words, 64),
    songs, families: Array.from(famById.values()), readings, styles, byId, famById, versions, takes, zips, n: leadsOf(songs.filter(_visible)).length,
  };
}

/**
 * Make a raw catalog the live one. REFUSES (returns false, changes nothing)
 * anything normalizeSongCatalog rejects — an unknown schema major above all —
 * so a bad publish can never replace a good copy.
 * @param {unknown} value @returns {boolean}
 */
export function adoptSongCatalog(value) {
  const next = normalizeSongCatalog(value);
  if (!next) return false;
  _catalog = next;
  _adoptedPrint = '';   // _adoptFresh stamps it when the bytes came from the network
  _error = false;
  _bump();
  return true;
}

/* ── the loader: network first, the last good copy kept ───────────────────
   Once per launch (catalog-schema.md "App side"), and again while the app runs
   (n3-06, _recheckSoon below): fetch the published catalog
   from the network; adopt it and keep it as the LAST GOOD COPY in IDB (the
   `meta` store, the one store the backup exempts: this is not user data).
   When the network fails — offline, a 404, a timeout — or answers with a
   catalog this build refuses (an unknown schema major), adopt the last good
   copy instead, so a bad publish or a tunnel never empties the Songs shelf.
   The PWA's service worker answers this URL network-first (n3-06; its copy
   only when the network fails or takes over 4 s), so a takedown shows on the
   launch after it is published, not the one after that.
   Async-notify-only, like the lazy corpora (ARCHITECTURE "Lazy corpora"):
   load() never bumps synchronously, so a render-phase kick is safe. */

const LAST_GOOD_STORE = 'meta';
const LAST_GOOD_KEY = 'songs-catalog';
/** A wedged request must not hold the shelf hostage; the last good copy answers. */
const FETCH_TIMEOUT_MS = 15000;
/** @type {Promise<boolean> | null} */
let _loadPromise = null;

/** IDBAdapter is bundle-b, reached at call time (the audio snapshot's rule). */
const _idb = () => /** @type {any} */ (globalThis).IDBAdapter || null;

/* n3-06: the catalog is checked again while the app runs, not only once per
   process: a takedown or a new song otherwise waited for a cold launch (never,
   in an APK left running for days). Again when the reader comes back to the app,
   when the link returns, and when a screen asks load() — at most once per
   RECHECK_MS, never while the page is hidden. The same bytes again change
   nothing (no redraw, no IDB write); a failed check keeps what is loaded. */
export const SONG_CATALOG_RECHECK_MS = 30 * 60 * 1000;
/** A check that got no fresh answer may run again this soon (on the next trigger). */
const RETRY_MS = 60 * 1000;
/** The PWA's service worker marks an answer from its copy (offline, slow, a bad
    answer) with this header (service-worker.js networkFirstCatalog): not fresh. */
const FALLBACK_HEADER = 'X-VOT-Fallback';
/** When the network was last asked, ms (moved back after a check with no fresh answer: _settle). */
let _checkedAt = 0;
/** The last ask got no fresh answer (offline, a 404, not JSON, the worker's copy): the link coming back asks again at once. */
let _lastFailed = false;
/** Bumped by the test reset, so a check still in flight never writes into the next test. */
let _gen = 0;
/** Fingerprint of the bytes of the catalog adopted from the network, '' until one is. */
let _adoptedPrint = '';
/** @type {Promise<void> | null} */
let _recheck = null;
/** @type {(() => void) | null} */
let _unlisten = null;

/** A cheap fingerprint (FNV-1a over the text, plus its length): equal bytes, equal print. @param {string} s */
function _print(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return s.length + ':' + (h >>> 0).toString(36);
}

/** One of the publisher's files. @param {string} url @param {number} [ms] how long it may take
    @returns {Promise<{ raw: unknown, print: string, stale: boolean } | null>} its JSON, its print, and
    whether it is the service worker's copy rather than the network's; null when there is none */
export async function fetchSongsFile(url, ms = FETCH_TIMEOUT_MS) {
  const f = /** @type {any} */ (globalThis).fetch;
  if (typeof f !== 'function') return null;
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), ms) : null;
  try {
    const res = await f(url, { cache: 'no-cache', credentials: 'omit', signal: ctrl ? ctrl.signal : undefined });
    if (!res || !res.ok) return null;
    const text = await res.text();
    const stale = !!(res.headers && typeof res.headers.get === 'function' && res.headers.get(FALLBACK_HEADER) === '1');
    // The service worker answers with its copy only when the network did not (NetStatus: the app's requests are the probe).
    if (stale) NetStatus.reportFailure(); else NetStatus.reportOk();
    return { raw: JSON.parse(text), print: _print(text), stale };
  } catch (_e) {
    if (isNetworkError(_e)) NetStatus.reportFailure();
    return null;   // offline, blocked, aborted, or not JSON — the last good copy answers
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** The last good copy of one of the publisher's files. @param {string} key @returns {Promise<unknown>} */
export async function readLastGood(key) {
  const idb = _idb();
  if (!idb || typeof idb.get !== 'function') return null;
  try { return await idb.get(LAST_GOOD_STORE, key); } catch (_e) { return null; }
}

/** @param {string} key @param {unknown} raw */
export function keepLastGood(key, raw) {
  const idb = _idb();
  if (!idb || typeof idb.put !== 'function') return;
  try { Promise.resolve(idb.put(LAST_GOOD_STORE, key, raw)).catch(() => {}); } catch (_e) { /* best-effort */ }
}

/* WHICH LETTERS ARE SUNG, KEPT ON THIS PHONE (12-22). The catalog lands after a letter is drawn (up to seconds, on a slow
   line), and "Hear it sung" coming in then took a second row and pushed the letter's first line down 52 px, on every
   launch. With the letters' names at hand before it lands, the letter opens with the pill in its place. */
const SUNG_KEY = 'vot-sung-letters';
/** @type {Set<string> | null} */
let _sung = null;

function _keepSung() {
  const keys = new Set(songs().filter((s) => _visible(s) && isVerbatimSong(s) && !isSpokenSong(s) && s.src.k === 'letter' && _shown(s.src)).map((s) => s.src.id));
  if (_sung && _sung.size === keys.size && [...keys].every((k) => /** @type {Set<string>} */ (_sung).has(k))) return;
  _sung = keys;
  try { localStorage.setItem(SUNG_KEY, JSON.stringify([...keys])); } catch (_e) { /* no storage: the pill comes with the catalog */ }
}

/** The catalog is still on its way, and the last one had a song that sings this letter. @param {string} letterKey @returns {boolean} */
export function songsComing(letterKey) {
  if (_catalog || _error) return false;
  if (!_sung) {
    let kept = [];
    try { kept = JSON.parse(localStorage.getItem(SUNG_KEY) || '[]'); } catch (_e) { /* none kept */ }
    _sung = new Set(Array.isArray(kept) ? kept : []);
  }
  return _sung.has(letterKey);
}

/** @param {unknown} v @returns {number} a publish stamp's time, NaN when there is none */
const _stamp = (v) => (typeof v === 'string' && v ? Date.parse(v) : NaN);

/**
 * Adopt a network answer unless it is the bytes already adopted, or OLDER than
 * the catalog loaded (its `generated` stamp: a CDN edge or the worker's copy
 * must never undo a takedown). True when a catalog stands in memory.
 * @param {{ raw: unknown, print: string }} fresh
 */
function _adoptFresh(fresh) {
  if (_catalog && fresh.print === _adoptedPrint) return true;
  if (_catalog) {
    const raw = fresh.raw && typeof fresh.raw === 'object' ? /** @type {any} */ (fresh.raw) : {};
    if (_stamp(raw.generated) < _stamp(_catalog.generated)) return true;
  }
  if (!adoptSongCatalog(fresh.raw)) return false;
  _adoptedPrint = fresh.print;
  keepLastGood(LAST_GOOD_KEY, fresh.raw);
  _keepSung();
  return true;
}

const _hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';

/**
 * Record how a check went. With no fresh answer the next trigger may try again
 * after RETRY_MS, and the link coming back ('online') tries at once.
 * @param {{ stale: boolean } | null} fresh
 */
function _settle(fresh) {
  _lastFailed = !fresh || fresh.stale;
  if (_lastFailed) _checkedAt = Date.now() - SONG_CATALOG_RECHECK_MS + RETRY_MS;
}

/**
 * Check the network again when the last check is RECHECK_MS old (or `force`,
 * for the link coming back after a failed check). Only once a catalog is
 * loaded, and only while the page is seen; concurrent asks share one request.
 * @param {boolean} [force]
 */
function _recheckSoon(force) {
  if (!_catalog || _recheck || _hidden()) return;
  if (!force && Date.now() - _checkedAt < SONG_CATALOG_RECHECK_MS) return;
  _checkedAt = Date.now();
  const gen = _gen;
  /** @type {Promise<void>} */
  const run = (async () => {
    try {
      const fresh = await fetchSongsFile(SONGS_HOST.catalogUrl);
      if (gen !== _gen) return;
      _settle(fresh);
      if (fresh) _adoptFresh(fresh);
    } finally {
      if (_recheck === run) _recheck = null;
    }
  })();
  _recheck = run;
}

/** Coming back to the app, or the link coming back, re-checks. Once per process. */
function _listen() {
  if (_unlisten || typeof document === 'undefined' || typeof window === 'undefined') return;
  const onShow = () => { if (!_hidden()) _recheckSoon(false); };
  // The link coming back: a check with no fresh answer runs again at once, and
  // a launch that found no catalog anywhere tries again.
  const onOnline = () => { if (!_catalog && _error) void loadSongCatalog(); else _recheckSoon(_lastFailed); };
  document.addEventListener('visibilitychange', onShow);
  window.addEventListener('online', onOnline);
  _unlisten = () => {
    document.removeEventListener('visibilitychange', onShow);
    window.removeEventListener('online', onOnline);
  };
}

/**
 * Make the catalog available: network first, then the last good copy.
 * Resolves true when a catalog is loaded. Once it has succeeded it answers at
 * once from memory, and re-checks the network in the background when the last
 * check is RECHECK_MS old (n3-06); a load that found nothing anywhere (first
 * launch, offline) is retried by the next call, and flags `error` meanwhile.
 * @returns {Promise<boolean>}
 */
export function loadSongCatalog() {
  _listen();
  if (_loadPromise) {
    if (_catalog) _recheckSoon(false);
    return _loadPromise;
  }
  const run = (async () => {
    _checkedAt = Date.now();
    const fresh = await fetchSongsFile(SONGS_HOST.catalogUrl);
    _settle(fresh);
    if (fresh && _adoptFresh(fresh)) return true;
    // The network failed or published a catalog this build refuses: the copy
    // already in memory stands; else the last good one from IDB.
    if (!_catalog) {
      const last = await readLastGood(LAST_GOOD_KEY);
      if (last) adoptSongCatalog(last);
    }
    if (!_catalog) {
      _error = true;
      _bump();
      _loadPromise = null;   // nothing anywhere: the next ask tries again
    }
    return !!_catalog;
  })();
  _loadPromise = run;
  return run;
}

/* ── lookups ──────────────────────────────────────────────────────────── */

/** Every catalog song, hidden rows included. @returns {Song[]} */
function songs() { return _catalog ? _catalog.songs : []; }

/** Every family, in catalog order. @returns {SongFamily[]} */
function families() { return _catalog ? _catalog.families : []; }

/** A song by id, HIDDEN ROWS INCLUDED — a saved or kept id must still resolve
 *  (catalog-schema.md: `hid`). Null when unknown. @param {unknown} id @returns {Song | null} */
export function songById(id) {
  return (_catalog && typeof id === 'string' && _catalog.byId.get(id)) || null;
}

/** @param {unknown} id @returns {SongFamily | null} */
export function familyById(id) {
  return (_catalog && typeof id === 'string' && _catalog.famById.get(id)) || null;
}

/** @param {Song | null | undefined} song @returns {boolean} */
function _visible(song) { return !!song && !song.hid && !!song.sh; }

/**
 * The visible versions of a family, in their order (_inOrder).
 * @param {SongFamily | null | undefined} family @returns {Song[]}
 */
export function versionsOf(family) {
  return family && _catalog ? (_catalog.versions.get(family.id) || []).filter(_visible) : [];
}

/**
 * The version a family leads with, its first. Null when none is visible.
 * @param {SongFamily | null | undefined} family @returns {Song | null}
 */
export function featuredOf(family) {
  return versionsOf(family)[0] || null;
}

/* ── the versions of a song ─────────────────────────────────────────────
   Many people sing the same Letter, some of them a part of it, each under a title of their own. To a listener these are
   versions of one thing (Corbin 2026-12-27: "I next-songed into more versions, but those versions weren't actually
   selectable"). So the versions of a song of the Lord's Word only are all the recordings of its words: of the same Letter
   or chapter, in the same language, sung or read aloud as it is. Any other song has those of its own title. */

/** What versions of one song have in common. @param {Song} s @returns {string} */
function _takeKey(s) {
  const word = _shown(s.src) && (isVerbatimSong(s) || (!!s.lang && s.lang !== 'en' && isWordOnly(s)));
  return word ? [s.src.k, s.src.id, isSpokenSong(s) ? 'read' : 'sung', s.lang || 'en'].join(' ') : s.f || s.id;
}

/** Which take a version is, by its label ("Cinematic · Take 6"); the ones without a number come first. @param {Song} s */
const _takeNo = (s) => Number((/\btake (\d+)/i.exec(s.v) || [])[1]) || 0;

/**
 * Versions in the one order they lead a list, their covers stand in, and they play in: closest to the Word first; of these
 * the whole text before a part of it, and last those that came without words, for nobody knows how much they sing; the recordings
 * without a name last; of the parts half and more before the shorter ones, and these as the text goes on; words that can be
 * followed before words that cannot; the letter's own title, the catalog's own pick, and the takes as they are numbered.
 * Each person's stand together.
 * @param {Song[]} list @param {Map<string, SongFamily>} fams @returns {Song[]}
 */
function _inOrder(list, fams) {
  const key = (/** @type {Song} */ s, /** @type {number} */ i) => {
    const f = fams.get(s.f), [n, at] = s.pt || [100, 0], tier = SONG_SETS.indexOf(songTier(s));
    return [tier < 0 ? SONG_SETS.length : tier, s.pt ? 1 : s.lyr ? 0 : 2, s.cr ? 0 : 1, n < 50 ? 1 : 0, n < 50 ? at : -n, -n, s.lyr === 2 || hasSungLines(s.id) ? 0 : 1, s.src.id.endsWith(':' + s.f) ? 0 : 1, f && s.id === (f.vfeat || f.feat) ? 0 : 1, _takeNo(s), i];
  };
  /** @type {Map<string, Song[]>} */
  const by = new Map();
  for (const { s, k } of list.map((x, i) => ({ s: x, k: key(x, i) })).sort((a, b) => _byPos(a.k, b.k))) {
    const own = k[0] + ' ' + k[1] + ' ' + s.cr, mine = by.get(own);
    if (mine) mine.push(s); else by.set(own, [s]);
  }
  return [...by.values()].flat();
}

/**
 * All versions of a song, itself among them, in their order. A hidden one (kept, or shared by a link) stands before them.
 * @param {Song | null | undefined} song @returns {Song[]}
 */
export function takesOf(song) {
  if (!song) return [];
  const list = (_catalog && _catalog.takes.get(_takeKey(song))) || [];
  return list.some((s) => s.id === song.id) ? list : [song].concat(list);
}

/** Are these two versions of one song? @param {Song | null | undefined} a @param {Song | null | undefined} b @returns {boolean} */
export function areTakes(a, b) {
  return !!a && !!b && _takeKey(a) === _takeKey(b);
}

/** What a list goes by: the versions of one song that have one title stand in one row. Under one title the Letter can be sung,
 *  read aloud, and sung in Spanish: a row each, for the page of one has none of the others. @param {Song} s @returns {string} */
export function rowKeyOf(s) {
  const own = s.f || s.id, takes = _takeKey(s);
  return takes === own ? own : own + ' ' + takes;
}

/** Songs a row each (rowKeyOf), in the order each one's first stands. @param {Song[]} list @returns {Song[][]} */
export function bySong(list) {
  return _together(list, rowKeyOf);
}

/** Where a song belongs in a list that has one version of each: in its row, else (one the lists do not show) in its title's;
 *  -1 where the list has neither. @param {Song[]} list @param {Song} song @returns {number} */
export function placeIn(list, song) {
  const at = list.findIndex((s) => rowKeyOf(s) === rowKeyOf(song));
  return at < 0 ? list.findIndex((s) => !!s.f && s.f === song.f) : at;
}

/** @param {Song[]} list @param {(s: Song) => string} keyOf @returns {Song[][]} */
function _together(list, keyOf) {
  /** @type {Map<string, Song[]>} */
  const by = new Map();
  for (const s of list) { const k = keyOf(s), own = by.get(k); if (own) own.push(s); else by.set(k, [s]); }
  return [...by.values()];
}

/**
 * A filter any caller or restored snapshot hands in, reduced to the known
 * keys with bounded string values. `{}` means every song.
 * @param {unknown} value @returns {SongFilter}
 */
export function normalizeSongFilter(value) {
  /** @type {any} */
  const out = {};
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const k of FILTER_KEYS) {
      const v = _str(/** @type {any} */ (value)[k], 120);
      if (v) out[k] = v;
    }
  }
  return out;
}

/**
 * Does a song sound like this: one of its two sounds, or (Spanish, Instrumental, and the tags an older build saved in a
 * queue) what its tags, its language or its delivery say.
 * @param {Song} s @param {string} style
 */
export function songSounds(s, style) {
  if (isGenre(style)) return s.g === style || s.g2 === style;
  return s.st.indexOf(style) >= 0 || s.dl === style || (style === 'spanish' && s.lang === 'es');
}

/** Song-level predicates of a filter (style, letter, language, delivery). @param {Song} s @param {SongFilter} f */
function _songMatches(s, f) {
  if (!_visible(s)) return false;
  if (f.style && !songSounds(s, f.style)) return false;
  if (f.letter && !(s.src.k === 'letter' && s.src.id === f.letter && _shown(s.src))) return false;
  if (f.lang && s.lang !== f.lang) return false;
  if (f.dl && s.dl !== f.dl) return false;
  return true;
}

/** Family-level predicates (collection, family, words). @param {SongFamily} fam @param {SongFilter} f */
function _familyMatches(fam, f) {
  if (f.col && fam.col !== f.col) return false;
  if (f.family && fam.id !== f.family) return false;
  if (f.q) {
    const q = f.q.toLowerCase();
    const hay = [fam.t].concat(versionsOf(fam).map((s) => s.t + ' ' + s.v + ' ' + (s.cr || ''))).join(' ').toLowerCase();
    if (hay.indexOf(q) < 0) return false;
  }
  return true;
}

/** @param {SongFamily} fam @param {SongFilter} f @returns {Song[]} */
function _matchingVersions(fam, f) {
  return versionsOf(fam).filter((s) => _songMatches(s, f));
}

/**
 * Families with at least one visible version the filter admits, in catalog order.
 * @param {unknown} filter @returns {SongFamily[]}
 */
export function familiesFor(filter) {
  const f = normalizeSongFilter(filter);
  return families().filter((fam) => _familyMatches(fam, f) && _matchingVersions(fam, f).length > 0);
}

/**
 * Does this song sing the letter's or the scripture's own words, verbatim
 * (catalog-schema.md "verbatim gate", Corbin 2026-09-25)? False for an
 * interpretation, for a song not judged yet, and for any row of an older
 * catalog that has no `vs`.
 * @param {Song | null | undefined} song @returns {boolean}
 */
export function isVerbatimSong(song) {
  return !!song && song.vs === true;
}

/**
 * The songs made from one letter (`volKey:letterId`), medium or high
 * confidence only — low is never shown (README §1.4), closest to the Word
 * first, a title's versions together.
 *
 * `{ verbatim: true }`: only the recordings that SING the letter's own words, all of them versions of one song whatever
 * their titles (takesOf): what "Hear it sung" plays, in the order it plays them, and what the letter's card shows. A voice
 * that reads the letter over music is not singing it (Corbin 2026-12-23, Letter 63: "Hear it sung is actually just the
 * audio recording for this letter"): those come with `{ verbatim: true, spoken: true }` instead, and only those.
 * @param {unknown} letterKey @param {{ verbatim?: boolean, spoken?: boolean }} [opts] @returns {Song[]}
 */
export function songsForLetter(letterKey, opts) {
  if (typeof letterKey !== 'string' || !letterKey || !_catalog) return [];
  if (opts && opts.verbatim) return (_catalog.takes.get(['letter', letterKey, opts.spoken ? 'read' : 'sung', 'en'].join(' ')) || []).slice();
  const f = { letter: letterKey };
  // One Letter's songs, closest to the Word first (Corbin 2026-12-02), then A to Z.
  return _flat(familiesFor(f).flatMap((fam) => _rows(fam, _matchingVersions(fam, f))).sort(_byWord));
}

/**
 * What a song's words are (catalog-schema.md `bs`, songs-sort 2026-11-27): one of BASES, or '' when the catalog does
 * not say. An older catalog with no `bs` still names the songs the verbatim gate passed for a shown Letter as
 * 'letter-words' (what "Hear it sung" already claims), and nothing else.
 * @param {Song | null | undefined} song @returns {string}
 */
export function basisOf(song) {
  if (!song) return '';
  if (song.bs) return song.bs;
  return isVerbatimSong(song) && song.src.k === 'letter' && _shown(song.src) ? 'letter-words' : '';
}

/** Spoken rather than sung: `dv` 'spoken-music' or 'spoken', else (an older catalog) `dl`. @param {Song} song */
export function isSpokenSong(song) {
  return song.dv ? song.dv.indexOf('spoken') === 0 : song.dl === 'spoken';
}

/**
 * The sorted sets the Songs hub offers as playlists, closest to the Word first (Corbin 2026-12-02: "the most important
 * (based strictly on the word, then the word with music, hybrids, etc) surfaced immediately and just regular flock
 * songs later down"; Timothy's asks in #music-and-videos, 11-27 and 11-28: the songs that use the Letters' and the
 * Bible's actual words, the spoken ones, and the hybrids he approved). Each sorted song is on exactly ONE of them
 * (songTier), so the playlists, their ready-made zips and Download everything never hold a song twice. They read only
 * the catalog's own fields (bs, bs2, dv), so a corrected catalog fills them with no app build. This is the one place
 * that says what a set holds:
 *   words      a Letter's own words, sung (a song that also sings Scripture's words is here too)
 *   spoken     a Letter's or Scripture's own words, spoken over music
 *   scripture  Scripture's own words, sung
 *   partly     the hybrids: the maker's own song quoting a Letter, or Scripture (bs and bs2)
 *   about      about one Letter, in the maker's own words (bs letter-inspired)
 *   inspired   inspired by the Letters in general (bs inspired)
 *   passage    about a Bible passage (bs bible-inspired)
 *   originals  the flock's own words (bs original)
 *   prayers    the flock's prayers (bs prayer)
 *   unsorted   nothing decided it yet (bs unsorted): never shown as any of the above, and not offered on the hub
 *   maker:<cr> one maker's credited songs, closest to the Word first
 * and 'only', which is words, spoken and scripture together: the Lord's Word only, nothing added.
 */
export const SONG_SETS = Object.freeze(['words', 'spoken', 'scripture', 'partly', 'about', 'inspired', 'passage', 'originals', 'prayers', 'unsorted']);
/** Sets an older build offered, still read for a playlist kept then or a ?songs= link shared then, never offered or
 *  zipped again: 'bible' held Scripture's words and the songs about a passage together (songs-sort, 11-27 to 12-01). */
const LEGACY_SETS = Object.freeze(['bible']);
/** The set a song files under by a basis that is not the Word's own words. @type {Record<string, string>} */
const BASIS_SET = Object.freeze({ 'letter-inspired': 'about', inspired: 'inspired', 'bible-inspired': 'passage',
  original: 'originals', prayer: 'prayers', unsorted: 'unsorted' });
const MAKER = 'maker:';
/** The Lord's Word only: the sets whose every word is a Letter's or Scripture's (HollyluYah, 2026-12-03: "How do we find
 *  Letter song's that are The Lord's Word only?"). A set to open, play, keep and share; no zip of its own, for its three
 *  parts have theirs. */
const WORD_ONLY = 'only';
const ONLY_SETS = Object.freeze(['words', 'spoken', 'scripture']);
/** The lists that cut across the sorted sets (Songs, 12-24): the Word-only songs two or more people have each made their
 *  own way, every song, the recordings that came without a name, and one sound ('snd:rock'). Kept and shared by these
 *  keys like the rest; none has a zip. */
const CROSS_SETS = Object.freeze(['several', 'all', 'noname']);
const SOUND = 'snd:';

/** Is this basis the Word's own words, a Letter's or Scripture's? @param {string} b */
const _isWord = (b) => b === 'letter-words' || b === 'bible-words';

/**
 * The one set (SONG_SETS) a song is on, or '' when the catalog does not sort it. A song whose two bases are the Word's
 * own words and the maker's own words is a hybrid ('partly'), whichever of the two leads; the Word's own words go by
 * delivery (spoken), then by whose words they are (a Letter's before Scripture's). An older catalog with no bs names
 * only the songs the verbatim gate passed for a shown Letter (basisOf).
 * @param {Song | null | undefined} song @returns {string}
 */
export function songTier(song) {
  if (!song) return '';
  let b = basisOf(song);
  let b2 = song.bs2 || '';
  if (b === 'unsorted' && b2) { b = b2; b2 = ''; }
  if (!b) return '';
  if (b2 && _isWord(b) !== _isWord(b2)) return 'partly';
  if (_isWord(b)) {
    if (isSpokenSong(song)) return 'spoken';
    return b === 'letter-words' || b2 === 'letter-words' ? 'words' : 'scripture';
  }
  return Object.prototype.hasOwnProperty.call(BASIS_SET, b) ? BASIS_SET[b] : '';
}

/** Is this a set this build knows: one of SONG_SETS, an older build's, or 'maker:<name>'? @param {unknown} name @returns {boolean} */
export function isSongSet(name) {
  return typeof name === 'string' && (SONG_SETS.indexOf(name) >= 0 || name === WORD_ONLY || LEGACY_SETS.indexOf(name) >= 0
    || CROSS_SETS.indexOf(name) >= 0 || /^snd:[a-z-]{2,24}$/.test(name)
    || (name.indexOf(MAKER) === 0 && name.length > MAKER.length && name.length <= 90));
}

/**
 * A playlist key (what keeping, ?songs= links and ready-made zips name): a set ('words', 'maker:<cr>'), a volume
 * ('col:<vol>') or a volume's split ('col:<vol>:words' | 'col:<vol>:about').
 * @param {unknown} key @returns {boolean}
 */
export function isPlaylistKey(key) {
  if (typeof key !== 'string') return false;
  if (key.indexOf('col:') !== 0) return isSongSet(key);
  const [col, split, extra] = key.slice(4).split(':');
  return OWN_LETTER_COLS.indexOf(col) >= 0 && (split === undefined || split === 'words' || split === 'about') && extra === undefined;
}

/** A playlist's ready-made zip, or null. @param {unknown} key @returns {SongZip | null} */
export function zipOf(key) {
  return _catalog && typeof key === 'string' && Object.prototype.hasOwnProperty.call(_catalog.zips, key) ? _catalog.zips[key] : null;
}

/** Is a song in set `name`? Its tier, its maker, or (an older build's 'bible') either Bible basis. @param {string} name @param {Song} s */
function _inSet(name, s) {
  if (name.indexOf(MAKER) === 0) return s.cr === name.slice(MAKER.length);
  if (name === 'all') return true;
  if (name === 'noname') return !s.cr;
  if (name.indexOf(SOUND) === 0) return songSounds(s, name.slice(SOUND.length));
  if (name === WORD_ONLY) return ONLY_SETS.indexOf(songTier(s)) >= 0;
  if (name === 'bible') return [basisOf(s), s.bs2].some((b) => b === 'bible-words' || b === 'bible-inspired');
  return songTier(s) === name;
}

/** The basis a volume's split asks for: 'words' letter-words, 'about' letter-inspired, else '' (every song). @param {unknown} split */
function _splitBasis(split) {
  return split === 'words' ? 'letter-words' : split === 'about' ? 'letter-inspired' : '';
}

/**
 * The small mark on a hybrid's row and page (songTier 'partly'): "Partly the Letter's words" when its quoted words are
 * a Letter's, "Partly Bible words" when they are Scripture's; '' for any other song.
 * @param {Song | null | undefined} s @returns {string}
 */
export function songMixLabel(s) {
  if (!s || songTier(s) !== 'partly') return '';
  return s.bs === 'letter-words' || s.bs2 === 'letter-words' ? 'Partly the Letter’s words' : 'Partly Bible words';
}

/* ── the order of a list (Corbin 2026-12-02: "the sorting is also just sort of, poor") ───────────────────
   Every list of songs reads in one order, the same in the app and in a playlist's ready-made zip (the publisher's
   members come from songsForKey): closest to the Word first (a maker's songs, a search: the hub's set order), then
   where its words come from (a Letter in reading order, Scripture in canon order), then its title A to Z, a title
   that opens with a number after those that open with a word. A family's versions stay together. */

/** The rank of a set's songs in a mixed list: the hub's order. @type {Record<string, number>} */
const TIER_RANK = Object.freeze(Object.fromEntries(SONG_SETS.map((name, i) => [name, i])));
/** The books of the Bible in canon order, as a source key names them ('psalms:23', '1samuel:2', 'matthew-plain:5'). */
const BOOK_ORDER = BIBLE_BOOKS.map(([id]) => id.replace(/-plain$/, ''));
const LEAD_MARKS = /^[^\p{L}\p{N}]+/u;
const OPENS_NUMBER = /^\p{N}/u;
const _collator = typeof Intl !== 'undefined' && typeof Intl.Collator === 'function'
  ? new Intl.Collator('en', { numeric: true, sensitivity: 'base' }) : null;
/** Each collection's Letters by id, kept while the registry hands back the same list. @type {Map<string, { arr: unknown[], at: Map<string, number> }>} */
const _letterIdx = new Map();

/**
 * A Letter's place in its collection, from the app's registry (COL_BY_KEY, colLetterArr) once the letters have
 * loaded, its opening page first (0); -1 before that (a volume's songs then file A to Z). The publisher's zips build the same registry from the
 * shipped Letters (FlockSync songs_sets_members.mjs), so a zip numbers its songs as Play all plays them.
 * @param {string} col @param {string} id @returns {number}
 */
function _letterAt(col, id) {
  const letters = lettersOfKey(col);
  if (!Array.isArray(letters) || !letters.length) return -1;
  let idx = _letterIdx.get(col);
  if (!idx || idx.arr !== letters) {
    /** @type {Map<string, number>} */
    const at = new Map();
    [openingOf(collectionOf(col)), ...letters].forEach((l, i) => { if (l && typeof l.id === 'string' && !at.has(l.id)) at.set(l.id, i); });
    idx = { arr: letters, at };
    _letterIdx.set(col, idx);
  }
  const i = idx.at.get(id);
  return typeof i === 'number' ? i : -1;
}

/**
 * Where a family's words come from, as a sort key: [0, collection, Letter] for a shown Letter (the collections in
 * reading order), [1, book, chapter] for Scripture, [2, 0, 0] for none.
 * @param {SongFamily} fam @param {Song | undefined} lead @returns {number[]}
 */
function _textPos(fam, lead) {
  return _srcPos(_shown(fam.src) ? fam.src : lead && _shown(lead.src) ? lead.src : null);
}

/** @param {SongFamily['src'] | null} src @returns {number[]} */
function _srcPos(src) {
  if (!src || (src.k !== 'letter' && src.k !== 'bible')) return [2, 0, 0];
  const cut = src.id.indexOf(':');
  const head = cut > 0 ? src.id.slice(0, cut) : src.id;
  const tail = cut > 0 ? src.id.slice(cut + 1) : '';
  if (src.k === 'letter') {
    const c = OWN_LETTER_COLS.indexOf(head);
    const at = _letterAt(head, tail);
    return [0, c >= 0 ? c : OWN_LETTER_COLS.length, at >= 0 ? at : 1e6];
  }
  const book = BOOK_ORDER.indexOf(head.replace(/-plain$/, ''));
  return [1, book >= 0 ? book : BOOK_ORDER.length, Number.parseInt(tail, 10) || 0];
}

/** A title as it files: the marks before its first letter or number dropped ("_The Origin of Life_" files under T). @param {string} t */
const _fileTitle = (t) => String(t || '').replace(LEAD_MARKS, '');

/** A to Z by title; a title that opens with a number (or has no word at all) after those that open with a word. @param {string} a @param {string} b */
function _byTitle(a, b) {
  const x = _fileTitle(a);
  const y = _fileTitle(b);
  const nx = !x || OPENS_NUMBER.test(x);
  const ny = !y || OPENS_NUMBER.test(y);
  if (nx !== ny) return nx ? 1 : -1;
  if (_collator) return _collator.compare(x, y);
  const lx = x.toLowerCase();
  const ly = y.toLowerCase();
  return lx < ly ? -1 : lx > ly ? 1 : 0;
}

/** @typedef {{ fam: SongFamily, list: Song[], rank: number, pos: number[], top: Song, at: number }} SongRows  a row of a list:
 *  a family's songs, or those of them that are one song; `top`, `at`: the first of all its versions (takesOf), and how far down them it stands */

/** A family's songs in a list, a row for each song they are (bySong). @param {SongFamily} fam @param {Song[]} songs @returns {SongRows[]} */
function _rows(fam, songs) {
  return bySong(songs).map((list) => {
    const tier = songTier(list[0]), all = takesOf(list[0]);
    return { fam, list, rank: Object.prototype.hasOwnProperty.call(TIER_RANK, tier) ? TIER_RANK[tier] : SONG_SETS.length, pos: _textPos(fam, list[0]), top: all[0], at: all.indexOf(list[0]) };
  });
}

/** @param {number[]} a @param {number[]} b */
function _byPos(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

/** A to Z; one Letter's versions, each by a name of its own, together and as its card has them: the whole Letter before a part. @param {SongRows} a @param {SongRows} b */
const _bySong = (a, b) => _byTitle(a.top.t, b.top.t) || (a.top.id < b.top.id ? -1 : a.top.id > b.top.id ? 1 : a.at - b.at);
/** A set, a maker, a search: closest to the Word, then the source, then the title. @param {SongRows} a @param {SongRows} b */
const _byWord = (a, b) => a.rank - b.rank || _byPos(a.pos, b.pos) || _bySong(a, b);
/** A volume: its Letters in reading order, each Letter's songs closest to the Word first. @param {SongRows} a @param {SongRows} b */
const _byLetter = (a, b) => _byPos(a.pos, b.pos) || a.rank - b.rank || _bySong(a, b);

/** @param {SongRows[]} rows @returns {Song[]} */
function _flat(rows) {
  /** @type {Song[]} */
  const out = [];
  for (const r of rows) for (const s of r.list) out.push(s);
  return out;
}

/**
 * Families closest to the Word first, then where their words come from, then A to Z (a search, a style's songs).
 * A family with no visible version drops out.
 * @param {SongFamily[]} fams @returns {SongFamily[]}
 */
export function rankFamilies(fams) {
  /** @type {SongRows[]} */
  const rows = [];
  for (const fam of Array.isArray(fams) ? fams : []) {
    const lead = featuredOf(fam);
    if (lead) rows.push(..._rows(fam, [lead]));
  }
  return rows.sort(_byWord).map((r) => r.fam);
}

/** The songs of the Lord's Word that two or more people sing, whatever each calls it: all the versions of each. @returns {Song[][]} */
export function songsBySeveral() {
  const named = (/** @type {Song[]} */ list) => new Set(list.map((s) => s.cr).filter(Boolean)).size;
  return _together(songs().filter((s) => _visible(s) && isWordOnly(s) && !isSpokenSong(s)), _takeKey).map((l) => takesOf(l[0])).filter((l) => named(l) > 1)
    .sort((a, b) => _byPos(_srcPos(a[0].src), _srcPos(b[0].src)));
}

/**
 * The visible songs of one set in its order (above), a title's versions together and in theirs. [] for a set
 * this build does not know, or before the catalog loads.
 * @param {unknown} name @returns {Song[]}
 */
export function songsInSet(name) {
  if (!isSongSet(name)) return [];
  const key = /** @type {string} */ (name);
  if (key === 'several') return songsBySeveral().flat();
  /** @type {SongRows[]} */
  const rows = [];
  for (const fam of families()) rows.push(..._rows(fam, versionsOf(fam).filter((x) => _inSet(key, x))));
  // Every song stands in the catalog's own order, the one a queue of all of them plays (songQueue). The Lord's Word only
  // goes through the Letters in reading order, a Letter's sung and spoken songs together.
  return _flat(key === 'all' ? rows : rows.sort(key === WORD_ONLY ? _byLetter : _byWord));
}

/**
 * The makers the catalog names (`cr`: the maker of every song whose maker is known) with how many songs
 * (families) each has shown, most first.
 * @returns {{ name: string, n: number }[]}
 */
export function songMakers() {
  /** @type {Map<string, Set<string>>} */
  const by = new Map();
  for (const fam of families()) {
    for (const s of versionsOf(fam)) {
      if (!s.cr) continue;
      const set = by.get(s.cr) || new Set();
      set.add(fam.id);
      by.set(s.cr, set);
    }
  }
  return Array.from(by, ([name, fams]) => ({ name, n: fams.size }))
    .sort((x, y) => y.n - x.n || x.name.localeCompare(y.name));
}

/**
 * One volume's songs split by what their words are (the volume page's chips): 'words' the Letter's own words
 * (sung or spoken, a hybrid too), 'about' about the Letter in the maker's words; anything else gives every visible
 * version. Its Letters in reading order, each Letter's songs closest to the Word first, a family's versions together.
 * @param {unknown} col @param {unknown} split @returns {Song[]}
 */
export function songsInVolume(col, split) {
  if (typeof col !== 'string' || !col) return [];
  const want = _splitBasis(split);
  /** @type {SongRows[]} */
  const rows = [];
  for (const fam of families()) {
    const list = versionsOf(fam).filter((s) => songVolume(s) === col).filter((s) => !want || basisOf(s) === want || s.bs2 === want);
    rows.push(..._rows(fam, list).map((r) => ({ ...r, pos: _srcPos(r.list[0].src) })));
  }
  return _flat(rows.sort(_byLetter));
}

/**
 * A kept playlist's songs by its key (audio library songSets): a set ('words', 'maker:<cr>'), a volume
 * ('col:<vol>') or a volume's split ('col:<vol>:words' | 'col:<vol>:about'). `one`: only each family's lead, what
 * Play all plays; else every version. [] for a key this build does not read.
 * @param {unknown} key @param {boolean} one @returns {Song[]}
 */
export function songsForKey(key, one) {
  if (typeof key !== 'string') return [];
  /** @type {Song[]} */
  let list;
  if (key.indexOf('col:') === 0) {
    const [col, split] = key.slice(4).split(':');
    list = split && split !== 'words' && split !== 'about' ? [] : songsInVolume(col, split || 'all');
  } else list = songsInSet(key);
  return one ? leadsOf(list) : list;
}

/** What a song is called: by its family's name with its versions, alone by its own, as on its page; those in another language
 *  than that name by the name their first has. @param {Song} song @returns {string} */
export function songTitle(song) {
  const fam = familyById(song.f), all = versionsOf(fam);
  if (!fam || !fam.t || all.length < 2) return song.t;
  return all[0].lang === song.lang ? fam.t : (all.find((s) => rowKeyOf(s) === rowKeyOf(song)) || song).t;
}

/** The first of each song of a list (bySong). @param {Song[]} list @returns {Song[]} */
export function leadsOf(list) {
  return bySong(list).map((l) => l[0]);
}

/**
 * Songs of a kept playlist that joined the catalog after it was kept: first seen (`fs`) on a later day than `at`.
 * What "Keep new songs as they join" keeps, and what the Kept list offers when it is off.
 * @param {Song[]} list @param {number} at @returns {Song[]}
 */
export function joinedSince(list, at) {
  if (!(at > 0)) return [];
  const day = new Date(at).toISOString().slice(0, 10);
  return list.filter((s) => !!s.fs && s.fs.slice(0, 10) > day);
}

/** What a song sounds like, in a word: "Rock". '' when nobody knows. @param {Song | null | undefined} song @returns {string} */
export function songSound(song) {
  return song && isGenre(song.g) ? GENRES[song.g] : '';
}

/** Is every word of this song the Lord's, a Letter's or Scripture's, nothing added? @param {Song | null | undefined} song */
export function isWordOnly(song) {
  return !!song && ONLY_SETS.indexOf(songTier(song)) >= 0;
}

/** A letter collection's name from the app's registry, or ''. @param {string} col */
function _volumeLabel(col) {
  const reg = /** @type {any} */ (globalThis).COL_BY_KEY;
  const entry = col && reg && typeof reg.get === 'function' ? reg.get(col) : null;
  return (entry && typeof entry.label === 'string' && entry.label) || '';
}

/** The shelf each sorted basis names (a Letter's songs name their volume instead). */
const BASIS_SHELVES = Object.freeze({
  'bible-words': COL_LABELS.bible,
  'bible-inspired': COL_LABELS.bible,
  inspired: COL_LABELS.inspired,
  original: COL_LABELS.originals,
  prayer: COL_LABELS.prayers,
});

/**
 * The shelf a song sits on, for a row's line, a menu and the media card: by its sorted basis (bs), so a song
 * filed under one collection and sorted as another says what it was sorted as (hub 11-28). A Letter's words or a
 * song about a Letter names its volume; Not sorted yet names nothing (''). A catalog with no bs keeps the old
 * rule: the family's collection.
 * @param {Song | null | undefined} song @returns {string}
 */
export function songShelfLabel(song) {
  if (!song) return '';
  const fam = familyById(song.f);
  const col = fam ? fam.col : '';
  if (song.bs) {
    if (song.bs === 'letter-words' || song.bs === 'letter-inspired') return _volumeLabel(songVolume(song) || col);
    return Object.prototype.hasOwnProperty.call(BASIS_SHELVES, song.bs) ? BASIS_SHELVES[/** @type {keyof typeof BASIS_SHELVES} */ (song.bs)] : '';
  }
  if (col && Object.prototype.hasOwnProperty.call(COL_LABELS, col)) return COL_LABELS[/** @type {keyof typeof COL_LABELS} */ (col)];
  return _volumeLabel(col);
}

/**
 * The media card's album line: the song's shelf, or the app's own name for them where it has none.
 * @param {Song | null | undefined} song @returns {string}
 */
export function songAlbumLabel(song) {
  return songShelfLabel(song) || DEFAULT_ALBUM;
}

/* ── order ────────────────────────────────────────────────────────────── */

/** mulberry32: a tiny, well-mixed 32-bit PRNG — the same seed is the same order on every device. */
function _rng(seed) {
  let a = (Number(seed) >>> 0) || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A seeded Fisher–Yates shuffle (a new array; the input is untouched).
 * @template T @param {T[]} list @param {number} seed @returns {T[]}
 */
export function seededShuffle(list, seed) {
  const out = list.slice();
  const next = _rng(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    const tmp = out[i]; out[i] = out[j]; out[j] = tmp;
  }
  return out;
}

/** How likely a thumbs-down song is to come early, against 1 for any other (sy4-3 slice 5). */
export const SONG_DOWN_WEIGHT = 0.2;
/** How many thumbs-down ids a queue descriptor carries. */
const DOWN_MAX = 500;

/**
 * A seeded shuffle that plays this device's thumbs-down songs LESS (Corbin 2026-10-22: a thumbs-down "only lowers that
 * song in this device's own shuffle"): each item draws u in [0,1) from the seed and sorts by u^(1/w) (the
 * Efraimidis-Spirakis weighted order), w = 1, or SONG_DOWN_WEIGHT for a thumbs-down song, so one tends to come late
 * but can still come. With none in the list it is exactly seededShuffle. Same seed, same order.
 * @template T @param {T[]} list @param {number} seed @param {(item: T) => boolean} isDown @returns {T[]}
 */
export function weightedShuffle(list, seed, isDown) {
  if (!list.some(isDown)) return seededShuffle(list, seed);
  const next = _rng(seed);
  return list
    .map((item, i) => ({ item, i, k: Math.pow(next(), isDown(item) ? 1 / SONG_DOWN_WEIGHT : 1) }))
    .sort((a, b) => b.k - a.k || a.i - b.i)
    .map((x) => x.item);
}

/**
 * The thumbs-down ids a queue descriptor carries (captured when the shuffle is made, so a rebuild at boot orders the
 * queue exactly as it was played), as a Set; null for none. @param {unknown} down @returns {Set<string> | null}
 */
export function cleanDownIds(down) {
  if (!Array.isArray(down)) return null;
  const out = new Set();
  for (const id of down) { if (isSongId(id)) out.add(id); if (out.size >= DOWN_MAX) break; }
  return out.size ? out : null;
}

/**
 * Begin a list at the song the listener chose. The chosen song takes its own
 * SLOT — itself, or, in a list of one version of each song, that of its song
 * (a listener who chose take 6 hears take 6, not the featured take as well). A
 * shuffled list opens on it; a plain list is FORWARD-ONLY from its slot, the
 * rule every other queue in the player keeps.
 * @param {Song[]} list @param {string} startId @param {boolean} shuffled @param {boolean} one @param {boolean} [wrap]
 * @returns {Song[]}
 */
function _fromStart(list, startId, shuffled, one, wrap) {
  const start = startId ? songById(startId) : null;
  if (!_visible(start)) return list;
  const s = /** @type {Song} */ (start);
  const at = one ? placeIn(list, s) : list.findIndex((x) => x.id === s.id);
  if (shuffled) return [s].concat(list.filter((_x, i) => i !== at));
  if (at < 0) return [s].concat(list);
  // `wrap`: the whole list, rotated to begin here, the songs before it coming after the last (Shuffle off keeps
  // every song it had; sweep n3-01). Otherwise forward-only.
  return [s].concat(list.slice(at + 1), wrap ? list.slice(0, at) : []);
}

/**
 * The listener's version choices in a described queue: {catalog version id: chosen version id}, kept only where
 * both are real songs (songQueue asks whether they are versions of one). At most 50.
 * @param {unknown} swaps @returns {Record<string, string> | null}
 */
export function cleanSongSwaps(swaps) {
  if (!swaps || typeof swaps !== 'object' || Array.isArray(swaps)) return null;
  /** @type {Record<string, string>} */
  const out = {};
  let n = 0;
  for (const [from, to] of Object.entries(/** @type {Record<string, unknown>} */ (swaps))) {
    if (n >= 50) break;
    if (!isSongId(from) || !isSongId(to) || from === to) continue;
    out[from] = /** @type {string} */ (to);
    n++;
  }
  return n ? out : null;
}

/**
 * THE order of a songs queue, from its compact descriptor — the one function
 * a fresh playSongs and the boot rebuild both call, so they cannot disagree.
 *   ids      an explicit list, ALREADY in play order (a shuffle of ids is
 *            applied once, when the queue is made, and the ids stored as
 *            played); hidden and unknown ids drop out.
 *   filter   otherwise: every admitted version, family by family, featured
 *            first — or, with `one`, ONE version of each song (bySong: the featured
 *            one, or the first the filter admits), which is what "Shuffle all
 *            songs" plays so 912 different songs come before any repeat.
 *   shuffle  a seeded permutation (`seed`) of that same list. Turning shuffle
 *            on or off reorders a queue; it never changes which songs are in it.
 *   startKey `song:<id>` the queue begins at (see _fromStart).
 *   wrap     with startKey and no shuffle: the whole list rotated to begin there (what Shuffle off asks).
 *   swaps    {catalog version id: chosen version id}: the listener's version switches in a one-take-per-song queue.
 *   down     the thumbs-down ids when the shuffle was made: they come later (weightedShuffle).
 * @param {{ ids?: unknown, filter?: unknown, one?: unknown, shuffle?: unknown, seed?: unknown, startKey?: unknown, wrap?: unknown, swaps?: unknown, down?: unknown } | null | undefined} desc
 * @returns {Song[]}
 */
export function songQueue(desc) {
  const d = desc || {};
  const startId = songIdOfKey(d.startKey);
  if (Array.isArray(d.ids)) {
    const seen = new Set();
    /** @type {Song[]} */
    const list = [];
    for (const id of d.ids) {
      const s = songById(id);
      if (_visible(s) && !seen.has(id)) { seen.add(id); list.push(/** @type {Song} */ (s)); }
    }
    return _fromStart(list, startId, false, false);
  }
  const f = normalizeSongFilter(d.filter);
  const one = !!d.one;
  /** @type {Song[]} */
  let list = [];
  for (const fam of familiesFor(f)) {
    const versions = _matchingVersions(fam, f);
    list.push(...(one ? leadsOf(versions) : versions));
  }
  if (d.shuffle) {
    const down = cleanDownIds(d.down);
    list = down ? weightedShuffle(list, Number(d.seed) >>> 0, (s) => down.has(s.id)) : seededShuffle(list, Number(d.seed) >>> 0);
  }
  const ordered = _fromStart(list, startId, !!d.shuffle, one, !!d.wrap);
  // Swaps apply to the queue as ordered, so the start and its horizon are the catalog's; only a one-take-per-song
  // queue carries them (any other switch makes the queue an explicit list; refutation of s2r M1/M2).
  const swaps = one ? cleanSongSwaps(d.swaps) : null;
  if (!swaps) return ordered;
  return ordered.map((s) => {
    const to = swaps[s.id] ? songById(swaps[s.id]) : null;
    return to && _visible(to) && areTakes(to, s) ? /** @type {Song} */ (to) : s;
  });
}

/**
 * A song as a player Track. Cover, lyrics, letter and duration are looked up
 * by id from the catalog; they never ride the Track (normalizeAudioTrack would
 * drop them). Null when the song has no playable URL.
 * @param {Song | null | undefined} song
 * @returns {{ key: string, title: string, sub: string, url: string, readerCode: string, partLabel: string | null } | null}
 */
export function songTrack(song) {
  const url = song ? songAssetUrl(song) : '';
  if (!song || !url) return null;
  return { key: SONG_KEY_PREFIX + song.id, title: song.t, sub: songAlbumLabel(song), url, readerCode: '', partLabel: song.v || null };
}

/** Test seam: forget the loaded catalog. */
export function _resetSongCatalogForTests() {
  _catalog = null;
  _loadPromise = null;
  _error = false;
  _version++;   // never back to a number something was worked out for (song-places.js once)
  _listeners.clear();
  _checkedAt = 0;
  _lastFailed = false;
  _adoptedPrint = '';
  _recheck = null;
  _sung = null;
  _gen++;
  if (_unlisten) { _unlisten(); _unlisten = null; }
}

/** The one catalog store; some screens read it as the `SongCatalog` global (_entry-d.js). */
export const SongCatalog = {
  get loaded() { return !!_catalog; },
  get error() { return _error; },
  /** @param {() => void} cb @returns {() => void} */
  subscribe(cb) { _listeners.add(cb); return () => { _listeners.delete(cb); }; },
  getVersion() { return _version; },
  /** The publisher's version stamp of the loaded catalog, or ''. */
  catalogVersion() { return _catalog ? _catalog.version : ''; },
  /** Which file of the songs' words goes with the loaded catalog (song-lines.js), or ''. */
  wordsId() { return _catalog ? _catalog.words : ''; },
  load: loadSongCatalog,
  songs,
  /** How many songs there are, as the lists count them (bySong). @returns {number} */
  count() { return _catalog ? _catalog.n : 0; },
  families,
  readings() { return _catalog ? _catalog.readings : []; },
  styles() { return _catalog ? _catalog.styles : {}; },
  songById,
  familyById,
  familiesFor,
  versionsOf,
  featuredOf,
  takesOf,
  songsForLetter,
  songsComing,
  songVolume,
  songTitle,
  songsForKey,
  leadsOf,
  joinedSince,
  songMakers,
  isPlaylistKey,
  zipOf,
  songTier,
  rankFamilies,
  songMixLabel,
  songSounds,
  isWordOnly,
  isSpokenSong,
  isVerbatimSong,
  songShelfLabel,
  songAssetUrl,
};
