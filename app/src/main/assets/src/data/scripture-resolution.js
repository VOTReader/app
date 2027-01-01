/* Every collection of the app (COLLECTIONS and the maps from it), and what a Scripture reference means and says. In
   bundle-b; _entry-b.js puts the names on the window, where bundle-d and index.html find them.

   Nothing runs while it loads but the names given to COLLECTIONS' own entries; the corpora are read when a function is
   called. */

import { sharedIdOf } from '../utils/hl-keys.js';

/* ── The collections ──
   Each one stands here once; navigation, Back, search, the last place read and the loading go by this table. */
export const COLLECTIONS = [
  { volKey: 'one',     cardId: 'volume-one',        readKey: 'volume-one',      globalName: 'LETTERS_V1',      prefaceGlobal: 'LETTERS_V1_PREFACE',      letterScreen: 'vot-one-letter',     indexScreen: 'vot-one-index',     label: 'Volume One',                                              registryLabel: 'Volume One',                                              searchVolId: 'v1',            kind: 'letter',     surpriseType: 'vot-one' },
  { volKey: 'two',     cardId: 'volume-two',        readKey: 'volume-two',      globalName: 'LETTERS',         prefaceGlobal: null,                       letterScreen: 'vot-letter',         indexScreen: 'vot-index',         label: 'Volume Two',                                              registryLabel: 'Volume Two',                                              searchVolId: 'v2',            kind: 'letter',     surpriseType: 'vot' },
  { volKey: 'three',   cardId: 'volume-three',      readKey: 'volume-three',    globalName: 'LETTERS_V3',      prefaceGlobal: 'LETTERS_V3_PREFACE',      letterScreen: 'vot-three-letter',   indexScreen: 'vot-three-index',   label: 'Volume Three',                                            registryLabel: 'Volume Three',                                            searchVolId: 'v3',            kind: 'letter',     surpriseType: 'vot-three' },
  { volKey: 'four',    cardId: 'volume-four',       readKey: 'volume-four',     globalName: 'LETTERS_V4',      prefaceGlobal: 'LETTERS_V4_PREFACE',      letterScreen: 'vot-four-letter',    indexScreen: 'vot-four-index',    label: 'Volume Four',                                             registryLabel: 'Volume Four',                                             searchVolId: 'v4',            kind: 'letter',     surpriseType: 'vot-four' },
  { volKey: 'five',    cardId: 'volume-five',       readKey: 'volume-five',     globalName: 'LETTERS_V5',      prefaceGlobal: 'LETTERS_V5_PREFACE',      letterScreen: 'vot-five-letter',    indexScreen: 'vot-five-index',    label: 'Volume Five',                                             registryLabel: 'Volume Five',                                             searchVolId: 'v5',            kind: 'letter',     surpriseType: 'vot-five' },
  { volKey: 'six',     cardId: 'volume-six',        readKey: 'volume-six',      globalName: 'LETTERS_V6',      prefaceGlobal: 'LETTERS_V6_PREFACE',      letterScreen: 'vot-six-letter',     indexScreen: 'vot-six-index',     label: 'Volume Six',                                              registryLabel: 'Volume Six',                                              searchVolId: 'v6',            kind: 'letter',     surpriseType: 'vot-six' },
  { volKey: 'seven',   cardId: 'volume-seven',      readKey: 'volume-seven',    globalName: 'LETTERS_V7',      prefaceGlobal: 'LETTERS_V7_PREFACE',      letterScreen: 'vot-seven-letter',   indexScreen: 'vot-seven-index',   label: 'Volume Seven',                                            registryLabel: 'Volume Seven',                                            searchVolId: 'v7',            kind: 'letter',     surpriseType: 'vot-seven' },
  { volKey: 'rebuke',  cardId: 'lords-rebuke',      readKey: 'lords-rebuke',    globalName: 'LETTERS_REBUKE',  prefaceGlobal: 'LETTERS_REBUKE_PREFACE',  letterScreen: 'vot-rebuke-letter',  indexScreen: 'vot-rebuke-index',  label: "The Lord's Rebuke",                                       registryLabel: "A Testament Against The World: The Lord's Rebuke",        searchVolId: 'rebuke',        kind: 'letter',     surpriseType: 'vot-rebuke' },
  { volKey: 'wtlb1',   cardId: 'words-to-live-by-1',readKey: 'wtlb-one',        globalName: 'WTLB_ONE',       prefaceGlobal: null,                       letterScreen: 'wtlb-one-entry',     indexScreen: 'wtlb-one-index',    label: 'Words To Live By: Part One',                              registryLabel: 'Words To Live By: Part One',                              searchVolId: 'wtlb1',         kind: 'wtlb',       surpriseType: 'wtlb1' },
  { volKey: 'wtlb2',   cardId: 'words-to-live-by-2',readKey: 'wtlb-two',        globalName: 'WTLB_TWO',       prefaceGlobal: null,                       letterScreen: 'wtlb-two-entry',     indexScreen: 'wtlb-two-index',    label: 'Words To Live By: Part Two',                              registryLabel: 'Words To Live By: Part Two',                              searchVolId: 'wtlb2',         kind: 'wtlb',       surpriseType: 'wtlb2' },
  { volKey: 'blessed', cardId: 'the-blessed',       readKey: 'the-blessed',     globalName: 'THE_BLESSED',     prefaceGlobal: null,                       letterScreen: 'blessed-entry',      indexScreen: 'blessed-index',     label: 'The Blessed',                                             registryLabel: 'The Blessed',                                             searchVolId: 'blessed',       kind: 'blessed',    surpriseType: 'blessed' },
  { volKey: 'flock',   cardId: 'little-flock',      readKey: 'little-flock',    globalName: 'LETTERS_FLOCK',   prefaceGlobal: 'LETTERS_FLOCK_PREFACE',   letterScreen: 'vot-flock-letter',   indexScreen: 'vot-flock-index',   label: "Letters to The Lord's Little Flock",                       registryLabel: "Letters to The Lord's Little Flock",                       searchVolId: 'flock',         kind: 'letter',     surpriseType: 'vot-flock' },
  { volKey: 'timothy', cardId: 'letters-timothy',   readKey: 'letters-timothy', globalName: 'LETTERS_TIMOTHY', prefaceGlobal: 'LETTERS_TIMOTHY_PREFACE', letterScreen: 'vot-timothy-letter', indexScreen: 'vot-timothy-index', label: 'Letters from Timothy',                                    registryLabel: 'Letters from Timothy',                                    searchVolId: 'timothy',       kind: 'letter',     surpriseType: 'vot-timothy' },
  { volKey: 'holydays',cardId: 'holy-days',         readKey: 'holy-days',       globalName: 'HOLY_DAYS',       prefaceGlobal: null,                       letterScreen: 'holy-days-entry',    indexScreen: 'holy-days-index',   label: 'Regarding The Holy Days',                                 registryLabel: 'Regarding The Holy Days',                                 searchVolId: 'holydays',      kind: 'holy-days',  surpriseType: 'holydays' },
  { volKey: 'answers', cardId: null,                readKey: 'answers',         globalName: 'ANSWERS',         prefaceGlobal: null,                       letterScreen: 'answers-entry',      indexScreen: 'answers-home',      label: 'Answers Only God Can Give',                               registryLabel: 'Answers Only God Can Give',                               searchVolId: 'answers',       kind: 'wtlb',       surpriseType: null },
];

export const COL_BY_KEY       = new Map(COLLECTIONS.map(c => [c.volKey, c]));
export const COL_BY_CARD      = new Map(COLLECTIONS.filter(c => c.cardId).map(c => [c.cardId, c]));
export const COL_BY_LETTER_SC = new Map(COLLECTIONS.map(c => [c.letterScreen, c]));
export const COL_BY_INDEX_SC  = new Map(COLLECTIONS.filter(c => c.indexScreen).map(c => [c.indexScreen, c]));
export const COL_BY_SEARCH_ID = new Map(COLLECTIONS.filter(c => c.searchVolId).map(c => [c.searchVolId, c]));
export const COL_BY_READ_KEY  = new Map(COLLECTIONS.filter(c => c.readKey).map(c => [c.readKey, c]));

/* Short names at an edge of the reading order (utils/reading-order.js endName), where they differ from .label.
   shortFromOutside: coming from another family, "Words To Live By" and not "Part One". */
export const _BOUNDARY_SHORT = { flock: 'Little Flock', holydays: 'Holy Days', wtlb1: 'Part One', wtlb2: 'Part Two' };
export const _BOUNDARY_SHORT_OUTSIDE = { wtlb1: 'Words To Live By', wtlb2: 'Words To Live By' };
COLLECTIONS.forEach(c => {
  c.short = _BOUNDARY_SHORT[c.volKey] || c.label;
  c.shortFromOutside = _BOUNDARY_SHORT_OUTSIDE[c.volKey] || null;
});

/* In the order they are read: those with a card on the Volumes page. The whole order, with the Bible, the studies and
   Answers, is utils/reading-order.js. */
export const READING_CHAIN = COLLECTIONS.filter((c) => c.cardId).map((c) => c.volKey);
/** Without The Holy Days, which gathers letters of the others: a song or playlist belongs where its letter is from. */
export const OWN_LETTER_COLS = READING_CHAIN.filter((k) => k !== 'holydays');
export function _isWtlbFamily(col) { return !!col && (col.kind === 'wtlb' || col.kind === 'blessed'); }
export function _boundaryShort(sourceCol, targetCol) {
  if (targetCol.shortFromOutside && _isWtlbFamily(sourceCol) !== _isWtlbFamily(targetCol)) return targetCol.shortFromOutside;
  return targetCol.short;
}

// A computed name on window reads as one of lib.dom's numbered frames (a Window), so these say what they return.
/** @param {any} col @returns {any} */
export function colLetters(col)  { return col && typeof window[col.globalName] !== 'undefined' ? window[col.globalName] : null; }
/** @param {any} col @returns {any} */
export function colPreface(col)  { return col && col.prefaceGlobal && typeof window[col.prefaceGlobal] !== 'undefined' ? window[col.prefaceGlobal] : null; }
export function colLetterArr(col) { if (!col) return []; const arr = colLetters(col); return Array.isArray(arr) ? arr : []; }

export const LETTER_SCREEN_SET = new Set(COLLECTIONS.map(c => c.letterScreen).concat(['bible-study-chapter']));

/* ── References ── */

export function _allBooks() { return window.__ALL_BOOKS || (typeof BOOKS !== 'undefined' ? BOOKS : {}); }
export function _matthew() { return (typeof window !== 'undefined' && window.MATTHEW) || (typeof MATTHEW !== 'undefined' ? MATTHEW : null); }
export function _studies() { return typeof BIBLE_STUDIES !== 'undefined' ? BIBLE_STUDIES : []; }

/**
 * "John 3:16" -> { rawBook:"John", chapter:3, verse:16, verseEnd:null, tag:null }
 * "1 Cor 13:4-7 (NKJV)" -> { rawBook:"1 Cor", chapter:13, verse:4, verseEnd:7, tag:"NKJV" }
 * @param {string} str
 * @returns {{ rawBook: string, chapter: number, verse: number|null, verseEnd: number|null, tag: string|null } | null}
 */
export function parseRefStr(str) {
  if (!str) return null;
  // With an en or em dash the range would become one verse.
  let s = str.trim().replace(/[–—]/g, '-');
  // The translation at the end, letters and digits ("NIV84"). Any other word in brackets is dropped, and the reference
  // still stands.
  /** @type {string | null} */
  let tag = null;
  const tagM = s.match(/\s*\(([^)]*)\)\s*$/);
  if (tagM) { tag = /^[A-Za-z0-9]+$/.test(tagM[1]) ? tagM[1] : null; s = s.slice(0, tagM.index).trim(); }
  // SC4: drop abbreviation periods ("Rev." -> "Rev", "1 Cor." -> "1 Cor"). No
  // reference ever needs a literal period, so this is unambiguous.
  const clean = s.replace(/\./g, '');
  // "3:16a" and "3:16,17" (verse 16; the rest is parseRefRange's) as readers type them.
  const m = clean.match(/^(\d?\s*[A-Za-z][A-Za-z\s]+?)\s+(\d+)(?::(\d+)[a-c]?(?:\s*-\s*(\d+)[a-c]?)?(?:\s*,\s*\d+[a-c]?)*)?$/);
  if (!m) return null;
  return {
    rawBook: m[1].trim(),
    chapter: parseInt(m[2], 10),
    verse: m[3] ? parseInt(m[3], 10) : null,
    verseEnd: m[4] ? parseInt(m[4], 10) : null,
    tag,
  };
}

/* A passage over two chapters ("Revelation 21:1-22:5") has no place in parseRefStr's answer: its start is opened. */
const _CROSS_CHAPTER_TAIL = /:(\d+)\s*-\s*\d+\s*:[\s\d-]+$/;
/* A letter AND a chapter with a verse ("Mark 12:27"), or prose would count. */
const _TAIL_WITH_BOOK = /[A-Za-z].*\d+\s*:\s*\d+/;

/** Canonical single-range ref string rebuilt from parsed parts (drops "(TAG)"). */
function _partRef(p) {
  return p.rawBook + ' ' + p.chapter +
    (p.verse != null ? ':' + p.verse + (p.verseEnd != null ? '-' + p.verseEnd : '') : '');
}

/**
 * A reference with several passages, each in full and to be opened by itself. THE one splitter, for every place that
 * makes a reference tappable.
 *
 * "Isaiah 40:13; Romans 11:34" → 2
 * "Daniel 9:27; 11:31; 12:11" → 3, with the book of the first
 * "Matthew 5:3-4, 7" → 2
 * "Revelation 21:1-22:5" → 1, at its start
 *
 * `ref` stands by itself; `index` is its place among the `;` and `,` pieces, by which the journal puts the text
 * together again letter for letter, for marks count in it. A piece that means nothing is left out.
 *
 * parseRefStr stays as it is: its answer is one passage, and search ranks by it (nav-index.js).
 * @param {string | null | undefined} refStr
 * @returns {{ ref: string, index: number, parsed: ReturnType<typeof parseRefStr> }[]}
 */
export function splitCompoundRef(refStr) {
  if (!refStr) return [];
  // Permanent Rule 1: en/em-dash → ASCII hyphen BEFORE any range parsing.
  // 1-char→1-char, so chunk ordinals still line up with the raw string.
  const src = String(refStr).replace(/[–—]/g, '-');
  const out = [];
  /** @type {any} */
  let last = null;        // the part before — a bookless chunk inherits its book, and its chapter where it names none
  let index = -1;         // chunk ordinal across the whole string
  src.split(';').forEach((segment) => {
    segment.split(',').forEach((chunk, i) => {
      index++;
      const text = chunk.trim();
      if (!text) return;
      const base = text.replace(_CROSS_CHAPTER_TAIL, ':$1');
      // A piece after a comma can name its OWN book ("Matthew 22:32, Mark 12:27"): tried by itself first, but only with
      // a chapter and verse, for "through the 144" (of "the 144,000") reads as a reference too.
      let parsed = i === 0 || _TAIL_WITH_BOOK.test(base) ? parseRefStr(base) : null;
      // Without one it has the book before it, and the chapter unless it names its own ("Exodus 20:12, 21:17"). After a
      // ';' only a range is verses of that chapter ("Mark 14:12-16; 22-26"); a number alone is a chapter ("Psalm 22:1;
      // 23").
      if ((!parsed || !parsed.chapter) && last && /^\d/.test(base)) parsed = parseRefStr(last.rawBook + ' ' + (!/:/.test(base) && (i || (last.verse && /^\d+-/.test(base))) ? last.chapter + ':' : '') + base);
      if (!parsed || !parsed.chapter) return;
      // Whichever chunk supplied a book becomes what later bookless chunks
      // inherit — "Matthew 22:32, Mark 12:27, 13:1" ends at Mark 13:1.
      last = parsed;
      out.push({ ref: _partRef(parsed), index, parsed });
    });
  });
  return out;
}

// The usual short names, tried after the exact ones and before a name's beginning, or "Jud" would find Judges and
// "Phil" Philemon. Keys and values without spaces, in small letters; a value that names no book does no harm.
/** @type {Record<string, string>} */
export const BOOK_ALIASES = {
  gen: 'genesis', ge: 'genesis', exod: 'exodus', exo: 'exodus', ex: 'exodus',
  lev: 'leviticus', lv: 'leviticus', num: 'numbers', nu: 'numbers', nm: 'numbers',
  deut: 'deuteronomy', deu: 'deuteronomy', dt: 'deuteronomy',
  josh: 'joshua', jos: 'joshua', judg: 'judges', jdg: 'judges', jud: 'jude',
  rut: 'ruth', ru: 'ruth',
  '1sam': '1samuel', '2sam': '2samuel', '1sa': '1samuel', '2sa': '2samuel',
  '1kgs': '1kings', '2kgs': '2kings', '1ki': '1kings', '2ki': '2kings',
  '1chr': '1chronicles', '2chr': '2chronicles', '1ch': '1chronicles', '2ch': '2chronicles',
  ezr: 'ezra', neh: 'nehemiah', est: 'esther', esth: 'esther',
  ps: 'psalms', psa: 'psalms', psalm: 'psalms', pss: 'psalms',
  prov: 'proverbs', pro: 'proverbs', prv: 'proverbs',
  eccl: 'ecclesiastes', ecc: 'ecclesiastes', qoh: 'ecclesiastes',
  song: 'songofsolomon', sos: 'songofsolomon', sng: 'songofsolomon',
  isa: 'isaiah', is: 'isaiah', jer: 'jeremiah', je: 'jeremiah',
  lam: 'lamentations', ezek: 'ezekiel', ezk: 'ezekiel', eze: 'ezekiel',
  dan: 'daniel', dn: 'daniel',
  hos: 'hosea', joe: 'joel', jl: 'joel', amo: 'amos', am: 'amos',
  oba: 'obadiah', obad: 'obadiah', jon: 'jonah', mic: 'micah',
  nah: 'nahum', hab: 'habakkuk', zep: 'zephaniah', zeph: 'zephaniah',
  hag: 'haggai', zec: 'zechariah', zech: 'zechariah', mal: 'malachi',
  mt: 'matthew', matt: 'matthew', mk: 'mark', mar: 'mark', mrk: 'mark',
  lk: 'luke', luk: 'luke', jn: 'john', act: 'acts',
  rom: 'romans', ro: 'romans',
  '1cor': '1corinthians', '2cor': '2corinthians', '1co': '1corinthians', '2co': '2corinthians',
  gal: 'galatians', ga: 'galatians', eph: 'ephesians',
  phil: 'philippians', php: 'philippians', pp: 'philippians',
  col: 'colossians',
  '1thess': '1thessalonians', '2thess': '2thessalonians', '1th': '1thessalonians', '2th': '2thessalonians',
  '1tim': '1timothy', '2tim': '2timothy', '1ti': '1timothy', '2ti': '2timothy',
  tit: 'titus', phlm: 'philemon', phm: 'philemon',
  heb: 'hebrews', jas: 'james', jam: 'james', jm: 'james',
  '1pet': '1peter', '2pet': '2peter', '1pe': '1peter', '2pe': '2peter',
  '1jn': '1john', '2jn': '2john', '3jn': '3john', '1jo': '1john', '2jo': '2john', '3jo': '3john',
  rev: 'revelation', re: 'revelation', rv: 'revelation',
  // Spanish names (Reina-Valera 1960, es1); findBook folds accents first, so
  // "Génesis" / "Isaías" match. Génesis, Job, Joel, Daniel, Amós, Nahúm match exactly.
  exodo: 'exodus', levitico: 'leviticus', numeros: 'numbers', deuteronomio: 'deuteronomy',
  josue: 'joshua', jueces: 'judges', '1reyes': '1kings', '2reyes': '2kings',
  '1cronicas': '1chronicles', '2cronicas': '2chronicles', esdras: 'ezra', nehemias: 'nehemiah',
  ester: 'esther', salmos: 'psalms', salmo: 'psalms', proverbios: 'proverbs', eclesiastes: 'ecclesiastes',
  cantares: 'songofsolomon', cantardeloscantares: 'songofsolomon', isaias: 'isaiah', jeremias: 'jeremiah',
  lamentaciones: 'lamentations', ezequiel: 'ezekiel', oseas: 'hosea', abdias: 'obadiah', jonas: 'jonah',
  miqueas: 'micah', habacuc: 'habakkuk', sofonias: 'zephaniah', hageo: 'haggai', zacarias: 'zechariah',
  malaquias: 'malachi', mateo: 'matthew', marcos: 'mark', lucas: 'luke', juan: 'john', hechos: 'acts',
  romanos: 'romans', '1corintios': '1corinthians', '2corintios': '2corinthians', galatas: 'galatians',
  efesios: 'ephesians', filipenses: 'philippians', colosenses: 'colossians',
  '1tesalonicenses': '1thessalonians', '2tesalonicenses': '2thessalonians', '1timoteo': '1timothy',
  '2timoteo': '2timothy', tito: 'titus', filemon: 'philemon', hebreos: 'hebrews', santiago: 'james',
  '1pedro': '1peter', '2pedro': '2peter', '1juan': '1john', '2juan': '2john', '3juan': '3john',
  judas: 'jude', apocalipsis: 'revelation',
};

/**
 * A cite's "Matthew" finds the Study Bible's book (`matthew`); every edition has the Gospel as `matthew-plain`.
 * @param {string} bookId
 * @returns {string}
 */
export function editionBookId(bookId) { return bookId === 'matthew' ? 'matthew-plain' : bookId; }

/**
 * Resolve a raw book name (or alias / abbreviation) to a canonical book key.
 * @param {string} rawName
 * @returns {string | null}
 */
export function findBook(rawName) {
  if (rawName == null) return null;
  const books = _allBooks();
  // "I John" is "1 John". The space after it tells the numeral from Isaiah; III before II before I.
  const roman = String(rawName).replace(/^\s*(III|II|I)\s+/i, (_, r) => r.length + ' ');
  const q = roman.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '');
  if (!q) return null;
  // An exact name first, in a pass of its own: "Jude" must not find Judges. Then by its beginning ("1 Cor").
  for (const k of Object.keys(books)) {
    const b = books[k];
    if (!b || !b.title) continue;
    const t = b.title.toLowerCase().replace(/\s+/g, '');
    if (t === q || b.id === q || t === q + 's' || t.replace(/s$/, '') === q.replace(/s$/, ''))
      return k;
  }
  // SC3: a recognized standard abbreviation resolves to its conventional book
  // BEFORE the loose prefix fallback can grab a same-prefix neighbour.
  const aliased = BOOK_ALIASES[q];
  if (aliased) {
    for (const k of Object.keys(books)) {
      const b = books[k];
      if (!b) continue;
      const t = b.title ? b.title.toLowerCase().replace(/\s+/g, '') : '';
      if (t === aliased || b.id === aliased) return k;
    }
  }
  for (const k of Object.keys(books)) {
    const b = books[k];
    if (!b || !b.title) continue;
    const t = b.title.toLowerCase().replace(/\s+/g, '');
    if (t.startsWith(q)) return k;
  }
  return null;
}

/**
 * The words a saved link points to, of a range all of them, else the ones saved with it.
 * @param {{ type?: string, bookId?: string, chapter?: number, verse?: number, verseEnd?: number, preview?: string, text?: string }} endpoint
 * @param {(verse: any) => string} [say]  a verse's words in another Bible (data/translations.js inReadersBible)
 * @returns {string}
 */
export function resolveVerseText(endpoint, say = (v) => v.text) {
  const { verse, verseEnd } = endpoint, words = (/** @type {any[]} */ verses) => (verses || [])
    .filter((v) => v.n === verse || (v.n > Number(verse) && v.n <= Number(verseEnd))).map(say).filter(Boolean).join(' ');
  if (endpoint.type === 'bible') {
    const book = endpoint.bookId ? _allBooks()[endpoint.bookId] : null;
    if (!book) return endpoint.preview || '';
    const ch = book.chapters && book.chapters.find(c => c.num === endpoint.chapter);
    if (!ch) return endpoint.preview || '';
    return words(ch.sections && ch.sections.flatMap(s => s.verses)) || endpoint.preview || '';
  }
  if (endpoint.type === 'study') {
    const M = _matthew();
    if (!M) return endpoint.preview || '';
    const ch = M.chapters && M.chapters.find(c => c.num === endpoint.chapter);
    if (!ch) return endpoint.preview || '';
    if (verse) return words(ch.verses) || endpoint.preview || '';
    return ch.title || endpoint.preview || '';
  }
  // Letter/WTLB/Blessed/Holy-Days endpoint — preview already carries excerpt
  // text or preview text saved at link-creation time.
  return endpoint.text || endpoint.preview || '';
}

/* Where an entry with this id is shown: its collection, screen and, for a study, the study. Null when there is none.
   For links, notes and bookmarks that know only a key.
   `kindHint` keeps to the kind the key names, for ids repeat. The answer's `id` is the entry's own, where a key's can
   say more (hl-keys.js keyIdOf). */
export function findEntryContext(id, kindHint) {
  if (!id) return null;
  /** The entry in one collection, its preface first. @param {any} col */
  const within = (col) => {
    const pref = colPreface(col);
    const entry = pref && pref.id === id ? pref : colLetterArr(col).find(e => e && e.id === id);
    return entry && { kind: col.kind, screen: col.letterScreen, collection: col.label, title: entry.title || id, entry, id };
  };
  // A key's id that names its collection too (hl-keys.js keyIdOf): that one's, and `id` above is the entry's own.
  const shared = sharedIdOf(id);
  if (shared) { id = shared[2]; return within(COL_BY_KEY.get(shared[1])) || null; }
  // Three ids are in two collections (devotion, the-fear-of-the-lord, ears-to-hear): without a hint the letter is
  // meant.
  // A letter in The Holy Days has `letter:` keys, and every entry of The Blessed and The Holy Days has `wtlb:` keys: so
  // those collections are looked in too, after the key's own kind.
  const kinds = !kindHint ? ['letter', ''] : kindHint === 'letter' ? [kindHint, 'holy-days'] : kindHint === 'wtlb' ? [kindHint, 'blessed', 'holy-days'] : [kindHint];
  for (const kind of kinds) for (const col of COLLECTIONS) {
    const at = (!kind || col.kind === kind) && within(col);
    if (at) return at;
  }
  // An Answers topic before its texts are loaded: the list of titles (utils/answers-links.js) names it and its screen.
  // `entry` is null: not loaded yet.
  if (!kindHint || kindHint === 'wtlb') {
    const titles = typeof window !== 'undefined' ? window.__answersTitles : null;
    const t = titles && Object.prototype.hasOwnProperty.call(titles, id) ? titles[id] : null;
    const aCol = t && COL_BY_KEY && COL_BY_KEY.get ? COL_BY_KEY.get('answers') : null;
    if (aCol) return { kind: aCol.kind, screen: aCol.letterScreen, collection: aCol.label, title: t, entry: null, id };
  }
  if (kindHint && kindHint !== 'letter') return null;
  var _bs = _studies();
  if (_bs.length > 0) {
    for (const study of _bs) {
      if (!study || !Array.isArray(study.chapters)) continue;
      const f = study.chapters.find(c => c && c.id === id);
      if (f) return { kind: 'study-letter', screen: 'bible-study-chapter', collection: study.title || 'Bible Study', title: f.title || id, entry: f, studyId: study.slug || study.id, studyChapterId: f.id, id };
    }
  }
  return null;
}

/**
 * The words of a verse, a range or a whole chapter, put together. "John 3:16", "John 3:16-18 (KJV)", "1 Kings 22"
 * (every verse, numbered "1. ").
 * @param {string} ref
 * @returns {string | null}
 */
export function lookupVersesFromBooks(ref) {
  // Each passage by itself, split by splitCompoundRef as the tap targets are.
  if (typeof ref === 'string' && /[;,]/.test(ref)) {
    const parts = splitCompoundRef(ref);
    if (parts.length > 1) {
      const texts = parts.map((p) => lookupVersesFromBooks(p.ref)).filter(Boolean);
      return texts.length ? texts.join(' ') : null;
    }
  }
  const p = parseRefStr(ref);
  if (!p) return null;
  const bookKey = findBook(p.rawBook);
  if (!bookKey) return null;
  // Without a verse the WHOLE chapter.
  const vStart = p.verse != null ? p.verse : 1;
  const vEnd = p.verseEnd || p.verse || Infinity;

  // From that translation when it is loaded; else load it, and show the NKJV this once.
  if (p.tag) {
    const code = String(p.tag).toLowerCase();
    if (code !== 'nkjv') {
      const data = (typeof window !== 'undefined') ? window['BIBLE_' + code.toUpperCase()] : null;
      if (data) {
        // Its own words or none: a verse it has not is never the NKJV's under its name.
        const altList = ((data[editionBookId(bookKey)] || {})[p.chapter] || []).filter(v => v.n >= vStart && v.n <= vEnd);
        return altList.length === 1 ? altList[0].text : altList.map(v => `${v.n}. ${v.text}`).join(' ') || null;
      }
      if (typeof loadTranslation === 'function') {
        // Fire-and-forget; user re-tap shows correct text next time.
        try { loadTranslation(code); } catch (e) {}
      }
    }
  }

  // Default NKJV path
  const books = _allBooks();
  // Matthew's NKJV is 'matthew-plain'; 'matthew' is the study's own text, and once that had loaded a note showed its words as the NKJV's.
  const book = books[editionBookId(bookKey)] || books[bookKey];
  const chapter = (book && book.chapters || []).find(c => c.num === p.chapter);
  if (!chapter) return null;
  const allVerses = chapter.sections ?
    chapter.sections.flatMap(s => s.verses || []) :
    chapter.verses || [];
  const verses = allVerses.filter(v => v.n >= vStart && v.n <= vEnd);
  if (!verses.length) return null;
  return verses.length === 1 ? verses[0].text : verses.map(v => `${v.n}. ${v.text}`).join(' ');
}
