/* ═══════════════════════════════════════════════════════════════════════
   song-files — "Download the files" (songs-sort, Corbin 2026-11-28: "download
   independently of app, more intuitively in our app than any online drive is")
   ═══════════════════════════════════════════════════════════════════════
   Keep (song-keep.js) puts songs in the app so they play with no signal.
   This puts real MP3 files on the phone or computer, named "Title - Maker.mp3",
   that play in any music player and can be passed on.

   A playlist goes one of three ways, best first:
     zip     the publisher's ready-made zip for the set (catalog `zips`): a plain
             link the browser downloads and resumes itself. In the Android app a
             tapped https link opens the phone's browser (MainActivity
             shouldOverrideUrlLoading -> ACTION_VIEW), which does the same.
     folder  no zip yet, and the browser can write into a folder the person picks
             (desktop Chrome and Edge): each song streams to its file, never held
             whole in the page (Permanent Rule 5); a file already there at its
             full size is skipped, so going on after a dropped signal resumes.
     files   no zip, no folder picker (phones): one song at a time to Downloads
             (~5 MB each in memory, then let go); the songs already saved are
             remembered on this device, so going on skips them.
   The Android app has no download handler of its own (no DownloadListener), so
   there one song or the one-at-a-time way is not offered: that needs a native
   step (DownloadManager), named in the songs-sort DONE.
   ═══════════════════════════════════════════════════════════════════════ */

import { SongCatalog } from './song-catalog.js';
import { OfflineAudio } from './offline-audio.js';
import { networkType } from './metered-link.js';

/** What this device can do. @returns {'native' | 'folder' | 'files' | 'none'} */
function availability() {
  if (OfflineAudio.native()) return 'native';
  if (typeof window === 'undefined' || typeof fetch !== 'function' || typeof Blob === 'undefined'
    || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return 'none';
  if (typeof (/** @type {any} */ (window)).showDirectoryPicker === 'function') return 'folder';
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
 * name, as the app shows it; numbered "07 Title - Maker.mp3" in a playlist, to `width` digits.
 * @param {{ t?: string, cr?: string | null, id?: string }} song @param {number} [n] @param {number} [width]
 */
export function songFileName(song, n = 0, width = 2) {
  const title = safeName(song && song.t) || 'Song';
  const maker = safeName(song && song.cr, 60);
  const base = safeName(title + (maker ? ' - ' + maker : ''), 140);
  return (n > 0 ? String(n).padStart(width, '0') + ' ' : '') + base + '.mp3';
}

/** A playlist's folder, zip and playlist-file name. @param {string} title */
export function setFileName(title) {
  return safeName(title, 80) || 'Songs of the Letters';
}

/** The .m3u that keeps a set's order in any player. @param {string[]} names */
function m3u(names) {
  return '#EXTM3U\n' + names.map((n) => n + '\n').join('');
}

/* ── state (store contract: subscribe / getVersion) ──────────────────── */

let _version = 0;
/** @type {Set<() => void>} */
const _listeners = new Set();
function _bump() { _version++; for (const cb of Array.from(_listeners)) { try { cb(); } catch { /* a listener's own fault */ } } }

/** One song's download: 'saving' | 'saved' | 'failed'. @type {Map<string, string>} */
const _one = new Map();
/**
 * A playlist's download: how far it got and how it ended.
 * @type {Map<string, { total: number, done: number, busy: boolean, how: string, end: '' | 'done' | 'stopped' | 'failed' | 'started', where: string }>}
 */
const _sets = new Map();
/** Playlists asked to stop. @type {Set<string>} */
const _stop = new Set();

const DONE_KEY = 'votreader.songFiles.';

/** The song ids of a playlist already saved one at a time on this device (a convenience: lost, it starts over). @param {string} key @returns {Set<string>} */
function _doneIds(key) {
  try {
    const raw = window.localStorage.getItem(DONE_KEY + key);
    const ids = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(ids) ? ids.filter((x) => typeof x === 'string') : []);
  } catch { return new Set(); }
}
/** @param {string} key @param {Set<string>} ids */
function _saveDone(key, ids) {
  try { window.localStorage.setItem(DONE_KEY + key, JSON.stringify(Array.from(ids))); } catch { /* private window: no resume */ }
}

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

/**
 * How a playlist would download here: 'zip' (a ready file), 'folder', 'files', or '' (not here).
 * @param {string} key @returns {'zip' | 'folder' | 'files' | ''}
 */
function wayFor(key) {
  const avail = availability();
  if (zipOf(key) && avail !== 'none') return 'zip';
  if (avail === 'folder' || avail === 'files') return avail;
  return '';
}

/**
 * Download a playlist's files. `songs` in playlist order (one of each song, what Play all plays).
 * Resolves when it has ended (or, for a zip, once the browser has it).
 * @param {string} key @param {string} title @param {any[]} songs
 */
async function downloadSet(key, title, songs) {
  const cur = _sets.get(key);
  if (cur && cur.busy) return;
  const way = wayFor(key);
  if (!way) return;
  if (way === 'zip') {
    const z = /** @type {any} */ (zipOf(key));
    const parts = z.p.length ? z.p : [z];
    _sets.set(key, { total: z.n, done: 0, busy: false, how: 'zip', end: 'started', where: '' }); _bump();
    // A plain link each: the browser (in the Android app, the phone's browser) downloads and resumes it. Parts a
    // breath apart, so a browser that counts rapid downloads asks once.
    for (let i = 0; i < parts.length; i++) {
      if (i) await new Promise((r) => setTimeout(r, 600));
      _click(parts[i].u);
    }
    return;
  }
  const list = songs.filter((s) => s && s.id);
  const width = Math.max(2, String(list.length).length);
  const names = list.map((s, i) => songFileName(s, i + 1, width));
  const base = setFileName(title);
  _stop.delete(key);
  const st = { total: list.length, done: 0, busy: true, how: way, end: /** @type {any} */ (''), where: '' };
  _sets.set(key, st); _bump();
  const step = () => { _sets.set(key, Object.assign({}, st)); _bump(); };
  try {
    if (way === 'folder') {
      /** @type {any} */
      let dir;
      try {
        const root = await (/** @type {any} */ (window)).showDirectoryPicker({ id: 'votreader-songs', mode: 'readwrite', startIn: 'music' });
        dir = await root.getDirectoryHandle(base, { create: true });
        st.where = root.name + '/' + base;
      } catch {
        // The person closed the folder picker: nothing started.
        _sets.delete(key); _bump();
        return;
      }
      for (let i = 0; i < list.length; i++) {
        if (_stop.has(key)) { st.end = 'stopped'; break; }
        const song = list[i];
        const fh = await dir.getFileHandle(names[i], { create: true });
        const have = await fh.getFile().then((f) => f.size).catch(() => 0);
        if (!(song.b > 0 && have === song.b)) {
          const url = SongCatalog.songAssetUrl(song);
          const res = url ? await fetch(url).catch(() => null) : null;
          if (!res || !res.ok || !res.body) { st.end = 'stopped'; break; }
          const w = await fh.createWritable();
          try { await res.body.pipeTo(w); } catch { st.end = 'stopped'; break; }
        }
        st.done = i + 1; step();
      }
      if (!st.end) {
        const fh = await dir.getFileHandle(base + '.m3u', { create: true });
        const w = await fh.createWritable();
        await w.write(m3u(names));
        await w.close();
        st.end = 'done';
      }
    } else {
      const done = _doneIds(key);
      for (let i = 0; i < list.length; i++) {
        if (_stop.has(key)) { st.end = 'stopped'; break; }
        const song = list[i];
        if (!done.has(song.id)) {
          if (!(await _saveSong(song, names[i]))) { st.end = 'stopped'; break; }
          done.add(song.id);
          _saveDone(key, done);
          // A breath between files: a browser that counts rapid downloads asks once, not each time.
          await new Promise((r) => setTimeout(r, 350));
        }
        st.done = i + 1; step();
      }
      if (!st.end) {
        _saveBlob(new Blob([m3u(names)], { type: 'audio/x-mpegurl' }), base + '.m3u');
        st.end = 'done';
        _saveDone(key, new Set());   // all saved: a later download is a fresh one
      }
    }
  } catch {
    st.end = 'failed';
  }
  st.busy = false;
  _stop.delete(key);
  step();
}

/** Stop a playlist's download after the song on its way. @param {string} key */
function cancel(key) {
  const cur = _sets.get(key);
  if (cur && cur.busy) { _stop.add(key); _bump(); }
}

/**
 * How a playlist's download stands on this device: `done` songs of `total`, and how many were saved before (one at
 * a time) so going on skips them.
 * @param {string} key @param {string[]} ids
 */
function progressOf(key, ids) {
  const cur = _sets.get(key) || null;
  const saved = cur ? null : _doneIds(key);
  const before = saved ? ids.filter((id) => saved.has(id)).length : 0;
  return { cur, before };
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
  _one.clear(); _sets.clear(); _stop.clear();
  stopWaiting(); _started.clear(); Object.assign(_all, { busy: false, at: 0, total: 0, waiting: false, stop: false });
  _bump();
}

/** The one downloads store ("Download the files"). */
export const SongFiles = {
  /** @param {() => void} cb @returns {() => void} */
  subscribe(cb) { _listeners.add(cb); return () => { _listeners.delete(cb); }; },
  getVersion() { return _version; },
  availability,
  wayFor,
  zipOf,
  downloadOne,
  stateOfOne,
  downloadSet,
  cancel,
  progressOf,
  everyFile,
  downloadFile,
  downloadAll,
  stopAll,
  waitForWifi,
  stopWaiting,
  allState,
  _resetForTests,
};
