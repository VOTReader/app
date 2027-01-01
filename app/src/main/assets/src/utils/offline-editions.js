/* ═══════════════════════════════════════════════════════════════════════
   offline-editions — the Bible editions kept on this device (web only)
   ═══════════════════════════════════════════════════════════════════════
   mw-oe1 (2026-10-23). NKJV is built into the app. Every other edition is
   one src/data/bible-<code>.js (~4.5 MB) that the service worker keeps in
   its corpus cache the first time it is fetched (corpusFirst, cache on use).
   The edition a reader picks downloads at once (useTranslationLoader loads
   it on the pick, and again when a pick made offline comes back online);
   this store adds the rest: which editions of the reader's list are on the
   device now, one "Download all" that fetches only the missing ones, one
   file at a time, and what he put away leaves the device (tidy).

   The status is read from the caches every time, never from a record of
   what a download believed it did: caches.match searches every bucket, the
   same lookup the worker's offline fallback makes, so "on this device"
   means "opens offline". A page no worker controls cannot cache what it
   fetches, so there the store says 'unsupported' and the row stays hidden.
   The APK packages every edition; it never asks.

   phase: unknown | unsupported | partial | complete | downloading | stopped
   ═══════════════════════════════════════════════════════════════════════ */

import { baseOf, besideOf, isTranslationLoaded, shownTranslations, translationLabel, translationOptions } from '../data/translations.js';
import { BIBLE_BOOKS } from '../data/canon-books.js';
import { bibleAudioEdition } from './audio-track.js';
import { deviceCopy } from './device-word.js';
import { useStoreVersion } from '../hooks/use-store-version.js';

/** @param {string} code */
export function editionUrl(code) { return './src/data/bible-' + code + '.js'; }

/** What has to be here with it, each a file of its own: the translation it is written over (the KJV, under the KJV-R), the Bible the
 *  Septuagint's New Testament is read in. @param {string} code @returns {string[]} */
const _under = (code) => { const by = besideOf(code); return by && by !== 'nkjv' ? [..._under(by), by] : []; };

/** All an edition opens offline with: its text, what it needs beside it, and for the Hebrew and Greek what each word means and where else it stands (original-words.js). @param {string} code */
export function editionFiles(code) {
  const words = code === 'orig' ? ['strongs-hebrew', 'strongs-greek', 'strongs-where-hebrew', 'strongs-where-greek', ...BIBLE_BOOKS.map((b) => 'words-' + b[0])] : [];
  return [..._under(code), code].map(editionUrl).concat(words.map((name) => './src/data/' + name + '.js'));
}

/** Those in the reader's list that live in a file of their own: all but the NKJV, in the picker's order. */
export const editionCodes = () => shownTranslations().filter((id) => id !== 'nkjv');

/** What these take together, by the size their lines name (`mb`), never "0 MB"; with one they are written over that is not in the list itself. @param {string[]} codes */
export function editionsSize(codes) {
  const shown = shownTranslations(), all = codes.concat(codes.flatMap(_under).filter((c) => !shown.includes(c)));
  return Math.max(1, Math.round(translationOptions().reduce((sum, o) => sum + (all.includes(o.id) && o.mb || 0), 0))) + ' MB';
}

/**
 * @typedef {{ phase: string, have: string[], missing: string[], done: number, total: number, full: boolean }} EditionsState
 * done / total count the files of the download running (or stopped); full: it stopped because the device had no room for one.
 */

/** @type {EditionsState} */
let _state = { phase: 'unknown', have: [], missing: [], done: 0, total: 0, full: false };
let _version = 0;
/** @type {Promise<string> | null} */
let _running = null;
/** @type {Set<() => void>} */
const _listeners = new Set();

/** @param {Partial<EditionsState>} patch */
function _set(patch) {
  _state = { ..._state, ...patch };
  _version += 1;
  _listeners.forEach((cb) => { try { cb(); } catch (_e) { /* a subscriber must not break the others */ } });
}

function _supported() {
  if (typeof PlatformBridge !== 'undefined' && PlatformBridge && PlatformBridge.isAndroid) return false;
  return typeof caches !== 'undefined' && typeof caches.match === 'function'
    && typeof navigator !== 'undefined' && !!navigator.serviceWorker && !!navigator.serviceWorker.controller;
}

/** @param {string} code */
async function _cached(code) {
  try { return (await Promise.all(editionFiles(code).map((url) => caches.match(url)))).every(Boolean); } catch (_e) { return false; }
}

/** The Hebrew and Greek's own text is here: it is among the missing until every word's meaning is, too. */
let _originalHere = true;

/** @returns {Promise<{ have: string[], missing: string[] }>} */
async function _read() {
  const have = [];
  const missing = [];
  for (const code of editionCodes()) (await _cached(code) ? have : missing).push(code);
  try { _originalHere = !missing.includes('orig') || !!(await caches.match(editionUrl('orig'))); } catch (_e) { /* as it was */ }
  return { have, missing };
}

/**
 * Fetch the files of an edition that are not here through the worker, which has each in its cache before it answers (corpusFirst awaits the put).
 * @param {string} code @returns {Promise<boolean>} whether all of them are on the device now
 */
async function _bring(code) {
  try {
    for (const url of editionFiles(code)) {
      if (!editionCodes().includes(code)) return false;   // put away meanwhile
      if (await caches.match(url)) continue;
      const res = await fetch(url);
      if (res.body && typeof res.body.cancel === 'function') { try { await res.body.cancel(); } catch (_e) { /* done with it */ } }
      if (!res.ok) return false;
      if (res.headers?.get('X-VOT-No-Room')) { _set({ full: true }); return false; }   // the worker's word: it came, and there was no room
    }
    return await _cached(code);
  } catch (_e) { return false; }
}

/** The Hebrew and Greek's words are here, or on their way: whether all came. @type {Promise<boolean> | null} */
let _asked = null;

/** The settings, once the library has been read. */
const _settings = () => (typeof StateStore !== 'undefined' && StateStore.getState?.() === 'loaded' ? StateStore.get().settings : null);
/** The translation his voice reads: each listening would fetch it again. @param {any} s */
const _spoken = (s) => /** @type {any} */ (bibleAudioEdition(s && s.bibleAudio))?.translation;

export const OfflineEditions = {
  /** @param {() => void} cb */
  subscribe(cb) { _listeners.add(cb); return () => { _listeners.delete(cb); }; },
  getVersion() { return _version; },
  /** @returns {EditionsState} */
  getState() { return _state; },

  /** Read the caches. A download in progress keeps its own phase; the lists still refresh. */
  async check() {
    if (!_supported()) { _set({ phase: 'unsupported', have: [], missing: [] }); return _state.phase; }
    const { have, missing } = await _read();
    if (_running) _set({ have, missing });
    else if (_state.phase === 'stopped' && missing.length) _set({ have, missing });
    else _set({ phase: missing.length ? 'partial' : 'complete', have, missing, done: 0, total: 0 });
    return _state.phase;
  },

  /**
   * Fetch every missing edition through the worker (which keeps each in its corpus cache), one at a
   * time, re-reading the cache after each. A failed fetch stops the run: 'stopped', and the next
   * download fetches only what is still missing. Two callers share one run.
   */
  downloadAll() {
    if (_running) return _running;
    _running = (async () => {
      if (!_supported()) { _set({ phase: 'unsupported' }); return _state.phase; }
      for (const came = /** @type {string[]} */ ([]); ;) {   // his list may change while it runs
        const { have, missing } = await _read(), code = missing.find((c) => !came.includes(c)), done = came.length;
        _set({ phase: code ? 'downloading' : missing.length ? 'stopped' : 'complete', have, missing, done, total: done + missing.length, full: false });
        if (!code) return _state.phase;
        if (await _bring(code)) came.push(code);
        else if (editionCodes().includes(code)) { await OfflineEditions.check(); _set({ phase: 'stopped' }); return _state.phase; }
      }
    })().finally(() => { _running = null; });
    return _running;
  },

  /**
   * What the reader put away leaves the phone: its files go out of every bucket the worker keeps (an older corpus's too, or its
   * repair would bring them back), but none that one in his list needs, or the voice he picked reads. The meaning of the Hebrew and Greek's words without
   * their text is the verse sheet's, and stays. After what is on its way: that might be one of them.
   * @param {string[]} [keep] more that he needs, though they are in no list of his
   */
  async tidy(keep = []) {
    await _running;
    await _asked;
    if (!_supported()) return;
    const s = _settings(), voice = _spoken(s);
    if (voice && (voice !== 'kjv' || s.touched?.bibleAudio)) keep = keep.concat(voice);   // the KJV's is the one everyone begins with
    if (s?.twoBibles) keep = keep.concat(s.secondBible || 'kjv');   // the one beside it on a wide page
    const needed = new Set(shownTranslations().concat(keep).flatMap(editionFiles));
    const gone = translationOptions().map((o) => o.id).filter((id) => id !== 'nkjv' && !needed.has(editionUrl(id)));
    if (gone.includes('orig')) _asked = null;
    for (const name of gone.length ? await caches.keys() : []) {
      if (!name.startsWith('vot-corpus-')) continue;
      const bucket = await caches.open(name);
      for (const id of gone) {
        if (await bucket.match(editionUrl(id))) for (const url of editionFiles(id)) if (!needed.has(url)) await bucket.delete(url);
      }
    }
    await OfflineEditions.check();
  },

  /** Soon after each start: a link, a search or an older window may have brought one back. The one his chosen voice reads stays,
   *  as each listening would fetch it again (the KJV), and so does what he put away since the start, whose Undo may still be
   *  there. Nothing goes on the word of a library that could not be read. @param {any} was his list as the app opened */
  tidyAtStart(was) {
    const s = _settings(), now = s && s.shownTranslations;
    if (Array.isArray(was) && Array.isArray(now)) void OfflineEditions.tidy([...was, ...now, s.translation, _spoken(s)]);
  },

  /** The rest of the Hebrew and Greek for a reader who is in them: Settings says a pick downloads, and the pick brings
   *  only their text. Quietly; where the connection goes, the next chapter goes on with it. */
  async bringWords() {
    if (_asked || !_supported() || _running) return;
    _asked = _bring('orig');
    if (!(await _asked)) _asked = null;
    await OfflineEditions.check();
  },

  /** Tests only. */
  _reset() { _state = { phase: 'unknown', have: [], missing: [], done: 0, total: 0, full: false }; _running = _asked = null; _originalHere = true; _version += 1; },
};

/** Why the download stopped, as Settings and Compare say it. */
export const stoppedWords = () => (_state.full ? deviceCopy('Not enough room on this phone.') : 'The download stopped. Check your connection, then try again.');

/* ── The picked edition as the reader sees it (U09.2 / s05.1, id-myweb B 2026-10-23) ──────────────────────────────
   Offline, with WEB picked and never downloaded, the Bible shows NKJV (translateVerse answers NKJV until the
   edition's text is in memory) while Home and Settings said "WEB". The label now says so: "WEB · NKJV until it
   downloads", for exactly as long as the text is neither in memory nor on the device. Where the store cannot tell
   (the APK carries every edition; a page no worker controls), it says nothing more than the edition's name. */

/** @param {string} [code] settings.translation @param {string} [label] what this place calls it, if not by its letters
 *  @returns {string} */
export function editionShownLabel(code, label = translationLabel(code || 'nkjv')) {
  const c = code || 'nkjv';
  if (c === 'nkjv' || (c === 'orig' && _originalHere) || isTranslationLoaded(c)) return label;
  const base = baseOf(c);   // KJV-R is the KJV wherever it changes nothing: it waits for both
  return _state.missing.includes(c) || (base && _state.missing.includes(base)) ? label + ' · NKJV until it downloads' : label;
}

const EDITION_FILE = /\/src\/data\/bible-[a-z]+\.js(?:$|\?)/;

/**
 * Keep a view that names the picked edition current: re-render on the store, read the caches when the pick or the list changes,
 * and again when an edition's file lands (useTranslationLoader loads the picked one through a <script>).
 * @param {string} [translation]
 */
export function useOfflineEditions(translation) {
  useStoreVersion(OfflineEditions);
  const list = editionCodes().join();
  React.useEffect(() => { void OfflineEditions.check(); }, [translation, list]);
  React.useEffect(() => {
    /** @param {Event} e */
    const onLoad = (e) => {
      const el = /** @type {any} */ (e.target);
      if (el && el.tagName === 'SCRIPT' && EDITION_FILE.test(String(el.src || ''))) void OfflineEditions.check();
    };
    document.addEventListener('load', onLoad, true);
    return () => document.removeEventListener('load', onLoad, true);
  }, []);
}
