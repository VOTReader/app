/* ===================================================================
   letter-linking: from a collection's name and a letter's title to the letter
   ===================================================================
   - resolveVotLetter: what a cross-reference (link, "from" line, Matthew note) opens
   - isHiddenManna: the notes Hidden Manna owns, shown nowhere but in the Matthew study
   Which page comes before or after a letter is not kept with the letters: it is worked out from
   the order they stand in (utils/reading-order.js).
   =================================================================== */


export function resolveVotLetter(vol, letter) {
  if (!letter) return null;
  // Exact vol::letter match first; fall back to "null::letter" for entries
  // whose vol is intentionally null in matthew.js (e.g. standalone-album refs).
  const key = (vol || "null") + "::" + letter;
  return VOT_LETTER_REGISTRY.get(key) || null;
}

export function isHiddenManna(n) {
  return !!n && HIDDEN_MANNA_TITLES.has((n.letter || "").trim());
}

