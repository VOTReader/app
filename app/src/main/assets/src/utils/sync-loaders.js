// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   sync-loaders: the src/data files fetched on demand (bundle-d)
   ═══════════════════════════════════════════════════════════════════════
   Never on the cold-boot path, never in a corpus bundle: the letters' clause
   timings (audio-sync.js), one file of verse timings per recorded edition
   (bible-sync-<edition>.js), the compilations' timings, the recordings'
   lengths, and Answers with its sidecars.

   Each rides index.html's __makeLazyLoader: one download per file, landing as
   a GLOBAL. The stores exported here are how a render learns that it landed.

   <edition> is the EDITION id, never the volKey: volKey 'bible-web' is edition
   'web-ebible', and a sliced volKey asks for a file that is not there.
   bibleSyncEditionFor() (audio-track.js) translates.

   Keep every path a LITERAL inside a __makeLazyLoader(...) call in src/: the
   web publish (tools/list-runtime-src-assets.js) and the APK's ignore list
   (tools/check-apk-assets.js) read the files to ship from those literals. A
   template string, a const or a move to index.html, and the file silently
   stops shipping.

   Without the factory (jsdom) nothing is made and nothing is fetched.
   ═══════════════════════════════════════════════════════════════════════ */

import { bibleSyncEditionFor, BIBLE_AUDIO_EDITIONS } from './audio-track.js';

/**
 * @typedef {Object} LazyCorpus
 * @property {boolean} loaded
 * @property {boolean} error
 * @property {(cb: () => void) => () => void} subscribe
 * @property {() => number} getVersion
 */

/**
 * @typedef {Object} LazyLoader
 * @property {LazyCorpus} corpus
 * @property {(force?: boolean) => Promise<void>} load
 */

/** @returns {boolean} whether index.html's factory is on the page */
function _hasFactory() {
  return typeof /** @type {any} */ (globalThis).__makeLazyLoader === 'function';
}

/**
 * One such file. `load` fetches it once per page and resolves on a failure too; `settled` says it has landed or failed,
 * or that nothing here can fetch it; `store` is the useSyncExternalStore contract for its arrival.
 * @param {() => LazyLoader} make called on first need (making a loader fetches nothing)
 */
function _lazyFile(make) {
  /** @type {LazyLoader | null} */
  let made = null;
  const loader = () => made || (_hasFactory() ? (made = make()) : null);
  return {
    /** @returns {Promise<void>} */
    load() { const l = loader(); return l ? l.load().catch(() => undefined) : Promise.resolve(); },
    /** @returns {boolean} */
    settled() { const l = loader(); return !l || !!l.corpus.loaded || !!l.corpus.error; },
    store: {
      /** @param {() => void} cb @returns {() => void} */
      subscribe(cb) { const l = loader(); return l ? l.corpus.subscribe(cb) : () => {}; },
      getVersion() { return made ? made.corpus.getVersion() : 0; },
    },
    forget() { made = null; },
  };
}

/* The letters' timings: AUDIO_SYNC, AUDIO_SYNC_ALT. */
const _audio = _lazyFile(() => /** @type {any} */ (globalThis).__makeLazyLoader('audio-sync', 'src/data/audio-sync.js', null));
export const loadAudioSync = _audio.load;
export const audioSyncStore = _audio.store;

/* The WTLB compilations' timings, one recording of many letters: AUDIO_SYNC_SECTIONS. */
const _sections = _lazyFile(() => /** @type {any} */ (globalThis).__makeLazyLoader('audio-sync-sections', 'src/data/audio-sync-sections.js', null));
export const loadAudioSyncSections = _sections.load;
export const audioSyncSectionsSettled = _sections.settled;
export const audioSyncSectionsStore = _sections.store;

/* The recordings' bytes and seconds, for utils/audio-lengths.js: AUDIO_LENGTHS (tools/gen-audio-lengths.py). */
const _lengths = _lazyFile(() => /** @type {any} */ (globalThis).__makeLazyLoader('audio-lengths', 'src/data/audio-lengths.js', null));
export const loadAudioLengths = _lengths.load;
export const audioLengthsSettled = _lengths.settled;
export const audioLengthsStore = _lengths.store;

/** @type {Map<string, LazyLoader>} */
const _bible = new Map();
let _bibleVersion = 0;
/** @type {Set<() => void>} */
const _bibleListeners = new Set();

/**
 * Fetch one recorded edition's verse timings: loadBibleSync('bible-web') →
 * src/data/bible-sync-web-ebible.js → BIBLE_SYNC_WEB_EBIBLE. The volKey is
 * translated to its EDITION id by bibleSyncEditionFor (utils/audio-track.js)
 * — never sliced here — because the two names diverge for that very edition.
 * The key guard admits only `bible-<something>` syntax; an unregistered or
 * malformed volKey resolves without ever creating a loader or touching the
 * Map, so a letter volKey or a prototype name can never reach the network.
 * @param {unknown} volKey
 * @returns {Promise<void>}
 */
export function loadBibleSync(volKey) {
  if (typeof volKey !== 'string' || !/^bible-[a-z0-9-]+$/.test(volKey)) return Promise.resolve();
  const ed = bibleSyncEditionFor(volKey);
  if (!ed) return Promise.resolve();
  // An edition with no timing file says so (absence means timed): without this, one 404 for every pause, resume and
  // seek, since ReadAlongHighlight asks again on each.
  if (/** @type {any} */ (BIBLE_AUDIO_EDITIONS[ed]).timed === false) return Promise.resolve();
  let l = _bible.get(volKey);
  if (!l) {
    if (!_hasFactory()) return Promise.resolve();
    // The prefix is a LITERAL in this call on purpose — see the header.
    l = /** @type {any} */ (globalThis).__makeLazyLoader('bible-sync-' + ed, 'src/data/bible-sync-' + ed + '.js', null);
    _bible.set(volKey, /** @type {LazyLoader} */ (l));
    // One aggregated version across editions: a chapter view subscribes once
    // and re-renders whichever edition's file lands.
    /** @type {LazyLoader} */ (l).corpus.subscribe(() => {
      _bibleVersion += 1;
      _bibleListeners.forEach((cb) => {
        try { cb(); } catch (e) { console.warn('bible-sync subscriber threw', e); }
      });
    });
  }
  return /** @type {LazyLoader} */ (l).load().catch(() => undefined);
}

/** useSyncExternalStore contract for the Bible timings' arrival (any edition). */
export const bibleSyncStore = {
  /** @param {() => void} cb */
  subscribe(cb) {
    _bibleListeners.add(cb);
    return () => { _bibleListeners.delete(cb); };
  },
  getVersion() {
    return _bibleVersion;
  },
};

/* ── Answers Only God Can Give — src/data/answers.js (ANSWERS, ~2.5 MB) ──
   Not a timing file, but the same shape for the same reasons: one raw
   src/data file, fetched the first time a reader opens Answers, shipped by
   the gates only because its path is a literal below. Its finish hook is
   index.html's __finishVotInit, which links the entries' prev/next and
   rebuilds VOT_LETTER_REGISTRY from every corpus now on the page — the
   registry openInAppLetter resolves "Answers Only God Can Give" links by.

   ONE loader per page, published on window: screen-routes gates the Answers
   routes on window.__answersCorpus, and useLazyBundles (bundle-b) subscribes
   App to it, so the routes re-render the moment the topics land. It is
   created as this module evaluates — creating fetches nothing — so the
   corpus object is already there when App first subscribes. */
/** @type {LazyLoader | null} */
let _answers = null;

/** @returns {LazyLoader | null} */
function _answersLoader() {
  if (_answers) return _answers;
  const g = /** @type {any} */ (globalThis);
  if (g.__answersLoader) { _answers = g.__answersLoader; return _answers; }
  if (!_hasFactory()) return null;
  _answers = g.__makeLazyLoader('answers', 'src/data/answers.js', '__finishVotInit');
  g.__answersLoader = _answers;
  g.__answersCorpus = /** @type {LazyLoader} */ (_answers).corpus;
  g.__loadAnswersCorpus = (/** @type {boolean} */ force) => /** @type {LazyLoader} */ (_answers).load(force);   // true: a reader's own Try again
  return _answers;
}
_answersLoader();

/**
 * Fetch the Answers corpus (ANSWERS), once per page. Resolves on failure and
 * where no loader exists; the corpus object keeps the error for a retry.
 * @returns {Promise<void>}
 */
export function loadAnswers() {
  const l = _answersLoader();
  if (!l) return Promise.resolve();
  return l.load().catch(() => undefined);
}

/* ── The Answers sidecars — src/data/answers-meta.js (ANSWERS_META, ~360 KB) ──
   The site detail tools/fetch-answers.py captures beside each topic's text
   (sections, links, related groups, notes, media, refMeta, source-line
   attributions, underlines, callouts, indents), keyed by entry id. answers.js
   keeps only the reading fields, so a reader who opens Answers to read pays
   nothing for these; a screen that renders them asks first. Same shape as the
   timing files: one raw src/data file, shipped only because its path is a
   literal here. Created on the first ask, not as this module evaluates, and
   never published on window (nothing outside this module reaches it). */
const _answersMeta = _lazyFile(() => /** @type {any} */ (globalThis).__makeLazyLoader('answers-meta', 'src/data/answers-meta.js', null, ['ANSWERS_META']));
export const loadAnswersMeta = _answersMeta.load;

/** Test-only: forget every loader so a suite can install a fresh factory. */
export function resetSyncLoadersForTests() {
  for (const file of [_audio, _sections, _lengths, _answersMeta]) file.forget();
  _answers = null;
  const g = /** @type {any} */ (globalThis);
  delete g.__answersLoader;
  delete g.__answersCorpus;
  delete g.__loadAnswersCorpus;
  _bible.clear();
  _bibleVersion = 0;
  _bibleListeners.clear();
}
