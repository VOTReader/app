/* ═══════════════════════════════════════════════════════════════════════
   found-place — the words of a text that a search result opens at
   ═══════════════════════════════════════════════════════════════════════
   A tapped card goes to these words, wherever it leads: the reader (use-search.js excerptAnchor) and the link sheet's
   letter (LinkPicker.jsx, LetterExcerptPickerScreen.jsx). excerpt-landing.js finds the paragraph that holds them.

   A tapped PLACE (SrchCard's "more places" list) names where in the text it starts, a word start: the landing reads the
   same 48 characters matchExcerpt cuts. A landing at the text's very start is the engine saying a TITLE was named
   (search200 B5, the S22 look): `top` opens the unit at its top, where the title is.
   ═══════════════════════════════════════════════════════════════════════ */

/**
 * @param {any} doc @param {string[]} own  the typed words (SearchScreen state.terms) @param {any} entry  the result
 * @returns {{ text: string, top?: true } | null}  null when the text holds none of them
 */
export function foundPlace(doc, own, entry) {
  const at = entry && entry.placeStart;
  if (typeof at === 'number' && doc && doc.text && at >= 0 && at < doc.text.length) {
    const text = doc.text.slice(at, at + 48);
    return at === 0 ? { text, top: true } : { text };
  }
  const sm = /** @type {any} */ (window).VotSearchMini;
  if (!sm || typeof sm.matchExcerpt !== 'function' || !doc || !doc.text) return null;
  // The query's OWN words cut the excerpt. The engine's per-hit terms are
  // prefix expansions ('in' -> into, indeed; 'the' -> these, them, they...),
  // and matchExcerpt scores a window by DISTINCT terms, so merged in as equals
  // a stretch dense in "them / they / there" outscored the phrase the reader
  // typed and the landing missed its block (study find, 2026-09-22). They
  // stay as the fallback for a hit the typed words cannot find at all — a
  // typo the engine corrected — and count with them where one is another form
  // of a typed word ("keep" for a typed "keeping", matchExcerpt).
  const hit = (entry && Array.isArray(entry.terms)) ? entry.terms.filter((/** @type {string} */ t) => own.indexOf(t) < 0) : [];
  const text = (own.length ? sm.matchExcerpt(doc.text, own, undefined, hit) : '') || (hit.length ? sm.matchExcerpt(doc.text, own.concat(hit)) : '');
  return text ? { text } : null;
}
