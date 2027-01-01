/* ═══════════════════════════════════════════════════════════════════════
search/search-data.js: the one way to the search's tables
═══════════════════════════════════════════════════════════════════════
The book abbreviations, named passages, synonyms, stop words, volumes and commands are the classic script
`assets/search-data.js`'s (window.VotSearchData, in bundle-d: src/ui/_entry-d.js). Read at each call, so load order never
matters.
═══════════════════════════════════════════════════════════════════════ */

import { dataFile } from './data-file.js';

/**
 * @typedef {Object} SearchData
 * @property {Set<string>} STOP_WORDS
 * @property {Set<string>} STOP_WORDS_TRIMMED
 * @property {Object<string,string[]>} SYNONYM_MAP
 * @property {string[][]} [TITLE_WORDS]  near-synonyms of the words titles are made of, for matching titles alone (search-words.json `titles`)
 * @property {Object<string,string>} BOOK_ABBREVS
 * @property {Object<string,string>} [BOOK_NAMES_ES]  Spanish book names, exact lookup only (es1)
 * @property {Object<string,string>} [BOOK_ABBREVS_ES]  Reina-Valera abbreviations, exact and before a chapter only (i18n-text-n3)
 * @property {Object<string,string>} [BOOK_ABBREVS_ES_FIRST]  abbreviations a Spanish edition reads as its own books ("ez", "mc")
 * @property {string[]} [STOP_WORDS_ES]  Spanish small words, stop words while the edition is Spanish (i18n-text-n2)
 * @property {string[]} [SYNONYM_KEYS_ES]  English synonym keys that are Spanish words: none while the edition is Spanish
 * @property {Object<string,string>} [NAMES_PRINTED]  the edition's: a typed name as its verses print it (the phrase pass)
 * @property {string[]} [NAME_ARTICLES_ES]  articles a Spanish reader types before the Name ("el Señor"), RVR prints none
 * @property {string[]} [NAME_ARTICLES]  the edition's: an article dropped before a printed name in the phrase pass
 * @property {Object<string,string[]>} [NAME_FORMS_ES]  His names the Spanish Bible prints otherwise ("senor": "jehova")
 * @property {Object<string,string[]>} [NAME_FORMS]  the edition's: more of His names, each searched as its other forms
 * @property {Object<string,string>} BOOK_DISPLAY
 * @property {Object<string,[string, string?]>} [EVERYDAY]  what a reader types -> the word or title the letters use for it, and the topic its verses are of
 * @property {Object<string,string[]>} [ALIKE]  a word -> the others that sound the same
 * @property {Object<string,any>} [PEOPLE]  a person or a place, by name -> the passage that tells of him first
 * @property {Object<string,string>} [ORIGINAL]  a Hebrew or Greek word's name in our letters -> its Strong's number
 * @property {Object<string,string>} [ORIGINAL_OF]  "G rapture": its tongue and the English it is asked for by -> its number
 * @property {Array<Object>} NAMED_PASSAGES
 * @property {Object<string,Object>} NAMED_PASSAGE_INDEX
 * @property {Object<string,number>} WORD_NUMS
 * @property {Object<string,number>} ROMAN_NUMS
 * @property {Array<Object>} VOLUME_COLLECTIONS
 * @property {Object<string,Object>} VOLUME_TOKEN_MAP
 * @property {string[]} OT_BOOK_IDS
 * @property {string[]} NT_BOOK_IDS
 * @property {Object<string,string[]>} GENRE_GROUPS
 * @property {Array<Object>} COMMANDS
 * @property {Object<string,Object>} COMMAND_MAP
 */

/** A table of its own keys: no 'constructor'. */
const bare = () => Object.create(null);

/** Empty fallback so callers never crash if the classic data bundle is absent. */
/** @type {SearchData} */
const EMPTY = {
  STOP_WORDS: new Set(),
  STOP_WORDS_TRIMMED: new Set(),
  SYNONYM_MAP: bare(),
  BOOK_ABBREVS: bare(),
  BOOK_NAMES_ES: bare(),
  BOOK_ABBREVS_ES: bare(),
  BOOK_DISPLAY: bare(),
  NAMED_PASSAGES: [],
  NAMED_PASSAGE_INDEX: bare(),
  WORD_NUMS: bare(),
  ROMAN_NUMS: bare(),
  VOLUME_COLLECTIONS: [],
  VOLUME_TOKEN_MAP: bare(),
  OT_BOOK_IDS: [],
  NT_BOOK_IDS: [],
  GENRE_GROUPS: bare(),
  COMMANDS: [],
  COMMAND_MAP: bare(),
};

/**
 * The shared search-data tables (`window.VotSearchData`), or an empty fallback
 * if the classic data bundle hasn't loaded yet; read for the edition searched (setSearchEdition).
 * @returns {SearchData}
 */
export function searchData() {
  const base = (typeof window !== 'undefined' && window.VotSearchData) || EMPTY;
  return spanish ? spanishView(base) : base;
}

/* The reader's words: what is typed for what the texts say, in search-words.json at the assets root, read beside the index and
never at boot. `synonyms` go both ways (a word in two groups reads the last; 'lord', 'god' and 'father' are in none, being in
every search); `everyday` words are searched as the letters' own for them (engine.js search), their verses those of the topic
a row names third; `passages` are the names a passage goes by, `people` the passage a name alone is told in; `original` the names
of Hebrew and Greek words in our letters, by Strong's number, and the English one is asked for by where its verses would not tell
(original-word.js). */
const FILE = dataFile((json) => takeReaderWords(json));
/** Name the file (ui/_entry-d.js); readerWords() resolves once its words are in the tables (data-file.js). */
export const setReaderWordsSource = FILE.source;
export const readerWords = FILE.ready;
/** "john 14:1-16:33" as a named passage's fields. @param {string} at */
function passageAt(at) {
  const m = /^(\S+) (\d+)(?::(\d+))?(?:-(?:(\d+):)?(\d+))?$/.exec(at);
  if (!m) return null;
  const verses = !!m[3];
  const to = m[5] ? Number(m[5]) : null;
  /** @type {any} */ const p = { bookId: m[1], chapter: Number(m[2]) };
  if (verses) p.verseStart = Number(m[3]);
  if (m[4]) p.chapterEnd = Number(m[4]);
  if (to) { if (verses) p.verseEnd = to; else p.chapterEnd = to; }
  return p;
}
/** Put the file's words into the shared tables. @param {{ synonyms?: string[], alike?: string[], titles?: string[], everyday?: string[][], passages?: string[][], people?: string[][], original?: string[][] }} file  a row: what it is, its names */
export function takeReaderWords(file) {
  const D = typeof window !== 'undefined' && window.VotSearchData;
  if (!D) return;
  const list = (/** @type {string} */ s) => s.split(',').map((w) => w.trim().toLowerCase()).filter(Boolean);
  const map = bare(), alike = bare();
  for (const line of file.synonyms || []) { const group = list(line); for (const w of group) map[w] = group; }
  for (const line of file.alike || []) { const group = list(line); for (const w of group) alike[w] = group.filter((x) => x !== w); }
  const everyday = bare();
  for (const [to, names, about] of file.everyday || []) for (const n of list(names)) everyday[n] = [to, about];
  const index = bare();
  /** @type {any[]} */ const passages = [];
  for (const [at, names] of file.passages || []) {
    const p = passageAt(at);
    if (!p) continue;
    p.keys = list(names);
    passages.push(p);
    for (const k of p.keys) index[k] = p;
  }
  D.SYNONYM_MAP = map;
  D.ALIKE = alike;
  D.TITLE_WORDS = (file.titles || []).map(list);
  D.EVERYDAY = everyday;
  D.PEOPLE = Object.assign(bare(), ...(file.people || []).map(([at, names]) => Object.fromEntries(list(names).map((n) => [n, passageAt(at)]))));
  D.ORIGINAL = Object.assign(bare(), ...(file.original || []).map(([no, names]) => Object.fromEntries(list(names).map((n) => [n, no]))));
  D.ORIGINAL_OF = Object.assign(bare(), ...(file.original || []).map(([no, , english]) => Object.fromEntries(list(english || '').map((w) => [no[0] + ' ' + w, no]))));
  D.NAMED_PASSAGES = passages;
  D.NAMED_PASSAGE_INDEX = index;
  VIEWS.delete(D);
}

/* A Spanish Bible is searched in Spanish. While the edition searched is Spanish, every reader of these tables sees them with the
Spanish ones put over them: the Spanish small words are stop words too, no English synonyms for a word the Spanish Bible holds,
"Señor" searched as RVR's "Jehová" too, and "Ez" and "Mc" are Ezequiel and Marcos. Any other edition reads the tables
untouched. The meaning model stays as it is. */
let spanish = false;
/** The registry's Spanish editions when it is loaded (index.html TRANSLATION_OPTIONS, lang 'es'), else RVR. */
function isSpanishEdition(/** @type {string} */ code) {
  if (!code) return false;
  const w = /** @type {any} */ (typeof window !== 'undefined' ? window : {});
  const opts = typeof TRANSLATION_OPTIONS !== 'undefined' ? TRANSLATION_OPTIONS : w.TRANSLATION_OPTIONS;
  const opt = Array.isArray(opts) ? opts.find((/** @type {any} */ o) => o && o.id === code) : null;
  return opt ? opt.lang === 'es' : code === 'rvr';
}
/** The edition the next searches read the tables for (engine.js: the edition built and the one each search names). */
export function setSearchEdition(/** @type {string|null|undefined} */ code) {
  spanish = isSpanishEdition(String(code || ''));
}
/** @type {WeakMap<object, SearchData>} */ const VIEWS = new WeakMap();
/** The tables as a Spanish edition reads them (one view per loaded table set). */
function spanishView(/** @type {SearchData} */ base) {
  let v = VIEWS.get(base);
  if (v) return v;
  const es = base.STOP_WORDS_ES || [];
  const plus = (/** @type {Set<string>} */ s) => new Set([...(s || []), ...es]);
  const skip = new Set(base.SYNONYM_KEYS_ES || []);
  const syn = bare();
  const forms = Object.assign(bare(), base.NAME_FORMS_ES || {});
  // the phrase pass reads a typed name as its first form, the one the Spanish Bible prints
  const printed = bare();
  for (const k of Object.keys(forms)) printed[k] = forms[k][0];
  for (const k of Object.keys(base.SYNONYM_MAP || {})) if (!skip.has(k)) syn[k] = base.SYNONYM_MAP[k];
  v = {
    ...base,
    STOP_WORDS: plus(base.STOP_WORDS),
    STOP_WORDS_TRIMMED: plus(base.STOP_WORDS_TRIMMED),
    SYNONYM_MAP: syn,
    BOOK_ABBREVS: Object.assign(bare(), base.BOOK_ABBREVS, base.BOOK_ABBREVS_ES_FIRST || {}),
    NAME_FORMS: forms,
    NAMES_PRINTED: printed,
    NAME_ARTICLES: base.NAME_ARTICLES_ES || [],
  };
  VIEWS.set(base, v);
  return v;
}
