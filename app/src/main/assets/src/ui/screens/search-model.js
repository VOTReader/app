/* ═══════════════════════════════════════════════════════════════════════
   search-model.js — SearchScreen's pure helpers (search200 audit n237, s22.3)
   ═══════════════════════════════════════════════════════════════════════
   What the Search screen works out without React or the page: the words a card marks, a reference card's
   quote, a letter reference's cards, the tabs and what each holds, the count label, the site-order groups,
   the corrected query and the key a search is kept under. SearchScreen.jsx imports them (and still
   exports the ones it exported). */

import { kjvEncode } from '../../search/tokenize.js';
import { applyCorrections } from '../../search/query-parse.js';
import { verseText } from '../../utils/scripture-web/panel-model.js';
import { editionBookId, gapWords, isTranslationLoaded, translateVerse, translationLabel, whoseWords, wordsOf } from '../../data/translations.js';
import { sideOf, withPassage } from '../../search/page-order.js';
import { countOf } from '../../utils/download-tree.js';
import { chapterName } from '../../utils/chapter-name.js';
import { chapterHeading } from '../../utils/chapter-heading.js';

/** A verse reference card quotes at most this many verses of its range. */
const REF_QUOTE_VERSES = 3;
/** The last verse a reference card quotes, 0 for one that quotes none. @param {any} p */
function lastQuoted(p) {
  if (!p || !/^(?:ref-bible|named-passage)$/.test(p.kind) || !p.verseStart || p.chapterEnd) return 0;
  // (a story found by its name opens on its first verse)
  const most = p.kind === 'named-passage' && p.verseEnd - p.verseStart >= REF_QUOTE_VERSES ? 1 : REF_QUOTE_VERSES;
  return Math.min(p.verseEnd || p.verseStart, p.verseStart + most - 1);
}
/** Whose words they are: the edition, or the NKJV where it has no such verse, and until its file has come. @param {any} p @param {string} translation */
export const refWords = (p, translation) => (isTranslationLoaded(translation) ? wordsOf(translationLabel(translation), editionBookId(p.bookId), p.chapter, p.verseStart, lastQuoted(p), translation) : 'NKJV');
/**
 * The words a Bible reference card quotes (search200 bugcheck #2): the verse, or a range's first verses, in the
 * reader's edition; '' for a chapter, a range across chapters, or a Bible not yet loaded.
 * @param {any} p  a ref-bible or named-passage parse
 * @param {string} translation
 */
export function refQuote(p, translation) {
  const last = lastQuoted(p);
  if (!last) return '';
  const said = [];
  for (let v = p.verseStart; v <= last; v++) {
    // a parsed Matthew is the study edition's id; its verses are the plain Matthew's (search walk item 2)
    const bookId = editionBookId(p.bookId);
    const t = translation === 'orig' ? translateVerse(bookId, p.chapter, { n: v, text: '' }, 'orig') : verseText({ bookId, chapter: p.chapter, verse: v }, translation);
    if (t) said.push(t);
  }
  return said.join(' ') + (said.length && (p.verseEnd || p.verseStart) > last ? ' …' : '');
}

/** What the page has where a card's verse is nobody's: "Not in the Septuagint"; '' for any other. @param {any} p @param {string} translation */
export function refGap(p, translation) {
  const at = /** @type {const} */ ([editionBookId(p.bookId), p.chapter, p.verseStart, translation]);
  return p.verseStart && whoseWords(...at) === null ? gapWords(...at) : '';
}

/**
 * What a chapter's or a book's card says under its name: the chapter's own title ("The Suffering Servant"), a book's
 * count of chapters; '' for a run of chapters, or a Bible not yet loaded.
 * @param {any} p  a ref-bible, named-passage or ref-book parse
 */
export function placeLine(p) {
  const books = /** @type {any} */ (globalThis).BOOKS;
  const book = books && books[editionBookId(p.bookId)];
  if (!book || !Array.isArray(book.chapters)) return '';
  if (p.kind === 'ref-book') return countOf(book.chapters.length, 'chapter');
  return p.chapterEnd || p.verseStart ? '' : chapterHeading(editionBookId(p.bookId), p.chapter);
}

/** A chapter's last verse; 0 for a chapter the book has not. */
const lastVerse = (/** @type {any} */ book, /** @type {number} */ chapter) => Math.max(0, ...((book.chapters.find((/** @type {any} */ c) => c.num === chapter) || {}).sections || []).flatMap((/** @type {any} */ s) => (s.verses || []).map((/** @type {any} */ v) => Number(v.n) || 0)));

/**
 * A chapter or a verse the Bible does not have, said as a letter that is not there is (letterRefCards), with the nearest
 * place that is: "There is no Genesis 99. Genesis has 50 chapters." and Genesis. null for one that is there, or a Bible not yet loaded.
 * @param {any} p  a ref-bible parse
 * @returns {{ say: string, ref: any }|null}
 */
export function placeMissing(p) {
  const books = /** @type {any} */ (globalThis).BOOKS;
  const book = p && p.kind === 'ref-bible' && books && books[editionBookId(p.bookId)];
  if (!book || !Array.isArray(book.chapters)) return null;
  const ch = book.chapters.find((/** @type {any} */ c) => c.num === p.chapter);
  const none = (/** @type {string} */ what, /** @type {string} */ whole, /** @type {number} */ n, /** @type {string} */ part) => 'There is no ' + what + '. ' + whole + ' has ' + countOf(n, part) + '.';
  if (!ch) return { say: none(chapterName(p.bookTitle, p.chapter), p.bookTitle, book.chapters.length, 'chapter'), ref: { kind: 'ref-book', bookId: p.bookId, bookTitle: p.bookTitle } };
  const last = lastVerse(book, p.chapter);
  if (!last || !p.verseStart || p.verseStart <= last) return null;
  const at = chapterName(p.bookTitle, p.chapter);
  return { say: none(at + ':' + p.verseStart, at, last, 'verse'), ref: { ...p, verseStart: undefined, verseEnd: undefined } };
}

/**
 * A run typed past the end of its chapter or its book, ending there: "acts 2:38-99" is Acts 2:38-47, "genesis 49-51" Genesis 49-50.
 * @param {any} p @returns {any}
 */
export function withinBook(p) {
  const books = /** @type {any} */ (globalThis).BOOKS, book = p && p.kind === 'ref-bible' && (p.verseEnd || p.chapterEnd) && books && books[editionBookId(p.bookId)];
  if (!book || !Array.isArray(book.chapters)) return p;
  const { verseEnd, chapterEnd, ...at } = p, chapters = book.chapters.length;
  if (p.chapter > chapters) return p;
  const end = chapterEnd ? Math.min(chapterEnd, chapters) : p.chapter, last = lastVerse(book, end);
  if (!last || (!chapterEnd && p.verseStart > last) || (end === (chapterEnd || p.chapter) && !(verseEnd > last))) return p;
  const to = verseEnd ? (chapterEnd > end ? last : Math.min(verseEnd, last)) : 0;
  return { ...at, ...(end > p.chapter && { chapterEnd: end }), ...(to > (end > p.chapter ? 0 : p.verseStart) && { verseEnd: to }) };
}

/**
 * SRCH4: build the snippet-highlight term list. SrchSnippet only marks the terms
 * we hand it, so when synonym search is ON we expand each LITERAL query term
 * through the SAME SYNONYM_MAP the engine matched on — otherwise a verse surfaced
 * by a synonym (search "shepherd" → a "pastor" verse) shows the matched word
 * unhighlighted. Phrases are exempt (the engine never synonym-expands a phrase).
 * Cross-translation spelling variants (KJV "armour" vs NKJV "armor") have no such
 * map and stay unhighlighted — rare + acceptable. Pure for testability.
 * @param {{kind?:string, phrase?:string, run?:string}|null} parsed
 * @param {string[]} parsedTerms
 * @param {Record<string,string[]>|null|undefined} synMap
 * @param {boolean} synonymsOn
 * @param {Set<string>|null} [stop]  the stop words: dropped when real words were typed too
 * @returns {string[]}
 */
export function expandSnippetTerms(parsed, parsedTerms, synMap, synonymsOn, stop) {
  if (!parsed || parsed.kind !== 'text') return [];
  // A stop word typed among real words ("faith is the substance") ranks, but is not
  // a word to mark or count as a place (search audit 2026-09-27: the find pill read
  // "1 of 22" on a lone "is").
  const isStop = (/** @type {string} */ t) => isStopTerm(t, stop);
  const typed = (parsedTerms || []).some((t) => !isStop(t)) ? (parsedTerms || []).filter((t) => !isStop(t)) : (parsedTerms || []);
  // `run`: the engine found the typed words in a row, one real word among small ones ("for you to embrace me").
  const base = [parsed.phrase, parsed.run].filter(Boolean).concat(typed);
  if (!synonymsOn || !synMap) return base;
  const out = new Set(base);
  for (const t of (parsedTerms || [])) {
    const grp = synMap[String(t).toLowerCase()];
    if (Array.isArray(grp)) grp.forEach((g) => out.add(g));
  }
  return [...out];
}

/** @param {string} t @param {Set<string>|null|undefined} stop */
export function isStopTerm(t, stop) {
  const toks = kjvEncode(t);
  return !!stop && toks.length > 0 && toks.every((w) => stop.has(w));
}

/**
 * The small words the reader typed (search200 B7 review), lowercase: a card leaves the engine's
 * forms of them unmarked ("who" brought "whom"). Pure.
 * @param {{kind?:string}|null} parsed
 * @param {string[]} parsedTerms
 * @param {Set<string>|null} stop
 * @returns {string[]}
 */
export function typedStopWords(parsed, parsedTerms, stop) {
  if (!parsed || parsed.kind !== 'text' || !stop) return [];
  return (parsedTerms || []).filter((t) => isStopTerm(t, stop)).map((t) => String(t).toLowerCase());
}

/* THE WORDS A CARD DOES NOT MARK when real words were typed (search200 B7): the engine's
   trimmed stop list (the words it does not search) and the fuller one (who, which, not,
   all...), which it searches for their meaning but which marked as glue ("those who
   mourn" marked every "who"). One set per tables object. */
/** @type {WeakMap<object, Set<string>>} */
const MARK_STOP = new WeakMap();
/** @param {any} SD  window.VotSearchData @returns {Set<string>|null} */
export function markStopWords(SD) {
  if (!SD || (!SD.STOP_WORDS_TRIMMED && !SD.STOP_WORDS)) return null;
  let s = MARK_STOP.get(SD);
  if (!s) { s = new Set([...(SD.STOP_WORDS_TRIMMED || []), ...(SD.STOP_WORDS || [])]); MARK_STOP.set(SD, s); }
  return s;
}

/* A LETTER REFERENCE OPENS A LETTER THAT EXISTS (search audit 2026-09-27). "letter 55"
   made a card for Volume Two's Letter 55, which does not exist, and the tap did nothing;
   "volume 7 letter 99" the same. The numbered collections, in the site's order. */
const NUMBERED_LETTERS = ['v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'timothy', 'flock', 'rebuke'];

/**
 * The cards a letter reference offers, each naming the letter's title: the letter
 * named when its collection holds it; for "letter N" alone, each numbered collection
 * that holds a letter N. A collection whose letters have not loaded yet gets the card
 * as parsed (its tap resolves once they have). `missing` says a letter is not there.
 * @param {any} p  a ref-letter parse
 * @param {any} D  VotSearchData
 * @param {any} win  where the collections' letters live (window)
 * @returns {{ cards: Array<{__label:string, __sub:string, ref:any}>, missing: string|null }}
 */
export function letterRefCards(p, D, win) {
  const cols = (D && D.VOLUME_COLLECTIONS) || [];
  /** undefined: not loaded; null: not there */
  const letterOf = (/** @type {any} */ vc, /** @type {number} */ num) => {
    const arr = vc.dataVar && win ? win[vc.dataVar] : null;
    if (!Array.isArray(arr)) return undefined;
    if (num === 0) return (vc.prefaceVar && win[vc.prefaceVar]) || arr.find((l) => l && l.num === 0) || null;
    return arr.find((l) => l && l.num === num) || null;
  };
  const card = (/** @type {any} */ vc, /** @type {any} */ L, /** @type {string} */ label) => ({
    __label: label,
    __sub: (L && L.title) || 'Open letter',
    ref: { ...p, anyVolume: false, volumeId: vc.id, volumeScreen: vc.screen, letterId: (L && L.id) || null },
  });
  if (p.anyVolume) {
    const cards = [];
    let unknown = false;
    for (const id of NUMBERED_LETTERS) {
      const vc = cols.find((/** @type {any} */ c) => c.id === id);
      if (!vc) continue;
      const L = letterOf(vc, p.letterNum);
      if (L === undefined) unknown = true;
      else if (L) cards.push(card(vc, L, vc.label + ' · Letter ' + p.letterNum));
    }
    if (cards.length) return { cards, missing: null };
    if (unknown) return { cards: [{ __label: p.label, __sub: 'Open letter', ref: p }], missing: null };
    return { cards: [], missing: 'No collection has a Letter ' + p.letterNum + '.' };
  }
  const vc = cols.find((/** @type {any} */ c) => c.id === p.volumeId);
  if (!vc) return { cards: [{ __label: p.label, __sub: 'Open letter', ref: p }], missing: null };
  const L = letterOf(vc, p.letterNum);
  if (L === null) {
    const arr = win[vc.dataVar] || [];
    let hi = 0;
    for (const l of arr) if (l && typeof l.num === 'number' && l.num > hi) hi = l.num;
    const what = p.letterNum === 0 ? 'a preface' : (/^v\d$/.test(vc.id) || NUMBERED_LETTERS.indexOf(vc.id) >= 0 ? 'Letter ' : 'number ') + p.letterNum;
    return { cards: [], missing: vc.label + ' has no ' + what + (hi ? ' (it runs 1 to ' + hi + ').' : '.') };
  }
  return { cards: [card(vc, L, p.label)], missing: null };
}

/**
 * The one string a search's results, and what was opened in them, are kept under. The tab is not in it: one pass fills
 * them all.
 * @param {string} q  the query, trimmed
 * @param {any} settings
 * @param {boolean} [typed]  every word as typed, the topic of a question not taken out
 * @returns {string}
 */
export function searchMemo(q, settings, typed = false) {
  const s = settings || {};
  return [q, s.translation || 'nkjv', s.searchUseStopWords !== false, s.searchSynonyms !== false, typed ? 'typed' : ''].join('\u0001');
}

/**
 * The tab of the place Search was opened from: its name, in full and as the tab says it, its side, the collection its
 * verses or letters are counted under (the engine's cap) and the texts in it. Null when it was opened from no such
 * place. Pure.
 * @param {any} ctx  the place ({kind:'book', bookId, label} | {kind:'volume', volumeId, label})
 */
export function hereTab(ctx) {
  if (!ctx || !ctx.label) return null;
  const plain = (/** @type {any} */ b) => String(b || '').replace('-plain', '');
  const book = plain(ctx.bookId);
  return {
    label: String(ctx.label), short: SHORT[ctx.volumeId] || String(ctx.label), side: book ? 'scriptures' : 'volumes', vol: book ? 'bible' : ctx.volumeId,
    has: (/** @type {any} */ d) => (book ? plain(d.bookId) === book : d.volumeId === ctx.volumeId),
  };
}

/**
 * What each tab holds of one search, a story found whole in its place among the verses. Pure.
 * @param {any[]} results @param {any} passage  engine.js search `passage` @param {ReturnType<typeof hereTab>} here
 */
export function tabsOf(results, passage, here) {
  /** @type {{ scriptures: any[], volumes: any[], here: any[] }} */
  const out = { scriptures: [], volumes: [], here: [] };
  for (const e of results) { out[sideOf(e.doc)].push(e); if (here && here.has(e.doc)) out.here.push(e); }
  out.scriptures = withPassage(out.scriptures, passage);
  if (passage && here && here.has(passage.doc)) out.here = withPassage(out.here, passage);
  return out;
}

/** The kinds of text in the Volumes, as their second row names them. */
const KINDS = [['letter', 'Letters'], ['wtlb', 'Words To Live By'], ['blessed', 'The Blessed'], ['holy-day', 'Holy Days'], ['answers', 'Answers'], ['bible-study', 'Studies']];
/** The kinds among these texts, each with its count; none when there is no choice to make. @param {any[]} entries */
export function kindsOf(entries) {
  /** @type {Record<string, number>} */ const n = {};
  for (const e of entries) n[e.doc.kind] = (n[e.doc.kind] || 0) + 1;
  const out = KINDS.filter(([id]) => n[id]).map(([id, label]) => ({ id, label, n: n[id] }));
  return out.length > 1 ? out : [];
}

/**
 * The translation a reference was typed with ("rev 22:12 kjv", "psalm 23 king james", a verse's "greek"): its code, or the name alone of one
 * the app has not, or has no longer; null for a reference by itself. Pure.
 * @param {string} q @param {Array<{ id: string, label: string, desc?: string }>} editions  TRANSLATION_OPTIONS
 * @returns {{ id?: string, name: string }|null}
 */
export function editionAsked(q, editions) {
  const flat = (/** @type {any} */ s) => String(s || '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const m = /(?:\d|psalms?|chapter|verse) (?:in )?(?:the )?([a-z][a-z ]*(?:1960)?)$/.exec(flat(q));   // ("the 23rd psalm, KJV")
  if (!m) return null;
  const said = m[1].replace(/ (?:version|bible|translation)$/, '');
  const has = editions.find((o) => (/^(?:greek|hebrew)$/.test(said) ? o.id === 'orig' && /\d \d+ \D+$/.test(flat(q)) : o.id !== 'orig' && (o.id === said || flat(o.label) === said || (said.length > 5 && flat(o.desc).startsWith(said)) || (o.id === 'lxx' && said === 'brenton'))));
  return has ? { id: has.id, name: has.label } : /^(?:niv|esv|nasb|nlt|csb|amp|msg|n?rsv|asv|bsb|ebr|gnv|hnv|kjv|lsv|net|web|ylt)$/.test(said) ? { name: said.toUpperCase() } : null;
}

/** A collection's name beside a suggestion, where its own is long. @type {Record<string, string>} */
const SHORT = { wtlb1: 'Words To Live By', wtlb2: 'Words To Live By', flock: 'Little Flock', timothy: 'Timothy', holydays: 'Holy Days', answers: 'Answers', 'bible-studies': 'Study', matthew: 'Matthew' };
/** @param {string} key  srchGroupKey's @param {Record<string, {label?: string}>} meta */
export const shortPlace = (key, meta) => SHORT[key] || (meta[key] || {}).label || '';

/**
 * Honest result-count label: a round "400+" when the engine cut the results short
 * (a collection hit its cap, or the total did), else the exact count, grouped
 * ("1,290"). Pure for testability.
 * @param {number} count
 * @param {boolean} [more] the engine cut the results short
 * @returns {string}
 */
export function matchCountLabel(count, more) {
  return more ? (count < 100 ? count : count - (count % 100)).toLocaleString('en-US') + '+' : count.toLocaleString('en-US');
}

/**
 * Bucket results by collection and list the buckets in the SITE's order
 * (SRCH_GROUP_META `order`: the Bible, then the collections as
 * trumpetcallofgodonline.com lists them). Relevance used to order the buckets, so
 * Volume Seven could sit above Volume Two and the list reshuffled on every
 * query; a reader who navigates by collection now finds each one where it
 * always is (Brianna, 2026-09-26). Relevance keeps its place in each bucket's
 * own order and in the Best Matches row above the buckets. Pure for testability.
 * @param {Array<{doc:Object}>} results  the engine's hits, relevance order
 * @param {(doc:Object) => string} groupKey
 * @param {Record<string, {order?:number}>} meta
 * @returns {Array<{key:string, items:Array<{doc:Object}>}>}
 */
export function groupInSiteOrder(results, groupKey, meta) {
  const groups = Object.create(null);
  const keys = [];
  for (const entry of results) {
    const g = groupKey(entry.doc);
    if (!groups[g]) { groups[g] = []; keys.push(g); }
    groups[g].push(entry);
  }
  const rank = (k) => (meta[k] && meta[k].order) || 99;
  // Array.prototype.sort is stable: two unknown keys keep their first-seen order.
  keys.sort((a, b) => rank(a) - rank(b));
  return keys.map((k) => ({ key: k, items: groups[k] }));
}

/**
 * The query with each corrected word put in (the engine's `corrections`: a typed
 * word that found nothing of its own, searched as the nearest indexed word). The
 * note under the corpus row offers it: "Showing results for the lord is my
 * shepherd". A query word is matched the way the engine read it (kjvEncode: any
 * case, accents and apostrophes folded), so an accented typo is rewritten too
 * (review of 875dff9f). Pure.
 * @param {string} query
 * @param {Array<{from:string, to:string}>} corrections
 * @returns {string}
 */
export function correctedQuery(query, corrections) {
  return applyCorrections(query, corrections);
}
