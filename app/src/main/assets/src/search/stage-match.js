/* search/stage-match.js — the words matched: one BM25 search per search unit, each text's score and coverage added up.
   A stage of engine.js searchWords (audit 232: one stage per module, the run's state in one context object).

   READS ctx.units (stage-units.js), ctx.keyword, ctx.spent / ctx.pause (the page's turn), ctx.eng (searchUnit,
   prefixable, isStopTerm, otherForm).
   WRITES the run's score tables, keyed by doc id: ctx.scoreMap, ctx.termMask (the typed words a text holds, a bit per
   word), ctx.literalHit, ctx.matchedTerms, ctx.answersHits, ctx.kjvScore, ctx.kjvMask, ctx.docLookup; ctx.unitOpts
   (a unit's MiniSearch options), ctx.contentTyped, ctx.saidIn (the typed words the verses say, and the Volumes' texts:
   a bit per word, no synonym); and for the typo fallback ctx.heard, ctx.heardOwn, ctx.unheard.
   Returns null to go on, or what the search returns when a page's turn stopped it. */

import { MS_SEARCH_DEFAULTS } from './search-config.js';
import { SYNONYM_WEIGHT, FORM_WEIGHT } from './ranking.js';
import { sideOf } from './page-order.js';
import { isShort, isOwn } from './word-forms.js';
import { kjvEncode } from './tokenize.js';

/** One unit's hits added to the run's tables (`among`: to the texts there already). @param {any} ctx @param {any} unit @param {any[]} res @param {boolean} [among] */
export function accumulate(ctx, unit, res, among) {
  const { scoreMap, termMask, literalHit, matchedTerms, answersHits, kjvScore, kjvMask, docLookup, contentTyped, saidIn } = ctx;
  const { isStopTerm } = ctx.eng;
  const weight = unit.literal || unit.joined ? 1 : unit.form || unit.other ? FORM_WEIGHT : SYNONYM_WEIGHT;
  for (let r = 0; r < res.length; r++) {
    const hit = res[r];
    const id = hit.id;
    if (among && scoreMap[id] === undefined) continue;
    scoreMap[id] = (scoreMap[id] || 0) + hit.score * weight;
    if (!docLookup[id]) docLookup[id] = hit;
    if (unit.literal || unit.joined) literalHit[id] = true;   // a text found only through a form or a synonym is demoted below: the typed form first
    if ((unit.literal || unit.form || unit.joined || unit.other) && !(contentTyped && isStopTerm(unit.term))) {
      if (!unit.other) saidIn[sideOf(hit)] |= unit.cover || (1 << unit.origin);
      // hit.terms is the DOC-side vocabulary that matched (MiniSearch derives
      // it from the match map), so for a fuzzy/prefix hit it's the corrected
      // word — query "sheperd" carries "shepherd" here. The snippet
      // highlighter only knows the literal typed terms, so these ride along
      // on the result for the UI to merge in (v1.1 gap: corrected words
      // rendered unmarked). A word-form unit's hit ("flood" for a typed
      // "flooding") rides the same way, or its snippet would show no mark.
      // Not synonym units: they match exactly, and SRCH4's
      // expandSnippetTerms already covers those.
      if (hit.terms) {
        const mt = matchedTerms[id] || (matchedTerms[id] = []);
        for (let t = 0; t < hit.terms.length && mt.length < 12; t++) {
          if (mt.indexOf(hit.terms[t]) < 0) mt.push(hit.terms[t]);
        }
      }
    }
    if (unit.origin < 31) {
      if (!hit.kjvOnly) termMask[id] = (termMask[id] || 0) | (unit.cover || (1 << unit.origin));
      if (hit.kind === 'answers' && hit.terms) (answersHits[id] || (answersHits[id] = [])).push([unit.cover || (1 << unit.origin), hit.terms]);
    }
    // the verse's KJV reading, added up on its own (kjvReading)
    if (hit.kjv !== undefined) {
      kjvScore[id] = (kjvScore[id] || 0) + hit.kjv * weight * (hit.kjvOnly ? FORM_WEIGHT : 1);
      if (unit.origin < 31) kjvMask[id] = (kjvMask[id] || 0) | (unit.cover || (1 << unit.origin));
    }
  }
}

/** A search of more words than this finds its text by the others: no other form is tried for one of them. */
const FEW_WORDS = 3;

/** A short word said by no more texts than this is one half typed ("com", "pur"). */
const HARDLY = 5;
/**
 * What a typed word found, a short word's own (word-forms.js isOwn) apart from the longer words it only starts: those
 * are nothing to a word searched alone ("sea": search), and beside others stand as a form does, since the last word may
 * be half typed ("wheat and tar").
 * @param {any} ctx @param {any} unit @param {any[]} res @returns {[any[], any[]]}
 */
function ownFirst(ctx, unit, res) {
  const w = kjvEncode(unit.term);
  const { prefixable, docFreq } = ctx.eng;
  if (!unit.literal || w.length !== 1 || !isShort(w[0]) || !docFreq || !prefixable(w[0]) || docFreq(w[0]) <= HARDLY) return [res, []];
  const own = []; const rest = [];
  for (const h of res) {
    const terms = h.terms.filter((/** @type {string} */ t) => !t.startsWith(w[0]) || isOwn(w[0], t));
    if (terms.length) own.push(terms.length < h.terms.length ? { ...h, terms } : h); else rest.push(h);
  }
  return [own, rest];
}

/** Search every unit, adding up what each finds. @param {any} ctx */
export async function matchWords(ctx) {
  const { units, keyword, spent, pause } = ctx;
  const { searchUnit, prefixable, isStopTerm, otherForm } = ctx.eng;
  const scoreMap = Object.create(null);
  const termMask = Object.create(null);
  const literalHit = Object.create(null);
  const matchedTerms = Object.create(null);
  /** @type {Record<string, Array<[number, string[]]>>} an Answers topic's matched words, each with the query words it counts for */
  const answersHits = Object.create(null);
  /** @type {Record<string, number>} a verse's score in its KJV wording, unit by unit (kjv-twin.js) */
  const kjvScore = Object.create(null);
  /** @type {Record<string, number>} the typed words its KJV wording holds, as termMask */
  const kjvMask = Object.create(null);
  const docLookup = Object.create(null);
  const unitOpts = (unit) => ({ prefix: unit.literal ? prefixable : false, fuzzy: false, combineWith: 'AND', boost: MS_SEARCH_DEFAULTS.boost });
  // A stop word the reader typed among real words ranks, but is not a word to mark:
  // its matches do not ride on the result for the snippet and the find bar.
  const contentTyped = units.some((u) => u.literal && !isStopTerm(u.term));
  Object.assign(ctx, { scoreMap, termMask, literalHit, matchedTerms, answersHits, kjvScore, kjvMask, docLookup, unitOpts, contentTyped, saidIn: { scriptures: 0, volumes: 0 } });
  const heard = Object.create(null);   // origin -> some unit of that word found something
  const heardOwn = Object.create(null); // origin -> a unit other than its word forms found something
  const unheard = [];                  // literal units that found nothing as typed
  const told = units.filter((/** @type {any} */ u) => u.literal && !(contentTyped && isStopTerm(u.term)));
  const run = (/** @type {any} */ unit, /** @type {boolean} */ among) => {
    let res; let rest;
    try { [res, rest] = ownFirst(ctx, unit, searchUnit(unit.term, unitOpts(unit), keyword)); } catch { return; }
    if (rest.length && told.length > 1) accumulate(ctx, { term: unit.term, origin: unit.origin, form: true }, rest, among);
    if (res && res.length) { heard[unit.origin] = true; if (!unit.form) heardOwn[unit.origin] = true; accumulate(ctx, unit, res, among); } else if (unit.literal) unheard.push(unit);
  };
  /* THE SMALL WORDS LAST (2026-12-23): "the" is in 26,000 texts, and a text that holds only the small words of a search is
     no answer (engine.js `small`). They add their part to the texts the other words found, and none of their own. */
  const little = new Set(contentTyped ? units.filter((/** @type {any} */ u) => u.literal && isStopTerm(u.term)).map((/** @type {any} */ u) => u.origin) : []);
  const isLittle = (/** @type {any} */ u) => !u.joined && little.has(u.origin);
  for (const unit of units) {
    if (isLittle(unit)) continue;
    if (spent()) { const r = await pause(); if (r) return r; }
    run(unit, false);
  }
  /* A WORD ONE SIDE SAYS ONLY IN ANOTHER FORM (2026-12-23). "protection", "revival" and "encouragement" are in no letter,
     which say protect, revived and encourage: the Volumes had nothing. The other form is searched too, for that side.
     In a line half remembered it is a slip instead ("and said quietly blessed are the eyes": Luke says privately). */
  for (const unit of otherForm && told.length <= FEW_WORDS ? told : []) {
    const { saidIn } = ctx;
    const term = saidIn.scriptures & saidIn.volumes & (1 << unit.origin) ? '' : otherForm(unit.term);
    const res = term ? searchUnit(term, unitOpts(unit), keyword).filter((/** @type {any} */ h) => !(saidIn[sideOf(h)] & (1 << unit.origin))) : [];
    if (!res.length) continue;
    heard[unit.origin] = heardOwn[unit.origin] = true;
    accumulate(ctx, { term, origin: unit.origin, other: true }, res);
  }
  const found = Object.keys(heard).length > 0;
  for (const unit of units) {
    if (!isLittle(unit)) continue;
    if (spent()) { const r = await pause(); if (r) return r; }
    run(unit, found);
  }
  Object.assign(ctx, { heard, heardOwn, unheard });
  return null;
}
