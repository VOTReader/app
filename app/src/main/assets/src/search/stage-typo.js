/* search/stage-typo.js — the typo fallback: a typed word nothing of its own found, searched as its nearest spelling.
   A stage of engine.js searchWords (audit 232: one stage per module, the run's state in one context object).

   READS ctx.unheard / ctx.heard / ctx.heardOwn / ctx.unitOpts (stage-match.js), ctx.navAlso, ctx.keyword,
   ctx.spent / ctx.pause, ctx.wanted (the words as typed), ctx.printed (another Bible prints them all: none is a slip), ctx.eng (searchCorrected,
   slipOf, formMisspelt).
   WRITES ctx.corrections ({ from, to } per word corrected), ctx.nearWords (a near spelling not used, to offer), ctx.absent (the real words no text
   holds, never corrected), ctx.lost (the others none holds, near no held word), ctx.instead (the held word one of those may be a slip of, to offer) and adds what each corrected word finds to the score tables (stage-match.js accumulate). The engine searches a corrected query again as that query.
   Returns null to go on, or what the search returns when a page's turn stopped it. */

import { kjvEncode, asIndexed } from './tokenize.js';
import { joinApostropheS } from './ranking.js';
import { accumulate } from './stage-match.js';
import { isTopicWord } from './worth.js';
import { slipRank } from './near-word.js';

/** Search each word nothing of its own found as its nearest spelling. @param {any} ctx */
export async function typoFallback(ctx) {
  const { units, unheard, heard, heardOwn, unitOpts, navAlso, keyword, spent, pause } = ctx;
  const { searchCorrected, slipOf, formMisspelt, isStopTerm, readersWord, isWord, knowsWords } = ctx.eng;
  /* THE TYPO FALLBACK WAITS FOR THE WHOLE FAMILY (2026-09-26). A typed word that
     finds nothing as typed but whose forms or synonyms do is a real word this
     corpus happens to inflect differently ("prays", where the text says pray and
     prayed); correcting it to the nearest spelling instead could land on any
     one-edit neighbour with more documents ("rays"). Only a word nothing of its
     own reached is a typo, and the correction is reported so the screen can say
     "Showing results for shepherd" rather than change the reader's words
     silently. */
  const corrections = [];
  // Under a card (a book name, a named passage) the card answers the query: no typo
  // guess ("Beatitudes", the quick pick, showed "Showing results for platitudes").
  /* ...AND A WORD ONLY ITS FORMS FOUND IS STILL A TYPO WHEN THE TEXT'S OWN SPELLING OF IT IS ONE SLIP AWAY (search200
     wave 3, U08.6, 2026-10-23). "in the begining god creatd" corrected creatd and kept "begining": stripped of -ing it
     is begin, which the text holds. Its near spelling "beginning" is of the same family (its forms meet the typed
     word's) and is no form the engine searched, so the typed word is that word misspelt. "prays" stays as typed: its
     near spelling, pray, is one of the forms already searched. */
  /** @type {Array<{unit: any, typed: string[], his: string, fixed: {res: any[], to: string|null}}>} */
  const found = [];
  /** @type {Set<number>} the typed words no text holds, as typed or corrected */
  const lost = new Set();
  /** @type {string[]} ...and as they were typed */
  const lostWords = [];
  /** @type {{from: string, to: string}|null} a lost word's nearest held one, two slips off */
  let far = null;
  /* A REAL WORD IS NEVER SEARCHED AS ANOTHER (2026-12-22). "new york" said "Showing results for new work". A word the
     lexicon file knows (engine.js REAL_WORDS) is typed as meant: no text holds it, the search says so and finds what
     the other words hold. Alone it is no sign of another language or nonsense, so a slip beside it is still corrected;
     beside a word that is lost it counts with it ("solos" in a Spanish line). */
  /** @type {string[]} */
  const absent = [];
  /* ...BUT IT IS NO DEAD END EITHER (2026-12-22). "sea of galileo", "christian prosecution" and "dessert" are slips that
     land on a real word. The held word it may be a slip of (engine.js slipOf) comes back beside it, for the reader to
     choose: the results are still what the other words found. */
  /** @type {Array<{from: string, to: string}>} */
  const instead = [];
  const line = joinApostropheS(kjvEncode(ctx.wanted || ''));
  /* A WORD THAT IS NONE IS A SLIP, THOUGH LONGER ONES START WITH IT (2026-12-25). "wat is truth" was searched for water,
     "do not tak revenge" for taken. A word is typed to its end when another follows it; if it is then no word, of the
     texts or any other, the one a slip away that stands beside its neighbours in some text is meant. (A word with an s
     is that word: "mens translations", "noahs ark".) The last word is still being typed, unless no text has the longer
     one with any other word of the line ("chosen by godd": goddess). */
  const goesOn = (/** @type {any} */ x) => {
    const rest = (units || []).reduce((/** @type {number} */ m, /** @type {any} */ u) => (u.literal && u.origin !== x.origin && u.origin < 31 && !isStopTerm(u.term) ? m | (1 << u.origin) : m), 0);
    return !rest || x.origin > 30 || Object.values(ctx.termMask).some((/** @type {any} */ m) => (m & (1 << x.origin)) && (m & rest));
  };
  const half = (/** @type {any} */ x) => {
    const w = x.literal && knowsWords && knowsWords() ? kjvEncode(x.term) : [];
    return w.length === 1 && w[0].length > 2 && line.indexOf(w[0]) >= 0 && (!heardOwn[x.origin] || line.indexOf(w[0]) < line.length - 1 || !goesOn(x)) &&
      ![w[0], w[0].replace(/s$/, '')].some(isWord);
  };
  for (const unit of navAlso ? [] : unheard.concat((units || []).filter((/** @type {any} */ x) => heard[x.origin] && unheard.indexOf(x) < 0 && half(x)))) {
    const begun = heard[unit.origin] && half(unit);
    if (heardOwn[unit.origin] && !begun) continue;
    if (spent()) { const r = await pause(); if (r) return r; }
    if (/\d/.test(unit.term)) continue;   // a number is not a typo: "316" is not "16"
    const typed = kjvEncode(unit.term);
    // (told as he spells it: no text has the word "humour", not "humor")
    const his = typed.length === 1 && asIndexed(unit.term) === typed[0] ? unit.term : typed[0];
    // a word readers have voted verses for is a word (worth.js), no slip of another: "insecure" is not "secure"
    if (!heard[unit.origin] && (ctx.printed || isTopicWord(unit.term))) { absent.push(his); continue; }
    if (ctx.printed) continue;
    const at = line.indexOf(typed[0]);
    const near = (/** @type {((w: string) => boolean)|undefined} */ accept, /** @type {boolean} */ space = !accept) => searchCorrected(unit.term, unitOpts(unit), keyword, accept, at < 0 ? undefined : [-2, -1, 1, 2].map((k) => line[at + k] || ''), space);
    let fixed;
    try {
      fixed = begun ? near((w) => slipRank(typed[0], w) < 4, true) : { res: [], to: null };
      if (!fixed.stands) fixed = near(heard[unit.origin] ? (w) => formMisspelt(typed, w) : undefined);
    } catch { continue; }
    if (!fixed.res.length) {
      if (heard[unit.origin]) continue;
      const to = !fixed.real && readersWord && typed.length === 1 ? readersWord(typed[0]) : null;
      if (to) { found.push({ unit, typed, his, fixed: { res: [], to } }); continue; }
      if (fixed.real) absent.push(his); else { lost.add(unit.origin); if (typed.length === 1 && his.length > 2) lostWords.push(his); }
      if (fixed.far) far = { from: his, to: fixed.far };
      continue;
    }
    found.push({ unit, typed, his, fixed });
  }
  /* A WORD IS CORRECTED ONLY WHERE A CORRECTION IS PLAUSIBLE (search W2, the ladder's UX walk, 2026-12-02). "el que tiene
     oidos que oiga" (Spanish) became "el que then odds que og" and "zorbplex quaffnim tleep" became "... sleep": 403 and
     248 texts for words no text holds. Where half the typed words or more are in no text even corrected, the query is
     no misspelt line of these texts (another language, nonsense): its other words are searched as typed, none guessed. */
  const content = new Set((units || []).filter((/** @type {any} */ x) => x.literal && !(isStopTerm && isStopTerm(x.term))).map((/** @type {any} */ x) => x.origin));
  const guessing = content.size >= 2 && lost.size > 0 && (lost.size + absent.length) * 2 >= content.size;
  /* A WORD SHORTER THAN THREE LETTERS IS NEVER CORRECTED (lw-check-5, 2026-12-03). "fe" read "Showing results for few"
     while the reader was still typing: one slip from two letters is half the word, so it is searched as typed. */
  for (const { unit, typed, his, fixed } of guessing ? [] : found) {
    if ([...unit.term].length < 3) continue;
    accumulate(ctx, unit, fixed.res);
    if (fixed.to && typed.length === 1 && typed[0] !== fixed.to) corrections.push({ from: his, to: fixed.to });
  }
  ctx.corrections = corrections;
  /* "DID YOU MEAN" (search W6, P10): a near spelling not used comes back as ctx.nearWords for the screen to offer:
     where it guessed none, the one it dropped, when that is the only one and at most one typed word is in no text
     ("zorbplex fiath": Did you mean zorbplex faith?). */
  /** @type {Array<{from: string, to: string}>} */
  const nearWords = [];
  if (guessing && found.length === 1 && lost.size <= 1) {
    for (const { typed, his, fixed } of found) if (fixed.to && typed.length === 1 && typed[0] !== fixed.to) nearWords.push({ from: his, to: fixed.to });
  }
  // a word alone, too far from any to be searched as it, is offered the nearest ("deciple": Did you mean disciple?)
  if (far && content.size === 1 && !found.length) nearWords.push(far);
  ctx.nearWords = nearWords;
  for (const word of absent) {
    if (spent()) { const r = await pause(); if (r) return r; }
    const w = asIndexed(word), at = line.indexOf(w);
    const to = slipOf && slipOf(w, line.slice(0, Math.max(at, 0)), at < 0 ? [] : line.slice(at + 1), unitOpts({ literal: true }));
    if (to) instead.push({ from: word, to });
  }
  ctx.absent = absent;
  ctx.lost = lostWords;
  ctx.instead = instead;
  return null;
}
