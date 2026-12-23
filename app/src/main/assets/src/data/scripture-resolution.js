/* ═══════════════════════════════════════════════════════════════════════
   SCRIPTURE / COLLECTION RESOLUTION — single source of truth for
   the collection registry (COLLECTIONS + COL_BY_* derived maps) AND
   the scripture-reference primitives (parseRefStr / findBook /
   parseScriptureRef / lookupVersesFromBooks / resolveVerseText /
   findEntryContext).
   ═══════════════════════════════════════════════════════════════════════
   Global-scope module. Concatenates with index.html via <script src> —
   every name below is a global the rest of the app calls by bare name
   (same pattern as dom-links.js, dom-bookmarks.js, annotation-engine.js).

   Loaded right after the journal modules and BEFORE the inline <script>
   block that consumes these. Nothing here executes at module-load time
   except the COLLECTIONS.forEach() that attaches `short` / `shortFromOutside`
   properties to its own array entries — that uses only this module's own
   data (no external globals). All other functions are pure or read data
   globals (BOOKS / MATTHEW / LETTERS_* / BIBLE_STUDIES / window.BIBLE_*) at
   CALL time, by which point every data <script src> has already loaded.

   Exposed globals (all reachable by bare name across script blocks):
     COLLECTIONS  + COL_BY_KEY / _CARD / _LETTER_SC / _INDEX_SC /
                    _SEARCH_ID / _READ_KEY
     _NAV_ICONS, COL_NAV_ICON, _BOUNDARY_SHORT, _BOUNDARY_SHORT_OUTSIDE
     READING_CHAIN, _isWtlbFamily, _boundaryShort
     colLetters, colPreface, colLetterArr, LETTER_SCREEN_SET
     _allBooks, _matthew, _studies
     parseRefStr, splitCompoundRef, findBook, parseScriptureRef
     resolveVerseText, findEntryContext, lookupVersesFromBooks
   ═══════════════════════════════════════════════════════════════════════ */

/* ═══════════════════════════════════════════════════════════════
   COLLECTION REGISTRY
   Single source of truth for every content collection in the app.
   Every volume/letter-collection/entry-collection is defined here
   once; all navigation, back-routing, search, last-read tracking,
   and data loading derive from this table.
   indexed: false = search never indexes it (Hidden Manna, owner policy), so a search
   opened there offers no "In <collection>" scope (sweep W34).
═══════════════════════════════════════════════════════════════ */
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
  { volKey: 'hm',      cardId: null,                readKey: 'hidden-manna',    globalName: 'HIDDEN_MANNA',    prefaceGlobal: null,                       letterScreen: 'hm-letter',          indexScreen: null,                label: 'Hidden Manna',                                            registryLabel: 'Hidden Manna',                                            searchVolId: 'hidden-manna',  kind: 'letter',     surpriseType: null, indexed: false }
];

export const COL_BY_KEY       = new Map(COLLECTIONS.map(c => [c.volKey, c]));
export const COL_BY_CARD      = new Map(COLLECTIONS.filter(c => c.cardId).map(c => [c.cardId, c]));
export const COL_BY_LETTER_SC = new Map(COLLECTIONS.map(c => [c.letterScreen, c]));
export const COL_BY_INDEX_SC  = new Map(COLLECTIONS.filter(c => c.indexScreen).map(c => [c.indexScreen, c]));
export const COL_BY_SEARCH_ID = new Map(COLLECTIONS.filter(c => c.searchVolId).map(c => [c.searchVolId, c]));
export const COL_BY_READ_KEY  = new Map(COLLECTIONS.filter(c => c.readKey).map(c => [c.readKey, c]));
export const _NAV_ICONS = {one:'V1',two:'V2',three:'V3',four:'V4',five:'V5',six:'V6',seven:'V7',timothy:'LT',flock:'LF',rebuke:'LR',wtlb1:'W1',wtlb2:'W2',blessed:'TB',holydays:'HD',answers:'AN',hm:'HM'};
export const COL_NAV_ICON = new Map(COLLECTIONS.map(c => [c.label, _NAV_ICONS[c.volKey] || '?']));

/* Boundary-card short labels (default to .label when same). Used by the
   reading order (utils/reading-order.js endName) to say where a card leads
   across an edge. shortFromOutside is the label shown when crossing in from a
   different "family" (Rebuke→WTLB1 shows "Words To Live By", not "Part One"). */
export const _BOUNDARY_SHORT = { flock: 'Little Flock', holydays: 'Holy Days', wtlb1: 'Part One', wtlb2: 'Part Two' };
export const _BOUNDARY_SHORT_OUTSIDE = { wtlb1: 'Words To Live By', wtlb2: 'Words To Live By' };
COLLECTIONS.forEach(c => {
  c.short = _BOUNDARY_SHORT[c.volKey] || c.label;
  c.shortFromOutside = _BOUNDARY_SHORT_OUTSIDE[c.volKey] || null;
});

/* The Volumes' collections in the order they are read: the registry's own (each has a card on the Volumes page). A
   collection added to COLLECTIONS with a card is read, listened to and listed at the place its row stands; the whole
   order, the Bible, the studies and Answers with it, is utils/reading-order.js. */
export const READING_CHAIN = COLLECTIONS.filter((c) => c.cardId).map((c) => c.volKey);
/** Those whose letters are their own, in the same order: The Holy Days gathers letters that stand in the others, so a song
 *  or a playlist of a letter belongs to the collection it came from. */
export const OWN_LETTER_COLS = READING_CHAIN.filter((k) => k !== 'holydays');
/** The collections the reading order never holds, each with its reason (utils/reading-order.js). */
export const NOT_IN_READING_ORDER = Object.freeze({
  hm: 'Hidden Manna is reached only from the Matthew study, never from a list, a search or a Next button (owner policy)',
});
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

/* ═══════════════════════════════════════════════════════════════
   SCRIPTURE REFERENCE PRIMITIVES
   Shared by parseScriptureRef, lookupVersesFromBooks, searchNavIndex.
═══════════════════════════════════════════════════════════════ */

export function _allBooks() { return window.__ALL_BOOKS || (typeof BOOKS !== 'undefined' ? BOOKS : {}); }
export function _matthew() { return (typeof window !== 'undefined' && window.MATTHEW) || (typeof MATTHEW !== 'undefined' ? MATTHEW : null); }
export function _studies() { return typeof BIBLE_STUDIES !== 'undefined' ? BIBLE_STUDIES : []; }

/**
 * Parse a raw reference string into structured parts.
 * "John 3:16" -> { rawBook:"John", chapter:3, verse:16, verseEnd:null, tag:null }
 * "1 Cor 13:4-7 (NKJV)" -> { rawBook:"1 Cor", chapter:13, verse:4, verseEnd:7, tag:"NKJV" }
 * @param {string} str
 * @returns {{ rawBook: string, chapter: number, verse: number|null, verseEnd: number|null, tag: string|null } | null}
 */
export function parseRefStr(str) {
  if (!str) return null;
  // U12: normalize en/em-dash → ASCII hyphen so a verse range that slipped the
  // data gate (check_balance.py) still parses as a range instead of silently
  // collapsing to a single verse. Defense-in-depth; the gate stays the
  // enforcement layer, but a stray "3:16–18" shouldn't drop the range here.
  let s = str.trim().replace(/[–—]/g, '-');
  // SC4: strip a trailing translation tag and capture it. Accept letters AND
  // digits ("NIV84"); an unrecognized parenthetical is dropped (fail-soft) so
  // a junk tag doesn't fail the whole ref.
  /** @type {string | null} */
  let tag = null;
  const tagM = s.match(/\s*\(([^)]*)\)\s*$/);
  if (tagM) { tag = /^[A-Za-z0-9]+$/.test(tagM[1]) ? tagM[1] : null; s = s.slice(0, tagM.index).trim(); }
  // SC4: drop abbreviation periods ("Rev." -> "Rev", "1 Cor." -> "1 Cor"). No
  // reference ever needs a literal period, so this is unambiguous.
  const clean = s.replace(/\./g, '');
  // SC4: tolerate a trailing verse letter ("3:16a") and a comma-list tail
  // ("3:16,17" -> primary verse 16; the extra members are consumed, not
  // expanded — parseRefRange owns full list expansion). Gate-validated DATA
  // never needs these, but a USER-typed ref shouldn't fail outright.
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

/* A cross-chapter span ("Revelation 21:1-22:5"). parseRefStr can't express two
   chapters in one result, so the tail is dropped and we navigate to the START
   verse — the reader lands at the top of the passage and reads on. ZERO refs of
   this shape ship in the corpus today; this is robustness, not a live fix. */
const _CROSS_CHAPTER_TAIL = /:(\d+)\s*-\s*\d+\s*:\s*\d+\s*$/;
/* A comma tail that spells out its own book: at least one letter AND an
   explicit chapter:verse ("Mark 12:27", "Isaiah 45:2 (NKJV)"). The
   chapter:verse requirement is the prose guard — see splitCompoundRef. */
const _TAIL_WITH_BOOK = /[A-Za-z].*\d+\s*:\s*\d+/;

/** Canonical single-range ref string rebuilt from parsed parts (drops "(TAG)"). */
function _partRef(p) {
  return p.rawBook + ' ' + p.chapter +
    (p.verse != null ? ':' + p.verse + (p.verseEnd != null ? '-' + p.verseEnd : '') : '');
}

/**
 * Split a compound reference into self-contained, individually-navigable parts.
 * THE shared splitter — every surface that makes a ref tappable per-passage
 * (hooks/use-go-to-ref.js, the journal {{ref:}} chips) goes through this, so a compound
 * behaves identically everywhere.
 *
 *   "Isaiah 40:13; Romans 11:34" → 2 parts (plain semicolon list)
 *   "Daniel 9:27; 11:31; 12:11"  → 3 parts — segments 2..N INHERIT the book
 *   "Matthew 5:3-4, 7"           → 2 parts — the comma list is EXPANDED
 *   "Revelation 21:1-22:5"       → 1 part navigating to the start (21:1)
 *
 * `ref` is the canonical self-contained string; `index` is the part's ordinal
 * among the source's `;`/`,`-delimited chunks, which lets a renderer rebuild
 * the ORIGINAL string character-for-character (separators and all) while
 * making each chunk its own tap target — load-bearing for the journal, whose
 * blocks are annotatable and whose highlight offsets walk that text.
 * Chunks that parse to nothing even with the carried book are dropped
 * individually — the rest of the compound still works.
 *
 * NOTE: parseRefStr itself is deliberately untouched. Its single-object return
 * shape is a pinned contract (4 toEqual tests) and it is the search-ranking
 * choke point (nav-index.js gives its hits a 1000-point boost); the split
 * belongs at the callers, in ONE place, which is this function.
 *
 * @param {string | null | undefined} refStr
 * @returns {{ ref: string, index: number, parsed: ReturnType<typeof parseRefStr> }[]}
 */
export function splitCompoundRef(refStr) {
  if (!refStr) return [];
  // Permanent Rule 1: en/em-dash → ASCII hyphen BEFORE any range parsing.
  // 1-char→1-char, so chunk ordinals still line up with the raw string.
  const src = String(refStr).replace(/[–—]/g, '-');
  const out = [];
  /** @type {string | null} */
  let carryBook = null;   // last book seen — inherited by a bookless segment
  let index = -1;         // chunk ordinal across the whole string
  src.split(';').forEach((segment) => {
    /** @type {string | null} */
    let segBook = null;
    /** @type {number | null} */
    let segChapter = null;
    segment.split(',').forEach((chunk, i) => {
      index++;
      const text = chunk.trim();
      if (!text) return;
      const base = text.replace(_CROSS_CHAPTER_TAIL, ':$1');
      /** @type {ReturnType<typeof parseRefStr>} */
      let parsed = null;
      if (i === 0) {
        parsed = parseRefStr(base);
        if ((!parsed || !parsed.chapter) && carryBook) parsed = parseRefStr(carryBook + ' ' + base);
      } else {
        // A comma tail can name its OWN book — "Matthew 22:32, Mark 12:27",
        // "1 John 2:4, Revelation 12:17, Revelation 14:12". Try it standalone
        // FIRST. Until 2026-08-04 this branch only handled bookless numeric
        // tails, so every tail that spelled out a book was silently dropped
        // and those passages had no tap target at all: 35 of the corpus's 66
        // compound refs, 56 passages in total. parseRefStr is strict enough
        // that a prose chunk ("then in the Day of The Lord") still parses to
        // nothing, so this cannot invent targets out of commas in sentences.
        // Require an explicit chapter:verse before trying a lettered tail
        // standalone. parseRefStr's loose book-prefix fallback is happy to
        // read "through the 144" (out of "…the 144,000…") as a reference, so
        // prose that merely contains commas would otherwise sprout a bogus
        // tap target. Every real compound tail in the corpus is Book C:V.
        if (_TAIL_WITH_BOOK.test(base)) parsed = parseRefStr(base);
        if ((!parsed || !parsed.chapter) && segBook && segChapter != null && /^\d/.test(base)) {
          // Bookless tail: inherit the book, and the chapter too UNLESS it
          // names its own ("Exodus 20:12, 21:17" — matthew.js ships this).
          parsed = parseRefStr(/^\d+\s*:/.test(base)
            ? segBook + ' ' + base
            : segBook + ' ' + segChapter + ':' + base);
        }
      }
      if (!parsed || !parsed.chapter) return;
      // Whichever chunk supplied a book becomes what later bookless chunks
      // inherit — "Matthew 22:32, Mark 12:27, 13:1" ends at Mark 13:1.
      if (i === 0 || _TAIL_WITH_BOOK.test(base)) { segBook = parsed.rawBook; segChapter = parsed.chapter; carryBook = parsed.rawBook; }
      out.push({ ref: _partRef(parsed), index, parsed });
    });
  });
  return out;
}

// SC3 — standard book abbreviations, consulted AFTER the exact pass and BEFORE
// the loose prefix fallback. Without it, an abbreviation resolved to whatever
// book shares its prefix FIRST ("Jud"->Judges, "Phil"->Philemon, "Col"->the
// first "Co…"). Keys are despaced+lowercased to match `q`; VALUES are the
// despaced canonical id/title — a value that matches no book is harmless (it
// just falls through to the prefix pass), so the table is fail-safe.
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
 * The book id an edition file keys a book under. A cite's "Matthew" finds the VOT study book (`matthew`, first in
 * __ALL_BOOKS); every edition file holds the plain Gospel as `matthew-plain`, as the reader's own Matthew does.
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
  // SC2: normalize a leading Roman-numeral ordinal — "I John" -> "1 John",
  // "II Corinthians" -> "2 …", "III John" -> "3 …". The required trailing \s+
  // distinguishes the ordinal token from a book that merely begins with I
  // (Isaiah). Try III/II/I longest-first so "III" isn't read as I + II.
  const roman = String(rawName).replace(/^\s*(III|II|I)\s+/i, (_, r) => r.length + ' ');
  const q = roman.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '');
  if (!q) return null;
  // U12: two passes so an EXACT match always beats a prefix hit. A single-pass
  // startsWith returned the first key that happened to share a prefix — so
  // "Jude" could resolve to "Judges" (or any "Jo…" to whichever book sorted
  // first). Pass 1 = exact title / id / singular-plural variant; pass 2 = the
  // prefix fallback (abbreviations like "Jo" / "1 Cor"), first hit as before.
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
 * Parse + resolve a reference to a book key, display label, and verse text.
 * "John 3:16" -> { bookId:"john", bookTitle:"John", chapter:3, verse:16, verseEnd:null, label:"John 3:16", text:"..." }
 * @param {string} str
 * @returns {{ bookId: string, bookTitle: string, chapter: number, verse: number, verseEnd: number|null, label: string, text: string } | null}
 */
export function parseScriptureRef(str) {
  const p = parseRefStr(str);
  if (!p || p.verse == null) return null;
  const bookKey = findBook(p.rawBook);
  if (!bookKey) return null;
  const books = _allBooks();
  const book = books[bookKey];
  const ch = book.chapters && book.chapters.find(c => c.num === p.chapter);
  if (!ch) return null;
  const v = ch.sections && ch.sections.flatMap(s => s.verses).find(v => v.n === p.verse);
  const label = book.title + ' ' + p.chapter + ':' + p.verse + (p.verseEnd ? '-' + p.verseEnd : '');
  return { bookId: bookKey, bookTitle: book.title, chapter: p.chapter, verse: p.verse, verseEnd: p.verseEnd, label, text: v ? v.text : '' };
}

/**
 * Resolve verse text for a saved link endpoint, reading from the BOOKS /
 * MATTHEW corpora and falling back to the endpoint's saved preview/text.
 * @param {{ type?: string, bookId?: string, chapter?: number, verse?: number, preview?: string, text?: string }} endpoint
 * @returns {string}
 */
export function resolveVerseText(endpoint) {
  if (endpoint.type === 'bible') {
    const book = endpoint.bookId ? _allBooks()[endpoint.bookId] : null;
    if (!book) return endpoint.preview || '';
    const ch = book.chapters && book.chapters.find(c => c.num === endpoint.chapter);
    if (!ch) return endpoint.preview || '';
    const v = ch.sections && ch.sections.flatMap(s => s.verses).find(v => v.n === endpoint.verse);
    return v ? v.text : endpoint.preview || '';
  }
  if (endpoint.type === 'study') {
    const M = _matthew();
    if (!M) return endpoint.preview || '';
    const ch = M.chapters && M.chapters.find(c => c.num === endpoint.chapter);
    if (!ch) return endpoint.preview || '';
    if (endpoint.verse) {
      const v = ch.verses && ch.verses.find(v => v.n === endpoint.verse);
      return v ? v.text : endpoint.preview || '';
    }
    return ch.title || endpoint.preview || '';
  }
  // Letter/WTLB/Blessed/Holy-Days endpoint — preview already carries excerpt
  // text or preview text saved at link-creation time.
  return endpoint.text || endpoint.preview || '';
}

/* Resolve any letter/WTLB/Blessed/Holy-Days/Bible-Study chapter id back to
   its rendering context — collection name, screen route, and (for studies)
   the parent study slug. Used by:
   - buildSourceEndpoint:  to set screen + studyId on link source endpoints
                           so LinkSidebar can navigate back from anywhere
   - openLinkPicker:       to resolve the source label from a hlKey
   - LinkSidebar:          to show category text for non-Bible endpoints
   - LetterExcerptPicker:  to find the entry data for excerpt selection
   `kindHint` lets the caller restrict the search to a specific scope when
   the source key prefix already tells us where to look (e.g. a `blessed:`
   hlKey should never match a WTLB One entry that happens to share an id).
   Returns null if no match found. */
export function findEntryContext(id, kindHint) {
  if (!id) return null;
  // Three ids belong to two collections (devotion, the-fear-of-the-lord, ears-to-hear: a Letter to the Little Flock and an
  // entry of Words To Live By). With no kind to go by the letter is the one meant, as it was when the registry listed the
  // Flock first (registry-order.corpus.test.js pins it).
  const cols = kindHint ? COLLECTIONS.filter(c => c.kind === kindHint)
    : [...COLLECTIONS.filter(c => c.kind === 'letter'), ...COLLECTIONS.filter(c => c.kind !== 'letter')];
  for (const col of cols) {
    const pref = colPreface(col);
    if (pref && pref.id === id) return { kind: col.kind, screen: col.letterScreen, collection: col.label, title: pref.title || id, entry: pref };
    const arr = colLetters(col);
    if (!Array.isArray(arr)) continue;
    const f = arr.find(e => e && e.id === id);
    if (f) return { kind: col.kind, screen: col.letterScreen, collection: col.label, title: f.title || id, entry: f };
  }
  // Holy Days letter-type entries are rendered via LetterView and produce
  // hlKeys with the `letter:<id>:N` prefix — so notes anchored to them
  // arrive here with kindHint === 'letter'. But their ids only exist in
  // HOLY_DAYS, not in any letter-kind collection. Fall back to a HD lookup
  // so the source label resolves and noteSourceNav can return a navigable
  // endpoint (screen === 'holy-days-entry').
  if (kindHint === 'letter') {
    const hdCol = COL_BY_KEY && COL_BY_KEY.get ? COL_BY_KEY.get('holydays') : null;
    if (hdCol) {
      const arr = colLetters(hdCol);
      if (Array.isArray(arr)) {
        const f = arr.find(e => e && e.id === id);
        if (f) return { kind: 'holy-days', screen: hdCol.letterScreen, collection: hdCol.label, title: f.title || id, entry: f };
      }
    }
  }
  // WtlbEntryView paints The Blessed and Holy Days' paragraph entries as well
  // as WTLB One / Two, and keys every one of them wtlb:<id>:<n> (hl-keys.js
  // wtlbHlKey) — so a Blessed or Holy Days highlight, note or bookmark arrives
  // here with the wtlb hint. Searching only the wtlb-kind collections left each
  // one labelled with its slug and a dead tap (v05-03). WTLB is searched first
  // above, so an id both share still resolves where it always did.
  if (kindHint === 'wtlb' && COL_BY_KEY && COL_BY_KEY.get) {
    for (const volKey of ['blessed', 'holydays']) {
      const col = COL_BY_KEY.get(volKey);
      if (!col) continue;
      const pref = colPreface(col);
      if (pref && pref.id === id) return { kind: col.kind, screen: col.letterScreen, collection: col.label, title: pref.title || id, entry: pref };
      const arr = colLetters(col);
      const f = Array.isArray(arr) ? arr.find(e => e && e.id === id) : null;
      if (f) return { kind: col.kind, screen: col.letterScreen, collection: col.label, title: f.title || id, entry: f };
    }
  }
  // An Answers topic before its lazy corpus has landed (a fresh session's
  // My Notes / Bookmarks / Links): the always-loaded title index
  // (published by utils/answers-links.js) still
  // names it and its screen, so the row labels and opens it; the answers-entry
  // route fetches the topics. `entry` stays null — callers treat that as
  // "not loaded yet".
  if (!kindHint || kindHint === 'wtlb') {
    const titles = typeof window !== 'undefined' ? window.__answersTitles : null;
    const t = titles && Object.prototype.hasOwnProperty.call(titles, id) ? titles[id] : null;
    const aCol = t && COL_BY_KEY && COL_BY_KEY.get ? COL_BY_KEY.get('answers') : null;
    if (aCol) return { kind: aCol.kind, screen: aCol.letterScreen, collection: aCol.label, title: t, entry: null };
  }
  if (kindHint && kindHint !== 'letter') return null;
  var _bs = _studies();
  if (_bs.length > 0) {
    for (const study of _bs) {
      if (!study || !Array.isArray(study.chapters)) continue;
      const f = study.chapters.find(c => c && c.id === id);
      if (f) return { kind: 'study-letter', screen: 'bible-study-chapter', collection: study.title || 'Bible Study', title: f.title || id, entry: f, studyId: study.slug || study.id, studyChapterId: f.id };
    }
  }
  return null;
}

/**
 * Look up a verse, verse-range, or whole chapter and return concatenated text.
 * ref: "John 3:16" or "John 3:16-18" (optionally translation-tagged, e.g. "John 3:16 (KJV)"),
 * or a chapter-only ref like "1 Kings 22" → every verse of the chapter, decimal-numbered.
 * @param {string} ref
 * @returns {string | null}
 */
export function lookupVersesFromBooks(ref) {
  // SCRIP-3: a compound ref holds multiple DISTINCT passages. Resolve each and
  // join, so a compound resolves from the BOOKS corpus without depending on a
  // hardcoded combined-key entry in a letter's scriptures dict.
  //
  // Decomposition goes through splitCompoundRef (2026-08-04) — the SAME
  // splitter the tap targets use. It used to split on ';' alone, so a
  // comma-joined compound ("Matthew 22:32, Mark 12:27") fell through to
  // parseRefStr, which reads the head and drops the tail: the sheet offered a
  // button for each passage but showed the verse text of only the first. One
  // splitter means navigation and text can no longer disagree about what the
  // parts of a reference are.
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
  // Chapter-only ref ("1 Kings 22", no verse) → the WHOLE chapter. Bare-ref
  // footnotes point the reader at an entire chapter; the bundled corpus is the
  // content source (letter nkjv dicts never embed whole chapters), so an open
  // range covers every verse and the multi-verse join numbers them.
  const vStart = p.verse != null ? p.verse : 1;
  const vEnd = p.verseEnd || p.verse || Infinity;

  // Translation-tagged refs (e.g. "John 14:6 (KJV)") read from the matching
  // alt-translation when it's already loaded. If the user hasn't activated
  // that translation yet, trigger a lazy load and fall back to NKJV for
  // this render — the next time the sheet is opened, the tagged data is in
  // memory and the correct translation renders. (Previously the tag was
  // parsed and silently dropped → every tagged inline ref showed NKJV
  // forever.)
  if (p.tag) {
    const code = String(p.tag).toLowerCase();
    if (code !== 'nkjv') {
      const data = (typeof window !== 'undefined') ? window['BIBLE_' + code.toUpperCase()] : null;
      const edKey = editionBookId(bookKey);
      if (data && data[edKey] && data[edKey][p.chapter]) {
        const altList = data[edKey][p.chapter].filter(v => v.n >= vStart && v.n <= vEnd);
        if (altList.length) {
          return altList.length === 1 ? altList[0].text : altList.map(v => `${v.n}. ${v.text}`).join(' ');
        }
      } else if (typeof loadTranslation === 'function') {
        // Fire-and-forget; user re-tap shows correct text next time.
        try { loadTranslation(code); } catch (e) {}
      }
    }
  }

  // Default NKJV path
  const books = _allBooks();
  const book = books[bookKey];
  const chapter = (book && book.chapters || []).find(c => c.num === p.chapter);
  if (!chapter) return null;
  const allVerses = chapter.sections ?
    chapter.sections.flatMap(s => s.verses || []) :
    chapter.verses || [];
  const verses = allVerses.filter(v => v.n >= vStart && v.n <= vEnd);
  if (!verses.length) return null;
  return verses.length === 1 ? verses[0].text : verses.map(v => `${v.n}. ${v.text}`).join(' ');
}
