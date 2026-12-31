/* ═══════════════════════════════════════════════════════════════════════
   search/search-config.js — MiniSearch index configuration (single source)
   ═══════════════════════════════════════════════════════════════════════
   The ONE place the MiniSearch index shape is defined, so build-time and any
   future serialize/restore use identical options.

   INDEX SCOPE (user directive): only "pure target material" is indexed —
   verse text, letter/entry names (titles), and letter/entry body text. Footnote
   refs, chapter summaries/titles, section headings (inline topic breaks), study
   notes, and cross-refs are NOT emitted as docs (see index-builder.js).

   • fields ['text','title'] — verse docs leave `title` empty (text-only, so a
     search never matches a verse on its reference, the old SRCH-1 burying bug);
     letter/entry docs fill both. `heading`/`ref` are STORED for display but
     never indexed.
   • processTerm + tokenize both delegate to kjvEncode → index-time and query-
     time folding/archaic-normalization are identical.
   • Kind weighting is applied by the engine after BM25 accumulation (ranking.js
     KIND_BOOST), NOT via boostDocument, because the engine runs one search per
     query unit and a per-search boostDocument would compound it.
   ═══════════════════════════════════════════════════════════════════════ */

import { kjvEncode } from './tokenize.js';

/** Indexed (searchable) fields. */
export const MS_FIELDS = ['text', 'title'];

/** Fields kept on each result for routing + display (see engine result contract). */
export const MS_STORE_FIELDS = [
  'kind', 'bookId', 'chapterNum', 'verseNum', 'letterId', 'letterNum',
  'volumeId', 'translation', 'testament', 'genre', 'title', 'heading', 'text', 'ref', 'corpus',
  'studyChapterId',   // a study hit opens its chapter by ID (use-search.js, index m4)
];

/** Default per-search options. The engine overrides prefix/fuzzy per unit
 *  (literal terms fuzzy+prefix; synonyms exact-only). */
export const MS_SEARCH_DEFAULTS = {
  boost: { title: 3, text: 1 },
  combineWith: 'AND', // a multi-word unit ("holy spirit") must co-occur
  prefix: true,
  fuzzy: 0.2,
  maxFuzzy: 2,
};

/** A word with a hyphen: "Beth-el", "to-day". */
export const HYPHENED = /\p{L}+(?:-\p{L}+)+/gu;

/**
 * Build the options object passed to `new MiniSearch(...)`.
 * @returns {Object}
 */
export function buildMiniSearchOptions() {
  return {
    idField: 'id',
    fields: MS_FIELDS,
    storeFields: MS_STORE_FIELDS,
    // tokenize() already folds + normalizes every token (kjvEncode), so
    // processTerm is identity — re-folding per token here (NFD on ~1M tokens) was
    // the index-time hot spot. Index-side and query-side stay symmetric because
    // both run through the SAME tokenize.
    /** @param {string} term */
    processTerm: (term) => term || null,
    /* A WORD WITH A HYPHEN is found by its parts and as one (2026-12-31): the King James prints "Beth-lehem", the American
       Standard "to-day" and "first-born", and who types "bethlehem" or "today" means the same word. That is a text's side of it:
       a typed one asks for its parts, and as one word beside them (stage-units.js). So is one printed in two, "for ever". */
    /** @param {string} text */
    tokenize: (text) => {
      /** @type {string[]} */ const apart = [];
      return kjvEncode(text, apart).concat(apart, (text.includes('-') && text.match(HYPHENED) || []).flatMap((w) => kjvEncode(w.replace(/-/g, ''))));
    },
    searchOptions: { ...MS_SEARCH_DEFAULTS, tokenize: kjvEncode },
  };
}
