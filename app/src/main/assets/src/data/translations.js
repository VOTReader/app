/* ===================================================================
   Translation loaders — lazy script tag injection for Bible alt translations + bible-studies
   ===================================================================
   ES module (G.2.3). Module-private state — moved out of index.html as
   part of the strict-mode conversion. `_bibleStudiesPromise` is reassigned
   from inside loadBibleStudies(), so it needs a module-scope `let` binding
   or strict mode throws.
   Bundled helpers (P5e):
   - loadTranslation
   - loadBibleStudies
   - translateVerse
   =================================================================== */

import { addScript } from '../utils/add-script.js';
import { tongueOf } from '../utils/book-category.js';
import { moveStudyMarks } from '../utils/study-mark-moves.js';

export const _translationPromises = {}; // code -> Promise that resolves when loaded
export const _translationLoaded = {};   // code -> true once global is available
export let _bibleStudiesPromise = null;

export function loadTranslation(code) {
  if (!code || code === 'nkjv') return Promise.resolve();
  // SE5: `code` originates from settings.translation, which is restorable from
  // an imported backup, and is concatenated into a <script> src below. Allow
  // only a bare lowercase token so a crafted value can never shape the URL
  // (path traversal, a second origin via "//host", a query/fragment). Every
  // real id (TRANSLATION_OPTIONS in index.html; tools/translation-lines.test.js) is 2–8
  // lowercase letters; an unknown-but-safe code just 404s → NKJV fallback. Defense-in-depth over script-src 'self' + the
  // same-origin string wrap.
  if (!/^[a-z]{2,8}$/.test(code)) return Promise.resolve();
  // SCR1: only codes with a shipped bible-<code>.js bundle are loadable. Corpus
  // nkjv keys carry tags for translations with NO bundle (CJB/GNT/ESV/NLT/NAS/CEB);
  // those resolve from the per-letter dict directly. If the dict ever misses, skip
  // the doomed 404 fetch — which would render NKJV text under a foreign (CJB) cite —
  // and let translateVerse fall back to NKJV cleanly. TRANSLATION_OPTIONS
  // (index.html) is the single source of truth for shipped translations; guarded
  // so jsdom tests that never ran index.html behave exactly as before.
  if (typeof TRANSLATION_OPTIONS !== 'undefined' && !TRANSLATION_OPTIONS.some((o) => o.id === code)) return Promise.resolve();
  // A SPARSE overlay (registry `base`, e.g. rkjv over kjv) carries only its
  // changed verses; the base translation must be loaded alongside so
  // translateVerse can resolve the rest. Over the NKJV (rnkjv) there is nothing
  // to load: it is the Bible on the page.
  const beside = besideOf(code);
  if (beside) return Promise.all([_loadTranslationScript(code), loadTranslation(beside)]).then(() => {});
  return _loadTranslationScript(code);
}

/** An edition's row in the registry, {} for none. @param {any} code @returns {any} */
const optionOf = (code) => translationOptions().find((o) => o.id === code) || {};

/**
 * The translation an overlay is written over (its line's `base`: it holds only the verses that differ), or null.
 * @param {string} code
 * @returns {string|null}
 */
export const baseOf = (code) => optionOf(code).base || null;

/**
 * The Bible read where an edition of the Old Testament alone (registry `ot`: the Septuagint) has no book: the reader's own, or,
 * where that is the one, the Bible he read before it (settings.bibleBefore, hooks/use-settings.js), else the NKJV. Never the Greek:
 * it stands among English words, and a search reads both.
 */
function otherBible() {
  const s = _settings();
  return [s.translation, s.bibleBefore].find((c) => c !== 'orig' && optionOf(c).id && !optionOf(c).ot) || 'nkjv';
}

/** The edition a reader of `code` reads this book in: `code`, but for the New Testament beside the Septuagint. @param {string} code @param {string} bookId @returns {string} */
export const bibleFor = (code, bookId) => (optionOf(code).ot && tongueOf(bookId) === 'Greek' ? otherBible() : code);

/** The edition that has to be in memory beside this one, or null: what a sparse overlay lies over, the Septuagint's New Testament. @param {string} code */
export const besideOf = (code) => baseOf(code) || (optionOf(code).ot ? otherBible() : null);

/** @param {string} code */
function _loadTranslationScript(code) {
  const globalName = 'BIBLE_' + code.toUpperCase();
  if (window[globalName]) {_translationLoaded[code] = true;return Promise.resolve();}
  if (_translationPromises[code]) return _translationPromises[code];
  _translationPromises[code] = new Promise((resolve) => {
    addScript('src/data/bible-' + code + '.js', () => {_translationLoaded[code] = true;resolve(undefined);}, () => {
      // ERR2: don't cache the failure — clear the slot so a later open retries,
      // and trace it (the NKJV fallback is otherwise invisible: the user just
      // sees their chosen translation silently revert with no explanation).
      delete _translationPromises[code];
      try { if (window.DiagnosticLog) window.DiagnosticLog.warn('translation', 'failed to load ' + code); } catch (_e) {}
      resolve(undefined);
    });
  });
  return _translationPromises[code];
}

export function loadBibleStudies() {
  if (typeof BIBLE_STUDIES !== 'undefined') return Promise.resolve(true);
  if (_bibleStudiesPromise) return _bibleStudiesPromise;
  _bibleStudiesPromise = new Promise((resolve) => {
    // its studies are pages a link finds from now on (index.html's link table)
    // and the reader's marks go along with the passages that have another key now, before a page of them is drawn
    addScript('src/data/bible-studies.js', () => { window.__finishVotInit?.(); moveStudyMarks(); resolve(true); }, () => {
      // ERR1: do NOT cache the failed promise — null it so a retry (or the next
      // Studies open) re-attempts the load, instead of stranding the user on a
      // permanent "Letter Studies coming soon." dead-end. Resolve FALSE so the
      // caller can surface a "Try again", and trace it (DiagnosticLog is the only
      // failure record under the no-telemetry policy).
      _bibleStudiesPromise = null;
      try { if (window.DiagnosticLog) window.DiagnosticLog.error('studies', 'failed to load bible-studies.js'); } catch (_e) {}
      resolve(false);
    });
  });
  return _bibleStudiesPromise;
}

/* Versification alias (data-corpus-4). The WEB and the HNV print the Romans
   doxology at the END of chapter 14 — their Romans 16 simply stops at verse 24
   (the HNV ships a 16:25 that is an empty string). BibleChapterView walks the
   NKJV verse list, so Romans 16:25-27 asked those translations for verses they
   do not have and got NKJV text under a WEB/HNV header, with no marker. This
   table maps the reference's verse onto the row the translation actually ships,
   so the doxology renders in the reader's chosen translation. Keyed
   `translation|bookId|chapter` -> { referenceVerse: [chapter, verse] }; add a
   row only for a real versification difference, never to paper over missing data. */
const _VERSIFICATION_ALIAS = {
  'web|romans|16': { 25: ['14', 24], 26: ['14', 25], 27: ['14', 26] },
  'hnv|romans|16': { 25: ['14', 24], 26: ['14', 25], 27: ['14', 26] },
};

/**
 * Free every loaded alt translation except the reader's selection and the
 * registry base it falls through to.
 *
 * Each shipped bible-<code>.js sets a ~32 MB window['BIBLE_<CODE>'] global and
 * nothing has ever released one, so a reader who tries several editions keeps
 * all of them for the life of the page.
 *
 * TWO THINGS GO TOGETHER OR THE EVICTION IS WORSE THAN NOTHING:
 *
 *   the global      the memory itself
 *   the bookkeeping _loadTranslationScript returns the CACHED promise when
 *                   _translationPromises still holds one, so a global freed
 *                   with its promise left behind is permanently unloadable —
 *                   the promise resolves at once and the data never returns
 *
 * And the BASE is not a nicety: KJV-R is a sparse overlay whose misses fall
 * through to KJV, so evicting KJV under a KJV-R reader does not fail loudly —
 * every miss quietly renders NKJV, which is a wrong verse rather than a
 * missing one. The Septuagint's New Testament (besideOf) stays for the same reason.
 *
 * The caller owns the selection because App owns it; keeping a second copy
 * here would be two definitions that have to agree. scripture-resolution's
 * inline-tag loader deliberately never calls this: it loads a translation the
 * reader did not select, and it already handles an absent global by firing
 * loadTranslation and rendering NKJV once.
 *
 * @param {string} selected - the reader's current translation ('nkjv' frees all)
 * @returns {string[]} the codes actually freed, for the caller to log or test
 */
export function releaseTranslationsExcept(selected) {
  const keep = new Set(['nkjv']);
  for (const code of [selected, ...Object.keys(_held)]) for (let c = /** @type {string|null} */ (code); c; c = besideOf(c)) keep.add(c);
  const freed = [];
  for (const code of Object.keys(_translationLoaded)) {
    if (keep.has(code)) continue;
    // W25 refuter: each edition file starts `var BIBLE_<CODE> = {...}`, and a classic
    // script's global var is NON-configurable: `delete` failed quietly and freed only
    // the bookkeeping. The binding is writable, so dropping the reference frees the
    // ~32 MB; every reader tests the global for truthiness, and a re-open reloads.
    // What stood in its verses before goes with it (utils/verse-was.js).
    for (const of of ['', '_WAS']) {
      const name = 'BIBLE_' + code.toUpperCase() + of, w = /** @type {any} */ (window);
      try { w[name] = undefined; delete w[name]; } catch (_e) { /* only a configurable one goes entirely; the rest of the sweep still runs */ }
    }
    delete _translationLoaded[code];
    delete _translationPromises[code];
    freed.push(code);
  }
  return freed;
}
/** W25: editions a mounted view shows besides the reader's own (code -> holders). */
/** @type {Record<string, number>} */
const _held = Object.create(null);

/**
 * Keep an edition (and its base) through releaseTranslationsExcept while a view
 * shows it (W25). The chapter that matches its words to the loaded RECORDING
 * shows the recording's edition, not the reader's; the sweep a translation
 * switch runs used to free it under the page, which then read NKJV beside "KJV
 * text, to match the recording". Returns the let-go function (call it once; a
 * second call is harmless). Letting go frees nothing by itself: the next sweep does.
 * @param {string} code
 * @returns {() => void}
 */
export function holdTranslation(code) {
  if (!code || code === 'nkjv') return () => {};
  _held[code] = (_held[code] || 0) + 1;
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    if (--_held[code] <= 0) delete _held[code];
  };
}

/**
 * True when the edition's text is in memory (NKJV always is). A view that names
 * the edition it shows waits for this: until then translateVerse answers NKJV.
 * @param {string} code
 * @returns {boolean}
 */
export function isTranslationLoaded(code) {
  if (!code || code === 'nkjv') return true;
  const w = /** @type {any} */ (window);
  if (!w['BIBLE_' + code.toUpperCase()]) return false;
  // A sparse overlay (KJV-R) is its base wherever it is silent: without the base
  // those verses read NKJV (W25 refuter).
  const base = baseOf(code);
  return !base || base === 'nkjv' || !!w['BIBLE_' + base.toUpperCase()];
}

/**
 * A verse value that would render a numbered row with nothing in it
 * (data-corpus-6, 2026-09-04). Blankness, NOT emptiness: the three shapes that
 * render the same blank row each took a different path through the old code —
 * `''` fell through `t !== undefined`, `null` did too (React renders it as
 * nothing), and `'   '` is TRUTHY so an early truthy test handed it straight
 * back. One predicate, checked everywhere a verse value is accepted.
 * @param {*} v
 * @returns {boolean}
 */
function _blank(v) {
  return typeof v !== 'string' || v.trim() === '';
}

/** An edition's words at a place, '' where it has none. The verse n is the nth of its chapter but where one before it is left out.
 *  @param {any} data @param {string} bookId @param {any} chNum @param {number} n @returns {string} */
function _textAt(data, bookId, chNum, n) {
  const list = (data && data[bookId] && data[bookId][chNum]) || [], v = list[n - 1];
  const t = (v && v.n === n ? v : list.find((/** @type {any} */ x) => x && x.n === n) || {}).text;
  return _blank(t) ? '' : t;
}

/**
 * WHOSE WORDS STAND AT A VERSE for a reader of an edition, and those words: the one answer everything asks that shows, names, copies or
 * speaks a verse. `code` is
 *   the edition itself, where it has the verse (KJV-R too where its words are the KJV's);
 *   another one's: the Bible read before, for a New Testament book beside the Septuagint; the NKJV for one of the few verses the
 *     others leave out (Mark 9:44 in the BSB), and for every verse until the edition's file is in memory;
 *   null, and no words: nobody's. The Septuagint lacks some two hundred verses of the Old Testament, and nothing may stand there
 *     under its name. gapWords says so on the page.
 * @param {string} bookId @param {number|string} chNum @param {any} n @param {string|undefined} code
 * @param {any} nkjv  the NKJV's words there
 * @param {Record<string, any>} [dataOf]  editions read for a comparison and let go, never put on window
 * @returns {{ code: string|null, text: string }}
 */
export function wordsAt(bookId, chNum, n, code, nkjv, dataOf) {
  const own = bibleFor(code || 'nkjv', bookId);
  const get = (/** @type {string} */ c) => (dataOf && dataOf[c]) || /** @type {any} */ (window)['BIBLE_' + c.toUpperCase()];
  for (let c = /** @type {string|null} */ (own); c && c !== 'nkjv'; c = baseOf(c)) {
    // A BLANK verse counts as a miss (data-corpus-6): the row it would draw has a number and no scripture in it.
    const to = (_VERSIFICATION_ALIAS[c + '|' + bookId + '|' + chNum] || {})[n];
    const text = _textAt(get(c), bookId, chNum, +n) || (to && _textAt(get(c), bookId, to[0], to[1]));
    if (text) return { code: get(own) ? own : c, text };
  }
  if (get(own) && optionOf(own).ot) return { code: null, text: '' };
  return { code: get(own) && baseOf(own) === 'nkjv' ? own : 'nkjv', text: nkjv };
}

/** A verse's words for a reader of an edition (wordsAt), '' where they are nobody's. */
export const translateVerse = (bookId, chNum, verse, translation) => wordsAt(bookId, chNum, verse.n, translation, verse.text).text;

/** The reader's settings. StateStore is a global binding, read by name. @returns {any} */
function _settings() {
  try { return (typeof StateStore !== 'undefined' && StateStore.get().settings) || {}; } catch (_e) { return {}; }
}

/** The reader's own Bible, from Settings ('nkjv'). @returns {string} */
export const readersBible = () => String(_settings().translation || 'nkjv');

/**
 * How a chapter's verses read in the reader's own Bible, for what quotes them beside the page. For a reader of the Hebrew
 * and Greek that is the NKJV, as in Search and on My Web. Trimmed: the KJV has a space after a chapter's last verse.
 * '' for a verse that is nobody's there (wordsAt).
 * @param {string} bookId @param {number|string} chNum @returns {(verse: any) => string}
 */
export function inReadersBible(bookId, chNum) {
  const code = readersBible();
  return (verse) => (code === 'orig' ? verse.text : translateVerse(bookId, chNum, verse, code).trim());
}

/**
 * The book id an edition file keys a book under. A cite's "Matthew" finds the VOT study book (`matthew`, first in
 * __ALL_BOOKS); every edition file holds the plain Gospel as `matthew-plain`, as the reader's own Matthew does.
 * @param {string} bookId
 * @returns {string}
 */
export function editionBookId(bookId) { return bookId === 'matthew' ? 'matthew-plain' : bookId; }

/**
 * A typed reference by the page's own numbers: "Romans 14:24" of the WEB is 16:25 there (_VERSIFICATION_ALIAS). Any other is as it came.
 * @param {any} ref  a ref-bible parse (search/ref-parser.js) @param {string} [code]
 */
export function pageRef(ref, code) {
  for (const key in ref && code && !ref.chapterEnd ? _VERSIFICATION_ALIAS : {}) {
    const [of, book, ch] = key.split('|'), own = _VERSIFICATION_ALIAS[key];
    if (of === bibleFor(/** @type {string} */ (code), book) && book === ref.bookId) for (const n in own) if (+own[n][0] === ref.chapter && own[n][1] === ref.verseStart) return { ...ref, chapter: +ch, verseStart: +n, verseEnd: ref.verseEnd && +n + ref.verseEnd - ref.verseStart };
  }
  return ref;
}

/* Two verses that some Bibles print the other way round than the NKJV: the first of the two, and those Bibles. */
const _TURNED = /** @type {Record<string, [number, string[]]>} */ ({ 'philippians:1': [16, ['asv', 'bsb', 'net', 'ebr']], 'matthew-plain:23': [13, ['web', 'hnv']] });

/**
 * The number under which the Bible `to` has the words that are verse n in `from`: n, but where the two change places (_TURNED).
 * @param {string} bookId @param {number} chapter @param {number} n @param {string} from @param {string} to
 */
export function numberIn(bookId, chapter, n, from, to) {
  const [first, those] = _TURNED[editionBookId(bookId) + ':' + chapter] || [0, []];
  return those.includes(from) !== those.includes(to) && (n === first || n === first + 1) ? 2 * first + 1 - n : n;
}

/** A chapter as an edition divides it, under its own numbers: undefined until it is in memory.
 *  @param {string} bookId @param {number} chNum @param {string} code @returns {{ n: number, text: string }[] | undefined} */
export const editionChapter = (bookId, chNum, code) => /** @type {any} */ (window)['BIBLE_' + code.toUpperCase()]?.[bookId]?.[chNum];

/**
 * One verse as one edition prints it, or null when that edition does not carry it (n166, Compare editions): wordsAt, but nobody else's.
 * @param {string} bookId
 * @param {number|string} chNum
 * @param {number} n
 * @param {string} code  an edition id other than nkjv
 * @param {Record<string, any>} [dataOf]
 * @param {string|null} [nkjvText]  the NKJV verse, for an overlay on the NKJV
 * @returns {string|null}
 */
export function editionVerse(bookId, chNum, n, code, dataOf, nkjvText) {
  const at = wordsAt(bookId, chNum, n, code, nkjvText, dataOf);
  return at.code === code && !_blank(at.text) ? at.text : null;
}

/** Whose words they are (wordsAt), without them. Of an edition whose file is not in memory yet: its own, as the page will show them.
 * @param {string} bookId @param {number|string} chNum @param {any} n @param {string} code @returns {string|null} */
export function whoseWords(bookId, chNum, n, code) {
  const own = bibleFor(code, bookId);
  return isTranslationLoaded(own) ? wordsAt(bookId, chNum, n, own, '-').code : own;
}

/**
 * Whose words a verse or a run of them is in: the edition's `name`, "NKJV" where it carries none of them, "BSB; 44 NKJV"; of a New
 * Testament book beside the Septuagint, the name of the Bible read there.
 * @param {string} name @param {string} bookId @param {number|string} chNum @param {number} from @param {number} to @param {string} code
 */
export function wordsOf(name, bookId, chNum, from, to, code) {
  const own = bibleFor(code, bookId), lent = [];
  if (own !== code) name = translationLabel(own);
  if (own !== 'nkjv') for (let n = from; n <= to; n++) if (whoseWords(bookId, chNum, n, own) === 'nkjv') lent.push(n);
  if (!lent.length) return name;
  return lent.length > to - from ? 'NKJV' : name + '; ' + lent.join(', ') + ' NKJV';
}

/**
 * What stands on the page for a verse that is nobody's: "With verse 17" or "With 12:24" where its words stand in another (that one's
 * `has`, tools/regen-lxx.mjs), else "Not in the Septuagint".
 * @param {string} bookId @param {any} chNum @param {number} n @param {string} code @param {Record<string, any>} [dataOf]
 */
export function gapWords(bookId, chNum, n, code, dataOf = /** @type {any} */ ({})) {
  const data = dataOf[code] || /** @type {any} */ (window)['BIBLE_' + code.toUpperCase()] || {};
  for (const [c, verses] of Object.entries(data[bookId] || {})) for (const v of /** @type {any[]} */ (verses)) {
    if (v.has && v.has.includes(chNum + ':' + n)) return 'With ' + (c === String(chNum) ? 'verse ' : c + ':') + v.n;
  }
  return 'Not in the ' + translationName(code);
}

/** @typedef {{ from: number, to: number, words: string }} Gap */
/**
 * The verses of a chapter that are nobody's, those side by side with the same words as one: verse -> its gap.
 * @param {string} bookId @param {any} chNum @param {number[]} ns  the verses, first to last @param {string} code @param {Record<string, any>} [dataOf]
 * @returns {Record<number, Gap>}
 */
export function gapsIn(bookId, chNum, ns, code, dataOf) {
  const out = /** @type {Record<number, Gap>} */ ({});
  if (optionOf(code).ot) for (const n of ns) {
    if (wordsAt(bookId, chNum, n, code, '', dataOf).code) continue;
    const words = gapWords(bookId, chNum, n, code, dataOf), last = out[n - 1];
    out[n] = last && last.words === words ? last : { from: n, to: n, words };
    out[n].to = n;
  }
  return out;
}

/** A gap's verses as its number says them: "14-26". @param {Gap} gap */
export const gapSpan = (gap) => gap.from + (gap.to > gap.from ? '-' + gap.to : '');

/** What stands over a book its reader's edition has not, naming the Bible it is shown in; '' over any other. @param {string} code @param {string} bookId @param {string} [shown] */
export const elseWhere = (code, bookId, shown = bibleFor(code, bookId)) => (bibleFor(code, bookId) === code ? '' : translationLabel(shown) + ' text: the ' + translationName(code) + ' has no New Testament');

// ── Translation display labels ──────────────────────────────────────────
// The chrome that names the active Bible version (the home "Scriptures of
// Truth" card, the Scriptures hero eyebrow) must reflect settings.translation,
// not a hardcoded "NKJV". They read TRANSLATION_OPTIONS, which index.html
// defines, the single source of truth for the list, so a new translation
// auto-flows everywhere with no extra wiring. They fall back to the NKJV
// strings when the code is unknown or the registry isn't loaded (e.g. a jsdom
// test that never ran index.html).

/** The editions the app offers. index.html declares them with a top-level `const`, which is no property of window, so they are read by name.
 * @returns {any[]} */
export const translationOptions = () => (typeof TRANSLATION_OPTIONS !== 'undefined' && Array.isArray(TRANSLATION_OPTIONS) ? TRANSLATION_OPTIONS : []);

/* ── The translations in the reader's lists (settings.shownTranslations) ──
   He chooses them in the sheet "Bible translation" (TranslationSheet.jsx). One he put away is in no list, no comparison and no
   "Download all"; whatever names it, a link, a note, a search, still opens it, as that asks translationOptions(). */
/** Their ids; null is all of them. @type {string[] | null} */
let _chosen = null;
let _reads = 'nkjv';
/** @type {(chosen: string[] | 'all') => void} */
let _save = () => {};

/**
 * ReadingChromeProvider says it as it is drawn, before anything that lists translations.
 * @param {any} [chosen] settings.shownTranslations: a list of ids; anything else is all of them, and so is a library from before
 * @param {string} [reads] the one he reads @param {(chosen: string[] | 'all') => void} [save]
 */
export function tellShown(chosen, reads, save = () => {}) {
  _chosen = Array.isArray(chosen) ? chosen : null;
  _reads = reads || 'nkjv';
  _save = save;
}

/** These ids in the order of the one list, with the one he reads; and with the NKJV, where they are no more than an Old Testament.
 *  @param {string[] | null} ids null is all of them @returns {string[]} */
export function listed(ids) {
  const on = (/** @type {any} */ o) => !ids || o.id === _reads || ids.includes(o.id), whole = translationOptions().some((o) => on(o) && !o.ot);
  return translationOptions().filter((o) => on(o) || (!whole && o.id === 'nkjv')).map((o) => o.id);
}

/** The ids in his lists. */
export const shownTranslations = () => listed(_chosen);

/** His lists are these now. All there are is 'all', which one that comes later belongs to. @param {string[]} ids */
export const saveShown = (ids) => _save(ids.length < translationOptions().length ? ids : 'all');

/**
 * Short UI tag for a translation code, e.g. "nkjv" -> "NKJV", "kjv" -> "KJV".
 * @param {string} [code] settings.translation id (default "nkjv")
 * @returns {string}
 */
export function translationLabel(code) {
  return optionOf(code).label || 'NKJV';
}

/**
 * The language of a translation's verse text when it is not English, e.g.
 * "rvr" -> "es" (registry `lang`), else undefined; of the Hebrew and Greek, by
 * the verse's own letters. The reader puts it on each verse as the HTML lang
 * attribute, so a screen reader speaks the Reina-Valera in Spanish while the
 * menus around it stay English.
 * @param {string} [code] settings.translation id
 * @param {string} [text] the verse
 * @returns {string|undefined}
 */
export function translationLang(code, text) {
  if (code === 'orig') return /[\u05d0-\u05ea]/.test(text || '') ? 'he' : 'el';
  return optionOf(code).lang;
}

/**
 * Full human name for a translation code, e.g. "nkjv" -> "New King James
 * Version". Derived from the registry `desc` (the part before the " — "
 * editorial note). Used for the Scriptures hero eyebrow.
 * @param {string} [code] settings.translation id (default "nkjv")
 * @returns {string}
 */
export function translationName(code) {
  const found = translationOptions().find((o) => o.id === (code || 'nkjv'));
  if (!found) return 'New King James Version';
  return found.desc.split(/\s[—–-]\s/)[0];
}

/** r-bindex (W2h): the name without "Version" and its year, for the translation pill ("New King James"). */
export function translationShortName(code) {
  return translationName(code).replace(/\s+Version(\s+\d{4})?$/, '').replace(/\s+\d{4}$/, '');
}

/** r-trans (W2h): "Bible translation" rows as the mock draws them: the code, the name, one plain line
 * ("The default", "Modern, public domain"). Built from TRANSLATION_OPTIONS (index.html), never a second list. */
export function translationSheetOptions() {
  return translationOptions().map((o) => {
    const parts = String(o.desc || '').split(/\s[—–]\s/);
    let line = (parts[1] || '').split(' · ')[0].split(':')[0].trim();
    if (line === 'default') line = 'The default';
    line = line ? line.charAt(0).toUpperCase() + line.slice(1) : '';
    return { id: o.id, code: o.label, label: parts[0] || o.label, desc: line };
  });
}

