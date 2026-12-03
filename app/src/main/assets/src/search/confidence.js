/* search/confidence.js — how sure the engine is that what it shows is what was asked for (search W2, 2026-12-02).
   The ladder's UX walk: "zorbplex quaffnim tleep" showed 248 texts and Spanish 403, with nothing on the screen saying
   that none of them held what was typed. The search result carries `confidence`, read from signals the engine already
   has (the parse, the typed words each text was found by, `close`, the corrections), so the screen can be honest:

     'sure'    a card answers (a reference, a letter, a book, a named passage, a command); or the first text holds every
               typed word, close together (a quote: result.close), or the one word typed, none of them corrected
     'likely'  the first text holds every typed word, or most of them, or holds them only as corrected
     'weak'    the first text holds fewer than half of the typed words, or none (the meaning found it), or a typed word is
               in no text shown
     'none'    nothing shown, or fewer than half of the typed words are in any text shown (another language, nonsense):
               "nothing close"

   A typed word is the query's own (result.parsedTerms: stop words off, a correction in its typo's place), cleaned as the
   index cleans its texts (kjvEncode: "faith?" is faith, "señor" is senor, a quoted run is its words; hub review 12-03,
   when "what is grace?" read as nothing close). A text holds it when it was found by it (result.terms) as typed, in a
   form of it (word-forms.js) or, from four letters, by its start. */

import { wordForms } from './word-forms.js';
import { kjvEncode } from './tokenize.js';

/** A typed term's words as the index holds them; a possessive's "s" is no word (engine.js withoutPossessive).
 * @param {unknown} t @returns {string[]} */
function cleanWords(t) {
  const toks = kjvEncode(String(t));
  return toks.length >= 2 && toks[toks.length - 1] === 's' ? toks.slice(0, -1) : toks;
}

/** The parse kinds a card answers. */
const CARD_KINDS = new Set(['ref-bible', 'ref-letter', 'ref-book', 'named-passage', 'command']);
/** How many of the first texts are read for whether a typed word is in any of them. */
const READ = 50;

/** @typedef {'sure'|'likely'|'weak'|'none'} Confidence */

/**
 * How sure the search is of what it shows (the table above).
 * @param {any} r  a search result ({parsed, results, parsedTerms, corrections, ...})
 * @param {(w: string) => boolean} [isStop]
 * @returns {Confidence}
 */
export function confidenceOf(r, isStop) {
  const parsed = r && r.parsed;
  if (parsed && CARD_KINDS.has(parsed.kind)) return 'sure';
  const results = (r && r.results) || [];
  if (!results.length) return 'none';
  const stop = isStop || (() => false);
  const content = [...new Set((r.parsedTerms || []).flatMap(cleanWords).filter((t) => t && !stop(t)))];
  if (!content.length) return 'likely';
  const forms = content.map((w) => new Set([w, ...wordForms(w, stop)]));
  /** Whether text `e` was found by typed word `i`. @param {any} e @param {number} i */
  const holds = (e, i) => (e.terms || []).some((/** @type {string} */ t) => forms[i].has(t) || (content[i].length >= 4 && t.startsWith(content[i])));
  const shown = results.slice(0, READ);
  const anywhere = content.filter((_, i) => shown.some((e) => holds(e, i))).length;
  if (anywhere * 2 < content.length || anywhere === 0) return 'none';
  const lead = results[0];
  const held = content.filter((_, i) => holds(lead, i)).length;
  if (held === 0 || held * 2 < content.length || anywhere < content.length) return 'weak';
  if (held === content.length && !(r.corrections && r.corrections.length) && (lead.close || content.length === 1)) return 'sure';
  return 'likely';
}
