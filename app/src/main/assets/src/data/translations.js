/* The translations and the Bible studies: loading them when they are wanted, and whose words stand at a verse. */

import { addScript } from '../utils/add-script.js';
import { tongueOf } from '../utils/book-category.js';
import { moveStudyMarks } from '../utils/study-mark-moves.js';

export const _translationPromises = {}; // code -> Promise that resolves when loaded
export const _translationLoaded = {};   // code -> true once global is available
export let _bibleStudiesPromise = null;

export function loadTranslation(code) {
  if (!code || code === 'nkjv') return Promise.resolve();
  // `code` can come from an imported backup and becomes part of a <script> address: only a bare lowercase word, as
  // every real id is.
  if (!/^[a-z]{2,8}$/.test(code)) return Promise.resolve();
  // Cites also name translations we have no file for (CJB, ESV …): their words stand in the letter's own dictionary. No
  // request for those.
  if (typeof TRANSLATION_OPTIONS !== 'undefined' && !TRANSLATION_OPTIONS.some((o) => o.id === code)) return Promise.resolve();
  // An overlay (`base`, as rkjv over kjv) needs its base loaded beside it. Over the NKJV, which is there, nothing.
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
 * The Bible read where an edition of the Old Testament alone (`ot`: the Septuagint) has no book: the reader's own, or
 * the one before it (settings.bibleBefore), else the NKJV. Never the Greek, among English words.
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
      // A failure is not kept, so that the next opening tries again; and it is written down, for the reader only sees
      // the NKJV.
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
    // Links find the studies' pages from now on, and marks whose passage has another key now move before a page is
    // drawn.
    addScript('src/data/bible-studies.js', () => { window.__finishVotInit?.(); moveStudyMarks(); resolve(true); }, () => {
      // Not kept either. False lets the caller offer "Try again".
      _bibleStudiesPromise = null;
      try { if (window.DiagnosticLog) window.DiagnosticLog.error('studies', 'failed to load bible-studies.js'); } catch (_e) {}
      resolve(false);
    });
  });
  return _bibleStudiesPromise;
}

/* The WEB and the HNV have the end of Romans at 14:24-26, where the page asks for 16:25-27:
   `translation|bookId|chapter` -> { verse: [chapter, verse] }. Only for a real difference of versification, never for
   words that are missing. */
const _VERSIFICATION_ALIAS = {
  'web|romans|16': { 25: ['14', 24], 26: ['14', 25], 27: ['14', 26] },
  'hnv|romans|16': { 25: ['14', 24], 26: ['14', 25], 27: ['14', 26] },
};

/**
 * Free every loaded translation but the chosen one and what it falls back to: each takes some 32 MB.
 * - The promise goes with the words, or they can never be loaded again.
 * - The BASE stays: without it every verse the overlay lacks would be shown in the NKJV, without a sign. So does the
 * Septuagint's New Testament (besideOf).
 * Not called for a translation that only a cite loaded (scripture-resolution.js).
 * @param {string} selected - the reader's current translation ('nkjv' frees all)
 * @returns {string[]} the codes actually freed, for the caller to log or test
 */
export function releaseTranslationsExcept(selected) {
  const keep = new Set(['nkjv']);
  for (const code of [selected, ...Object.keys(_held)]) for (let c = /** @type {string|null} */ (code); c; c = besideOf(c)) keep.add(c);
  const freed = [];
  for (const code of Object.keys(_translationLoaded)) {
    if (keep.has(code)) continue;
    // `var BIBLE_<CODE>` of a classic script cannot be deleted; without its value the memory is free, and everybody
    // tests for that. What stood in its verses before goes too (utils/verse-was.js).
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
 * Keep an edition (and its base) while a view shows it: a chapter that follows a recording shows that one's, not the
 * reader's. Returns the function that lets go, which frees nothing by itself.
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
 * In memory? The NKJV always is. Until then translateVerse answers with the NKJV.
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
 * Would it show a number without words: '', null or only spaces?
 * @param {*} v
 * @returns {boolean}
 */
function _blank(v) {
  return typeof v !== 'string' || v.trim() === '';
}

/**
 * '' where it has none. Verse n is the nth of its chapter, unless one before it is left out.
 * @param {any} data @param {string} bookId @param {any} chNum @param {number} n @returns {string}
 */
function _textAt(data, bookId, chNum, n) {
  const list = (data && data[bookId] && data[bookId][chNum]) || [], v = list[n - 1];
  const t = (v && v.n === n ? v : list.find((/** @type {any} */ x) => x && x.n === n) || {}).text;
  return _blank(t) ? '' : t;
}

/**
 * WHOSE WORDS STAND AT A VERSE for a reader of an edition, and the words: what everything asks that shows, names,
 * copies or speaks a verse. `code` is
 * the edition itself, where it has the verse (KJV-R too where its words are the KJV's);
 * another's: the Bible read before, for the New Testament beside the Septuagint; the NKJV for the few verses others
 * leave out, and for every verse until the file is loaded;
 * null, without words: nobody's. The Septuagint lacks some two hundred verses, and nothing may stand there under its
 * name (gapWords).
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
 * In the reader's own Bible, for what quotes it beside the page; for a reader of the Hebrew or Greek the NKJV, as in
 * Search. '' for a verse that is nobody's.
 * @param {string} bookId @param {number|string} chNum @returns {(verse: any) => string}
 */
export function inReadersBible(bookId, chNum) {
  const code = readersBible();
  return (verse) => (code === 'orig' ? verse.text : translateVerse(bookId, chNum, verse, code).trim());
}

/**
 * A cite's "Matthew" finds the Study Bible's book (`matthew`); every edition has the Gospel as `matthew-plain`.
 * @param {string} bookId
 * @returns {string}
 */
export function editionBookId(bookId) { return bookId === 'matthew' ? 'matthew-plain' : bookId; }

/**
 * A typed reference by the page's own numbers: "Romans 14:24" of the WEB is 16:25 there. Any other as it came.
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
 * The number under which the Bible `to` has the words of verse n in `from` (_TURNED).
 * @param {string} bookId @param {number} chapter @param {number} n @param {string} from @param {string} to
 */
export function numberIn(bookId, chapter, n, from, to) {
  const [first, those] = _TURNED[editionBookId(bookId) + ':' + chapter] || [0, []];
  return those.includes(from) !== those.includes(to) && (n === first || n === first + 1) ? 2 * first + 1 - n : n;
}

/**
 * Under its own numbers; undefined until it is loaded.
 * @param {string} bookId @param {number} chNum @param {string} code @returns {{ n: number, text: string }[] | undefined}
 */
export const editionChapter = (bookId, chNum, code) => /** @type {any} */ (window)['BIBLE_' + code.toUpperCase()]?.[bookId]?.[chNum];

/**
 * One verse as an edition prints it, or null when it has none: wordsAt, but nobody else's.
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

/**
 * Of an edition not loaded yet: its own, as the page will show them.
 * @param {string} bookId @param {number|string} chNum @param {any} n @param {string} code @returns {string|null}
 */
export function whoseWords(bookId, chNum, n, code) {
  const own = bibleFor(code, bookId);
  return isTranslationLoaded(own) ? wordsAt(bookId, chNum, n, own, '-').code : own;
}

/**
 * The edition's `name`, "NKJV" where it has none of them, "BSB; 44 NKJV" where it lacks some; for a New Testament book
 * beside the Septuagint the Bible read there.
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
 * "With verse 17" or "With 12:24", where the words stand in another verse (its `has`, tools/regen-lxx.mjs), else "Not
 * in the Septuagint".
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
 * verse -> its gap; those side by side with the same words are one.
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

/**
 * Over a book that the reader's edition has not: the Bible it is shown in; else ''. @param {string} code @param
 * {string} bookId @param {string} [shown]
 */
export const elseWhere = (code, bookId, shown = bibleFor(code, bookId)) => (bibleFor(code, bookId) === code ? '' : translationLabel(shown) + ' text: the ' + translationName(code) + ' has no New Testament');

// ── What a translation is called ──
// From TRANSLATION_OPTIONS (index.html), the one list; the NKJV's names where that is not there or does not know the
// code.

/** The editions the app offers. index.html declares them with a top-level `const`, which is no property of window, so they are read by name.
 * @returns {any[]} */
export const translationOptions = () => (typeof TRANSLATION_OPTIONS !== 'undefined' && Array.isArray(TRANSLATION_OPTIONS) ? TRANSLATION_OPTIONS : []);

/* ── The translations in the reader's lists (settings.shownTranslations) ──
   One put away (TranslationSheet.jsx) is in no list, no comparison and no "Download all"; a link, a note or a search
   still opens it, for those ask translationOptions(). */
/** Their ids; null is all of them. @type {string[] | null} */
let _chosen = null;
let _reads = 'nkjv';
/** @type {(chosen: string[] | 'all') => void} */
let _save = () => {};

/**
 * ReadingChromeProvider says it before anything lists translations.
 * @param {any} [chosen] settings.shownTranslations: a list of ids; anything else is all of them, and so is a library from before
 * @param {string} [reads] the one he reads @param {(chosen: string[] | 'all') => void} [save]
 */
export function tellShown(chosen, reads, save = () => {}) {
  _chosen = Array.isArray(chosen) ? chosen : null;
  _reads = reads || 'nkjv';
  _save = save;
}

/**
 * In the order of the one list, with the one being read, and with the NKJV where they are only an Old Testament.
 * @param {string[] | null} ids null is all of them @returns {string[]}
 */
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
 * The HTML lang of a verse that is not English ("rvr" -> "es"), else undefined; of the Hebrew and Greek by its letters.
 * So that a screen reader speaks it in its own language.
 * @param {string} [code] settings.translation id
 * @param {string} [text] the verse
 * @returns {string|undefined}
 */
export function translationLang(code, text) {
  if (code === 'orig') return /[\u05d0-\u05ea]/.test(text || '') ? 'he' : 'el';
  return optionOf(code).lang;
}

/**
 * "nkjv" -> "New King James Version": the part of `desc` before the " — ".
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

/** For the sheet "Bible translation": the code, the name and one line each. */
export function translationSheetOptions() {
  return translationOptions().map((o) => {
    const parts = String(o.desc || '').split(/\s[—–]\s/);
    let line = (parts[1] || '').split(' · ')[0].split(':')[0].trim();
    if (line === 'default') line = 'The default';
    line = line ? line.charAt(0).toUpperCase() + line.slice(1) : '';
    return { id: o.id, code: o.label, label: parts[0] || o.label, desc: line };
  });
}

