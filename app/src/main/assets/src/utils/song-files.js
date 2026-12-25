/* ═══════════════════════════════════════════════════════════════════════
   song-files — "Download the files" (songs-sort, Corbin 2026-11-28: "download
   independently of app, more intuitively in our app than any online drive is")
   ═══════════════════════════════════════════════════════════════════════
   Keep (song-keep.js) puts songs in the app so they play with no signal.
   This puts real MP3 files on the phone or computer, named "Title - Maker.mp3",
   that play in any music player and can be passed on.

   A list goes as the publisher's ready-made zip (catalog `zips`): a plain link the
   browser downloads and resumes itself. In the Android app a tapped https link
   opens the phone's browser (MainActivity shouldOverrideUrlLoading -> ACTION_VIEW),
   which does the same. A list with no zip has no files to offer (Songs' Download
   shows only what is there). One song goes by itself, "Title - Maker.mp3".
   The Android app has no download handler of its own (no DownloadListener), so
   there one song is not offered.
   ═══════════════════════════════════════════════════════════════════════ */

import { SongCatalog } from './song-catalog.js';
import { OfflineAudio } from './offline-audio.js';
import { networkType } from './metered-link.js';

/** What this device can do: 'native' the zips by the phone's browser, 'files' those and a song by itself. @returns {'native' | 'files' | 'none'} */
function availability() {
  if (OfflineAudio.native()) return 'native';
  if (typeof window === 'undefined' || typeof fetch !== 'function' || typeof Blob === 'undefined'
    || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return 'none';
  return 'files';
}

/**
 * What to do with a zip once it is in Downloads, true on this device: phones open it in their Files app (Android's
 * Files offers Extract, iPhone's unpacks on a tap), Windows extracts from the right-click menu, a Mac on a
 * double-click. `each`: said of several files. @param {boolean} [each] @returns {string}
 */
export function unpackWords(each = false) {
  const it = each ? 'each' : 'it';
  const nav = typeof navigator !== 'undefined' ? /** @type {any} */ (navigator) : {};
  const ua = String(nav.userAgent || '');
  const plat = String((nav.userAgentData && nav.userAgentData.platform) || nav.platform || '');
  if (OfflineAudio.native() || /Android|iPhone|iPad|iPod/i.test(ua) || (/Mac/i.test(plat) && nav.maxTouchPoints > 1)) {
    return 'Open ' + it + ' in your Files app to unpack the songs';
  }
  if (/Win/i.test(plat) || /Windows/i.test(ua)) return 'Right-click ' + it + ' and choose Extract All to unpack the songs';
  return 'Double-click ' + it + ' to unpack the songs';
}

/** Characters no file system takes in a name (control characters among them). */
// eslint-disable-next-line no-control-regex -- control characters are exactly what a file name may not hold
const BAD_NAME = /[\\/:*?"<>|\u0000-\u001f]+/g;

/** A name safe on Windows, Android and iOS, at most `max` characters. @param {unknown} s @param {number} [max] */
function safeName(s, max = 120) {
  const t = String(s || '').replace(BAD_NAME, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '');
  return t.length > max ? t.slice(0, max).trim() : t;
}

/**
 * The file name of one song: "Title - Maker.mp3", the maker only where the song carries a credited (consented)
 * name, as the app shows it.
 * @param {{ t?: string, cr?: string | null, id?: string }} song
 */
export function songFileName(song) {
  const title = safeName(song && song.t) || 'Song';
  const maker = safeName(song && song.cr, 60);
  return safeName(title + (maker ? ' - ' + maker : ''), 140) + '.mp3';
}

/* ── state (store contract: subscribe / getVersion) ──────────────────── */

let _version = 0;
/** @type {Set<() => void>} */
const _listeners = new Set();
function _bump() { _version++; for (const cb of Array.from(_listeners)) { try { cb(); } catch { /* a listener's own fault */ } } }

/** One song's download: 'saving' | 'saved' | 'failed'. @type {Map<string, string>} */
const _one = new Map();
/** Click a hidden link: `name` set, the browser saves it under that name (same origin only). @param {string} href @param {string} [name] */
function _click(href, name) {
  const a = document.createElement('a');
  a.href = href;
  if (name) a.download = name;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Hand a Blob to the browser as a download named `name`, then let it go. @param {Blob} blob @param {string} name */
function _saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  _click(url, name);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/** The songs live on the app's own origin (votreader.github.io): a link with a download name saves it straight to
 *  disk, the browser's own download (resumable, nothing held in the page). @param {string} url */
function _sameOrigin(url) {
  try {
    const here = _originForTests || (typeof location !== 'undefined' ? location.origin : '');
    return !!here && new URL(url).origin === here;
  } catch { return false; }
}
/** Test seam: the page's origin (jsdom's location cannot be replaced). */
let _originForTests = '';

/**
 * Save one song as `name`: straight from its URL where it is same-origin, else through a Blob (~5 MB, let go after).
 * @param {any} song @param {string} name @returns {Promise<boolean>}
 */
async function _saveSong(song, name) {
  const url = SongCatalog.songAssetUrl(song);
  if (!url) return false;
  if (_sameOrigin(url)) { _click(url, name); return true; }
  const blob = await _fetchSong(song);
  if (!blob) return false;
  _saveBlob(blob, name);
  return true;
}

/** One song's bytes, or null (offline, refused, cut off). @param {any} song @returns {Promise<Blob | null>} */
async function _fetchSong(song) {
  const url = SongCatalog.songAssetUrl(song);
  if (!url) return null;
  try {
    const res = await fetch(url, { cache: 'force-cache' });
    if (!res.ok) return null;
    return await res.blob();
  } catch { return null; }
}

/** One song as "Title - Maker.mp3" in Downloads. Not offered in the Android app (no download handler). @param {any} song */
async function downloadOne(song) {
  if (!song || !song.id || _one.get(song.id) === 'saving') return;
  const avail = availability();
  if (avail === 'native' || avail === 'none') return;
  _one.set(song.id, 'saving'); _bump();
  const ok = await _saveSong(song, songFileName(song));
  _one.set(song.id, ok ? 'saved' : 'failed'); _bump();
}

/** @param {string} id @returns {'' | 'saving' | 'saved' | 'failed'} */
function stateOfOne(id) {
  return /** @type {any} */ (_one.get(id) || '');
}

/**
 * The publisher's ready-made zip for a playlist key, or null. A set over 1 GB comes in parts (`p`, in order; GitHub
 * caps one file at 2 GiB), `b` and `n` still the totals.
 * @param {string} key @returns {{ u: string, b: number, n: number, at: string, p: { u: string, b: number, n: number }[] } | null}
 */
function zipOf(key) {
  return SongCatalog.zipOf(key);
}

/* ── Download everything (fix-ui-a download-all, Corbin 2026-11-29: "There's no way to download a playlist of
   EVERYTHING, already sorted?") ─────────────────────────────────────────
   The sorted shelves' ready-made zips together hold every sorted song once (a song is on one sorted shelf only:
   SongCatalog.songTier). GitHub caps one file at 2 GiB, so it is several files, not one: each is the shelf's own zip
   (or one of its parts), the same plain link a shelf's own Download uses. The browser owns each download, so
   the app knows only which files it has handed over this session ("started"), never when one lands. */

/**
 * The files of a list of shelves, in their order: a shelf's zip, or each of its parts. A shelf with no zip has none.
 * @param {{ key: string, title: string }[]} shelves
 * @returns {{ id: string, key: string, title: string, part: number, parts: number, u: string, b: number, n: number }[]}
 */
export function everyFile(shelves) {
  /** @type {any[]} */
  const files = [];
  for (const sh of shelves) {
    const z = zipOf(sh.key);
    if (!z) continue;
    const parts = z.p.length ? z.p : [{ u: z.u, b: z.b, n: z.n }];
    parts.forEach((p, i) => files.push({ id: sh.key + '#' + (i + 1), key: sh.key, title: sh.title, part: i + 1, parts: parts.length, u: p.u, b: p.b, n: p.n }));
  }
  return files;
}

/** The file ids handed to the browser this session. @type {Set<string>} */
const _started = new Set();
/** The run of all of them: how far it got, waiting for Wi-Fi, stopped. */
const _all = { busy: false, at: 0, total: 0, waiting: false, stop: false };
/** @type {(() => void) | null} */
let _unwait = null;
/** A breath between files, so a browser that counts rapid downloads asks once (as a shelf's parts). */
const ALL_GAP_MS = 1200;

/** Hand one file to the browser (a tap on its row, or the run). @param {{ id: string, u: string }} f */
function downloadFile(f) {
  if (!f || !f.u) return;
  _click(f.u);
  _started.add(f.id);
  _bump();
}

/**
 * Hand every file not started yet to the browser, one after another. Resolves when the last is handed over or Stop.
 * @param {{ id: string, u: string }[]} files
 */
async function downloadAll(files) {
  if (_all.busy) return;
  stopWaiting();
  const left = files.filter((f) => f && f.u && !_started.has(f.id));
  if (!left.length) return;
  Object.assign(_all, { busy: true, at: 0, total: left.length, stop: false }); _bump();
  for (let i = 0; i < left.length; i++) {
    if (_all.stop) break;
    if (i) await new Promise((r) => setTimeout(r, ALL_GAP_MS));
    if (_all.stop) break;
    _all.at = i + 1;
    downloadFile(left[i]);
  }
  _all.busy = false; _all.stop = false; _bump();
}

/** Stop the run after the file on its way (what is handed over stays with the browser). */
function stopAll() {
  if (_all.busy) { _all.stop = true; _bump(); }
}

/**
 * Wait for Wi-Fi (held4's rule on mobile data): the files start by themselves once the phone is off mobile data,
 * while the app is open. A browser download cannot wait on its own, so this is the app watching the connection.
 * @param {{ id: string, u: string }[]} files
 */
function waitForWifi(files) {
  stopWaiting();
  const nav = typeof navigator !== 'undefined' ? /** @type {any} */ (navigator) : null;
  const conn = nav && (nav.connection || nav.mozConnection || nav.webkitConnection);
  const check = () => { if (networkType() !== 'cellular') void downloadAll(files); };
  const timer = setInterval(check, 30000);
  if (conn && typeof conn.addEventListener === 'function') conn.addEventListener('change', check);
  _unwait = () => {
    clearInterval(timer);
    if (conn && typeof conn.removeEventListener === 'function') conn.removeEventListener('change', check);
  };
  _all.waiting = true; _bump();
}

/** Stop waiting for Wi-Fi. */
function stopWaiting() {
  if (_unwait) { _unwait(); _unwait = null; }
  if (_all.waiting) { _all.waiting = false; _bump(); }
}

/** How Download everything stands: the run, and which files were handed over this session. */
function allState() {
  return { busy: _all.busy, at: _all.at, total: _all.total, waiting: _all.waiting, stopping: _all.stop, started: _started };
}

/** Test seam. */
function _resetForTests(origin = '') {
  _originForTests = origin;
  _one.clear();
  stopWaiting(); _started.clear(); Object.assign(_all, { busy: false, at: 0, total: 0, waiting: false, stop: false });
  _bump();
}

/** The one downloads store ("Download the files"). */
export const SongFiles = {
  /** @param {() => void} cb @returns {() => void} */
  subscribe(cb) { _listeners.add(cb); return () => { _listeners.delete(cb); }; },
  getVersion() { return _version; },
  availability,
  zipOf,
  downloadOne,
  stateOfOne,
  everyFile,
  downloadFile,
  downloadAll,
  stopAll,
  waitForWifi,
  stopWaiting,
  allState,
  _resetForTests,
};
